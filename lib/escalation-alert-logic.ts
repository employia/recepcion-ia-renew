import type { Escalation } from "./types"

/** El aviso se quita solo a los 15 s de haber aparecido (o antes, con la X). */
export const VISIBLE_MS = 15_000
export const STORAGE_KEEP_MS = 60 * 60 * 1000

/** Lo que se guarda en el navegador para que el aviso sobreviva a un refresco. */
export interface StoredAlerts {
  shown: Record<string, number>
  dismissed: string[]
}

export interface ActiveAlert {
  escalation: Escalation
  shownAt: number
}

/** Milisegundos que le quedan a un aviso que apareció en `shownAt`. */
export function remainingMs(shownAt: number, now: number): number {
  return Math.max(0, shownAt + VISIBLE_MS - now)
}

/**
 * Al cargar la página: el único aviso que debe volver es el más reciente de los guardados que
 * sigue en espera, no se cerró y aún está dentro de sus 15 s.
 */
export function pickRestorable(data: Escalation[], store: StoredAlerts, now: number): ActiveAlert | null {
  let best: ActiveAlert | null = null
  for (const e of data) {
    const at = store.shown[e.id]
    if (e.status !== "waiting-person" || at === undefined) continue
    if (store.dismissed.includes(e.id) || remainingMs(at, now) === 0) continue
    if (best === null || at > best.shownAt) best = { escalation: e, shownAt: at }
  }
  return best
}

/**
 * Llega un escalamiento nuevo: reemplaza al que estuviera visible. El reemplazado se marca como
 * cerrado para que un refresco no lo resucite, y el nuevo queda registrado con su hora.
 */
export function registerReplacement(store: StoredAlerts, nextId: string, replacedId: string | null, now: number): StoredAlerts {
  const dismissed = new Set(store.dismissed)
  if (replacedId && replacedId !== nextId) dismissed.add(replacedId)
  return { shown: { ...store.shown, [nextId]: now }, dismissed: [...dismissed] }
}

export function dismissInStore(store: StoredAlerts, id: string): StoredAlerts {
  return store.dismissed.includes(id) ? store : { shown: store.shown, dismissed: [...store.dismissed, id] }
}

/** Descarta lo viejo (más de 1 h) para que el almacenamiento no crezca. */
export function pruneStore(store: StoredAlerts, now: number): StoredAlerts {
  const shown = Object.fromEntries(Object.entries(store.shown).filter(([, at]) => now - at < STORAGE_KEEP_MS))
  return { shown, dismissed: store.dismissed.filter((id) => id in shown) }
}
