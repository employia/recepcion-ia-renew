"use client"

import { AnimatePresence, MotionConfig, motion } from "motion/react"
import { UserRoundCheck, X } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSWRConfig } from "swr"
import { Thumb } from "@/components/shell/employee-avatar"
import { setEscalationVisible } from "./alert-priority"
import { EMPLOYEES } from "./employees"
import { SWR_KEYS, useEscalations } from "./hooks"
import { tween } from "./motion"
import { useRecordManagement } from "./record-management"
import { supabase } from "./supabase"
import { useApp } from "./store"
import {
  dismissInStore,
  pickRestorable,
  pruneStore,
  registerReplacement,
  remainingMs,
  type ActiveAlert,
  type StoredAlerts,
} from "./escalation-alert-logic"
import type { Employee, Escalation } from "./types"

/**
 * Solo hay un aviso a la vez: el que llega reemplaza al que estuviera visible. Se quita solo a los
 * 15 s o antes con la X. Sobrevive a un refresco: se guarda cuándo apareció cada uno y cuáles se
 * cerraron o fueron reemplazados; al recargar vuelve solo el más reciente, con el tiempo que le queda.
 */
const STORAGE_KEY = "renew:escalation-alerts:v1"

function readStore(): StoredAlerts {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null")
    const shown: Record<string, number> = {}
    if (parsed && typeof parsed.shown === "object" && parsed.shown) {
      for (const [id, at] of Object.entries(parsed.shown)) if (typeof at === "number") shown[id] = at
    }
    const dismissed = Array.isArray(parsed?.dismissed) ? parsed.dismissed.filter((id: unknown) => typeof id === "string") : []
    return { shown, dismissed }
  } catch {
    return { shown: {}, dismissed: [] }
  }
}

function writeStore(store: StoredAlerts) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pruneStore(store, Date.now())))
  } catch {
    // Sin almacenamiento disponible: el aviso funciona igual, solo que no sobrevive a un refresco.
  }
}

// Movimiento: la salida acelera (ease-in, corta) y la entrada desacelera (ease-out) — ver lib/motion.ts.
const EXIT_EASE = [0.4, 0, 1, 1] as const

/** Escalations that still wait for a person and have not been archived or trashed. */
export function useWaitingEscalations(): Escalation[] {
  const { data } = useEscalations()
  const { records } = useRecordManagement()
  return useMemo(
    () => (data ?? []).filter((e) => e.status === "waiting-person" && !records.some((r) => r.key === `escalation:${e.id}`)),
    [data, records],
  )
}

/** The team with Steven marked "attention" while someone is waiting for a person. */
export function useLiveEmployees(): Employee[] {
  const waiting = useWaitingEscalations().length
  return useMemo(
    () => (waiting > 0 ? EMPLOYEES.map((e) => (e.id === "steven" ? { ...e, status: "attention" as const } : e)) : EMPLOYEES),
    [waiting],
  )
}

/**
 * Notifies the office the moment an escalation arrives. A realtime INSERT on the
 * escalations table refreshes the data at once; the new row itself is what raises
 * the alert, so it also works (a minute later) if realtime is unavailable.
 */
