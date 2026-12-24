"use client"

import { AnimatePresence, MotionConfig, motion } from "motion/react"
import { Bell, CalendarClock, CalendarPlus, CalendarX, CheckCheck, MessageSquareReply, UserRoundCheck, X } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { useSWRConfig } from "swr"
import { Thumb } from "@/components/shell/employee-avatar"
import { useEscalationVisible, setActivityVisible } from "./alert-priority"
import { EMPLOYEES } from "./employees"
import { VISIBLE_MS } from "./escalation-alert-logic"
import { SWR_KEYS } from "./hooks"
import { tween } from "./motion"
import { installSoundUnlock, playNotificationSound } from "./notification-sound"
import {
  markNotificationsSeen,
  rowToNotification,
  useLastSeen,
  type AppNotification,
  type NotificationKind,
  type NotificationRow,
} from "./notifications"
import { syncPushSubscription } from "./push"
import { supabase } from "./supabase"
import { useApp } from "./store"
import type { Employee, ModuleId } from "./types"

/**
 * Avisos dentro de la app y motor de notificaciones del navegador.
 *
 * Las notificaciones las crea la base de datos (ver supabase/migrations/20261218_notificaciones.sql):
 *  - Mensajes de Valentina, agrupados en lotes que se cierran tras 60 s sin mensajes nuevos de
 *    pacientes: una conversación -> «Valentina respondió X mensajes»; dos o más -> «Valentina se
 *    encargó de X conversaciones con éxito» (sin contar las que terminaron escaladas).
 *  - Citas agendadas, reprogramadas y canceladas.
 *  - Escalamientos (su tarjeta propia vive en lib/escalation-alerts.tsx; aquí solo suena).
 * Al agruparlas en el servidor, el aviso es uno solo aunque haya varias pantallas abiertas y también
 * sale como notificación del sistema con la app cerrada (public/sw.js + Edge Function send-push).
 *
 * Este componente: escucha las notificaciones nuevas en tiempo real, hace sonar el aviso, muestra la
 * tarjeta (mismo lugar, diseño y 15 s que el aviso de escalamiento, uno a la vez; el escalamiento
 * manda y los de actividad esperan en cola), mantiene el dispositivo registrado para las
 * notificaciones del sistema y abre el módulo correcto al tocar una notificación del sistema.
 */

const MAX_QUEUE = 5
const EXIT_EASE = [0.4, 0, 1, 1] as const
const OPENABLE: readonly ModuleId[] = ["conversations", "escalations", "metrics", "notifications"]

const ICON: Record<NotificationKind, LucideIcon> = {
  replies_window: MessageSquareReply,
  replies_cap: CheckCheck,
  appointment_booked: CalendarPlus,
  appointment_rescheduled: CalendarClock,
  appointment_cancelled: CalendarX,
  escalation: UserRoundCheck,
  test: Bell,
}

