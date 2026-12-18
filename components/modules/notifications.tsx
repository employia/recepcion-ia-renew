"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Bell, BellOff, BellRing, CalendarClock, CalendarPlus, CalendarX, CheckCheck, MessageSquareReply, UserRoundCheck, Volume2, VolumeX } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Thumb } from "@/components/shell/employee-avatar"
import { clock } from "@/lib/data-service"
import { EMPLOYEES } from "@/lib/employees"
import { previewSound, setSoundEnabled, useSoundEnabled } from "@/lib/notification-sound"
import {
  groupOf,
  markNotificationsSeen,
  useLastSeen,
  useNotifications,
  type AppNotification,
  type NotificationGroup,
  type NotificationKind,
} from "@/lib/notifications"
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/push"
import { useApp } from "@/lib/store"
import type { Employee } from "@/lib/types"
import { EmptyState, FilterChips, RowCard, SkeletonList, Toolbar } from "./shared"

const TIME_ZONE = "America/Santo_Domingo"

const ICON: Record<NotificationKind, LucideIcon> = {
  replies_window: MessageSquareReply,
  replies_cap: CheckCheck,
  appointment_booked: CalendarPlus,
  appointment_rescheduled: CalendarClock,
  appointment_cancelled: CalendarX,
  escalation: UserRoundCheck,
  test: Bell,
}

const FILTERS: { id: "all" | NotificationGroup; label: string }[] = [
  { id: "all", label: "Todas" },
  { id: "messages", label: "Mensajes" },
  { id: "appointments", label: "Citas" },
  { id: "escalations", label: "Escalamientos" },
]

function dayKey(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: TIME_ZONE })
}

