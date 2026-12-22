"use client"

import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import { OrbitControls } from "@react-three/drei"
import { DEFAULT_VIEW, ViewEditorPanel, cameraFor } from "./view-editor"
import { HoverProvider } from "@/lib/store"
import { GlRecoveryWatcher } from "./gl-recovery-watcher"
import { OfficeWebglFallback } from "./office-webgl-fallback"
import { Scene } from "./scene"

// Known software rasterizers (no real GPU behind WebGL): SwiftShader (Chrome's
// fallback when hardware acceleration is off), llvmpipe/Mesa (Linux software
// fallback), Microsoft Basic Render Driver (Windows fallback). On these,
// real-time shadow maps + ContactShadows + an Environment HDRI are enough
// sustained per-frame cost that the browser can decide the WebGL context is
// unresponsive and reset it — which looks exactly like objects vanishing and
// reappearing while hovering (the extra hover-driven work is what tips it
// over). GlRecoveryWatcher (below) recovers *after* that happens; this
// detects the condition up front and lowers render cost enough that the
// context shouldn't need recovering in the first place.
const SOFTWARE_RENDERER_PATTERNS = [
  "swiftshader",
  "llvmpipe",
  "software",
  "microsoft basic render",
  "mesa offscreen",
]

function isSoftwareRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const info = gl.getExtension("WEBGL_debug_renderer_info")
  if (!info) return false
  const renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)).toLowerCase()
  return SOFTWARE_RENDERER_PATTERNS.some((p) => renderer.includes(p))
}


// Probes WebGL support with a throwaway canvas before mounting <Canvas>. When
// the browser refuses (hardware acceleration off, GPU blocked), mounting the
// R3F canvas just produces repeated unhandled rejections and a blank area;
// detecting it up front lets us show an explanation instead. The probe context
// is released immediately so it doesn't count against the browser's limit.
function canCreateWebgl(): boolean {
  if (typeof document === "undefined") return true
  try {
    const probe = document.createElement("canvas")
    const gl = (probe.getContext("webgl2") ?? probe.getContext("webgl")) as
      | WebGLRenderingContext
      | WebGL2RenderingContext
      | null
    if (!gl) return false
    gl.getExtension("WEBGL_lose_context")?.loseContext()
    return true
  } catch {
    return false
  }
}

// --- Responsive framing -----------------------------------------------------
// The room is a fixed isometric box. Its footprint on screen, in world units
// at zoom=1 (camera ~(9, 8.5, 9) looking at the origin): ~13.6 wide and ~10.1
// tall including the walls. We pick the largest zoom that fits the free area
// (leaving room for the side nav / bottom nav and the team bar) and shift the
// camera target so the room sits centered in that free area. Computed on
// resize only — nothing here runs per frame.
const ROOM_W = 13.6
const ROOM_H = 10.1
const ROOM_MID_U = 0.833 // vertical midpoint of the room, in screen-up units, for target.y = 0.6
const U_Y = 0.8497 // screen-up component of the world Y axis

const CLUSTER_W = 9.6 // width of the desk cluster alone, used on phones where the whole room would be tiny

function fitCamera(width: number, height: number, insetLeft: number, insetRight: number) {
  const small = width < 768
  const top = small ? 64 : 24 // phones keep room for the floating menu button
  const bottom = 104 // team bar
  const margin = 16
  const availH = Math.max(height - top - bottom, 160)
  const availW = Math.max(width - insetLeft - insetRight - margin * 2, 200)
  const clamp = (z: number) => Math.min(Math.max(z, 20), 120)
  const zoomAll = clamp(Math.min(availH / ROOM_H, availW / ROOM_W)) // whole room visible

  // Phones and portrait tablets are narrow and tall: showing the whole room
  // leaves the avatars tiny and the screen mostly empty. Frame the desks
  // instead (walls bleed off the sides); the person can still pinch out to see
  // the entire room.
  const portrait = height > width * 1.15
  const closeUp = small || portrait
  const deskZoom = closeUp ? clamp(Math.min(availH / ROOM_H, availW / CLUSTER_W)) : zoomAll
  const minZoom = closeUp ? zoomAll * 0.95 : deskZoom * 0.7
  // On phones the default framing is the minimum zoom (whole room visible);
  // the person can still pinch in up to twice the old desk close-up.
  const zoom = closeUp ? minZoom : deskZoom
  const maxZoom = deskZoom * 2

  // Screen-y (px) where the room's midpoint should land.
  const centerY = top + availH / 2
  const m = (height / 2 - centerY) / zoom
  const targetY = 0.6 + (ROOM_MID_U - m) / U_Y

  // Horizontal: the room's centre lands in the middle of the free area. Panning
  // the camera along the screen's x axis (right = (1,0,-1)/√2) moves the room.
  const shiftPx = (insetLeft - insetRight) / 2
  const shiftWorld = -shiftPx / zoom
  const targetX = shiftWorld * Math.SQRT1_2
  const targetZ = -shiftWorld * Math.SQRT1_2
  return { zoom, targetY, minZoom, maxZoom, targetX, targetZ }
}

