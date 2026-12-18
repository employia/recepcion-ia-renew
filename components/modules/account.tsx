"use client"

import { useEffect, useRef, useState } from "react"
import { ChevronRight, LogOut, Mail, Moon, Palette, Sun, type LucideIcon } from "lucide-react"
import { useApp } from "@/lib/store"
import { COOKIE_POLICY_PATH } from "@/lib/legal"
import { useTheme, type ThemePreference } from "@/lib/theme"

const SUPPORT_EMAIL = "employiahq@gmail.com"
const SUPPORT_SUBJECT = "Soporte de Recepción Digital · Renew"

/**
 * On a phone, mailto: opens the Gmail (or mail) app. On a computer it usually
 * does nothing when no mail program is set up, so there we open Gmail's
 * compose window on the web instead.
 */
function openSupportEmail(e: React.MouseEvent<HTMLAnchorElement>) {
  const isPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  if (isPhone) return // let the mailto: link work
  e.preventDefault()
  const url =
    "https://mail.google.com/mail/?view=cm&fs=1" +
    `&to=${encodeURIComponent(SUPPORT_EMAIL)}&su=${encodeURIComponent(SUPPORT_SUBJECT)}`
  window.open(url, "_blank", "noopener,noreferrer") // new tab: the office stays open
}

export function AccountModule() {
  const { signOut } = useApp()
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const signOutDialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = signOutDialogRef.current
    if (!dialog) return
    if (confirmSignOut && !dialog.open) dialog.showModal()
    if (!confirmSignOut && dialog.open) dialog.close()
  }, [confirmSignOut])

  async function confirmAndSignOut() {
    if (signingOut) return
    setSigningOut(true)
    try {
      await signOut()
    } finally {
      setSigningOut(false)
      setConfirmSignOut(false)
    }
  }


  return (
    <div className="space-y-6">
      {/* Organization: title, then one row with the RENEW wordmark (left) and the symbol (right) */}
      <section aria-labelledby="org-title" className="space-y-2.5">
        <h3 id="org-title" className="text-sm font-semibold">
          Organización
        </h3>
        <div className="flex min-h-[72px] items-center justify-between gap-4 border-y border-border/60 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/renew-wordmark.webp"
            alt="Renew"
            className="h-7 w-auto shrink-0 dark:brightness-0 dark:invert"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/renew-symbol.svg" alt="" aria-hidden className="h-11 w-auto shrink-0" />
        </div>
      </section>

      <div className="space-y-2.5">
        <Field label="Producto" value="Recepción Digital" />
        <Field label="Versión" value="Demostración" />
      </div>

      <Appearance />

      {/* Support */}
      <section className="space-y-2.5">
        <h3 className="text-sm font-semibold">
          Soporte
        </h3>
        <div className="rounded-2xl border border-border/60 bg-card p-4">
          <p className="text-sm font-semibold">EMPLOYIA</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Soporte de la recepción digital</p>
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(SUPPORT_SUBJECT)}`}
            onClick={openSupportEmail}
            className="mt-3 inline-flex max-w-full items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm font-medium press hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{SUPPORT_EMAIL}</span>
          </a>
        </div>
      </section>

      {/* Data and cookies */}
      <section className="space-y-2.5">
        <h3 className="text-sm font-semibold">Datos y cookies</h3>
        <div className="overflow-hidden rounded-2xl border border-border/60 bg-card">
          <a
            href={COOKIE_POLICY_PATH}
            className="flex items-center justify-between gap-3 px-4 py-3 text-sm press hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span>Política de cookies</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </a>
        </div>
      </section>

      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setConfirmSignOut(true)}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-transparent bg-signout px-3 py-2.5 text-sm font-semibold text-white press hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <LogOut className="h-4 w-4" />
        Cerrar sesión
      </button>

      <dialog
        ref={signOutDialogRef}
        aria-labelledby="sign-out-title"
        aria-describedby="sign-out-description"
        onCancel={(event) => {
          if (signingOut) event.preventDefault()
          else setConfirmSignOut(false)
        }}
        onClose={() => setConfirmSignOut(false)}
        className="confirm-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-float backdrop:bg-foreground/30"
      >
        <div className="p-5">
          <h3 id="sign-out-title" className="text-base font-semibold">Cerrar sesión</h3>
          <p id="sign-out-description" className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Saldrá de la cuenta administrativa y volverá a la pantalla de inicio de sesión. La información de Renew y las preferencias de este navegador se conservan.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              disabled={signingOut}
              onClick={() => setConfirmSignOut(false)}
              className="rounded-xl border border-border px-3 py-2 text-sm font-medium press hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void confirmAndSignOut()}
              className="rounded-xl bg-signout px-3 py-2 text-sm font-semibold text-white press hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              {signingOut ? "Cerrando sesión…" : "Cerrar sesión"}
            </button>
          </div>
        </div>
      </dialog>

    </div>
  )
}

const THEME_OPTIONS: { id: ThemePreference; label: string; icon: LucideIcon }[] = [
  { id: "light", label: "Claro", icon: Sun },
  { id: "dark", label: "Oscuro", icon: Moon },
  { id: "default", label: "Sistema", icon: Palette },
]

function Appearance() {
  const { preference, setPreference } = useTheme()
  return (
    <section className="space-y-2.5">
      <h3 id="appearance-title" className="text-sm font-semibold">
        Apariencia
      </h3>
      <div
        role="radiogroup"
        aria-labelledby="appearance-title"
        className="grid grid-cols-3 gap-1 rounded-2xl border border-border/60 bg-secondary p-1"
      >
        {THEME_OPTIONS.map(({ id, label, icon: Icon }) => {
          const selected = preference === id
          return (
            <button
              key={id}
              role="radio"
              aria-checked={selected}
              onClick={() => setPreference(id)}
              className={`press flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[13px] font-medium sm:flex-row sm:gap-2 sm:px-2 sm:text-sm ${
                selected
                  ? "bg-card text-foreground shadow-soft"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="min-w-0 text-center [overflow-wrap:anywhere]">{label}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-border/60 bg-card px-3.5 py-2.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm font-medium">{value}</span>
    </div>
  )
}
