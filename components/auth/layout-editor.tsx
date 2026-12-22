"use client"

import { createContext, useContext, useEffect, useRef, useState } from "react"
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react"

/**
 * MODO EDICIÓN del login (`?editar=1` en la URL).
 * Las piezas de PC y de móvil (m_…) son movibles (se pueden quitar y recuperar), cada una es un solo bloque:
 *  - titular:  «Respondiendo y Agendando al INSTANTE», su descripción y las dos etiquetas
 *  - telefono: el celular con el chat de WhatsApp animado
 *  - logo:     el logo de Renew (esquina superior izquierda) junto con su línea divisora de 2 px (se mueven y se escalan juntos)
 *  - whatsapp: solo el ícono de WhatsApp (separado del logo y de la línea)
 *  - conjunto: fotos del equipo, espacio Renew, sello ISO, tarjeta de agenda e insignia
 *  - caras:      las caras de los empleados
 *  - frase:      "tu equipo ya está trabajando"
 *  - formulario: el formulario flotante de login
 *  - linea:      la línea gris que divide el login del diseño
 * Se arrastran con el mouse, se agrandan/achican y se copian sus posiciones y tamaños.
 * Medidas en píxeles del lienzo de 1200 × 896 (el mismo del diseño de la izquierda).
 * - caras / frase / formulario / línea: su lugar lo decide el layout (en BASE, `x`/`y` es su desplazamiento ya fijado); se reporta el desplazamiento
 *   (en píxeles de pantalla del lienzo) respecto a ese lugar original. La línea cambia de largo, no de grosor.
 */
export const CANVAS_W = 1200
export const CANVAS_H = 896

export type PieceId = "titular" | "instante" | "detalle" | "m_marca" | "m_caras" | "m_titular" | "m_instante" | "m_formulario" | "m_telefono" | "telefono" | "logo" | "whatsapp" | "conjunto" | "caras" | "frase" | "formulario" | "linea"
type Offset = { dx: number; dy: number; s: number }

export const BASE: Record<PieceId, { label: string; x: number; y: number; w?: number; h?: number; z: number; s: number; removed?: boolean; m?: boolean }> = {
  titular: { label: "«Respondiendo y Agendando»", x: 20, y: 253, z: 8, s: 1 },
  instante: { label: "«al INSTANTE»", x: 20, y: 461, z: 10, s: 1 },
  detalle: { label: "Descripción y etiquetas", x: 20, y: 592, z: 9, s: 1 },
  // Móvil (m: true): x/y son desplazamientos en píxeles de pantalla desde su lugar original.
  m_marca: { label: "Logo + WhatsApp", x: 0, y: 0, z: 11, s: 1, m: true },
  m_caras: { label: "Caras del equipo", x: 0, y: 0, z: 11, s: 1, m: true },
  m_titular: { label: "«Respondiendo y Agendando»", x: 0, y: -7, z: 11, s: 1, m: true },
  m_instante: { label: "«al INSTANTE»", x: 0, y: 0, z: 11, s: 1, m: true },
  m_formulario: { label: "Formulario de login", x: 0, y: 0, z: 10, s: 1, m: true },
  m_telefono: { label: "Celular con chat animado", x: 0, y: 0, z: 10, s: 1, m: true },
  telefono: { label: "Celular con chat animado", x: 776, y: -6, w: 355, h: 689, z: 12, s: 1.3 },
  logo: { label: "Logo Renew + línea divisora", x: 20, y: -14, w: 290, z: 6, s: 0.89 },
  whatsapp: { label: "Ícono de WhatsApp", x: 321, y: 8, w: 88, h: 88, z: 7, s: 1.47 },
  conjunto: { label: "Conjunto de fotos", x: 568, y: 65, w: 629, h: 697, z: 5, s: 1.19, removed: true },
  caras: { label: "Caras del equipo", x: 58, y: -18, z: 13, s: 1.42 },
  frase: { label: "Frase «tu equipo ya está trabajando»", x: 63, y: -1, z: 3, s: 1.08 },
  formulario: { label: "Formulario de login", x: 60, y: 38, z: 4, s: 1.21 },
  linea: { label: "Línea gris divisoria", x: 139, y: 2, z: 11, s: 1 },
}
const PIECE_IDS = Object.keys(BASE) as PieceId[]
/** Piezas quitadas del diseño publicado; en modo edición se pueden recuperar. */
const DEFAULT_REMOVED = PIECE_IDS.filter((id) => BASE[id].removed)
const clampScale = (n: number) => Math.min(3, Math.max(0.2, Math.round(n * 100) / 100))
/** Las piezas del login (caras, frase, formulario, línea) guardan en `x`/`y` su desplazamiento fijado; las demás, su posición absoluta. */
const isFlow = (id: PieceId) => !!BASE[id].m || id === "caras" || id === "frase" || id === "formulario" || id === "linea"
const initial = (id: PieceId): Offset => ({ dx: isFlow(id) ? BASE[id].x : 0, dy: isFlow(id) ? BASE[id].y : 0, s: BASE[id].s })