// When a dashboard or the employee profile opens or closes, the free area of the
// office changes and the camera glides to its new framing instead of jumping.
// Same duration and curve as the panels that cause it: 300 ms, --ease-out.
const CAMERA_MOVE_MS = 300

/** CSS-style cubic-bezier easing: maps linear progress x (0..1) to eased progress. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x
      if (Math.abs(err) < 1e-5) return sampleY(t)
      const slope = slopeX(t)
      if (Math.abs(slope) < 1e-6) break
      t -= err / slope
    }
    let lo = 0
    let hi = 1
    t = x
    while (lo < hi) {
      const v = sampleX(t)
      if (Math.abs(v - x) < 1e-5) break
      if (x > v) lo = t
      else hi = t
      t = (hi - lo) / 2 + lo
      if (hi - lo < 1e-6) break
    }
    return sampleY(t)
  }
}
const easeOut = cubicBezier(0.32, 0.72, 0, 1) // --ease-out in globals.css

interface CameraFit {
  zoom: number
  targetX: number
  targetY: number
  targetZ: number
}

/**
 * Applies the fitted zoom + target to the camera. A change of the side insets
 * (panel opening/closing) animates inside R3F's own frame loop via useFrame —
 * no extra requestAnimationFrame and no React state per frame. Window resizes,
 * the first framing and reduced-motion users snap immediately. A new change
 * mid-glide starts from wherever the camera currently is, so it is interruptible.
 */
function CameraRig({ zoom, targetX, targetY, targetZ, animate, offset }: CameraFit & { animate: boolean; offset: [number, number, number] }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as
    | { target: { set: (x: number, y: number, z: number) => void }; update: () => void }
    | null
  const move = useRef<{ start: number; from: CameraFit; to: CameraFit } | null>(null)
  const ready = useRef(false) // true once a framing has been applied with controls present
  // Read through a ref so a later render that only flips `animate` doesn't re-run the effect and cut the glide short.
  const animateRef = useRef(animate)
  animateRef.current = animate

  const [ox, oy, oz] = offset

  useEffect(() => {
    const apply = (f: CameraFit) => {
      camera.position.set(ox + f.targetX, oy + f.targetY, oz + f.targetZ)
      camera.zoom = f.zoom
      camera.updateProjectionMatrix()
      if (controls) {
        controls.target.set(f.targetX, f.targetY, f.targetZ)
        controls.update()
      }
    }
    const to = { zoom, targetX, targetY, targetZ }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (!animateRef.current || reduced || !ready.current) {
      move.current = null
      apply(to)
      if (controls) ready.current = true
      return
    }
    // The camera position is always CAM_OFFSET + target, so the current target can be read back from it.
    move.current = {
      start: performance.now(),
      from: {
        zoom: camera.zoom,
        targetX: camera.position.x - ox,
        targetY: camera.position.y - oy,
        targetZ: camera.position.z - oz,
      },
      to,
    }
  }, [camera, controls, zoom, targetX, targetY, targetZ, ox, oy, oz])

  useFrame(() => {
    const m = move.current
    if (!m) return
    const t = Math.min((performance.now() - m.start) / CAMERA_MOVE_MS, 1)
    const k = easeOut(t)
    const lerp = (a: number, b: number) => a + (b - a) * k
    const tx = lerp(m.from.targetX, m.to.targetX)
    const ty = lerp(m.from.targetY, m.to.targetY)
    const tz = lerp(m.from.targetZ, m.to.targetZ)
    camera.position.set(ox + tx, oy + ty, oz + tz)
    camera.zoom = lerp(m.from.zoom, m.to.zoom)
    camera.updateProjectionMatrix()
    if (controls) {
      controls.target.set(tx, ty, tz)
      controls.update()
    }
    if (t >= 1) move.current = null
  })

  return null
}

