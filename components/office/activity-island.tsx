"use client"

import { useEffect, useState } from "react"
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react"
import { useAlertVisible } from "@/lib/alert-priority"
import { useLiveEmployees } from "@/lib/escalation-alerts"
import { Thumb } from "@/components/shell/employee-avatar"

// Frase e ícono de cada empleado mientras no hay avisos que presentar.
const IDLE: Record<string, { text: string; paths: string[] }> = {
  valentina: { text: "Valentina, pendiente de WhatsApp", paths: ["M4 7h20v12H13l-6 5v-5H4z", "M9 13h10"] },
  carlos: { text: "Carlos, al tanto de las métricas", paths: ["M4 4v20h20", "M8 19l5-6 4 3 7-9"] },
  elena: { text: "Elena, lista para agendar", paths: ["M5 7h18v17H5zM5 12h18M10 4v5M18 4v5", "M10 18l3 3 6-6"] },
  steven: { text: "Steven, atento a casos urgentes", paths: ["M10 8a4 4 0 1 0 .1 0M3 23c0-9 14-9 14 0", "M17 11h8M21 7l4 4-4 4"] },
}
const ROTATE_MS = 2800
const swap = { duration: 0.25, ease: "easeOut" } as const

/**
 * Isla de actividad en su estado sin tareas: los empleados se turnan.
 * PC (docked): abajo, en el lugar de la barra del equipo. Móvil: parte superior. Cede el lugar a los avisos.
 */
export function ActivityIsland({ hidden, docked = false }: { hidden: boolean; docked?: boolean }) {
  const employees = useLiveEmployees()
  const alertVisible = useAlertVisible()
  const reduced = useReducedMotion()
  const [turn, setTurn] = useState(0)
  const off = hidden || alertVisible

  useEffect(() => {
    if (off || reduced) return
    const t = window.setInterval(() => setTurn((n) => n + 1), ROTATE_MS)
    return () => window.clearInterval(t)
  }, [off, reduced])

  if (employees.length === 0) return null
  const employee = employees[turn % employees.length]
  const info = IDLE[employee.id] ?? IDLE.valentina

  return (
    <MotionConfig reducedMotion="user">
      <div
        role="status"
        aria-label="Tu equipo está atento"
        aria-live="off"
        className={`pointer-events-none ${docked ? "w-[288px]" : "fixed left-3 right-3 top-3 z-20 mt-[env(safe-area-inset-top,0px)] md:hidden"} flex min-h-[84px] items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-foreground shadow-float transition-[opacity,visibility] duration-200 ${off ? "invisible opacity-0" : ""}`}
      >
        <span aria-hidden className="relative h-[42px] w-[42px] shrink-0 overflow-hidden rounded-full">
          <AnimatePresence initial={false}>
            <motion.span key={employee.id} className="absolute inset-0" initial={{ y: "100%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-100%", opacity: 0 }} transition={swap}>
              <Thumb employee={employee} size={42} />
            </motion.span>
          </AnimatePresence>
        </span>
        <div aria-hidden className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-5 text-foreground dark:text-white">Tu equipo está atento</p>
          <motion.p key={employee.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={swap} className="mt-0.5 text-xs leading-4 text-muted-foreground">
            {info.text}
          </motion.p>
        </div>
        <svg key={employee.id} aria-hidden viewBox="0 0 28 28" className="island-draw h-7 w-7 shrink-0 text-brand-ink dark:text-[#f06020]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {info.paths.map((d) => (
            <path key={d} d={d} pathLength={1} />
          ))}
        </svg>
      </div>
    </MotionConfig>
  )
}
