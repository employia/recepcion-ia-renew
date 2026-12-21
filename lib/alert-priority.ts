"use client"

import { useSyncExternalStore } from "react"

/**
 * Jerarquía de los avisos que comparten la esquina superior: el de escalamiento manda.
 * Mientras uno de escalamiento está visible, los avisos de actividad esperan su turno;
 * si llega uno de escalamiento cuando uno de actividad está visible, este cede el lugar.
 */
let escalationVisible = false
const listeners = new Set<() => void>()

export function setEscalationVisible(value: boolean) {
  if (escalationVisible === value) return
  escalationVisible = value
  listeners.forEach((l) => l())
}

let activityVisible = false

export function setActivityVisible(value: boolean) {
  if (activityVisible === value) return
  activityVisible = value
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useEscalationVisible(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => escalationVisible,
    () => false,
  )
}

/** Hay algún aviso en pantalla (escalamiento o actividad). */
export function useAlertVisible(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => escalationVisible || activityVisible,
    () => false,
  )
}