export function OfficeView({
  insetLeft,
  insetRight,
  paused,
}: {
  insetLeft: number
  insetRight: number
  paused: boolean
}) {
  // Default changed from false to true (Sept 2026): starting in "high
  // quality" and downgrading on detection assumes the first frame survives
  // long enough for onCreated to fire. On a GPU too weak for shadows +
  // ContactShadows + Environment, the browser can instead kill context
  // creation outright and then refuse to recreate it ("Web page caused
  // context loss and was blocked") — onCreated never runs, so the downgrade
  // never happens. Starting cheap and never needing to downgrade is safer
  // than starting expensive and hoping to catch the failure in time.
  // Not state: nothing in this component escalates quality back up, so
  // there's no setter to call. Kept as a named constant (not inlined below)
  // so every prop that reads it below stays self-documenting about why.
  const lowPower = true

  const containerRef = useRef<HTMLDivElement>(null)
  const [glStatus, setGlStatus] = useState<"ok" | "failed">(() => (canCreateWebgl() ? "ok" : "failed"))
  const [fit, setFit] = useState(() =>
    typeof window === "undefined"
      ? { zoom: 78, targetX: 0, targetY: 0.6, targetZ: 0, minZoom: 54, maxZoom: 156, animate: false }
      : { ...fitCamera(window.innerWidth, window.innerHeight, insetLeft, insetRight), animate: false },
  )
  // OrbitControls keeps the initial target; CameraRig owns it afterwards so the
  // target prop can't jump to the end value while the camera is still gliding.
  const [initialTarget] = useState<[number, number, number]>(() => {
    const d = cameraFor(DEFAULT_VIEW[typeof window !== "undefined" && window.innerWidth < 768 ? "movil" : "pc"]).shift
    return [fit.targetX + d[0], fit.targetY + d[1], fit.targetZ + d[2]]
  })
  // Ajuste de encuadre (ver view-editor). El componente solo se carga en el navegador.
  const [mobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 768)
  const [editingView] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("editar") === "2")
  const [view, setView] = useState(() => DEFAULT_VIEW[mobile ? "movil" : "pc"])
  const { offset, shift } = cameraFor(view)
  const cam = { zoom: fit.zoom * view.zoom, targetX: fit.targetX + shift[0], targetY: fit.targetY + shift[1], targetZ: fit.targetZ + shift[2] }
  const lastInsets = useRef(`${insetLeft}:${insetRight}`)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      // Only a change of the side insets (a panel opening/closing) glides; window resizes snap.
      const key = `${insetLeft}:${insetRight}`
      const insetsChanged = key !== lastInsets.current
      lastInsets.current = key
      setFit({ ...fitCamera(el.clientWidth, el.clientHeight, insetLeft, insetRight), animate: insetsChanged })
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [insetLeft, insetRight])

  // frameloop is unconditionally "always" (Sept 2026, production incident:
  // full office canvas going blank on Vercel while sidebar/module bar —
  // regular DOM, unaffected — stayed up). Previously this was "demand" by
  // default, switching to "always" only when handleCreated's
  // isSoftwareRenderer() check fired: with "demand" and no frames being
  // requested while the cursor sits idle, the browser can treat that GL
  // context as inactive and reclaim it; the first `invalidate()` after that
  // idle stretch (e.g. a hover) then looks like "interacting causes the
  // crash" when the real trigger is resuming a context the browser already
  // let go dormant. That conditional fix only helps when detection
  // succeeds — isSoftwareRenderer() itself depends on the
  // WEBGL_debug_renderer_info extension, which several browsers restrict or
  // omit depending on privacy settings, GPU driver, or OS, independent of
  // whether the renderer is actually weak. A production report of the exact
  // idle-reclaim symptom with no matching "[office] Software WebGL renderer
  // detected" log would mean detection silently failed and the fragile path
  // never engaged. Rather than harden the detection further, frameloop just
  // stays "always" from the start: on this static scene (no useFrame
  // animation anywhere) the cost is a steady trickle of otherwise-idle
  // frames, which is cheap next to the office going blank in front of a
  // client. isSoftwareRenderer() is kept below purely as a diagnostic log.
  // The only exception: a full-screen dashboard on phones and tablets hides
  // the office entirely, so rendering it would burn battery for nothing.
  const frameloop = paused ? ("never" as const) : ("always" as const)

  const handleCreated = useCallback((state: { gl: { getContext: () => WebGLRenderingContext | WebGL2RenderingContext } }) => {
    if (isSoftwareRenderer(state.gl.getContext())) {
      console.warn("[office] Software WebGL renderer detected (frameloop is already 'always', no action needed)")
    }
  }, [])

  // Belt-and-suspenders even with lowPower now defaulting to true: a context
  // loss can still happen (OS-level GPU reset, tab backgrounding on some
  // browsers, etc). recentLossesRef is a plain ref, not state — it doesn't
  // need to trigger a render itself, only feed the decision inside the
  // handler, so putting it in state would just be extra re-renders.
  const recentLossesRef = useRef<number[]>([])
  const handleContextLost = useCallback(() => {
    const now = Date.now()
    const recent = recentLossesRef.current.filter((t) => now - t < 10000)
    recent.push(now)
    recentLossesRef.current = recent
    console.warn(`[office] Context lost (${recent.length} time(s) in the last 10s)`)
  }, [])

  // Covers the case from the Sept 2026 Edge log, distinct from
  // handleContextLost above: when the browser refuses outright to (re)create
  // a context ("Web page caused context loss and was blocked"), THREE throws
  // inside its own async setup, outside React's render cycle — it surfaces
  // as an unhandled promise rejection, not a `webglcontextlost` DOM event on
  // our canvas, and no React error boundary catches it either. This is the
  // narrowest hook available for that specific failure.
  useEffect(() => {
    function handleRejection(event: PromiseRejectionEvent) {
      const message = String(event.reason?.message ?? event.reason ?? "")
      if (message.includes("WebGL context") || message.includes("WebGLRenderer")) {
        console.warn("[office] Unrecoverable WebGL context creation failure:", message)
        setGlStatus("failed")
      }
    }
    window.addEventListener("unhandledrejection", handleRejection)
    return () => window.removeEventListener("unhandledrejection", handleRejection)
  }, [])

  if (glStatus === "failed") return <OfficeWebglFallback insetLeft={insetLeft} insetRight={insetRight} />

  return (
    <div ref={containerRef} className="office-surface absolute inset-0">
      <HoverProvider>
        <Canvas
          // Shadows are toggled off entirely (not just per-mesh) once a
          // software renderer is detected — this disables the whole
          // shadow-map subsystem, not just individual light/mesh flags.
          shadows={!lowPower}
          onCreated={handleCreated}
          // The scene is fully static: no useFrame/animation exists anywhere
          // in this codebase. "always" (the default R3F behavior) re-renders
          // every frame forever for nothing on hardware-accelerated GPUs, so
          // "demand" is the right default — it only renders when something
          // actually changes (OrbitControls invalidates on its own on zoom,
          // R3F auto-invalidates whenever a prop it manages changes: hover
          // scale/color, tooltip show/hide, model load). handleCreated above
          // flips this to "always" specifically when a software renderer is
          // detected, to prevent the idle-context-reclaim failure described
          // there — hardware GPUs are unaffected and keep "demand".
          frameloop={frameloop}
          // 1.5 instead of 2: on high-density (retina/4K) screens, dpr 2
          // roughly doubles pixel count vs 1.5 for a difference that isn't
          // perceptible at this isometric scale, while meaningfully cutting
          // fragment/shadow-pass cost — the main lever on constrained GPUs.
          // Software rendering gets an extra cut to 1, uncapped resolution.
          dpr={lowPower ? 1 : [1, 1.5]}
          orthographic
          // near/far tightened to the room's actual depth (camera is ~15 units
          // from center, room half-extent ~4.7). The previous -50..100 range
          // (150 units) starved the depth buffer of precision exactly where the
          // floor, rug and contact-shadow plane sit within 0.012 units of each
          // other (y=0 / 0.006 / 0.012), causing visible z-fighting flicker —
          // worse while zooming, since minZoom/maxZoom re-derives the frustum.
          camera={{
            position: [offset[0] + cam.targetX, offset[1] + cam.targetY, offset[2] + cam.targetZ],
            zoom: cam.zoom,
            near: 1,
            far: 30,
          }}
          gl={{ antialias: !lowPower, preserveDrawingBuffer: false }}
        >
          <GlRecoveryWatcher onContextLost={handleContextLost} />
          <CameraRig {...cam} offset={offset} animate={fit.animate && !paused && !editingView} />
          <color attach="background" args={["#f2efe9"]} />
          <Suspense fallback={null}>
            <Scene lowPower={lowPower} />
          </Suspense>
          {/* Fixed isometric camera: rotation + pan locked, zoom only. */}
          <OrbitControls
            makeDefault
            enableRotate={false}
            enablePan={false}
            enableZoom={!editingView}
            minZoom={editingView ? 1 : fit.minZoom * Math.min(view.zoom, 1)}
            maxZoom={editingView ? 1000 : fit.maxZoom * Math.max(view.zoom, 1)}
            target={initialTarget}
          />
        </Canvas>
      </HoverProvider>
      {editingView && !paused && <ViewEditorPanel view={view} onChange={setView} mobile={mobile} />}
    </div>
  )
}