/** Píxeles del lienzo → unidades de contenedor (dentro del diseño de la izquierda). */
const u = (n: number) => `${(n / CANVAS_W) * 100}cqw`
/** Píxeles del lienzo → largo basado en el ancho del diseño (fuera de él, p. ej. el login). */
const art = (n: number) => `calc(var(--art-w) * ${n / CANVAS_W})`
/** Igual, pero dentro del bloque de login, que se agranda solo con la ventana (--login-k): se compensa para que el arrastre siga al mouse. */
const artK = (n: number) => `calc(var(--art-w) * ${n / CANVAS_W} / var(--login-k, 1))`

function styleFor(id: PieceId, o: Offset, z: number | undefined, editing: boolean, selected: boolean): CSSProperties {
  const b = BASE[id]
  let pos: CSSProperties
  let transform: string | undefined
  let origin = "top left"

  if (b.m) {
    pos = { position: "relative" }
    origin = "center"
    if (o.dx || o.dy || o.s !== 1) transform = `translate(${o.dx}px, ${o.dy}px) scale(${o.s})`
  } else if (id === "linea") {
    // La posición (absolute, borde izquierdo de la columna) la da el layout; aquí solo se desplaza y cambia de largo.
    pos = {}
    origin = "center"
    if (o.dx || o.dy || o.s !== 1) transform = `translate(${art(o.dx)}, ${art(o.dy)}) scaleY(${o.s})`
  } else if (id === "caras" || id === "frase" || id === "formulario") {
    pos = { position: "relative" }
    origin = "center"
    if (o.dx || o.dy || o.s !== 1) transform = `translate(${artK(o.dx)}, ${artK(o.dy)}) scale(${o.s})`
  } else {
    pos = {
      position: "absolute",
      left: u(b.x + o.dx),
      top: u(b.y + o.dy),
      ...(b.w !== undefined && { width: u(b.w) }),
      ...(b.h !== undefined && { height: u(b.h) }),
    }
    if (o.s !== 1) transform = `scale(${o.s})`
  }

  return {
    ...pos,
    zIndex: z ?? b.z,
    transformOrigin: origin,
    ...(transform && { transform }),
    ...(editing && {
      cursor: "grab",
      touchAction: "none",
      outline: selected ? "2px solid #ee6320" : "1px dashed rgba(238,99,32,0.6)",
      outlineOffset: "2px",
    }),
  }
}

type Ctx = {
  editing: boolean
  mobile: boolean
  at: (id: PieceId) => CSSProperties
  /** Se asigna al diseño de la izquierda: de su ancho sale la escala de arrastre. */
  artRef: RefObject<HTMLElement | null>
  /** Se esparcen en el contenedor que abarca todas las piezas (el <main> del login). */
  dragHandlers: {
    onPointerDown?: (e: ReactPointerEvent<HTMLElement>) => void
    onPointerMove?: (e: ReactPointerEvent<HTMLElement>) => void
    onPointerUp?: () => void
    onPointerCancel?: () => void
  }
}

const noRef: RefObject<HTMLElement | null> = { current: null }
const StaticCtx: Ctx = {
  editing: false,
  mobile: false,
  at: (id) => ({
    ...styleFor(id, initial(id), undefined, false, false),
    ...(BASE[id].removed && { visibility: "hidden" }),
  }),
  artRef: noRef,
  dragHandlers: {},
}
const EditorCtx = createContext<Ctx>(StaticCtx)
export const useLayoutEditor = () => useContext(EditorCtx)

