"use client"

import { useEffect, useRef, useState } from "react"
import { Trash2 } from "lucide-react"
import { supabase } from "@/lib/supabase"

/**
 * Clears this application's browser-side session and preferences.
 * Server-side Renew records and configuration are intentionally untouched.
 */
export function CookieDataControls() {
  const [confirming, setConfirming] = useState(false)
  const [clearing, setClearing] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (confirming && !dialog.open) dialog.showModal()
    if (!confirming && dialog.open) dialog.close()
  }, [confirming])

  async function clearCookiesAndLocalData() {
    if (clearing) return
    setClearing(true)

    try {
      await supabase.auth.signOut()
    } catch {
      // Continue clearing browser-side data if the remote sign-out is unavailable.
    } finally {
      const prefixes = ["renew-", "sb-"]

      try {
        for (const storage of [localStorage, sessionStorage]) {
          const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
          for (const key of keys) {
            if (key && prefixes.some((prefix) => key.startsWith(prefix))) storage.removeItem(key)
          }
        }
      } catch {
        // Browser storage may be unavailable in restricted contexts.
      }

      try {
        const cookieNames = document.cookie
          .split(";")
          .map((cookie) => cookie.trim().split("=")[0])
          .filter((name) => prefixes.some((prefix) => name.startsWith(prefix)))

        for (const name of cookieNames) {
          document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`
          document.cookie = `${name}=; Max-Age=0; path=/; domain=${location.hostname}; SameSite=Lax`
        }
      } catch {
        // Cookies may be unavailable in restricted contexts.
      }

      window.location.replace("/")
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-border/60 bg-secondary/40 p-4">
      <div className="flex items-start gap-3">
        <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Eliminar cookies y datos locales</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Cierra la sesión y elimina las cookies propias de la aplicación y sus preferencias guardadas en este navegador.
            No borra información de Renew, registros de actividad ni datos del servidor.
          </p>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-transparent bg-signout px-3 py-2 text-sm font-semibold text-white press hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Eliminar cookies y datos locales
          </button>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="cookie-clear-title"
        aria-describedby="cookie-clear-description"
        onCancel={() => setConfirming(false)}
        onClose={() => setConfirming(false)}
        className="confirm-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-float backdrop:bg-foreground/30"
      >
        <div className="p-5">
          <h3 id="cookie-clear-title" className="text-base font-semibold">
            Eliminar cookies y datos locales
          </h3>
          <p id="cookie-clear-description" className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Se cerrará la sesión administrativa y volverá a la pantalla de inicio. Se eliminarán las cookies propias
            de la aplicación y sus datos locales de este navegador. La información de Renew y los registros del
            servidor no se modificarán.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              disabled={clearing}
              onClick={() => setConfirming(false)}
              className="rounded-xl border border-border px-3 py-2 text-sm font-medium press hover:bg-secondary disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={clearing}
              onClick={() => void clearCookiesAndLocalData()}
              className="rounded-xl bg-signout px-3 py-2 text-sm font-semibold text-white press hover:opacity-90 disabled:opacity-60"
            >
              {clearing ? "Eliminando…" : "Eliminar y cerrar sesión"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  )
}
