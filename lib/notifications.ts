"use client"

import useSWR, { mutate as globalMutate } from "swr"
import { SWR_KEYS } from "./hooks"
import { supabase } from "./supabase"
import type { EmployeeId, ModuleId, ModuleSection } from "./types"

/**
 * Historial de notificaciones. Las crea la base de datos (lotes de mensajes de Valentina, citas y
 * escalamientos); aquí solo se leen. Nada se borra desde la app.
 */
export type NotificationKind =
  | "replies_window"
  | "replies_cap"
  | "appointment_booked"
  | "appointment_rescheduled"
  | "appointment_cancelled"
  | "escalation"
  | "test"

export type NotificationGroup = "messages" | "appointments" | "escalations"

export interface AppNotification {
  id: string
  kind: NotificationKind
  employeeId: EmployeeId
  title: string
  /** Paciente(s) y, en citas, la hora del aviso. */
  subtitle: string
  detail: string
  module: Exclude<ModuleId, "office" | "account">
  section?: ModuleSection
  createdAt: string
}

export interface NotificationRow {
  id: string
  kind: NotificationKind
  employee_id: EmployeeId
  title: string
  subtitle: string
  detail: string
  target_module: string
  target_section: string | null
  created_at: string
}

const MODULES = ["conversations", "escalations", "metrics", "notifications"] as const

export function groupOf(kind: NotificationKind): NotificationGroup {
  if (kind === "escalation") return "escalations"
  if (kind.startsWith("appointment_")) return "appointments"
  return "messages"
}

export function rowToNotification(row: NotificationRow): AppNotification {
  const module = (MODULES as readonly string[]).includes(row.target_module)
    ? (row.target_module as AppNotification["module"])
    : "notifications"
  return {
    id: row.id,
    kind: row.kind,
    employeeId: row.employee_id,
    title: row.title,
    subtitle: row.subtitle,
    detail: row.detail,
    module,
    section: row.target_section === "metrics-appointments" ? "metrics-appointments" : undefined,
    createdAt: row.created_at,
  }
}

const COLUMNS = "id, kind, employee_id, title, subtitle, detail, target_module, target_section, created_at"
const HISTORY_LIMIT = 300

async function fetchNotifications(): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT)
  if (error) throw error
  return ((data ?? []) as unknown as NotificationRow[]).map(rowToNotification)
}

/** Última vez que esta persona abrió el historial; null si nunca. */
async function fetchLastSeen(): Promise<{ at: string | null }> {
  const { data, error } = await supabase.from("notification_state").select("last_seen_at").maybeSingle()
  if (error) throw error
  return { at: (data as { last_seen_at: string } | null)?.last_seen_at ?? null }
}

const options = { refreshInterval: 60_000, keepPreviousData: true }

export function useNotifications() {
  return useSWR(SWR_KEYS.notifications, fetchNotifications, options)
}

export function useLastSeen() {
  return useSWR(SWR_KEYS.notificationsSeen, fetchLastSeen, { keepPreviousData: true })
}

/** Cuántas notificaciones llegaron después de la última vez que se abrió el historial. */
export function useUnreadCount(): number {
  const { data } = useNotifications()
  const { data: seen } = useLastSeen()
  if (!data || !seen?.at) return 0
  const at = Date.parse(seen.at)
  return data.reduce((n, item) => (Date.parse(item.createdAt) > at ? n + 1 : n), 0)
}

/** Marca todo como visto (solo cambia el contador de «sin leer» de esta persona). */
export async function markNotificationsSeen(): Promise<void> {
  const { data, error } = await supabase.rpc("notificaciones_marcar_vistas")
  if (error) return
  void globalMutate(SWR_KEYS.notificationsSeen, { at: data as string }, { revalidate: false })
}
