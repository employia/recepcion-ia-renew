"use client"

import { AnimatePresence, MotionConfig, motion } from "motion/react"
import { Bell } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { tween } from "@/lib/motion"
import { useUnreadCount } from "@/lib/notifications"
import { useApp } from "@/lib/store"

/**
 * Botón de las notificaciones: abre o cierra el historial. Muestra la campana con el número de avisos
 * sin leer y la sacude una vez cuando llega uno nuevo.
 * - `dock`: solo PC, primer elemento de la cápsula del equipo (su tooltip abre sobre la cápsula).
 * - `floating`: solo móvil, fijo arriba a la derecha, sobre la oficina.
 * Movimiento: transform/opacity, máx. 250 ms; con «Reducir movimiento» no hay sacudida.
 */
export function NotificationsFab({ variant }: { variant: "dock" | "floating" }) {
  const { activeModule, openModule, closeModule } = useApp()
  const unread = useUnreadCount()
  const open = activeModule === "notifications"

  // La campana se sacude cuando el contador sube (llegó un aviso), no al cargar ni al bajar.
  const previous = useRef<number | null>(null)
  const [ring, setRing] = useState(0)
  useEffect(() => {
    if (previous.current !== null && unread > previous.current) setRing((n) => n + 1)
    previous.current = unread
  }, [unread])

  const label = unread > 0 ? `Notificaciones, ${unread} sin leer` : "Notificaciones"
  const shown = unread > 99 ? "99+" : String(unread)
  const toggle = () => (open ? closeModule() : openModule("notifications"))

  const bell = (size: string) => (
    <motion.span
      key={ring}
      aria-hidden
      className="flex origin-top"
      animate={ring > 0 ? { rotate: [0, -14, 12, -8, 0] } : undefined}
      transition={{ duration: 0.25, ease: "easeOut" }}
    >
      <Bell className={size} />
    </motion.span>
  )

  const badge = (
    <AnimatePresence initial={false}>
      {unread > 0 && (
        <motion.span
          key="badge"
          aria-hidden
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1, transition: tween.quick }}
          exit={{ opacity: 0, scale: 0.7, transition: { duration: 0.12 } }}
          className="pointer-events-none absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-semibold leading-none tabular-nums text-brand-foreground ring-2 ring-card"
        >
          {shown}
        </motion.span>
      )}
    </AnimatePresence>
  )

  if (variant === "floating") {
    return (
      <MotionConfig reducedMotion="user">
        <div className="pointer-events-auto fixed right-3 top-3 z-[32] mt-[env(safe-area-inset-top,0px)] md:hidden">
          <button
            onClick={toggle}
            aria-pressed={open}
            aria-label={label}
            className={`press glass relative flex h-12 w-12 touch-manipulation items-center justify-center rounded-full border shadow-soft hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              open ? "border-brand/60 text-brand" : "border-border/60 text-muted-foreground hover:text-foreground"
            }`}
          >
            {bell("h-6 w-6")}
            {badge}
          </button>
        </div>
      </MotionConfig>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <li className="group relative hidden md:block">
        <button
          onClick={toggle}
          aria-pressed={open}
          aria-label={label}
          className="press relative flex h-12 w-12 touch-manipulation items-center justify-center rounded-full hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className={`flex h-11 w-11 items-center justify-center rounded-full border bg-secondary transition-colors duration-300 motion-reduce:transition-none ${
              open ? "border-brand/60 text-brand" : "border-border text-muted-foreground group-hover:bg-accent group-hover:text-accent-foreground"
            }`}
          >
            {bell("h-5 w-5")}
          </span>
          {badge}
        </button>
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-full left-0 mb-3 whitespace-nowrap rounded-xl border border-border bg-popover px-3 py-2 text-sm font-semibold leading-tight opacity-0 shadow-float transition-opacity duration-250 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 motion-reduce:transition-none"
        >
          {unread > 0 ? `Notificaciones · ${unread} sin leer` : "Notificaciones"}
        </span>
      </li>
    </MotionConfig>
  )
}