export function LayoutEditorProvider({ children }: { children: ReactNode }) {
  const [editing, setEditing] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [panelTop, setPanelTop] = useState(false)
  const [off, setOff] = useState<Partial<Record<PieceId, Offset>>>({})
  const [sel, setSel] = useState<PieceId | null>(null)
  const [copied, setCopied] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [removed, setRemoved] = useState<PieceId[]>(DEFAULT_REMOVED)
  const [z, setZ] = useState<Partial<Record<PieceId, number>>>({})
  const zTop = useRef(10)
  const zBottom = useRef(-1)
  const artRef = useRef<HTMLElement | null>(null)
  const drag = useRef<{ id: PieceId; sx: number; sy: number; dx: number; dy: number; scale: number } | null>(null)

  useEffect(() => {
    setEditing(new URLSearchParams(window.location.search).get("editar") === "1")
    const mq = window.matchMedia("(max-width: 1023px)")
    const update = () => {
      setMobile(mq.matches)
      setSel(null)
    }
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])
  // Solo las piezas de la versión que se está viendo.
  const ids = PIECE_IDS.filter((id) => !!BASE[id].m === mobile)

  const get = (id: PieceId): Offset => off[id] ?? initial(id)
  const front = (id: PieceId) => setZ((p) => ({ ...p, [id]: ++zTop.current }))
  const back = (id: PieceId) => setZ((p) => ({ ...p, [id]: --zBottom.current }))
  const patch = (id: PieceId, f: (o: Offset) => Offset) => setOff((p) => ({ ...p, [id]: f(p[id] ?? initial(id)) }))

  // Quitar solo oculta la pieza (conserva su lugar y tamaño), así las demás no se mueven.
  const remove = (id: PieceId) => {
    setRemoved((p) => (p.includes(id) ? p : [...p, id]))
    setSel(null)
  }
  const restore = (id: PieceId) => {
    setRemoved((p) => p.filter((x) => x !== id))
    setSel(id)
  }

  // Suprimir: quitar la pieza. Flechas: mover 1 px (Mayús = 10). + / −: tamaño 2% (Mayús = 10%).
  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return
      const k = e.key.toLowerCase()
      if (k === "h") return setHidden((v) => !v)
      const step = e.shiftKey ? 10 : 1
      const d: Record<string, [number, number]> = {
        arrowleft: [-step, 0],
        arrowright: [step, 0],
        arrowup: [0, -step],
        arrowdown: [0, step],
      }
      const ds = k === "+" || k === "=" ? (e.shiftKey ? 0.1 : 0.02) : k === "-" || k === "_" ? (e.shiftKey ? -0.1 : -0.02) : 0
      const m = d[k] ?? (ds ? ([0, 0] as [number, number]) : undefined)
      if ((k === "delete" || k === "backspace") && sel) {
        e.preventDefault()
        return remove(sel)
      }
      if (!m || !sel) return
      e.preventDefault()
      patch(sel, (o) => ({ dx: o.dx + m[0], dy: o.dy + m[1], s: clampScale(o.s + ds) }))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [editing, sel])

  const at = (id: PieceId): CSSProperties => ({
    ...styleFor(id, get(id), z[id], editing, sel === id),
    ...(removed.includes(id) && { visibility: "hidden" }),
  })

  const dragHandlers: Ctx["dragHandlers"] = editing
    ? {
        onPointerDown: (e) => {
          const el = (e.target as HTMLElement).closest("[data-piece]")
          if (!el) return
          const id = el.getAttribute("data-piece") as PieceId
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          const o = get(id)
          const artW = artRef.current?.getBoundingClientRect().width ?? CANVAS_W
          drag.current = { id, sx: e.clientX, sy: e.clientY, dx: o.dx, dy: o.dy, scale: BASE[id].m ? 1 : artW / CANVAS_W }
          setSel(id)
          front(id)
        },
        onPointerMove: (e) => {
          const d = drag.current
          if (!d) return
          patch(d.id, (o) => ({
            ...o,
            dx: Math.round(d.dx + (e.clientX - d.sx) / d.scale),
            dy: Math.round(d.dy + (e.clientY - d.sy) / d.scale),
          }))
        },
        onPointerUp: () => {
          drag.current = null
        },
        onPointerCancel: () => {
          drag.current = null
        },
      }
    : {}

  const describe = (id: PieceId) => {
    const b = BASE[id]
    const o = get(id)
    if (b.m) return `${id}: desplazamiento x=${o.dx}px, y=${o.dy}px, escala=${o.s}`
    if (id === "linea") return `${id}: desplazamiento x=${o.dx}, y=${o.dy} (desde su lugar original), largo (escala vertical)=${o.s}`
    if (id === "caras" || id === "frase" || id === "formulario")
      return `${id}: desplazamiento x=${o.dx}, y=${o.dy} (desde su lugar original), escala=${o.s}`
    if (b.w === undefined) return `${id}: x=${b.x + o.dx}, y=${b.y + o.dy}, escala=${o.s}`
    const w = Math.round(b.w * o.s)
    const h = b.h !== undefined ? ` × alto=${Math.round(b.h * o.s)}` : ""
    return `${id}: x=${b.x + o.dx}, y=${b.y + o.dy}, escala=${o.s}, tamaño final: ancho=${w}${h}`
  }

  const summary =
    `versión: ${mobile ? "MÓVIL" : "PC"}\n` +
    ids.filter((id) => !removed.includes(id)).map(describe).join("\n") +
    (removed.some((id) => ids.includes(id)) ? "\neliminados: " + removed.filter((id) => ids.includes(id)).join(", ") : "") +
    "\norden (de atrás a frente): " +
    [...ids].sort((a, c) => (z[a] ?? BASE[a].z) - (z[c] ?? BASE[c].z)).join(" < ")

  const copy = async () => {
    const text = `${summary}\nlienzo: ${CANVAS_W}×${CANVAS_H} · pantalla: ${window.innerWidth}×${window.innerHeight}`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      window.prompt("Copie las posiciones:", text)
    }
  }

  const btn = "rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"

  return (
    <EditorCtx.Provider value={{ editing, mobile, at, artRef, dragHandlers }}>
      {children}
      {editing && hidden && (
        <div className="fixed bottom-3 right-3 z-[100] flex gap-1 rounded-full border border-slate-200 bg-white/90 p-1 font-sans text-xs shadow-lg backdrop-blur">
          <button className={`${btn} !rounded-full`} onClick={() => setHidden(false)}>Mostrar editor</button>
          <button className={`${btn} !rounded-full`} onClick={copy}>{copied ? "¡Copiado!" : "Copiar"}</button>
        </div>
      )}
      {editing && mobile && !hidden && (
        <div className={`fixed inset-x-2 z-[100] max-h-[45dvh] overflow-y-auto rounded-xl border border-slate-200 bg-white/95 p-2 font-sans text-xs text-slate-800 shadow-2xl ${panelTop ? "top-2" : "bottom-2"}`}>
          <div className="mb-1 flex items-center justify-between gap-1">
            <b className="min-w-0 flex-1 truncate">{sel ? BASE[sel].label : "Toque una pieza"}</b>
            <button className={btn} onClick={() => setPanelTop((v) => !v)}>{panelTop ? "Panel abajo" : "Panel arriba"}</button>
            <button className={btn} onClick={() => setHidden(true)}>Ocultar</button>
          </div>
          {sel && (
            <div className="mb-1 flex flex-wrap gap-1">
              {(
                [["←", -4, 0, 0, "Izquierda"], ["↑", 0, -4, 0, "Subir"], ["↓", 0, 4, 0, "Bajar"], ["→", 4, 0, 0, "Derecha"], ["−", 0, 0, -0.05, "Achicar"], ["+", 0, 0, 0.05, "Agrandar"]] as const
              ).map(([t, x, y, ds, label]) => (
                <button key={label} aria-label={label} className={`${btn} min-h-9 min-w-9 !text-base`} onClick={() => patch(sel, (o) => ({ dx: o.dx + x, dy: o.dy + y, s: clampScale(o.s + ds) }))}>{t}</button>
              ))}
              <button className={`${btn} !text-red-700`} onClick={() => remove(sel)}>Eliminar</button>
              <button className={btn} onClick={() => patch(sel, () => initial(sel))}>Reiniciar pieza</button>
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {removed.filter((id) => ids.includes(id)).map((id) => (
              <button key={id} className={`${btn} border-dashed`} onClick={() => restore(id)}>Recuperar {BASE[id].label}</button>
            ))}
            <button className={`${btn} !bg-slate-900 !text-white`} onClick={copy}>{copied ? "¡Copiado!" : "Copiar posiciones"}</button>
            <button className={btn} onClick={() => { setOff({}); setZ({}); setRemoved(DEFAULT_REMOVED) }}>Reiniciar todo</button>
          </div>
        </div>
      )}
      {editing && !mobile && !hidden && (
        <div className="fixed bottom-4 right-4 z-[100] max-h-[calc(100dvh-2rem)] w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 font-sans text-xs text-slate-800 shadow-2xl">
          <div className="mb-1 flex items-center justify-between">
            <div className="text-sm font-semibold">Modo edición</div>
            <button className={btn} onClick={() => setHidden(true)}>Ocultar (H)</button>
          </div>
          <p className="mb-2 text-slate-500">
            Arrastre una pieza para moverla; al hacer clic pasa al frente. Flechas: 1 px (Mayús = 10). + / −: tamaño 2% (Mayús = 10%). H: ocultar o mostrar este panel.
          </p>
          <div className="mb-2 rounded-md bg-slate-50 p-2">
            {sel ? (
              <>
                <div className="font-medium">{BASE[sel].label}</div>
                <div className="tabular-nums text-slate-600">{describe(sel)}</div>
                <div className="mt-2 flex items-center gap-1">
                  <button className={btn} onClick={() => patch(sel, (o) => ({ ...o, s: clampScale(o.s - 0.05) }))}>Achicar</button>
                  <input
                    type="range"
                    min={0.2}
                    max={3}
                    step={0.01}
                    value={get(sel).s}
                    onChange={(e) => patch(sel, (o) => ({ ...o, s: clampScale(Number(e.target.value)) }))}
                    className="min-w-0 flex-1"
                    aria-label="Tamaño de la pieza"
                  />
                  <button className={btn} onClick={() => patch(sel, (o) => ({ ...o, s: clampScale(o.s + 0.05) }))}>Agrandar</button>
                </div>
                <div className="mt-2 flex gap-1">
                  <button className={btn} onClick={() => front(sel)}>Traer al frente</button>
                  <button className={btn} onClick={() => back(sel)}>Enviar al fondo</button>
                  <button className={btn} onClick={() => patch(sel, () => initial(sel))}>Reiniciar pieza</button>
                </div>
                <button className={`${btn} mt-1 w-full !border-red-300 !text-red-700 hover:!bg-red-50`} onClick={() => remove(sel)}>
                  Eliminar (Supr)
                </button>
              </>
            ) : (
              <span className="text-slate-500">Seleccione una pieza haciendo clic en ella.</span>
            )}
          </div>
          {removed.some((id) => ids.includes(id)) && (
            <div className="mb-2 rounded-md border border-dashed border-slate-300 p-2">
              <div className="mb-1 font-medium">Eliminados</div>
              {removed.filter((id) => ids.includes(id)).map((id) => (
                <div key={id} className="mt-1 flex items-center justify-between gap-2">
                  <span>{BASE[id].label}</span>
                  <button className={btn} onClick={() => restore(id)}>Recuperar</button>
                </div>
              ))}
            </div>
          )}
          <pre className="mb-2 whitespace-pre-wrap rounded-md bg-slate-50 p-2 text-[11px] leading-snug text-slate-600">{summary}</pre>
          <div className="flex gap-1">
            <button className={`${btn} flex-1 !bg-slate-900 !text-white hover:!bg-slate-700`} onClick={copy}>
              {copied ? "¡Copiado!" : "Copiar posiciones"}
            </button>
            <button
              className={btn}
              onClick={() => {
                setOff({})
                setZ({})
                setRemoved(DEFAULT_REMOVED)
              }}
            >
              Reiniciar todo
            </button>
          </div>
        </div>
      )}
    </EditorCtx.Provider>
  )
}
