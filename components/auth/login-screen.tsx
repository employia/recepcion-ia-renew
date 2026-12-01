"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react"
import { useApp } from "@/lib/store"
import { EMPLOYEES } from "@/lib/employees"
import { LEGAL_PATH } from "@/lib/legal"
import { Thumb } from "@/components/shell/employee-avatar"
import { RenewReceptionShowcase } from "@/components/auth/renew-reception-showcase"
import { LayoutEditorProvider, useLayoutEditor } from "@/components/auth/layout-editor"

interface FieldErrors {
  email?: string
  password?: string
}

export function LoginScreen() {
  return (
    <LayoutEditorProvider>
      <LoginScreenInner />
    </LayoutEditorProvider>
  )
}

/**
 * Luz verde de "equipo activo". Va pegada al lado izquierdo de las caras del
 * equipo (position absolute: no mueve las caras, que siguen centradas).
 * Parpadea con .led-blink (cada cambio dura 252 ms, tope de 265 ms).
 */
function StatusLed({ label, className = "" }: { label?: string; className?: string }) {
  return (
    <span {...(label ? { role: "status" } : { "aria-hidden": true })} className={`flex h-3 w-3 shrink-0 ${className}`}>
      {label && <span className="sr-only">{label}</span>}
      <span
        aria-hidden
        className="led-blink block h-3 w-3 rounded-full"
        style={{
          background: "linear-gradient(180deg, #5fe77b, #22bd44)",
          boxShadow: "0 0 0 3px rgb(34 189 68 / 0.18), 0 0 8px rgb(34 189 68 / 0.5)",
        }}
      />
    </span>
  )
}

