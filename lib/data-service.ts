// Data access layer. Conversaciones and Escalamientos read the tables that the
// n8n workflow fills in the "recepcion-digital-app" project (read-only here:
// Row Level Security only allows SELECT to signed-in staff). Métricas comes
// from the metrics_summary() database function (see ./metrics).

import { BRANCHES, NO_BRANCH_LABEL } from "./employees"
import { fetchMetrics } from "./metrics"
import { supabase } from "./supabase"
import type { Conversation, ConversationMessage, Escalation, EscalationTrigger, MetricsData } from "./types"

const TIME_ZONE = "America/Santo_Domingo"
const PAGE = 500

/** "10:12 AM" in the clinic's time zone. */
export function clock(iso: string | null | undefined): string {
  if (!iso) return ""
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE })
}

function branchName(id: string | null): string {
  if (!id) return NO_BRANCH_LABEL
  return BRANCHES.find((b) => b.id === id)?.name ?? id
}

interface MessageRow {
  id: string
  actor: ConversationMessage["actor"]
  direction: ConversationMessage["direction"]
  body: string | null
  transcription: string | null
  created_at: string
}

interface ConversationRow {
  id: string
  branch_id: string | null
  display_title: string | null
  status: Conversation["status"]
  intent: string | null
  message_count: number
  last_message_at: string | null
  messages: MessageRow[] | null
}

/** Mensajes del paciente sin leer por conversación. Si falla, la bandeja sigue funcionando sin contadores. */
async function fetchUnread(): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc("conversaciones_no_leidas")
  const map = new Map<string, number>()
  if (error) return map
  for (const r of (data ?? []) as { conversation_id: string; unread: number }[]) map.set(r.conversation_id, r.unread)
  return map
}

async function fetchConversations(): Promise<Conversation[]> {
  // Same definition Métricas counts (view dashboard_conversaciones). Read in pages:
  // the module's totals come from these rows, so none can be left out.
  const rows: ConversationRow[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("dashboard_conversaciones")
      .select(
        "id, branch_id, display_title, status, intent, message_count, last_message_at, messages(id, actor, direction, body, transcription, created_at)",
      )
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .order("id")
      .order("created_at", { referencedTable: "messages", ascending: false })
      .limit(5, { referencedTable: "messages" })
      .range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as ConversationRow[]))
    if (!data || data.length < PAGE) break
  }

  const unread = await fetchUnread()

  return rows.map((row) => ({
    id: row.id,
    branchId: row.branch_id,
    patientName: row.display_title ?? "Contacto sin identificar",
    messages: row.message_count,
    unread: unread.get(row.id) ?? 0,
    status: row.status,
    time: clock(row.last_message_at),
    intent: row.intent ?? "Sin clasificar",
    // Newest first from the query; the preview reads oldest to newest.
    recentMessages: [...(row.messages ?? [])].reverse().map((m) => ({
      id: m.id,
      actor: m.actor,
      direction: m.direction,
      body: m.body ?? m.transcription ?? "",
      time: clock(m.created_at),
    })),
  }))
}

interface EscalationRow {
  id: string
  branch_id: string | null
  reason: string
  trigger: EscalationTrigger
  status: Escalation["status"]
  summary: string | null
  notified_at: string | null
  last_patient_message_at: string | null
  resumed_at: string | null
  created_at: string
  conversations: { display_title: string | null; phone: string | null } | null
}

async function fetchEscalations(): Promise<Escalation[]> {
  const rows: EscalationRow[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("escalations")
      .select(
        "id, branch_id, reason, trigger, status, summary, notified_at, last_patient_message_at, resumed_at, created_at, conversations(display_title, phone)",
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as EscalationRow[]))
    if (!data || data.length < PAGE) break
  }

  const now = Date.now()
  return rows.map((row) => {
    const noticeAt = row.notified_at ?? row.created_at
    return {
      id: row.id,
      branchId: row.branch_id,
      branchName: branchName(row.branch_id),
      patientName: row.conversations?.display_title ?? "Contacto sin identificar",
      phone: row.conversations?.phone ?? row.conversations?.display_title ?? "",
      reason: row.reason,
      trigger: row.trigger,
      status: row.status,
      minutesAgo: Math.max(0, Math.round((now - new Date(noticeAt).getTime()) / 60_000)),
      noticeTime: clock(noticeAt),
      lastMessageTime: clock(row.last_patient_message_at ?? noticeAt),
      resumedTime: row.resumed_at ? clock(row.resumed_at) : undefined,
      summary: row.summary ?? "",
    }
  })
}

export const dataService = {
  conversations: (): Promise<Conversation[]> => fetchConversations(),
  escalations: (): Promise<Escalation[]> => fetchEscalations(),
  metrics: (): Promise<MetricsData | null> => fetchMetrics(),
}
