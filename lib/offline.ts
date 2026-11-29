"use client"

import { useSyncExternalStore } from "react"

// Offline support helpers. Nothing here changes behaviour while there is a
// connection: every path below only activates when the network is unreachable.

// --- Connection status -----------------------------------------------------

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange)
  window.addEventListener("offline", onChange)
  return () => {
    window.removeEventListener("online", onChange)
    window.removeEventListener("offline", onChange)
  }
}

/** True while the browser reports no connection. Server render assumes online. */
export function useOffline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => !navigator.onLine,
    () => false,
  )
}

/** A failed request that looks like "no connection" rather than a server answer. */
export function isNetworkError(error: { message?: string } | null | undefined): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true
  const msg = (error?.message ?? "").toLowerCase()
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed/.test(msg)
}

// --- Last signed-in person, kept on this device -----------------------------
// Supabase refreshes its access token every hour and cannot do it offline, so
// an expired token would send the person to the login screen. This mirror lets
// the app open in read-only mode with the same person while there is no
// connection. It holds no secrets (no tokens): just who was signed in. Real
// authentication is untouched: any request to Supabase still needs a valid
// session, and signing out (or a SIGNED_OUT event) deletes this mirror.

export interface MirroredSession {
  id: string
  email: string
  name: string
}

const SESSION_KEY = "renew-offline-session:v1"
const LEGAL_KEY = "renew-offline-legal:v1"
const SESSION_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000 // 14 days
const LEGAL_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

function read<T>(key: string): (T & { at: number }) | null {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T & { at: number }) : null
  } catch {
    return null
  }
}

function write(key: string, value: object) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ ...value, at: Date.now() }))
  } catch {
    // Storage may be full or blocked: offline entry just won't be available.
  }
}

export function rememberSession(session: MirroredSession) {
  write(SESSION_KEY, session)
}

export function recallSession(): MirroredSession | null {
  const stored = read<MirroredSession>(SESSION_KEY)
  if (!stored || Date.now() - stored.at > SESSION_MAX_AGE_MS) return null
  if (!stored.id || typeof stored.email !== "string") return null
  return { id: stored.id, email: stored.email, name: stored.name }
}

/** Last time the database confirmed this person accepted the legal documents in force. */
export function rememberLegalAccepted(userId: string) {
  write(LEGAL_KEY, { userId })
}

export function legalAcceptedRecently(userId: string): boolean {
  const stored = read<{ userId: string }>(LEGAL_KEY)
  return Boolean(stored && stored.userId === userId && Date.now() - stored.at <= LEGAL_MAX_AGE_MS)
}

/** New legal documents are pending: the earlier confirmation no longer counts. */
export function forgetLegalAccepted() {
  try {
    window.localStorage.removeItem(LEGAL_KEY)
  } catch {
    // Nothing to clean if storage is unavailable.
  }
}

/** Sign-out or a revoked session: nothing stays behind. */
export function forgetOfflineIdentity() {
  try {
    window.localStorage.removeItem(SESSION_KEY)
    window.localStorage.removeItem(LEGAL_KEY)
  } catch {
    // Nothing to clean if storage is unavailable.
  }
}
