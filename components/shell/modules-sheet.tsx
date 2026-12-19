"use client"

import { useEffect, useRef } from "react"
import { Menu } from "lucide-react"
import { useApp } from "@/lib/store"
import { useShellUi } from "@/lib/shell-ui"
import { useNavBadges } from "@/lib/nav-badges"
import { NAV_ITEMS, SETTINGS_ITEM, type NavItem } from "@/lib/nav"

export const MODULES_SHEET_ID = "modules-sheet"

// Same release physics as the employee sheet: the finger's velocity is
// projected forward (exponential decay) to decide where the sheet would rest.
const DECELERATION = 0.998
const DISMISS_RATIO = 0.3

/** Soft boundary: the further past the edge, the less the sheet follows. */
function rubberband(overshoot: number, dimension = 40, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * overshoot)
}

/**
 * Phones only. Navigation between modules as a bottom sheet that rises from the
 * team bar and dims the office behind it. Choosing a module closes the sheet and
 * opens the module full screen, exactly as the old drawer did. Tablet and
 * desktop keep the sidebar rail (`AppSidebar`); both share `navOpen`.
 */
export function ModulesSheet() {
  const { activeModule, openModule } = useApp()
  const { navOpen, setNavOpen } = useShellUi()
  const badges = useNavBadges()

  const sheetRef = useRef<HTMLElement>(null)
  const scrimRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  // Focus goes into the sheet when it opens (landing on the current module) and
  // back to whatever opened it when it closes. The sheet does not exist on
  // tablet/desktop (display: none), so nothing is touched there.
  useEffect(() => {
    const sheet = sheetRef.current
    if (!navOpen || !sheet || sheet.getClientRects().length === 0) return
    returnFocusRef.current = document.activeElement as HTMLElement | null
    const target = sheet.querySelector<HTMLElement>("[aria-current='page']") ?? sheet.querySelector<HTMLElement>("button")
    target?.focus({ preventScroll: true })
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setNavOpen(false)
    }
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("keydown", onKey)
      returnFocusRef.current?.focus?.({ preventScroll: true })
    }
  }, [navOpen, setNavOpen])

  function close() {
    setNavOpen(false)
  }

  function go(item: NavItem) {
    openModule(item.id)
    setNavOpen(false)
  }

  // Drag-to-dismiss from the handle. Styles are written directly so the sheet
  // (and the scrim behind it) follow the finger 1:1 without re-rendering.
  const drag = useRef<{ startY: number; y: number; t: number; v: number; height: number } | null>(null)

  function onDragStart(e: React.PointerEvent<HTMLDivElement>) {
    const sheet = sheetRef.current
    if (!sheet) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startY: e.clientY, y: 0, t: performance.now(), v: 0, height: sheet.offsetHeight }
    sheet.style.transition = "none"
    if (scrimRef.current) scrimRef.current.style.transition = "none"
  }

  function onDragMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current
    const sheet = sheetRef.current
    if (!d || !sheet) return
    const dy = e.clientY - d.startY
    const now = performance.now()
    d.v = (dy - d.y) / Math.max(now - d.t, 1)
    d.y = dy
    d.t = now
    sheet.style.transform = `translateY(${dy > 0 ? dy : -rubberband(-dy)}px)`
    if (scrimRef.current) scrimRef.current.style.opacity = String(Math.max(0, 1 - Math.max(dy, 0) / d.height))
  }

  function onDragEnd() {
    const d = drag.current
    drag.current = null
    const sheet = sheetRef.current
    if (!d || !sheet) return
    // Hand control back to the stylesheet: the sheet and the scrim animate from
    // where the finger left them to their open or closed state.
    sheet.style.transition = ""
    sheet.style.transform = ""
    if (scrimRef.current) {
      scrimRef.current.style.transition = ""
      scrimRef.current.style.opacity = ""
    }
    const velocity = performance.now() - d.t > 80 ? 0 : d.v // px per ms
    const projected = d.y + velocity * (DECELERATION / (1 - DECELERATION))
    if (projected > d.height * DISMISS_RATIO) close()
  }

  function renderItem(item: NavItem) {
    const active = item.id === "office" ? activeModule === null : activeModule === item.id
    const Icon = item.icon
    const badge = item.id === "escalations" ? badges.escalations : item.id === "notifications" ? badges.notifications : 0
    const badgeTone = item.id === "notifications" ? "bg-brand text-brand-foreground" : "bg-warning text-warning-foreground"
    const badgeText = item.id === "notifications" ? "sin leer" : "esperando a una persona"
    return (
      <li key={item.id}>
        <button
          onClick={() => go(item)}
          aria-current={active ? "page" : undefined}
          className={`press relative flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left active:bg-secondary ${
            active ? "bg-secondary" : ""
          }`}
        >
          {active && <span aria-hidden className="absolute inset-y-3 left-0 w-[3px] rounded-full bg-brand" />}
          <span className="flex h-6 w-6 shrink-0 items-center justify-center">
            <Icon className={`h-5 w-5 ${active ? "text-brand-ink" : "text-muted-foreground"}`} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-medium text-foreground">{item.label}</span>
            <span className="block truncate text-xs text-muted-foreground">{item.description}</span>
          </span>
          {badge > 0 && (
            <>
              <span
                aria-hidden
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${badgeTone}`}
              >
                {badge > 99 ? "99+" : badge}
              </span>
              <span className="sr-only">
                {badge} {badgeText}
              </span>
            </>
          )}
        </button>
      </li>
    )
  }

  const state = navOpen ? "open" : "closed"

  return (
    <>
      {/* Dims the office (never the sheet) so the modules take the stage. */}
      <div
        ref={scrimRef}
        aria-hidden
        data-state={state}
        onClick={close}
        className="modules-scrim fixed inset-0 z-[45] bg-black/30 md:hidden"
      />

      <section
        ref={sheetRef}
        id={MODULES_SHEET_ID}
        data-state={state}
        inert={!navOpen}
        role="dialog"
        aria-modal="true"
        aria-label="Módulos"
        className="modules-sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-[520px] flex-col rounded-t-3xl border border-b-0 border-border bg-card shadow-float after:absolute after:inset-x-0 after:top-full after:h-10 after:bg-card md:hidden"
      >
        <div
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          className="flex h-8 shrink-0 cursor-grab touch-none items-center justify-center"
        >
          <span aria-hidden className="h-1 w-9 rounded-full bg-border" />
        </div>

        <ul className="scroll-slim mx-3 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden">
          {NAV_ITEMS.map(renderItem)}
        </ul>

        <ul className="mx-3 mt-2 flex shrink-0 flex-col gap-1 border-t border-border pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-2">
          {renderItem(SETTINGS_ITEM)}
        </ul>
      </section>
    </>
  )
}

/**
 * Phones only: the last slot of the team capsule (where the theme button used
 * to be). Opens the modules sheet. The theme lives in Configuración.
 */
export function ModulesButton() {
  const { navOpen, setNavOpen } = useShellUi()
  return (
    <li className="md:hidden">
      <button
        onClick={() => setNavOpen(true)}
        aria-label="Abrir los módulos"
        aria-haspopup="dialog"
        aria-expanded={navOpen}
        aria-controls={MODULES_SHEET_ID}
        className="press flex h-11 w-11 items-center justify-center rounded-full"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
          <Menu className="h-5 w-5" />
        </span>
      </button>
    </li>
  )
}