export function ActivityAlerts() {
  const { session, openModule, activeModule } = useApp()
  const { mutate } = useSWRConfig()
  const { data: seen } = useLastSeen()
  const [items, setItems] = useState<AppNotification[]>([])
  const escalationVisible = useEscalationVisible()

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id))
  }, [])

  // Cola: se muestra uno a la vez, en orden de llegada. Si se acumulan más de MAX_QUEUE, se
  // descartan los más viejos.
  const show = useCallback((n: AppNotification) => {
    setItems((prev) => (prev.some((i) => i.id === n.id) ? prev : [...prev, n].slice(-MAX_QUEUE)))
  }, [])

  // Primer gesto de la persona: desbloquea el audio para que el primer aviso ya pueda sonar.
  useEffect(() => installSoundUnlock(), [])

  // Tiempo real: notificaciones nuevas (sonido + tarjeta) y datos que cambian con cada mensaje o cita.
  // Depende del id del usuario (texto estable), no del objeto `session`: la app crea uno nuevo en cada
  // evento de autenticación (renovación del token, vuelta a la pestaña) y reabrir el canal con el mismo
  // nombre mientras el anterior sigue cerrándose hace que la librería falle y se pierdan los avisos.
  const userId = session?.id ?? null
  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel("notifications-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (payload) => {
        const n = rowToNotification(payload.new as unknown as NotificationRow)
        void mutate(SWR_KEYS.notifications)
        playNotificationSound(n.kind === "escalation")
        if (n.kind !== "escalation") show(n)
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const row = payload.new as unknown as { actor: string; direction: string }
        const relevant =
          (row.actor === "patient" && row.direction === "inbound") || (row.actor === "valentina" && row.direction === "outbound")
        if (!relevant) return
        void mutate(SWR_KEYS.metrics)
        void mutate(SWR_KEYS.conversations)
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments" }, () => {
        void mutate(SWR_KEYS.metrics)
      })
      .subscribe()

    // Al volver a la app (por ejemplo en el teléfono) se pone al día el historial.
    const onVisible = () => {
      if (document.visibilityState === "visible") void mutate(SWR_KEYS.notifications)
    }
    document.addEventListener("visibilitychange", onVisible)

    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      void supabase.removeChannel(channel)
    }
  }, [userId, mutate, show])

  // La primera vez que alguien entra no se le muestran como «sin leer» avisos anteriores a su llegada.
  useEffect(() => {
    if (session && seen && seen.at === null) void markNotificationsSeen()
  }, [session, seen])

  // Si este dispositivo ya activó las notificaciones del sistema, lo deja registrado a nombre de la cuenta.
  useEffect(() => {
    if (session) void syncPushSubscription()
  }, [session])

  // Tocar una notificación del sistema abre el módulo que corresponde: con la app ya abierta llega un
  // mensaje del service worker; con la app cerrada llega en la dirección (?open=...).
  useEffect(() => {
    if (!session) return
    const open = (module?: string | null, section?: string | null) => {
      if (!module || !(OPENABLE as readonly string[]).includes(module)) return
      openModule(module as ModuleId, section === "metrics-appointments" ? "metrics-appointments" : undefined)
    }

    const params = new URLSearchParams(window.location.search)
    const fromUrl = params.get("open")
    if (fromUrl) {
      window.history.replaceState(window.history.state, "", window.location.pathname)
      open(fromUrl, params.get("section"))
    }

    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; module?: string; section?: string } | null
      if (data?.type === "renew:open-module") open(data.module, data.section)
    }
    navigator.serviceWorker?.addEventListener("message", onMessage)
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage)
  }, [session, openModule])

  // Mismo contenedor que el aviso de escalamiento. Móvil: en la oficina ocupa todo el ancho; con
  // un módulo abierto deja libres los botones de su encabezado. PC: arriba a la derecha.
  const current = escalationVisible ? null : (items[0] ?? null)
  const isVisible = current !== null
  useEffect(() => {
    setActivityVisible(isVisible)
    return () => setActivityVisible(false)
  }, [isVisible])
  return (
    <MotionConfig reducedMotion="user">
      <div className={`pointer-events-none fixed ${activeModule === null ? "left-3 right-3" : "left-[4.25rem] right-[4.25rem]"} top-3 z-[80] mt-[env(safe-area-inset-top,0px)] flex flex-col items-center md:inset-x-3 md:top-[max(0.75rem,env(safe-area-inset-top))] md:mt-0 md:items-end md:pr-4`}>
        <AnimatePresence initial={false} mode="wait">
          {current ? (
            <ActivityCard
              key={current.id}
              item={current}
              onOpen={() => {
                dismiss(current.id)
                openModule(current.module, current.section)
              }}
              onClose={() => dismiss(current.id)}
            />
          ) : null}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}

function ActivityCard({ item, onOpen, onClose }: { item: AppNotification; onOpen: () => void; onClose: () => void }) {
  // Mismo tiempo en pantalla que el aviso de escalamiento.
  useEffect(() => {
    const t = window.setTimeout(onClose, VISIBLE_MS)
    return () => window.clearTimeout(t)
  }, [onClose])

  const employee = EMPLOYEES.find((e) => e.id === item.employeeId) as Employee
  const Icon = ICON[item.kind]
  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: tween.base }}
      exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.16, ease: EXIT_EASE } }}
      className="pointer-events-auto flex w-full items-center gap-2 rounded-2xl border border-border bg-card py-1.5 pl-2.5 pr-1 text-foreground shadow-float md:max-w-sm md:items-start md:gap-3 md:p-3.5"
    >
      {/* Miniatura: más pequeña en móvil y oculta en pantallas muy angostas para dejar sitio al texto. */}
      <span className="hidden shrink-0 min-[400px]:block md:hidden">
        <Thumb employee={employee} size={34} badge />
      </span>
      <span className="hidden shrink-0 md:block">
        <Thumb employee={employee} size={40} badge />
      </span>
      <div className="min-w-0 flex-1">
        <button
          onClick={onOpen}
          className="block min-h-11 w-full rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-0 md:py-0"
        >
          <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-4 md:text-sm">
            <Icon aria-hidden className="h-3.5 w-3.5 shrink-0 text-brand-ink md:h-4 md:w-4" />
            <span className="truncate">{item.title}</span>
          </span>
          <span className="mt-0.5 block truncate text-xs leading-4 text-muted-foreground">{item.subtitle}</span>
          <span className="block truncate text-xs leading-4 md:mt-1 md:line-clamp-2 md:whitespace-normal">{item.detail}</span>
        </button>
      </div>
      <button
        onClick={onClose}
        aria-label="Cerrar aviso"
        className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:-mr-1 md:-mt-1 md:h-9 md:w-9 md:self-start"
      >
        <X aria-hidden className="h-4 w-4" />
      </button>
    </motion.div>
  )
}
