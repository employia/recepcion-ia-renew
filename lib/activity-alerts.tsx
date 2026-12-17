"use client"

import { AnimatePresence, MotionConfig, motion } from "motion/react"
import { CalendarClock, CalendarPlus, CalendarX, CheckCheck, MessageSquareReply, X } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { useSWRConfig } from "swr"
import { clock } from "./data-service"
import { BRANCHES, NO_BRANCH_LABEL } from "./employees"
import { SWR_KEYS } from "./hooks"
import { tween } from "./motion"
import { supabase } from "./supabase"
import { useApp } from "./store"

/**
 * Avisos de Actividad. Son informativos: viven en la esquina inferior, con menor prioridad que los
 * avisos de escalamiento (lib/escalation-alerts.tsx), a los que nunca reemplazan ni tapan.
 * Se quitan solos a los 12 s o con la X. Solo leen la base; no modifican datos.
 *
 * Mensajes de Valentina agrupados en lotes:
 * - Ventana: 1 min sin mensajes nuevos de pacientes (contado desde el último mensaje del paciente).
 *   Aviso «Valentina respondió X mensajes». Cuenta todas las respuestas, incluidas las de
 *   conversaciones que terminaron escaladas.
 * - Tope: 5 min desde el primer mensaje del lote, aunque la ventana no se haya cumplido.
 *   Aviso «Valentina se encargó de X conversaciones con éxito». No cuenta las conversaciones
 *   que terminaron escaladas; si todas terminaron escaladas, no hay aviso.
 * Un solo mensaje también espera la ventana.
 *
 * El lote abierto se guarda en localStorage (como los avisos de escalamiento): al recargar la página
 * se retoman sus plazos. Si el plazo venció hace más de STALE_MS, el lote se descarta sin aviso.
 */

const TIME_ZONE = "America/Santo_Domingo"
const LIFETIME_MS = 12_000
const MAX_VISIBLE = 3
const WINDOW_MS = 60_000
const CAP_MS = 5 * 60_000
const STALE_MS = 10 * 60_000
const NAMES_SHOWN = 3
const STORAGE_KEY = "renew:activity-batch:v1"
const EXIT_EASE = [0.4, 0, 1, 1] as const

type ActivityKind = "window" | "cap" | "booked" | "rescheduled" | "cancelled"

interface ActivityItem {
  key: string
  kind: ActivityKind
  title: string
  patientName: string
  detail: string
  time: string
}

type ActivityDraft = Omit<ActivityItem, "key">

interface MessageRow {
  conversation_id: string
  actor: string
  direction: string
  created_at: string
}

interface AppointmentRow {
  id: string
  conversation_id: string | null
  branch_id: string | null
  service: string | null
  status: string
  reschedules: number
  appointment_date: string | null
  appointment_time: string | null
  created_at: string
  updated_at: string
}

interface KnownAppointment {
  status: string
  reschedules: number
}

interface Batch {
  /** Momento del primer mensaje del lote (paciente o respuesta). */
  startedAt: string
  /** Momento de la última respuesta de Valentina en el lote. */
  lastReplyAt: string | null
  replies: number
  /** Conversaciones con respuesta en el lote; el nombre se resuelve al enviar el aviso. */
  conversations: Set<string>
  /** Plazos absolutos (epoch ms), para poder retomarlos tras un refresco. */
  windowDeadline: number
  capDeadline: number
  windowTimer: number | null
  capTimer: number | null
}

interface StoredBatch {
  startedAt: string
  lastReplyAt: string | null
  replies: number
  conversations: string[]
  windowDeadline: number
  capDeadline: number
}

const ICON: Record<ActivityKind, LucideIcon> = {
  window: MessageSquareReply,
  cap: CheckCheck,
  booked: CalendarPlus,
  rescheduled: CalendarClock,
  cancelled: CalendarX,
}

const APPOINTMENT_TITLE = {
  booked: "Cita agendada",
  rescheduled: "Cita reprogramada",
  cancelled: "Cita cancelada",
} as const