function dayLabel(iso: string): string {
  const key = dayKey(iso)
  const now = new Date()
  if (key === dayKey(now.toISOString())) return "Hoy"
  if (key === dayKey(new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString())) return "Ayer"
  const text = new Date(iso).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long", timeZone: TIME_ZONE })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Historial de avisos del equipo, con los ajustes de sonido y de notificaciones del sistema. */
export function NotificationsModule() {
  const { data, isLoading, error, mutate } = useNotifications()
  const { data: seen } = useLastSeen()
  const [filter, setFilter] = useState<"all" | NotificationGroup>("all")

  // Qué era «nuevo» al abrir el historial: se resalta aunque enseguida se marque como visto.
  const seenAtOpen = useRef<number | null>(null)
  if (seenAtOpen.current === null && seen) seenAtOpen.current = seen.at ? Date.parse(seen.at) : Number.POSITIVE_INFINITY

  // Mientras el historial está abierto y a la vista, lo que llega cuenta como visto.
  const newest = data?.[0]?.createdAt
  useEffect(() => {
    if (!newest || document.visibilityState !== "visible") return
    void markNotificationsSeen()
  }, [newest])

  const counts = useMemo(() => {
    const c: Record<"all" | NotificationGroup, number> = { all: data?.length ?? 0, messages: 0, appointments: 0, escalations: 0 }
    for (const n of data ?? []) c[groupOf(n.kind)] += 1
    return c
  }, [data])

  const days = useMemo(() => {
    const list = (data ?? []).filter((n) => filter === "all" || groupOf(n.kind) === filter)
    const out: { key: string; label: string; items: AppNotification[] }[] = []
    for (const n of list) {
      const key = dayKey(n.createdAt)
      const last = out[out.length - 1]
      if (last && last.key === key) last.items.push(n)
      else out.push({ key, label: dayLabel(n.createdAt), items: [n] })
    }
    return out
  }, [data, filter])

  return (
    <div className="space-y-4">
      <Settings />

      <Toolbar>
        <FilterChips
          options={FILTERS.map((f) => ({ ...f, count: counts[f.id] }))}
          value={filter}
          onChange={(id) => setFilter(id as "all" | NotificationGroup)}
        />
      </Toolbar>

      {isLoading && !data ? (
        <SkeletonList rows={5} />
      ) : error && !data ? (
        <EmptyState
          icon={BellOff}
          title="No pudimos cargar las notificaciones"
          description="Revise su conexión e intente de nuevo."
          action={{ label: "Reintentar", onClick: () => void mutate() }}
        />
      ) : days.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={filter === "all" ? "Aún no hay notificaciones" : "Sin notificaciones de este tipo"}
          description="Aquí quedará el historial de lo que Valentina, Elena y Steven le avisan."
        />
      ) : (
        <div className="space-y-5">
          {days.map((day) => (
            <section key={day.key} aria-label={day.label}>
              <h3 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{day.label}</h3>
              <ul className="space-y-2">
                {day.items.map((n) => (
                  <li key={n.id}>
                    <NotificationRow item={n} isNew={Date.parse(n.createdAt) > (seenAtOpen.current ?? Number.POSITIVE_INFINITY)} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {(data?.length ?? 0) >= 300 && (
            <p className="px-1 text-center text-xs text-muted-foreground">Se muestran las 300 notificaciones más recientes.</p>
          )}
        </div>
      )}
    </div>
  )
}

function NotificationRow({ item, isNew }: { item: AppNotification; isNew: boolean }) {
  const { openModule } = useApp()
  const employee = EMPLOYEES.find((e) => e.id === item.employeeId) as Employee
  const Icon = ICON[item.kind]
  return (
    <RowCard onClick={() => openModule(item.module, item.section)}>
      <div className="flex items-start gap-3">
        <Thumb employee={employee} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
              <Icon aria-hidden className="h-4 w-4 shrink-0 text-brand-ink" />
              <span className="truncate">{item.title}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
              {isNew && (
                <>
                  <span aria-hidden className="h-2 w-2 rounded-full bg-brand" />
                  <span className="sr-only">Nueva. </span>
                </>
              )}
              {clock(item.createdAt)}
            </span>
          </div>
          {item.subtitle && <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.subtitle}</p>}
          {item.detail && <p className="mt-0.5 text-xs">{item.detail}</p>}
        </div>
      </div>
    </RowCard>
  )
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`press relative h-7 w-12 shrink-0 rounded-full border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${
        checked ? "border-brand bg-brand" : "border-border bg-secondary"
      }`}
    >
      <span
        aria-hidden
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-soft transition-transform duration-200 motion-reduce:transition-none ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  )
}

const PUSH_HELP: Record<Exclude<PushState, "on" | "off">, string> = {
  unsupported: "Este navegador no permite notificaciones del sistema. Pruebe con Chrome, Edge, Firefox o Safari actualizados.",
  "needs-install":
    "En iPhone y iPad primero instale la app: toque Compartir y luego «Añadir a pantalla de inicio». Ábrala desde ese ícono y vuelva aquí para activarlas.",
  denied: "Las notificaciones están bloqueadas en este navegador. Actívelas en los permisos del sitio (el candado junto a la dirección) y recargue la página.",
}

/** Ajustes de este dispositivo: sonido dentro de la app y notificaciones del sistema. */
function Settings() {
  const sound = useSoundEnabled()
  const [push, setPush] = useState<PushState | "checking">("checking")
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    void getPushState().then((s) => active && setPush(s))
    return () => {
      active = false
    }
  }, [])

  async function toggle(on: boolean) {
    if (busy) return
    setBusy(true)
    setFailed(false)
    if (on) {
      const result = await enablePush()
      if (!result.ok && result.reason === "error") setFailed(true)
    } else {
      await disablePush()
    }
    setPush(await getPushState())
    setBusy(false)
  }

  const blocked = push === "unsupported" || push === "needs-install" || push === "denied"
  return (
    <section aria-label="Ajustes de avisos en este dispositivo" className="divide-y divide-border rounded-xl border border-border/70 bg-card">
      <div className="flex items-center gap-3 p-3.5">
        <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
          {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Sonido de los avisos</p>
          <p className="text-xs text-muted-foreground">
            Suena cuando llega un aviso con la app abierta.{" "}
            <button onClick={() => previewSound(false)} className="font-medium text-brand-ink underline-offset-2 hover:underline">
              Probar sonido
            </button>
          </p>
        </div>
        <Toggle checked={sound} onChange={setSoundEnabled} label="Sonido de los avisos" />
      </div>

      <div className="p-3.5">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            {push === "on" ? <BellRing className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Notificaciones del sistema</p>
            <p className="text-xs text-muted-foreground">
              {push === "on"
                ? "Activas en este dispositivo: le avisan aunque la app esté cerrada."
                : "Reciba los avisos en este dispositivo aunque la app esté cerrada o en segundo plano."}
            </p>
          </div>
          <Toggle
            checked={push === "on"}
            onChange={(v) => void toggle(v)}
            label="Notificaciones del sistema en este dispositivo"
          />
        </div>
        {blocked && <p className="mt-2.5 rounded-lg bg-secondary px-3 py-2 text-xs text-muted-foreground">{PUSH_HELP[push]}</p>}
        {failed && (
          <p role="alert" className="mt-2.5 rounded-lg bg-warning/12 px-3 py-2 text-xs text-warning-ink">
            No pudimos activarlas. Revise su conexión e intente de nuevo.
          </p>
        )}
        <p className="mt-2.5 text-xs text-muted-foreground">Cada dispositivo (computadora, teléfono) se activa por separado.</p>
      </div>
    </section>
  )
}
