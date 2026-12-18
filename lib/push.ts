"use client"

import { supabase } from "./supabase"

/**
 * Notificaciones del sistema (Web Push). Funcionan con la app cerrada o en segundo plano, en PC y en
 * móvil. Cada dispositivo se activa por separado, con un toque de la persona (el navegador lo exige).
 * En iPhone/iPad solo funcionan con la app instalada en la pantalla de inicio (iOS 16.4 o más).
 */
export type PushState =
  | "unsupported" // el navegador no sabe de notificaciones push
  | "needs-install" // iPhone/iPad en el navegador: primero hay que instalar la app
  | "denied" // la persona bloqueó las notificaciones en el navegador
  | "off" // disponible, todavía sin activar en este dispositivo
  | "on" // activas en este dispositivo

function isIos(): boolean {
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1)
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

function supported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/")
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function getPushState(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? "needs-install" : "unsupported"
  if (Notification.permission === "denied") return "denied"
  if (Notification.permission === "granted" && (await currentSubscription())) return "on"
  return "off"
}

function keyToBytes(base64Url: string): Uint8Array {
  const padded = base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4)
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function saveSubscription(sub: PushSubscription): Promise<boolean> {
  const json = sub.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false
  const { error } = await supabase.rpc("push_registrar", {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys.p256dh,
    p_auth: json.keys.auth,
    p_user_agent: navigator.userAgent,
  })
  return !error
}

export type EnableResult = { ok: true } | { ok: false; reason: PushState | "error" }

/** Pide el permiso, suscribe este dispositivo y lo registra en la base de datos. */
export async function enablePush(): Promise<EnableResult> {
  const state = await getPushState()
  if (state === "unsupported" || state === "needs-install" || state === "denied") return { ok: false, reason: state }

  const permission = await Notification.requestPermission()
  if (permission !== "granted") return { ok: false, reason: permission === "denied" ? "denied" : "off" }

  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" })
    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      const { data: publicKey, error } = await supabase.rpc("push_public_key")
      if (error || !publicKey) return { ok: false, reason: "error" }
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyToBytes(publicKey as string) as BufferSource,
      })
    }
    return (await saveSubscription(sub)) ? { ok: true } : { ok: false, reason: "error" }
  } catch {
    return { ok: false, reason: "error" }
  }
}

/** Apaga las notificaciones del sistema en este dispositivo. */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription()
  if (!sub) return
  await supabase.rpc("push_desactivar", { p_endpoint: sub.endpoint })
  await sub.unsubscribe().catch(() => false)
}

/**
 * Al iniciar sesión: si este dispositivo ya tiene permiso y suscripción, la vuelve a registrar a
 * nombre de la cuenta actual (cubre cambios de cuenta y suscripciones renovadas por el navegador).
 */
export async function syncPushSubscription(): Promise<void> {
  if (!supported() || Notification.permission !== "granted") return
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" })
    await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (sub) await saveSubscription(sub)
  } catch {
    // Sin conexión o sin permiso: se reintenta en la próxima visita.
  }
}