const UNKNOWN_PATIENT = "Contacto sin identificar"

function readBatch(): StoredBatch | null {
  try {
    const p = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null")
    if (
      !p ||
      typeof p.startedAt !== "string" ||
      typeof p.replies !== "number" ||
      typeof p.windowDeadline !== "number" ||
      typeof p.capDeadline !== "number" ||
      !Array.isArray(p.conversations)
    ) {
      return null
    }
    return {
      startedAt: p.startedAt,
      lastReplyAt: typeof p.lastReplyAt === "string" ? p.lastReplyAt : null,
      replies: p.replies,
      conversations: p.conversations.filter((c: unknown): c is string => typeof c === "string"),
      windowDeadline: p.windowDeadline,
      capDeadline: p.capDeadline,
    }
  } catch {
    return null
  }
}

function writeBatch(stored: StoredBatch | null) {
  try {
    if (stored) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
    else window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Sin almacenamiento disponible: el aviso funciona igual, solo que no sobrevive a un refresco.
  }
}

function toStored(b: Batch): StoredBatch {
  return {
    startedAt: b.startedAt,
    lastReplyAt: b.lastReplyAt,
    replies: b.replies,
    conversations: [...b.conversations],
    windowDeadline: b.windowDeadline,
    capDeadline: b.capDeadline,
  }
}

function branchLabel(id: string | null): string {
  if (!id) return NO_BRANCH_LABEL
  return BRANCHES.find((b) => b.id === id)?.name ?? id
}

function dateLabel(iso: string | null): string {
  if (!iso) return ""
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: TIME_ZONE,
  })
}

async function patientName(conversationId: string | null): Promise<string> {
  if (!conversationId) return UNKNOWN_PATIENT
  const { data } = await supabase.from("conversations").select("display_title").eq("id", conversationId).maybeSingle()
  return (data as { display_title: string | null } | null)?.display_title ?? UNKNOWN_PATIENT
}

/** Resumen de un lote cerrado: decide el texto según la regla que lo cerró. */
async function batchDraft(kind: "window" | "cap", batch: Batch): Promise<ActivityDraft | null> {
  const ids = [...batch.conversations]
  const { data } = await supabase
    .from("escalations")
    .select("conversation_id")
    .in("conversation_id", ids)
    .gte("created_at", batch.startedAt)
  const escalated = new Set((data ?? []).map((r: { conversation_id: string }) => r.conversation_id))

  const named = await Promise.all(ids.map(async (id) => ({ id, name: await patientName(id) })))
  const successful = named.filter((c) => !escalated.has(c.id))

  if (kind === "cap" && successful.length === 0) return null

  const shown = kind === "window" ? named : successful
  const names = [...new Set(shown.map((c) => c.name))]
  const listed =
    names.slice(0, NAMES_SHOWN).join(", ") + (names.length > NAMES_SHOWN ? ` y ${names.length - NAMES_SHOWN} más` : "")
  const range = `de ${clock(batch.startedAt)} a ${clock(batch.lastReplyAt ?? batch.startedAt)}`
  const now = clock(new Date().toISOString())

  if (kind === "window") {
    const n = batch.replies
    return {
      kind: "window",
      title: `Valentina respondió ${n} ${n === 1 ? "mensaje" : "mensajes"}`,
      patientName: listed,
      detail: range,
      time: now,
    }
  }
  const n = successful.length
  return {
    kind: "cap",
    title: `Valentina se encargó de ${n} ${n === 1 ? "conversación" : "conversaciones"} con éxito`,
    patientName: listed,
    detail: range,
    time: now,
  }
}

async function appointmentDraft(kind: "booked" | "rescheduled" | "cancelled", row: AppointmentRow): Promise<ActivityDraft> {
  const name = await patientName(row.conversation_id)
  const place = [row.service, branchLabel(row.branch_id)].filter(Boolean).join(" · ")
  const when = [dateLabel(row.appointment_date), row.appointment_time].filter(Boolean).join(" ")
  const schedule = kind === "rescheduled" ? `nueva fecha ${when}` : when
  return {
    kind,
    title: APPOINTMENT_TITLE[kind],
    patientName: name,
    detail: [place, schedule].filter(Boolean).join(" · "),
    time: clock(kind === "booked" ? row.created_at : row.updated_at),
  }
}

