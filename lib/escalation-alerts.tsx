"use client"

import { AnimatePresence, motion } from "motion/react"
import { UserRoundCheck, X } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSWRConfig } from "swr"
import { Thumb } from "@/components/shell/employee-avatar"
import { EMPLOYEES } from "./employees"
import { SWR_KEYS, useEscalations } from "./hooks"
import { tween } from "./motion"
import { useRecordManagement } from "./record-management"
import { supabase } from "./supabase"
import { useApp } from "./store"
import type { Employee, Escalation } from "./types"

/** El aviso se quita solo a los 15 s de haber aparecido (o antes, con la X). */
const VISIBLE_MS = 15_000
const MAX_STACK = 2

/**
 * El aviso sobrevive a un refresco de la página: se guarda cuándo apareció cada uno y cuáles se
 * cerraron con la X; al recargar se vuelve a mostrar solo el tiempo que le quedaba.
 */
const STORAGE_KEY = "renew:escalation-alerts:v1"
const STORAGE_KEEP_MS = 60 * 60 * 1000

interface StoredAlerts {
  shown: Record<string, number>
  dismissed: string[]
}

interface ActiveAlert {
  escalation: Escalation
  shownAt: number
}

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
    const now = Date.now()
    const shown = Object.fromEntries(Object.entries(store.shown).filter(([, at]) => now - at < STORAGE_KEEP_MS))
    const dismissed = store.dismissed.filter((id) => id in shown)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ shown, dismissed }))
  } catch {
    // Sin almacenamiento disponible: el aviso funciona igual, solo que no sobrevive a un refresco.
  }
}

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
  const { session, openModule } = useApp()
  const { mutate } = useSWRConfig()
  const { data } = useEscalations()
  const [alerts, setAlerts] = useState<ActiveAlert[]>([])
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

  // La primera carga fija la línea base: solo vuelven a mostrarse los avisos guardados que aún
  // están dentro de sus 15 s y no se cerraron. Después, cada fila en espera que no estaba levanta un aviso.
  useEffect(() => {
    if (!data) return
    const now = Date.now()
    if (seen.current === null) {
      seen.current = new Set(data.map((e) => e.id))
      const store = readStore()
      const restored = data
        .filter(
          (e) =>
            e.status === "waiting-person" &&
            store.shown[e.id] !== undefined &&
            now - store.shown[e.id] < VISIBLE_MS &&
            !store.dismissed.includes(e.id),
        )
        .map((e) => ({ escalation: e, shownAt: store.shown[e.id] }))
        .sort((a, b) => b.shownAt - a.shownAt)
        .slice(0, MAX_STACK)
      if (restored.length > 0) setAlerts(restored)
      return
    }
    const fresh = data.filter((e) => e.status === "waiting-person" && !seen.current!.has(e.id))
    data.forEach((e) => seen.current!.add(e.id))
    if (fresh.length > 0) {
      const store = readStore()
      fresh.forEach((e) => {
        store.shown[e.id] = now
      })
      writeStore(store)
      setAlerts((prev) => [...fresh.map((e) => ({ escalation: e, shownAt: now })), ...prev].slice(0, MAX_STACK))
      void mutate(SWR_KEYS.metrics)
    }
  }, [data, mutate])

  const dismiss = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.escalation.id !== id))
    const store = readStore()
    if (!store.dismissed.includes(id)) {
      store.dismissed.push(id)
      writeStore(store)
    }
  }, [])

  // Móvil: el aviso ocupa el hueco entre el botón de menú (izquierda) y el «?» de FAQs (derecha).
  // PC: pila arriba a la derecha.
  return (
    <div className="pointer-events-none fixed left-[4.25rem] right-[4.25rem] top-3 z-[80] mt-[env(safe-area-inset-top,0px)] flex flex-col items-center gap-2 md:inset-x-3 md:top-[max(0.75rem,env(safe-area-inset-top))] md:mt-0 md:items-end md:pr-4">
      <AnimatePresence initial={false}>
        {alerts.map((a) => (
          <AlertCard
            key={a.escalation.id}
            alert={a.escalation}
            shownAt={a.shownAt}
            steven={steven}
            onOpen={() => {
              dismiss(a.escalation.id)
              openModule("escalations")
            }}
            onClose={() => dismiss(a.escalation.id)}
          />
        ))}
      </AnimatePresence>
    </div>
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
    const t = window.setTimeout(onClose, Math.max(0, shownAt + VISIBLE_MS - Date.now()))
    return () => window.clearTimeout(t)
  }, [onClose, shownAt])

  return (
    <motion.div
      layout
      role="alert"
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: tween.base }}
      exit={{ opacity: 0, y: -8, transition: tween.quick }}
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
