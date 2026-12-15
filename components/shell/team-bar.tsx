"use client"

import { Moon, Sun, UserRoundCheck } from "lucide-react"
import type { ReactNode } from "react"
import { useApp } from "@/lib/store"
import { useTheme } from "@/lib/theme"
import { useLiveEmployees, useWaitingEscalations } from "@/lib/escalation-alerts"
import { STATUS_LABEL, StatusDot, Thumb } from "./employee-avatar"
import { RenewMark } from "./renew-mark"

/**
 * Floating capsule with the four employees, centered in the free part of the
 * office. It makes the team reachable by keyboard and touch (the 3D avatars
 * carry no labels). Hover or focus shows name, role and presence.
 */
export function TeamBar({
  insetLeft,
  insetRight,
  hidden,
  leading,
  children,
}: {
  insetLeft: number
  insetRight: number
  hidden: boolean
  /** Desktop-only item(s) at the start of the capsule, followed by a divider. */
  leading?: ReactNode
  children?: ReactNode
}) {
  const { activeEmployee, openEmployee } = useApp()
  const employees = useLiveEmployees()
  // Escalamientos que aún esperan a una persona; el más reciente se muestra en el tooltip de Steven.
  const waiting = useWaitingEscalations()
  const latestWaiting = waiting.length > 0 ? waiting.reduce((a, b) => (b.minutesAgo < a.minutesAgo ? b : a)) : null
  const { resolved, setPreference } = useTheme()
  const nextTheme = resolved === "dark" ? "light" : "dark"
  const ThemeIcon = nextTheme === "dark" ? Moon : Sun
  const themeLabel = nextTheme === "dark" ? "Cambiar a tema oscuro" : "Cambiar a tema claro"

  return (
    <div
      inert={hidden}
      style={{ paddingLeft: insetLeft + 12, paddingRight: insetRight + 12 }}
      className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center pb-[max(1rem,env(safe-area-inset-bottom))] transition-[padding,opacity] duration-300 ease-[var(--ease-out)] motion-reduce:transition-none md:pb-4 ${
        hidden ? "opacity-0" : ""
      }`}
    >
      <div className="relative flex flex-col items-center gap-2">
        {children}
        <ul
          aria-label="Equipo de la oficina"
          className="pointer-events-auto glass flex items-center gap-1 rounded-full border border-border/60 p-1.5 shadow-float max-md:gap-1.5"
        >
          {leading ? (
            <>
              {leading}
              <li aria-hidden className="mx-1 hidden h-7 w-px self-center bg-border md:block" />
            </>
          ) : null}
          {employees.map((e) => {
            const active = activeEmployee === e.id
            // Solo Steven, y solo mientras alguien espera a una persona. Al retomarse el escalamiento
            // (deja de estar "waiting-person") el tooltip vuelve solo a su contenido de origen.
            const notice = e.id === "steven" ? latestWaiting : null
            return (
              <li key={e.id} className="group relative">
                <button
                  onClick={(ev) => {
                    const r = ev.currentTarget.getBoundingClientRect()
                    openEmployee(e.id, { x: r.left + r.width / 2, y: r.top + r.height / 2 })
                  }}
                  aria-pressed={active}
                  aria-label={`${e.name}, ${e.role}. ${STATUS_LABEL[e.status]}.${
                    notice
                      ? ` ${waiting.length > 1 ? `${waiting.length} escalamientos esperan a una persona` : "Nuevo escalamiento"}: ${notice.patientName}, ${notice.branchName}. ${notice.reason}.`
                      : ""
                  } Ver ficha`}
                  className={`press flex h-11 w-11 items-center justify-center rounded-full hover:scale-105 md:h-12 md:w-12 ${
                    active ? "ring-2 ring-brand ring-offset-2 ring-offset-card" : ""
                  }`}
                >
                  <Thumb employee={e} size={44} badge presence />
                </button>
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-full left-1/2 mb-3 hidden -translate-x-1/2 whitespace-nowrap rounded-xl border border-border bg-popover px-3 py-2 text-left opacity-0 shadow-float transition-opacity duration-250 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 md:block"
                >
                  <span className="block text-sm font-semibold leading-tight">{e.name}</span>
                  <span className="block text-xs leading-snug text-muted-foreground">{e.role}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <StatusDot status={e.status} presence />
                    {STATUS_LABEL[e.status]}
                  </span>
                  {notice ? (
                    <span className="mt-2 block w-60 whitespace-normal border-t border-border pt-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold">
                        <UserRoundCheck aria-hidden className="h-3.5 w-3.5 text-warning-ink" />
                        {waiting.length > 1 ? `${waiting.length} escalamientos esperan a una persona` : "Nuevo escalamiento"}
                      </span>
                      <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                        {notice.patientName} · {notice.branchName}
                      </span>
                      <span className="mt-1 line-clamp-2 block text-xs leading-4">{notice.reason}</span>
                    </span>
                  ) : null}
                </span>
              </li>
            )
          })}
          <li aria-hidden className="mx-1 h-7 w-px self-center bg-border" />
          <li className="group relative">
            <button
              onClick={() => setPreference(nextTheme)}
              aria-label={themeLabel}
              className="press flex h-11 w-11 items-center justify-center rounded-full hover:scale-105 md:h-12 md:w-12"
            >
              {/* Móvil: isotipo de Renew */}
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-foreground transition-colors duration-300 group-hover:bg-accent group-hover:text-accent-foreground dark:border-transparent dark:bg-[#F06020] dark:group-hover:bg-[#F37538] md:hidden">
                <span
                  key={nextTheme}
                  className="flex animate-in fade-in zoom-in-50 spin-in-90 duration-300 motion-reduce:animate-none"
                >
                  <RenewMark className="h-6 w-auto" outlineOnHover />
                </span>
              </span>
              {/* PC: sol / luna */}
              <span className="hidden h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-foreground transition-colors duration-300 group-hover:bg-accent group-hover:text-accent-foreground md:flex">
                <ThemeIcon
                  key={nextTheme}
                  className="h-5 w-5 animate-in fade-in zoom-in-50 spin-in-90 duration-300 motion-reduce:animate-none"
                />
              </span>
            </button>
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-full right-0 mb-3 hidden whitespace-nowrap rounded-xl border border-border bg-popover px-3 py-2 text-sm font-semibold leading-tight opacity-0 shadow-float transition-opacity duration-250 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 md:block"
            >
              {themeLabel}
            </span>
          </li>
        </ul>
        {/* La escena 3D es siempre clara (#f2efe9) en ambos temas: el texto fija los tokens claros de
            .office-surface en vez de heredar los del tema, que en oscuro dan gris claro sobre beige. */}
        <p className="pointer-events-none max-w-full text-pretty text-center text-xs leading-snug text-muted-foreground md:text-[#3a3731] [--foreground:#1f1e1c] [--muted-foreground:#5f5b53]">
          {/* PC */}
          <span className="hidden md:inline">
            Operando bajo el proceso oficial de{" "}
            <MetaDocLink href={META_DOC_URL}>WhatsApp&nbsp;Business</MetaDocLink>
          </span>
          {/* Móvil */}
          <span className="md:hidden">
            Operando bajo <MetaDocLink href={META_DOC_URL}>políticas oficiales de Meta</MetaDocLink>
          </span>
        </p>
      </div>
    </div>
  )
}

// Ambos enlaces (PC y móvil) llevan a la misma página: «Acerca de la plataforma de WhatsApp
// Business» (documentación para desarrolladores de Meta), donde se explica cómo los sistemas
// envían y reciben mensajes mediante la API. Se abre en pestaña nueva.
const META_DOC_URL = "https://developers.facebook.com/documentation/business-messaging/whatsapp/about-the-platform"

function MetaDocLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="pointer-events-auto touch-manipulation rounded-sm underline decoration-muted-foreground/60 underline-offset-2 transition-colors duration-200 hover:text-foreground hover:decoration-foreground focus-visible:text-foreground focus-visible:decoration-foreground md:hover:text-[#0f0e0d] md:hover:decoration-[#0f0e0d] md:focus-visible:text-[#0f0e0d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#203070] motion-reduce:transition-none"
    >
      {children}
      <span className="sr-only"> (se abre en una pestaña nueva)</span>
    </a>
  )
}