export function ActivityAlerts() {
  const { session } = useApp()
  const { mutate } = useSWRConfig()
  const [items, setItems] = useState<ActivityItem[]>([])
  // Último estado conocido de cada cita: realtime no envía el valor anterior en un UPDATE.
  const known = useRef(new Map<string, KnownAppointment>())

  const dismiss = useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key))
  }, [])

  const show = useCallback((draft: ActivityDraft) => {
    const key = `${draft.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    setItems((prev) => [{ ...draft, key }, ...prev].slice(0, MAX_VISIBLE))
  }, [])

  useEffect(() => {
    // Sin sesión no se guarda nada: así un lote no pasa de una cuenta a otra en el mismo navegador.
    if (!session) {
      writeBatch(null)
      return
    }
    let active = true
    let batch: Batch | null = null

    const refreshMessages = () => {
      void mutate(SWR_KEYS.metrics)
      void mutate(SWR_KEYS.conversations)
    }
    const refreshAppointment = () => {
      void mutate(SWR_KEYS.metrics)
    }

    // Guarda el lote abierto (o borra lo guardado si no hay ninguno).
    const persist = () => writeBatch(batch ? toStored(batch) : null)

    // Programa los temporizadores según los plazos absolutos del lote.
    const schedule = (b: Batch) => {
      if (b.windowTimer !== null) window.clearTimeout(b.windowTimer)
      if (b.capTimer !== null) window.clearTimeout(b.capTimer)
      const now = Date.now()
      b.windowTimer = window.setTimeout(() => flush(b, "window"), Math.max(0, b.windowDeadline - now))
      b.capTimer = window.setTimeout(() => flush(b, "cap"), Math.max(0, b.capDeadline - now))
    }

    const armWindow = (b: Batch) => {
      b.windowDeadline = Date.now() + WINDOW_MS
      schedule(b)
      persist()
    }

    const openBatch = (startedAt: string): Batch => {
      const now = Date.now()
      const b: Batch = {
        startedAt,
        lastReplyAt: null,
        replies: 0,
        conversations: new Set(),
        windowDeadline: now + WINDOW_MS,
        capDeadline: now + CAP_MS,
        windowTimer: null,
        capTimer: null,
      }
      batch = b
      schedule(b)
      return b
    }

    // Cierra el lote: limpia sus temporizadores, borra lo guardado y, si tuvo respuestas, envía el aviso.
    const flush = (b: Batch, kind: "window" | "cap") => {
      if (batch !== b) return
      batch = null
      if (b.windowTimer !== null) window.clearTimeout(b.windowTimer)
      if (b.capTimer !== null) window.clearTimeout(b.capTimer)
      writeBatch(null)
      if (b.replies === 0) return
      void batchDraft(kind, b).then((draft) => {
        if (draft && active) show(draft)
      })
    }

    // Mensaje de paciente: reinicia la ventana (desde el último mensaje del paciente).
    const onPatientMessage = (row: MessageRow) => {
      const b = batch ?? openBatch(row.created_at)
      armWindow(b)
    }

    // Respuesta de Valentina: se suma al lote abierto (o abre uno si no lo hay).
    const onReply = (row: MessageRow) => {
      const created = batch === null
      const b = batch ?? openBatch(row.created_at)
      if (created) armWindow(b)
      b.replies += 1
      b.lastReplyAt = row.created_at
      b.conversations.add(row.conversation_id)
      persist()
    }

    // Retoma el lote guardado antes del refresco. Si su plazo venció hace demasiado, se descarta.
    const stored = readBatch()
    if (stored) {
      if (Date.now() > stored.capDeadline + STALE_MS) {
        writeBatch(null)
      } else {
        const b: Batch = {
          startedAt: stored.startedAt,
          lastReplyAt: stored.lastReplyAt,
          replies: stored.replies,
          conversations: new Set(stored.conversations),
          windowDeadline: stored.windowDeadline,
          capDeadline: stored.capDeadline,
          windowTimer: null,
          capTimer: null,
        }
        batch = b
        schedule(b)
      }
    }

    // Línea base de las citas existentes; no pisa lo que llegue por realtime mientras tanto.
    supabase
      .from("appointments")
      .select("id, status, reschedules")
      .limit(5000)
      .then(({ data }) => {
        if (!active) return
        for (const r of (data ?? []) as { id: string; status: string; reschedules: number }[]) {
          if (!known.current.has(r.id)) known.current.set(r.id, { status: r.status, reschedules: r.reschedules })
        }
      })

    const channel = supabase
      .channel("activity-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const row = payload.new as unknown as MessageRow
        if (row.actor === "patient" && row.direction === "inbound") onPatientMessage(row)
        else if (row.actor === "valentina" && row.direction === "outbound") onReply(row)
        else return
        refreshMessages()
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "appointments" }, (payload) => {
        const row = payload.new as unknown as AppointmentRow
        known.current.set(row.id, { status: row.status, reschedules: row.reschedules })
        refreshAppointment()
        if (row.status === "cancelled") return
        void appointmentDraft("booked", row).then((draft) => {
          if (active) show(draft)
        })
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "appointments" }, (payload) => {
        const row = payload.new as unknown as AppointmentRow
        const prev = known.current.get(row.id)
        known.current.set(row.id, { status: row.status, reschedules: row.reschedules })
        refreshAppointment()
        if (row.status === "cancelled") {
          if (prev?.status === "cancelled") return
          void appointmentDraft("cancelled", row).then((draft) => {
            if (active) show(draft)
          })
          return
        }
        if (prev && row.reschedules > prev.reschedules) {
          void appointmentDraft("rescheduled", row).then((draft) => {
            if (active) show(draft)
          })
        }
      })
      .subscribe()

    return () => {
      // Al desmontar se paran los temporizadores, pero el lote queda guardado para retomarlo.
      active = false
      if (batch) {
        if (batch.windowTimer !== null) window.clearTimeout(batch.windowTimer)
        if (batch.capTimer !== null) window.clearTimeout(batch.capTimer)
        batch = null
      }
      void supabase.removeChannel(channel)
    }
  }, [session, mutate, show])

  return (
    <MotionConfig reducedMotion="user">
      <div className="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[70] flex flex-col items-center gap-2 md:left-auto md:right-4 md:items-end">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <ActivityCard key={item.key} item={item} onClose={dismiss} />
          ))}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}

function ActivityCard({ item, onClose }: { item: ActivityItem; onClose: (key: string) => void }) {
  const close = useCallback(() => onClose(item.key), [onClose, item.key])

  useEffect(() => {
    const t = window.setTimeout(close, LIFETIME_MS)
    return () => window.clearTimeout(t)
  }, [close])

  const Icon = ICON[item.kind]
  return (
    <motion.div
      role="status"
      aria-live="polite"
      layout
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: tween.base }}
      exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.16, ease: EXIT_EASE } }}
      className="pointer-events-auto flex w-full items-start gap-2.5 rounded-2xl border border-border bg-card p-3 text-foreground shadow-float md:max-w-sm"
    >
      <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-brand-ink" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-4 md:text-sm">{item.title}</p>
        <p className="mt-0.5 truncate text-xs leading-4 text-muted-foreground">{item.patientName}</p>
        <p className="mt-1 text-xs leading-4">{item.detail}</p>
        <p className="mt-1 text-[11px] leading-4 text-muted-foreground">{item.time}</p>
      </div>
      <button
        onClick={close}
        aria-label="Cerrar aviso"
        className="press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X aria-hidden className="h-4 w-4" />
      </button>
    </motion.div>
  )
}
