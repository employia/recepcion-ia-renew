"use client"

import { useEffect, useRef, useState } from "react"
import { useApp } from "@/lib/store"
import { useShellUi } from "@/lib/shell-ui"
import { useNavBadges } from "@/lib/nav-badges"
import { NAV_ITEMS, SETTINGS_ITEM, type NavItem } from "@/lib/nav"

/**
 * Main navigation for tablet and desktop: a 64px rail that expands to a fixed
 * 320px on demand. Expanding overlays the content, so the office and the
 * dashboards never resize underneath it. Phones use `ModulesSheet` instead
 * (this component is not rendered below 768px).
 */
export function AppSidebar() {
  const { activeModule, openModule } = useApp()
  const { navOpen, setNavOpen } = useShellUi()
  const { escalations: waiting, notifications: unread } = useNavBadges()
  // Hover-to-expand (desktop with a mouse): pointing at the rail or any icon
  // opens it as an overlay, leaving closes it. `navOpen` stays the pinned state.
  const [hoverOpen, setHoverOpen] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hoverLocked = useRef(false)
  const expanded = navOpen || hoverOpen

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
    const badge = item.id === "escalations" ? waiting : item.id === "notifications" ? unread : 0
    const badgeTone = item.id === "notifications" ? "bg-brand text-brand-foreground" : "bg-warning text-warning-foreground"
    const badgeText = item.id === "notifications" ? "sin leer" : "esperando a una persona"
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
              <span aria-hidden className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-card ${item.id === "notifications" ? "bg-brand" : "bg-warning"}`} />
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
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${badgeTone} ${
                  expanded ? "" : "md:hidden"
                }`}
              >
                {badge > 99 ? "99+" : badge}
              </span>
              <span className="sr-only">{badge} {badgeText}</span>
            </>
          )}
        </button>
      </li>
    )
  }

  return (
    <>
      <div
        aria-hidden
        onClick={() => setNavOpen(false)}
        className={`fixed inset-0 z-[45] bg-black/30 transition-opacity duration-300 max-md:hidden ${
          navOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <nav
        aria-label="Navegación principal"
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        className={`pt-safe pb-safe pl-safe fixed left-0 top-0 z-50 flex h-dvh flex-col border-r border-border bg-card transition-[transform,width,visibility] duration-300 ease-[var(--ease-out)] motion-reduce:transition-none max-md:hidden ${
          expanded ? "w-[320px] translate-x-0 shadow-float" : "w-16"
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
            <div className="-ml-0.5 flex min-w-0 items-center">
              {/* El isotipo ya es el botón de arriba: aquí solo va el logotipo. */}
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
        </ul>

        <ul className="mx-2.5 mb-3 mt-2 flex flex-col gap-1 border-t border-border pt-2 md:max-w-lg">
          {renderItem(SETTINGS_ITEM)}
        </ul>
      </nav>
    </>
  )
}