export function EscalationAlerts() {
  const { session, openModule, activeModule } = useApp()
  const { mutate } = useSWRConfig()
  const { data } = useEscalations()
  const [alert, setAlert] = useState<ActiveAlert | null>(null)
  const alertRef = useRef<ActiveAlert | null>(null)
  alertRef.current = alert
  const seen = useRef<Set<string> | null>(null)
  const steven = EMPLOYEES.find((e) => e.id === "steven") as Employee

  useEffect(() => {
    if (!session) return
    const channel = supabase
      .channel("escalations-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "escalations" }, () => {
        void mutate(SWR_KEYS.escalations)
        void mutate(SWR_KEYS.metrics)
      })
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [session, mutate])

  // La primera carga fija la línea base y solo repone el aviso guardado que siga vigente. Después,
  // cada fila en espera que no estaba levanta un aviso; si llegan varias a la vez, gana la más reciente.
  useEffect(() => {
    if (!data) return
    const now = Date.now()
    if (seen.current === null) {
      seen.current = new Set(data.map((e) => e.id))
      const restored = pickRestorable(data, readStore(), now)
      if (restored) setAlert(restored)
      return
    }
    const fresh = data.filter((e) => e.status === "waiting-person" && !seen.current!.has(e.id))
    data.forEach((e) => seen.current!.add(e.id))
    if (fresh.length > 0) {
      const next = fresh[0] // `data` viene ordenada de más nueva a más vieja
      writeStore(registerReplacement(readStore(), next.id, alertRef.current?.escalation.id ?? null, now))
      setAlert({ escalation: next, shownAt: now })
      void mutate(SWR_KEYS.metrics)
    }
  }, [data, mutate])

  const dismiss = useCallback((id: string) => {
    setAlert((prev) => (prev?.escalation.id === id ? null : prev))
    writeStore(dismissInStore(readStore(), id))
  }, [])

  // Avisa a los avisos de actividad (lib/activity-alerts.tsx) de que este tiene prioridad.
  const isVisible = alert !== null
  useEffect(() => {
    setEscalationVisible(isVisible)
    return () => setEscalationVisible(false)
  }, [isVisible])

  // Móvil: en la oficina el aviso ocupa todo el ancho; con un módulo abierto deja libres los
  // botones de su encabezado (módulos a la izquierda, cerrar a la derecha). PC: arriba a la derecha.
  return (
    <MotionConfig reducedMotion="user">
      <div className={`pointer-events-none fixed ${activeModule === null ? "left-3 right-3" : "left-[4.25rem] right-[4.25rem]"} top-3 z-[80] mt-[env(safe-area-inset-top,0px)] flex flex-col items-center md:inset-x-3 md:top-[max(0.75rem,env(safe-area-inset-top))] md:mt-0 md:items-end md:pr-4`}>
        {/* mode="wait": el aviso anterior sale por completo antes de que entre el nuevo, sin dos
            movimientos compitiendo en un espacio tan pequeño. */}
        <AnimatePresence initial={false} mode="wait">
          {alert ? (
            <AlertCard
              key={alert.escalation.id}
              alert={alert.escalation}
              shownAt={alert.shownAt}
              steven={steven}
              onOpen={() => {
                dismiss(alert.escalation.id)
                openModule("escalations")
              }}
              onClose={() => dismiss(alert.escalation.id)}
            />
          ) : null}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}

function AlertCard({
  alert,
  shownAt,
  steven,
  onOpen,
  onClose,
}: {
  alert: Escalation
  shownAt: number
  steven: Employee
  onOpen: () => void
  onClose: () => void
}) {
  // El tiempo se calcula contra el instante en que apareció, no contra el montaje: un refresco
  // o un re-render no lo reinicia.
  useEffect(() => {
    const t = window.setTimeout(onClose, remainingMs(shownAt, Date.now()))
    return () => window.clearTimeout(t)
  }, [onClose, shownAt])

  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: tween.base }}
      exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.16, ease: EXIT_EASE } }}
      className="pointer-events-auto flex w-full items-center gap-2 rounded-2xl border border-warning/40 bg-card py-1.5 pl-2.5 pr-1 text-foreground shadow-float md:max-w-sm md:items-start md:gap-3 md:p-3.5"
    >
      {/* Miniatura: más pequeña en móvil y oculta en pantallas muy angostas para dejar sitio al texto. */}
      <span className="hidden shrink-0 min-[400px]:block md:hidden">
        <Thumb employee={{ ...steven, status: "attention" }} size={34} badge />
      </span>
      <span className="hidden shrink-0 md:block">
        <Thumb employee={{ ...steven, status: "attention" }} size={40} badge />
      </span>
      <div className="min-w-0 flex-1">
        {/* El texto es el botón para abrir el escalamiento (única parada de teclado); en PC «Ver escalamiento» es solo el atajo visible. */}
        <button
          onClick={onOpen}
          className="block min-h-11 w-full rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-0 md:py-0"
        >
          <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-4 md:text-sm">
            <UserRoundCheck aria-hidden className="h-3.5 w-3.5 shrink-0 text-warning-ink md:h-4 md:w-4" />
            <span className="truncate">Nuevo escalamiento</span>
          </span>
          <span className="mt-0.5 block truncate text-xs leading-4 text-muted-foreground">
            {alert.patientName} · {alert.branchName}
          </span>
          <span className="block truncate text-xs leading-4 md:mt-1 md:line-clamp-2 md:whitespace-normal">{alert.reason}</span>
        </button>
        <button
          onClick={onOpen}
          tabIndex={-1}
          aria-hidden
          className="press mt-2 hidden rounded-lg bg-secondary px-3 py-2 text-xs font-semibold text-brand-ink hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:inline-flex"
        >
          Ver escalamiento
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
