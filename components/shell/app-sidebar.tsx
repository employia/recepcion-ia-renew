"use client"

import { useEffect, useRef, useState } from "react"
import { CircleHelp, Menu } from "lucide-react"
import { useApp } from "@/lib/store"
import { useShellUi } from "@/lib/shell-ui"
import { useEscalations } from "@/lib/hooks"
import { NAV_ITEMS, SETTINGS_ITEM, type NavItem } from "@/lib/nav"
import { useRecordManagement } from "@/lib/record-management"
import { useHelp } from "./help-center"

/**
 * Main navigation. A 64px rail on tablet and desktop that expands to a fixed
 * 320px on demand; a drawer on phones. Expanding overlays the content, so the
 * office and the dashboards never resize underneath it.
 */
export function AppSidebar() {
  const { activeModule, openModule } = useApp()
  const { navOpen, setNavOpen } = useShellUi()
  const { data: escalations } = useEscalations()
  const { records } = useRecordManagement()
  const help = useHelp()
  // Hover-to-expand (desktop with a mouse): pointing at the rail or any icon
  // opens it as an overlay, leaving closes it. `navOpen` stays the pinned state.
  const [hoverOpen, setHoverOpen] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hoverLocked = useRef(false)
  const expanded = navOpen || hoverOpen
  const waiting = escalations?.filter((e) => e.status === "waiting-person" && !records.some((record) => record.key === `escalation:${e.id}`)).length ?? 0

  useEffect(() => {
    if (!expanded) return
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") collapse()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded])

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
  }, [])

  function clearCloseTimer() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  function collapse() {
    clearCloseTimer()
    setNavOpen(false)
    setHoverOpen(false)
    // After a click, stay collapsed until the pointer leaves and comes back.
    hoverLocked.current = true
  }

  function onPointerEnter(e: React.PointerEvent) {
    if (e.pointerType !== "mouse") return
    clearCloseTimer()
    if (!hoverLocked.current) setHoverOpen(true)
  }

  function onPointerLeave(e: React.PointerEvent) {
    if (e.pointerType !== "mouse") return
    hoverLocked.current = false
    clearCloseTimer()
    closeTimer.current = setTimeout(() => setHoverOpen(false), 150)
  }

  function go(item: NavItem) {
    openModule(item.id)
    collapse()
  }

  function renderItem(item: NavItem) {
    const active = item.id === "office" ? activeModule === null : activeModule === item.id
    const Icon = item.icon
    const badge = item.id === "escalations" ? waiting : 0
    return (
      <li key={item.id}>
        <button
          onClick={() => go(item)}
          aria-current={active ? "page" : undefined}
          title={expanded ? undefined : item.label}
          className={`press relative flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-secondary/80 ${
            active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {active && <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-brand" />}
          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center">
            <Icon className={`h-5 w-5 ${active ? "text-brand-ink" : ""}`} />
            {badge > 0 && !expanded && (
              <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-warning ring-2 ring-card" />
            )}
          </span>
          <span className={`min-w-0 flex-1 ${expanded ? "" : "md:sr-only"}`}>
            <span className="block truncate text-sm font-medium text-foreground">{item.label}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">{item.description}</span>
          </span>
          {badge > 0 && (
            <>
              <span
                aria-hidden
                className={`shrink-0 rounded-full bg-warning px-2 py-0.5 text-xs font-semibold tabular-nums text-warning-foreground ${
                  expanded ? "" : "md:hidden"
                }`}
              >
                {badge}
              </span>
              <span className="sr-only">{badge} esperando a una persona</span>
            </>
          )}
        </button>
      </li>
    )
  }

  // «Preguntas frecuentes» abre su panel (no es un módulo): se marca activo mientras está abierto.
  function renderHelp() {
    const open = help.open
    return (
      <li key="faq">
        <button
          ref={help.registerFab}
          onClick={() => {
            help.toggle()
            collapse()
          }}
          aria-expanded={open}
          aria-controls={help.panelId}
          title={expanded ? undefined : "Preguntas frecuentes"}
          className={`press relative flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-secondary/80 ${
            open ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {open && <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-brand" />}
          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center">
            <CircleHelp aria-hidden className={`h-5 w-5 ${open ? "text-brand-ink" : ""}`} />
          </span>
          <span className={`min-w-0 flex-1 ${expanded ? "" : "md:sr-only"}`}>
            <span className="block truncate text-sm font-medium text-foreground">Preguntas frecuentes</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">Respuestas rápidas sobre la recepción</span>
          </span>
        </button>
      </li>
    )
  }

  return (
    <>
      <div
        aria-hidden
        onClick={() => setNavOpen(false)}
        className={`fixed inset-0 z-[45] bg-black/30 transition-opacity duration-300 ${
          navOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <nav
        aria-label="Navegación principal"
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        className={`pt-safe pb-safe pl-safe fixed left-0 top-0 z-50 flex h-dvh flex-col border-r border-border bg-card transition-[transform,width,visibility] duration-300 ease-[var(--ease-out)] motion-reduce:transition-none ${
          expanded
            ? "w-[min(86vw,320px)] translate-x-0 shadow-float md:w-[320px]"
            : "w-[min(86vw,320px)] max-md:invisible max-md:-translate-x-full md:w-16"
        }`}
      >
        <div className="flex h-16 shrink-0 items-center gap-1 px-2.5 md:gap-0">
          <div className="group relative shrink-0">
            <button
              // Fijada → ocultar. Abierta solo por hover (o cerrada) → fijarla.
              onClick={() => (navOpen ? collapse() : setNavOpen(true))}
              aria-expanded={navOpen}
              aria-label={navOpen ? "Ocultar barra lateral" : "Mostrar barra lateral"}
              className="press flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <span className="md:hidden">
                <Menu className="h-5 w-5" />
              </span>
              {/* PC: el isotipo de Renew es el botón. Claro = isotipo normal; oscuro = parte superior blanca + inferior naranja. */}
              <span className="hidden md:flex">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/renew-symbol.svg" alt="" aria-hidden draggable={false} width={18} height={36} className="aspect-[99/193] h-9 w-auto shrink-0 dark:hidden" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/renew-symbol-dark.svg" alt="" aria-hidden draggable={false} width={18} height={36} className="hidden aspect-[99/193] h-9 w-auto shrink-0 dark:block" />
              </span>
            </button>
            {/* Tooltip (solo PC): bajo el isotipo para no moverse con el ancho del menú. */}
            <span
              aria-hidden
              className="pointer-events-none absolute left-0 top-full z-10 mt-1 hidden whitespace-nowrap rounded-xl border border-border bg-popover px-3 py-2 text-sm font-semibold leading-tight opacity-0 shadow-float transition-opacity duration-250 motion-reduce:transition-none group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 md:block"
            >
              {navOpen ? "Ocultar barra lateral" : "Mostrar barra lateral"}
            </span>
          </div>
          {expanded && (
            <div className="flex min-w-0 items-center gap-3 pl-2 md:-ml-0.5 md:gap-0 md:pl-0">
              {/* Móvil: isotipo + logotipo. En PC el isotipo ya es el botón de arriba. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/renew-symbol.svg" alt="" aria-hidden className="h-9 w-auto shrink-0 md:hidden" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/renew-logotipo.webp"
                alt="Renew"
                className="h-[22px] w-auto shrink-0 dark:brightness-0 dark:invert"
              />
            </div>
          )}
        </div>

        <ul className="scroll-slim mx-2.5 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden md:max-w-lg">
          {NAV_ITEMS.map(renderItem)}
          {renderHelp()}
        </ul>

        <ul className="mx-2.5 mb-3 mt-2 flex flex-col gap-1 border-t border-border pt-2 md:max-w-lg">
          {renderItem(SETTINGS_ITEM)}
        </ul>
      </nav>
    </>
  )
}

/** Floating menu button for phones, shown over the office. */
export function MobileMenuButton() {
  const { setNavOpen } = useShellUi()
  return (
    <button
      onClick={() => setNavOpen(true)}
      aria-label="Abrir el menú"
      className="press glass pt-safe-offset fixed left-3 top-3 z-20 flex h-12 w-12 items-center justify-center rounded-full border border-border/60 shadow-soft md:hidden"
      style={{ marginTop: "env(safe-area-inset-top, 0px)" }}
    >
      <Menu className="h-6 w-6" />
    </button>
  )
}
