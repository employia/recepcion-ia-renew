"use client"

/** Encuadre de la oficina 3D. Con `?editar=2` en la dirección se ajusta en pantalla y se copian los valores. */
import { useState } from "react"

export type OfficeViewSettings = { giro: number; inclinacion: number; zoom: number; x: number; y: number }

// giro: grados respecto a la vista original. inclinacion: grados sobre el suelo.
// zoom: multiplicador del encuadre automático. x / y: mueven la oficina (derecha / arriba), en unidades de escena.
const ORIGINAL: OfficeViewSettings = { giro: 0, inclinacion: 31.8, zoom: 1, x: 0, y: 0 }
export const DEFAULT_VIEW: Record<"pc" | "movil", OfficeViewSettings> = { pc: { giro: 1, inclinacion: 27, zoom: 1.02, x: -0.1, y: 0.2 }, movil: { ...ORIGINAL } }

const RADIUS = 14.97
const rad = (d: number) => (d * Math.PI) / 180

/** Posición de la cámara respecto a su objetivo, y cuánto hay que desplazar ese objetivo. */
export function cameraFor(v: OfficeViewSettings): { offset: [number, number, number]; shift: [number, number, number] } {
  const a = rad(45 + v.giro)
  const e = rad(v.inclinacion)
  const offset: [number, number, number] = [RADIUS * Math.cos(e) * Math.sin(a), RADIUS * Math.sin(e), RADIUS * Math.cos(e) * Math.cos(a)]
  // Ejes de pantalla: derecha y arriba. Para mover la oficina, el objetivo se mueve al revés.
  const right = [Math.cos(a), 0, -Math.sin(a)]
  const up = [-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a)]
  const shift = right.map((r, i) => -(r * v.x + up[i] * v.y)) as [number, number, number]
  return { offset, shift }
}

const CONTROLS: [key: keyof OfficeViewSettings, label: string, min: number, max: number, step: number][] = [
  ["giro", "Giro (°)", -45, 45, 1],
  ["inclinacion", "Inclinación (°)", 15, 80, 0.5],
  ["zoom", "Tamaño", 0.4, 2, 0.01],
  ["x", "Mover izquierda / derecha", -8, 8, 0.1],
  ["y", "Mover abajo / arriba", -8, 8, 0.1],
]

export function ViewEditorPanel({ view, onChange, mobile }: { view: OfficeViewSettings; onChange: (v: OfficeViewSettings) => void; mobile: boolean }) {
  const [open, setOpen] = useState(true)
  const [copied, setCopied] = useState(false)
  const summary =
    `OFICINA 3D · ${mobile ? "MÓVIL" : "PC"}\n` +
    CONTROLS.map(([k]) => `${k}=${Number(view[k].toFixed(2))}`).join("\n") +
    (typeof window === "undefined" ? "" : `\npantalla: ${window.innerWidth}×${window.innerHeight}`)
  const btn = "rounded-md border border-slate-300 bg-white px-2 py-1 font-medium hover:bg-slate-100"
  const set = (k: keyof OfficeViewSettings, n: number, min: number, max: number) =>
    onChange({ ...view, [k]: Math.round(Math.min(Math.max(n, min), max) * 100) / 100 })

  return (
    <div className={`pointer-events-auto fixed z-[100] rounded-xl border border-slate-200 bg-white/95 p-2.5 text-xs text-slate-800 shadow-2xl ${mobile ? "inset-x-2 top-2" : "right-3 top-3 w-72"}`}>
      <div className="flex items-center justify-between gap-2">
        <b>Encuadre de la oficina</b>
        <button className={btn} onClick={() => setOpen((v) => !v)}>{open ? "Ocultar" : "Mostrar"}</button>
      </div>
      {open && (
        <>
          {CONTROLS.map(([k, label, min, max, step]) => (
            <label key={k} className="mt-1.5 block">
              <span className="flex justify-between"><span>{label}</span><b>{Number(view[k].toFixed(2))}</b></span>
              <span className="flex items-center gap-1.5">
                <button type="button" aria-label={`Reducir ${label}`} className={btn} onClick={() => set(k, view[k] - step, min, max)}>−</button>
                <input type="range" className="min-w-0 flex-1" min={min} max={max} step={step} value={view[k]} onChange={(e) => set(k, Number(e.target.value), min, max)} />
                <button type="button" aria-label={`Aumentar ${label}`} className={btn} onClick={() => set(k, view[k] + step, min, max)}>+</button>
              </span>
            </label>
          ))}
          <div className="mt-2 flex gap-1.5">
            <button
              className={`${btn} flex-1 !bg-slate-900 !text-white`}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(summary)
                  setCopied(true)
                  window.setTimeout(() => setCopied(false), 1500)
                } catch {
                  /* sin permiso: se copia a mano del recuadro */
                }
              }}
            >
              {copied ? "¡Copiado!" : "Copiar valores"}
            </button>
            <button className={btn} onClick={() => onChange(DEFAULT_VIEW[mobile ? "movil" : "pc"])}>Reiniciar</button>
          </div>
          <pre className="mt-2 select-all whitespace-pre-wrap rounded-md bg-slate-100 p-1.5 text-[11px]">{summary}</pre>
        </>
      )}
    </div>
  )
}
