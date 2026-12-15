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

const VISIBLE_MS = 10_000
const MAX_STACK = 2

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
  const [alerts, setAlerts] = useState<Escalation[]>([])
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

  // The first load only sets the baseline; later waiting rows that were not there raise an alert.
  useEffect(() => {
    if (!data) return
    if (seen.current === null) {
      seen.current = new Set(data.map((e) => e.id))
      return
    }
    const fresh = data.filter((e) => e.status === "waiting-person" && !seen.current!.has(e.id))
    data.forEach((e) => seen.current!.add(e.id))
    if (fresh.length > 0) {
      setAlerts((prev) => [...fresh, ...prev].slice(0, MAX_STACK))
      void mutate(SWR_KEYS.metrics)
    }
  }, [data, mutate])

  const dismiss = useCallback((id: string) => setAlerts((prev) => prev.filter((a) => a.id !== id)), [])

  return (
    <div className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[80] flex flex-col items-center gap-2 md:items-end md:pr-4">
      <AnimatePresence initial={false}>
        {alerts.map((a) => (
          <AlertCard
            key={a.id}
            alert={a}
            steven={steven}
            onOpen={() => {
              dismiss(a.id)
              openModule("escalations")
            }}
            onClose={() => dismiss(a.id)}
          />
        ))}
      </AnimatePresence>
    </div>
  )
}

function AlertCard({
  alert,
  steven,
  onOpen,
  onClose,
}: {
  alert: Escalation
  steven: Employee
  onOpen: () => void
  onClose: () => void
}) {
  useEffect(() => {
    const t = window.setTimeout(onClose, VISIBLE_MS)
    return () => window.clearTimeout(t)
  }, [onClose])

  return (
    <motion.div
      layout
      role="alert"
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: tween.base }}
      exit={{ opacity: 0, y: -8, transition: tween.quick }}
      className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-warning/40 bg-card p-3.5 text-foreground shadow-float"
    >
      <Thumb employee={{ ...steven, status: "attention" }} size={40} badge />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <UserRoundCheck aria-hidden className="h-4 w-4 text-warning-ink" />
          Nuevo escalamiento
        </p>
        <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
          {alert.patientName} · {alert.branchName}
        </p>
        <p className="mt-1 line-clamp-2 text-xs leading-4">{alert.reason}</p>
        <button
          onClick={onOpen}
          className="press mt-2 rounded-lg bg-secondary px-3 py-2 text-xs font-semibold text-brand-ink hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Ver escalamiento
        </button>
      </div>
      <button
        onClick={onClose}
        aria-label="Cerrar aviso"
        className="press -mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X aria-hidden className="h-4 w-4" />
      </button>
    </motion.div>
  )
}
