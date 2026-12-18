"use client"

import { useSyncExternalStore } from "react"

/**
 * Sonido de los avisos dentro de la app. Es por dispositivo (se guarda en el navegador).
 * Solo suena con la app a la vista: en segundo plano o cerrada, el sonido lo pone el sistema
 * con la notificación del sistema (ver public/sw.js).
 */
const STORAGE_KEY = "renew:notification-sound:v1"
const FILES = { normal: "/sounds/notification.wav", urgent: "/sounds/escalation.wav" } as const

type Tone = keyof typeof FILES

const listeners = new Set<() => void>()
let players: Record<Tone, HTMLAudioElement> | null = null
let unlocked = false

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off"
  } catch {
    return true
  }
}

export function setSoundEnabled(enabled: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off")
  } catch {
    // Sin almacenamiento: el cambio vale solo hasta recargar.
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener("storage", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(subscribe, readEnabled, () => true)
}

function getPlayers(): Record<Tone, HTMLAudioElement> {
  if (!players) {
    players = {
      normal: new Audio(FILES.normal),
      urgent: new Audio(FILES.urgent),
    }
    players.normal.preload = "auto"
    players.urgent.preload = "auto"
  }
  return players
}

/**
 * Los navegadores solo dejan sonar audio después de un toque o tecla de la persona. Con el primer
 * gesto se «desbloquea» en silencio, para que el primer aviso ya pueda sonar.
 */
export function installSoundUnlock(): () => void {
  if (unlocked) return () => {}
  const unlock = () => {
    if (unlocked) return
    unlocked = true
    for (const audio of Object.values(getPlayers())) {
      audio.muted = true
      void audio
        .play()
        .then(() => {
          audio.pause()
          audio.currentTime = 0
          audio.muted = false
        })
        .catch(() => {
          audio.muted = false
        })
    }
    window.removeEventListener("pointerdown", unlock)
    window.removeEventListener("keydown", unlock)
  }
  window.addEventListener("pointerdown", unlock)
  window.addEventListener("keydown", unlock)
  return () => {
    window.removeEventListener("pointerdown", unlock)
    window.removeEventListener("keydown", unlock)
  }
}

/** Suena el aviso si el sonido está activo y la app está a la vista. */
export function playNotificationSound(urgent = false) {
  if (!readEnabled() || document.visibilityState !== "visible") return
  const audio = getPlayers()[urgent ? "urgent" : "normal"]
  audio.currentTime = 0
  void audio.play().catch(() => {
    // Sin gesto previo del navegador no puede sonar: el aviso visual sigue funcionando.
  })
}

/** Para el botón «Probar sonido» (ignora el interruptor y la visibilidad). */
export function previewSound(urgent = false) {
  const audio = getPlayers()[urgent ? "urgent" : "normal"]
  audio.currentTime = 0
  void audio.play().catch(() => {})
}