function LoginScreenInner() {
  const { signIn } = useApp()
  const { at, dragHandlers, editing } = useLayoutEditor()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [formError, setFormError] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [loading, setLoading] = useState(false)
  // Escala el bloque de login en escritorio para que también quepa en ventanas de poca altura.
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const update = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      if (vw < 1024) return setScale(1)
      // mismas medidas que --art-w (ver abajo)
      const artW = Math.min((vh - 64) * 1.339, vw * 0.55 - 40)
      const artH = artW / 1.339
      const region = artH * (1 - 0.047 - 0.109) // franja vertical del diseño de la izquierda
      const colW = vw - (artW + 40)
      // el formulario ocupa como máximo ~72% de su columna: siempre queda aire a los lados
      const k = Math.min(region / 470, (colW * 0.72) / 400, 1.6)
      setScale(Math.max(0.65, Math.min(1.6, Math.round(k * 100) / 100)))
    }
    update()
    window.addEventListener("resize", update)
    return () => window.removeEventListener("resize", update)
  }, [])
  // Sin barra de desplazamiento visible en el login (el scroll sigue funcionando en pantallas muy bajas).
  useEffect(() => {
    const root = document.documentElement
    root.classList.add("no-scrollbar")
    return () => root.classList.remove("no-scrollbar")
  }, [])
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  function validate(): FieldErrors {
    const next: FieldErrors = {}
    const value = email.trim()
    if (!value) next.email = "Escriba su correo electrónico."
    else if (!/^\S+@\S+\.\S+$/.test(value)) next.email = "Escriba un correo válido, por ejemplo nombre@renew.do."
    if (!password) next.password = "Escriba su contraseña."
    return next
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (loading) return
    setFormError("")
    const found = validate()
    setErrors(found)
    if (found.email) return emailRef.current?.focus()
    if (found.password) return passwordRef.current?.focus()
    setLoading(true)
    try {
      // On success the session listener swaps this screen for the office.
      const error = await signIn(email.trim(), password)
      if (error) setFormError(error)
    } finally {
      setLoading(false)
    }
  }

  const inputClass = (invalid: boolean) =>
    `w-full rounded-full border bg-secondary/60 px-5 py-3 text-sm outline-none transition disabled:opacity-60 focus:ring-4 lg:rounded-xl lg:bg-background lg:px-3.5 lg:py-2.5 ${
      invalid
        ? "border-destructive focus:border-destructive focus:ring-destructive/10"
        : "border-input focus:border-ring focus:ring-ring/10"
    }`

  return (
    <main
      {...dragHandlers}
      className="force-light relative min-h-dvh w-full overflow-x-hidden bg-background text-foreground lg:h-dvh lg:min-h-0 lg:overflow-y-hidden lg:grid lg:grid-cols-[calc(var(--art-w)+2.5rem)_1fr] lg:bg-white"
      style={
        {
          // Ancho del diseño de la izquierda: llena la altura de la ventana (con margen) sin pasarse de
          // 55% del ancho (los dos lados quedan casi iguales). La columna izquierda se ajusta a él.
          "--art-w": "min(calc((100dvh - 4rem) * 1.339), calc(55vw - 2.5rem))",
          "--art-h": "calc(var(--art-w) / 1.339)",
          "--art-pt": "calc(var(--art-w) / 1.339 * 0.047)",
          "--art-pb": "calc(var(--art-w) / 1.339 * 0.109)",
        } as React.CSSProperties
      }
    >
      {/* Solo escritorio: pieza de marca a la izquierda. En móvil no se muestra. */}
      <div className="hidden items-center justify-end bg-white py-6 pl-6 pr-0 lg:flex xl:pl-10">
        {/* El ancho también se limita por la altura de la ventana para que nunca haga scroll. */}
        <div style={{ width: "min(100%, var(--art-w))" }}>
          <RenewReceptionShowcase />
        </div>
      </div>

      <div className="relative flex min-h-dvh w-full items-center justify-center px-6 py-6 lg:h-full lg:min-h-0 lg:px-10">
        {/* Pieza "linea": línea gris que separa el login del diseño (antes era el borde izquierdo de la columna) */}
        <div
          aria-hidden
          data-piece="linea"
          className="absolute inset-y-0 left-0 hidden w-[2px] bg-[#dadde1] lg:block"
          style={at("linea")}
        >
          {/* Zona ampliada para poder agarrar la línea con el mouse en el modo edición */}
          {editing && <span className="absolute inset-y-0 -left-2 w-5" />}
        </div>
      {/* Móvil: formas suaves de fondo con los tres colores de Renew, en dosis distintas (turquesa arriba, naranja abajo a la derecha, azul marino apenas insinuado) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden lg:hidden">
        <div
          className="absolute -left-28 -top-32 h-[22rem] w-[22rem] rounded-full"
          style={{ background: "color-mix(in srgb, var(--success) 11%, transparent)" }}
        />
        <div
          className="absolute -left-4 -top-44 h-[20rem] w-[20rem] rounded-full"
          style={{ background: "color-mix(in srgb, var(--success) 6%, transparent)" }}
        />
        <div
          className="absolute -bottom-24 -right-28 h-[19rem] w-[19rem] rounded-full"
          style={{ background: "color-mix(in srgb, #F06020 13%, transparent)" }}
        />
        <div
          className="absolute -bottom-36 -left-28 h-[16rem] w-[16rem] rounded-full"
          style={{ background: "color-mix(in srgb, var(--primary) 6%, transparent)" }}
        />
      </div>

      <div className="relative flex w-full max-w-[400px] flex-col items-center lg:h-[var(--art-h)] lg:justify-center lg:pt-[var(--art-pt)] lg:pb-[var(--art-pb)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/renew-symbol.svg" alt="Renew" className="h-[72px] w-auto lg:hidden [@media(max-height:680px)]:h-14" />

        {/* Móvil: equipo IA con la luz a su izquierda, y debajo el título */}
        <div className="mt-5 text-center lg:hidden">
          <div className="relative mx-auto w-fit">
            <StatusLed label="Tu equipo está trabajando" className="absolute right-full top-1/2 mr-3 -translate-y-1/2" />
            <ul aria-label="Equipo de la oficina" className="flex justify-center -space-x-3">
              {EMPLOYEES.map((e) => (
                <li key={e.id} className="rounded-full ring-[3px] ring-background" title={`${e.name} · ${e.role}`}>
                  <Thumb employee={e} size={48} />
                </li>
              ))}
            </ul>
          </div>
          <h1 className="mt-5 font-sans text-[28px] leading-[1.15] tracking-tight text-[color-mix(in_srgb,var(--primary)_22%,var(--foreground))] sm:text-3xl [@media(max-height:680px)]:mt-4 [@media(max-height:680px)]:text-2xl">
            <span className="block font-normal">Bienvenido a su</span>
            <span className="block font-semibold">
              recepción <span className="text-success">digital</span>
            </span>
          </h1>
          <p className="mt-2 text-base text-muted-foreground [@media(max-height:680px)]:hidden">Acceda para continuar</p>
        </div>

        {/* Escritorio: caras + estado + formulario, escalados juntos con la ventana. En móvil "contents" no genera caja. */}
        <div
          className="contents lg:flex lg:w-full lg:flex-col lg:items-center"
          style={{ transform: `scale(${scale})`, transformOrigin: "center", zIndex: 4, "--login-k": scale } as React.CSSProperties}
        >
        {/* Escritorio: caras del equipo + estado como etiqueta */}
        <div className="hidden w-full flex-col items-center text-center lg:flex">
          <h1 className="sr-only">Recepción digital de Renew</h1>
          <div data-piece="caras" style={at("caras")} className="relative">
            <StatusLed className="absolute right-full top-1/2 mr-3.5 -translate-y-1/2" />
            <ul aria-label="Equipo de la oficina" className="flex -space-x-2.5">
              {EMPLOYEES.map((e) => (
                <li key={e.id} className="rounded-full ring-[3px] ring-background" title={`${e.name} · ${e.role}`}>
                  <Thumb employee={e} size={46} />
                </li>
              ))}
            </ul>
          </div>
          <p data-piece="frase" style={at("frase")} className="mt-4 whitespace-nowrap text-2xl text-foreground xl:text-[27px]">
            tu equipo ya está{" "}
            <span
              className="rounded-lg px-2.5 py-0.5 font-medium text-white"
              style={{ background: "linear-gradient(180deg, #5fe77b, #22bd44)" }}
            >
              trabajando
            </span>
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          data-piece="formulario"
          style={at("formulario")}
          className="mt-5 w-full space-y-4 rounded-[28px] border border-border/60 bg-card p-6 shadow-float lg:mt-8 lg:space-y-5 lg:rounded-2xl lg:border-border lg:p-8 [@media(max-height:680px)]:mt-4 max-lg:[@media(max-height:680px)]:space-y-3 max-lg:[@media(max-height:680px)]:p-5"
        >
          <div className="space-y-1.5">
            <label htmlFor="email" className="flex items-center gap-2.5 pl-1 text-sm font-medium text-foreground lg:block lg:pl-0">
              <Mail aria-hidden className="h-[18px] w-[18px] text-primary/70 lg:hidden" />
              Correo electrónico
            </label>
            <input
              ref={emailRef}
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              disabled={loading}
              onChange={(e) => {
                setEmail(e.target.value)
                if (errors.email) setErrors((p) => ({ ...p, email: undefined }))
              }}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "email-error" : undefined}
              className={inputClass(!!errors.email)}
              placeholder="nombre@renew.do"
            />
            {errors.email && (
              <p id="email-error" role="alert" className="text-xs text-destructive">
                {errors.email}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="flex items-center gap-2.5 pl-1 text-sm font-medium text-foreground lg:block lg:pl-0">
              <Lock aria-hidden className="h-[18px] w-[18px] text-primary/70 lg:hidden" />
              Contraseña
            </label>
            <div className="relative">
              <input
                ref={passwordRef}
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                disabled={loading}
                onChange={(e) => {
                  setPassword(e.target.value)
                  if (errors.password) setErrors((p) => ({ ...p, password: undefined }))
                }}
                onKeyDown={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                onBlur={() => setCapsLock(false)}
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? "password-error" : capsLock ? "password-caps" : undefined}
                className={`${inputClass(!!errors.password)} pr-12 lg:pr-11`}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                disabled={loading}
                aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                aria-pressed={showPassword}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-muted-foreground lg:right-1.5 lg:rounded-lg transition hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password ? (
              <p id="password-error" role="alert" className="text-xs text-destructive">
                {errors.password}
              </p>
            ) : (
              capsLock && (
                <p id="password-caps" className="text-xs text-warning-ink">
                  Bloq Mayús está activado.
                </p>
              )
            )}
          </div>

          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="press group flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 text-base font-semibold text-primary-foreground shadow-[0_10px_22px_-8px_rgb(32_48_112/0.55)] hover:opacity-90 disabled:opacity-70 lg:min-h-11 lg:rounded-xl lg:py-2.5 lg:text-sm lg:shadow-none"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Entrando…
              </>
            ) : (
              <>
                Entrar a la oficina
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </>
            )}
          </button>

          <p className="text-center text-xs leading-relaxed text-muted-foreground">
            Al continuar, acepta los{" "}
            <a href={LEGAL_PATH.terms} className="underline underline-offset-4 transition hover:text-foreground">
              Términos y Condiciones de Uso
            </a>{" "}
            y la{" "}
            <a href={LEGAL_PATH.privacy} className="underline underline-offset-4 transition hover:text-foreground">
              Política de Privacidad
            </a>
            .
          </p>
        </form>
        </div>

        {/* Móvil: firma de marca al pie (se oculta en pantallas bajas para que todo quepa sin desplazarse) */}
        <div aria-hidden className="mt-6 flex w-full items-center gap-4 lg:hidden [@media(max-height:780px)]:hidden">
          <span className="h-px flex-1 bg-border" />
          <span className="flex shrink-0 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/renew-symbol.svg" alt="" className="aspect-[99/193] h-8 w-auto shrink-0" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/renew-logotipo.webp" alt="" className="h-[18px] w-auto shrink-0" />
          </span>
          <span className="h-px flex-1 bg-border" />
        </div>

      </div>
      </div>
    </main>
  )
}
