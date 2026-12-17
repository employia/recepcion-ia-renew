"use client"

import {
  BarChart3,
  Building2,
  ChartNoAxesColumn,
  CircleAlert,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  Hand,
  MessageCircle,
  RefreshCw,
  Send,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react"
import { MotionConfig, animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts"
import { NO_BRANCH_LABEL } from "@/lib/employees"
import { useMetrics } from "@/lib/hooks"
import { useApp } from "@/lib/store"
import { fadeUp, tween } from "@/lib/motion"
import { useTheme } from "@/lib/theme"
import type { BranchMetric, EscalationTrigger, MetricPoint } from "@/lib/types"
import { cn } from "@/lib/utils"
import { EmptyState, Skeleton } from "./shared"

// Recharts renders these as SVG presentation attributes, where CSS custom
// properties (var(--x)) do NOT resolve, so each theme has explicit colors that
// mirror the chart tokens in globals.css.
const PALETTE = {
  light: {
    green: "#2f9e62",
    greenSoft: "#cdeadb",
    axis: "#66666c",
    grid: "#e3e3e8",
    cursor: "#efeff2",
    track: "#e3e3e8",
  },
  dark: {
    green: "#5cc98a",
    greenSoft: "#35574a",
    axis: "#b3aea3",
    grid: "#3f3d39",
    cursor: "#353330",
    track: "#3f3d39",
  },
}
type Palette = (typeof PALETTE)["light"]

const TRIGGER_LABEL: Record<EscalationTrigger, string> = {
  "explicit-request": "Petición del paciente",
  complaint: "Queja",
  "failed-attempts": "Dos intentos fallidos",
}

const EASE_OUT = [0.32, 0.72, 0, 1] as const
const NBSP = "\u00a0"

// ---------------------------------------------------------------- formatting

function formatCount(n: number | null) {
  return n === null ? "—" : n.toLocaleString("es")
}

/** "45 s", "2 min 5 s", "1 h 10 min": plain words instead of raw seconds. */
function formatDuration(n: number | null) {
  if (n === null) return "—"
  if (n < 60) return `${n}${NBSP}s`
  const minutes = Math.floor(n / 60)
  const seconds = n % 60
  if (minutes < 60) return seconds ? `${minutes}${NBSP}min ${seconds}${NBSP}s` : `${minutes}${NBSP}min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours}${NBSP}h ${rest}${NBSP}min` : `${hours}${NBSP}h`
}

// -------------------------------------------------------------------- module

export function MetricsModule() {
  const { data, isLoading, error, mutate } = useMetrics()
  const C = PALETTE[useTheme().resolved]
  const { moduleSection, clearModuleSection } = useApp()
  const reduceMotion = useReducedMotion()

  // Opened from an employee's profile (e.g. Elena → Citas): scroll to that
  // section once the data, and so the section, is on screen.
  useEffect(() => {
    if (!moduleSection || !data) return
    const frame = requestAnimationFrame(() => {
      document.getElementById(moduleSection)?.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" })
      clearModuleSection()
    })
    return () => cancelAnimationFrame(frame)
  }, [moduleSection, data, reduceMotion, clearModuleSection])

  if (isLoading && data === undefined) return <MetricsSkeleton />

  if (error) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="No se pudieron cargar las métricas"
        description="Vuelve a intentarlo en unos minutos."
        action={{ label: "Reintentar", icon: RefreshCw, onClick: () => void mutate() }}
      />
    )
  }

  if (!data) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Todavía no hay actividad"
        description="Cuando los pacientes escriban por WhatsApp, aquí verás cómo va todo."
        action={{ label: "Actualizar", icon: RefreshCw, onClick: () => void mutate() }}
      />
    )
  }

  const { activity, valentina, attention, performance, escalations, appointments, branches, trends } = data
  const triggers = escalations.byTrigger.map((p) => ({ ...p, label: TRIGGER_LABEL[p.label as EscalationTrigger] ?? p.label }))

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className="space-y-7"
        initial="hidden"
        animate="visible"
        variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.04 } } }}
      >
        <Block>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Resumen</h3>
            <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              Últimos 30 días
            </span>
          </div>
          <Hero chats={activity.conversations} unescalated={performance.unescalated} />
        </Block>

        <Block title="Mensajes de pacientes">
          <div className="grid grid-cols-2 gap-2.5">
            <Kpi
              icon={MessageCircle}
              tone="brand"
              label="Mensajes recibidos"
              value={activity.received}
              format={formatCount}
              hint="Solo lo que escriben los pacientes"
            />
            <Kpi
              icon={Clock}
              tone="green"
              label="Tiempo en responder"
              value={attention.avgResponseSeconds}
              format={formatDuration}
              hint="En promedio"
            />
          </div>
          <TrendChart label="Mensajes de pacientes · últimos 7 días" points={trends.weekly} colors={C} highlightLast unit="mensajes" />
        </Block>

        <Block title="Citas" id="metrics-appointments">
          {appointments.total === null ? (
            <div className="rounded-2xl border border-border/60 bg-card p-4">
              <NoData message="Aún no se registran citas agendadas por Valentina" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <Kpi
                  icon={CalendarCheck}
                  tone="green"
                  label="Citas totales"
                  value={appointments.total}
                  format={formatCount}
                  hint="Todas las que agendó Valentina"
                />
                <AppointmentsKpi active={appointments.active} done={appointments.expired ?? null} />
                <Kpi
                  icon={RefreshCw}
                  tone="muted"
                  label="Citas reprogramadas"
                  value={appointments.rescheduled}
                  format={formatCount}
                  hint="Cambiaron de fecha u hora"
                />
                <Kpi
                  icon={CalendarX}
                  tone="warning"
                  label="Citas canceladas"
                  value={appointments.cancelled}
                  format={formatCount}
                  hint="Ya no se van a realizar"
                />
              </div>
              <RankedList label="Por servicio" points={appointments.byService} empty="Aún no hay servicios" colors={C} />
              <TrendChart label="Citas creadas · últimos 7 días" points={appointments.weekly} colors={C} highlightLast unit="citas" />
            </>
          )}
        </Block>

        <Block title="Escalamientos">
          <div className="grid grid-cols-2 gap-2.5">
            <Kpi
              icon={Hand}
              tone="warning"
              label="Pasados a una persona"
              value={escalations.total}
              format={formatCount}
              hint="Pidieron hablar con alguien del equipo"
            />
            <Kpi
              icon={RefreshCw}
              tone="green"
              label="Retomados por Valentina"
              value={escalations.resumed}
              format={formatCount}
              hint="Volvió a atender la conversación tras pasarla al equipo"
            />
          </div>
          <RankedList label="Por motivo" points={triggers} empty="Aún no hay escalamientos" colors={C} />
        </Block>

        <Block title="Por sucursal">
          <BranchList branches={branches} colors={C} />
        </Block>

        <Block title="Cómo atiende Valentina">
          <div className="grid grid-cols-2 gap-2.5">
            <Kpi
              icon={Send}
              tone="green"
              label="Mensajes enviados"
              value={valentina.sent}
              format={formatCount}
              hint="Respuestas de Valentina, aparte"
            />
            <Kpi
              icon={TriangleAlert}
              tone="muted"
              label="Fallos"
              value={performance.errors}
              format={formatCount}
              hint={performance.errors === null ? "Aún no se registran" : undefined}
            />
          </div>
        </Block>

        <Block title="Mensajes de Valentina">
          <TrendChart label="Enviados por Valentina · últimos 7 días" points={valentina.weekly} colors={C} highlightLast unit="mensajes" />
        </Block>

      </motion.div>
    </MotionConfig>
  )
}

// ---------------------------------------------------------------- structure

/** A titled group that fades in with its siblings (a short stagger, once). */
function Block({ title, id, children }: { title?: string; id?: string; children: ReactNode }) {
  return (
    <motion.section id={id} variants={fadeUp} className="scroll-mt-2 space-y-3">
      {title && <h3 className="text-sm font-semibold text-foreground">{title}</h3>}
      {children}
    </motion.section>
  )
}

const TONES = {
  brand: "bg-brand/10 text-brand-ink",
  green: "bg-green/15 text-green-ink",
  warning: "bg-warning/15 text-warning-ink",
  muted: "bg-secondary text-muted-foreground",
} as const

function Kpi({
  icon: Icon,
  tone,
  label,
  value,
  format,
  hint,
  bare,
}: {
  icon: LucideIcon
  tone: keyof typeof TONES
  label: string
  value: number | null
  format: (n: number | null) => string
  hint?: string
  /** No border or background: the content sits inside a card that someone else draws. */
  bare?: boolean
}) {
  return (
    <div className={cn("flex min-w-0 flex-col p-3.5", !bare && "rounded-xl border border-border/60 bg-card")}>
      <div className="flex items-center gap-2">
        <span aria-hidden className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", TONES[tone])}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        <p className="min-w-0 text-xs font-medium leading-4 text-muted-foreground">{label}</p>
      </div>
      <p className="mt-2.5 font-serif text-3xl font-medium tracking-tight">
        <AnimatedNumber value={value} format={format} />
      </p>
      {hint && <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{hint}</p>}
    </div>
  )
}

/**
 * "Citas vigentes" with a second slide to its right: "Citas cumplidas", the
 * scheduled appointments (not cancelled) whose date and time already passed.
 * Swipe on touch; the arrow and dots do the same for mouse users.
 */
function AppointmentsKpi({ active, done }: { active: number | null; done: number | null }) {
  const scroller = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const reduce = useReducedMotion()

  const slides = [
    { key: "active", icon: CalendarClock, tone: "brand", label: "Citas vigentes", value: active, hint: "Todavía por llegar" },
    { key: "done", icon: CircleCheck, tone: "green", label: "Citas cumplidas", value: done, hint: "Su horario ya pasó" },
  ] as const

  function goTo(i: number) {
    const el = scroller.current
    if (!el) return
    const next = Math.max(0, Math.min(slides.length - 1, i))
    el.scrollTo({ left: next * el.clientWidth, behavior: reduce ? "auto" : "smooth" })
  }

  return (
    <div className="relative flex min-w-0 flex-col rounded-xl border border-border/60 bg-card">
      <button
        type="button"
        aria-label={index === 0 ? "Ver citas cumplidas" : "Ver citas vigentes"}
        onClick={() => goTo(index === 0 ? 1 : 0)}
        className="absolute right-1.5 top-2.5 z-10 flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary"
      >
        {index === 0 ? <ChevronRight aria-hidden className="h-4 w-4" /> : <ChevronLeft aria-hidden className="h-4 w-4" />}
      </button>
      <div
        ref={scroller}
        role="group"
        aria-roledescription="carrusel"
        aria-label="Citas vigentes y cumplidas"
        onScroll={(e) => {
          const el = e.currentTarget
          setIndex(Math.round(el.scrollLeft / el.clientWidth))
        }}
        className="flex flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => (
          <div key={s.key} aria-label={`${s.label}, ${i + 1} de ${slides.length}`} className="w-full shrink-0 snap-center snap-always pr-5">
            <Kpi bare icon={s.icon} tone={s.tone} label={s.label} value={s.value} format={formatCount} hint={s.hint} />
          </div>
        ))}
      </div>
      <div className="flex justify-center gap-1.5 pb-2.5" aria-hidden>
        {slides.map((s, i) => (
          <span
            key={s.key}
            className={cn("h-1.5 rounded-full transition-all duration-300", i === index ? "w-4 bg-foreground/70" : "w-1.5 bg-border")}
          />
        ))}
      </div>
    </div>
  )
}

/**
 * Counts up once when the dashboard opens. Later refreshes swap the number
 * without animating, and Reduce Motion shows the final value straight away.
 */
function AnimatedNumber({ value, format }: { value: number | null; format: (n: number | null) => string }) {
  const reduce = useReducedMotion()
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => format(Math.round(v)))
  const played = useRef(false)

  useEffect(() => {
    if (value === null) return
    if (reduce || played.current) {
      mv.set(value)
      return
    }
    played.current = true
    const controls = animate(mv, value, { duration: 0.7, ease: EASE_OUT })
    return () => controls.stop()
  }, [value, reduce, mv])

  if (value === null) return <span className="tabular-nums">—</span>
  return <motion.span className="tabular-nums">{text}</motion.span>
}

/** The headline: how many conversations came in, with the WhatsApp mark. */
function Hero({ chats, unescalated }: { chats: number | null; unescalated: number | null }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-green/25 bg-gradient-to-br from-green/10 via-card to-card p-4">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">Conversaciones</p>
        <p className="mt-1 font-serif text-5xl font-medium tracking-tight">
          <AnimatedNumber value={chats} format={formatCount} />
        </p>
        <p className="mt-1.5 text-xs leading-4 text-muted-foreground">
          {unescalated == null ? "Pacientes que escribieron" : `Sin escalar a Renew ${unescalated.toLocaleString("es")}`}
        </p>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/whatsapp-icon.webp" alt="WhatsApp" width={72} height={72} className="h-[72px] w-[72px] shrink-0 rounded-[18px]" />
    </div>
  )
}

/**
 * Branches live in one swipeable card (one branch per slide, with arrows and dots for mouse users).
 * The unidentified group, when it has activity, sits below as its own card.
 */
function BranchList({ branches, colors: C }: { branches: BranchMetric[]; colors: Palette }) {
  const scroller = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const reduce = useReducedMotion()

  if (branches.length === 0) {
    return (
      <div className="rounded-2xl border border-border/60 bg-card p-4">
        <NoData message="Aún no hay conversaciones con sucursal" />
      </div>
    )
  }

  const named = branches.filter((b) => b.label !== NO_BRANCH_LABEL)
  const unassigned = branches.find((b) => b.label === NO_BRANCH_LABEL)
  const current = Math.min(index, Math.max(named.length - 1, 0))

  function goTo(i: number) {
    const el = scroller.current
    if (!el) return
    const next = Math.max(0, Math.min(named.length - 1, i))
    el.scrollTo({ left: next * el.clientWidth, behavior: reduce ? "auto" : "smooth" })
  }

  return (
    <div className="space-y-2.5">
      {named.length > 0 && (
        <div className="rounded-2xl border border-border/60 bg-card pb-3 pt-4">
          <div className="mb-3 flex items-center justify-between gap-2 px-4">
            <p className="flex min-w-0 items-center gap-1.5 text-xs font-semibold">
              <Building2 aria-hidden className="h-3.5 w-3.5 shrink-0" style={{ color: C.green }} />
              <span className="truncate">{named[current]?.label}</span>
            </p>
            {named.length > 1 && (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label="Sucursal anterior"
                  disabled={current === 0}
                  onClick={() => goTo(current - 1)}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary disabled:opacity-30"
                >
                  <ChevronLeft aria-hidden className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Sucursal siguiente"
                  disabled={current === named.length - 1}
                  onClick={() => goTo(current + 1)}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary disabled:opacity-30"
                >
                  <ChevronRight aria-hidden className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
          <div
            ref={scroller}
            role="group"
            aria-roledescription="carrusel"
            aria-label="Métricas por sucursal"
            onScroll={(e) => {
              const el = e.currentTarget
              setIndex(Math.round(el.scrollLeft / el.clientWidth))
            }}
            className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {named.map((b, i) => (
              <div
                key={b.label}
                aria-label={`${b.label}, ${i + 1} de ${named.length}`}
                className="w-full shrink-0 snap-center snap-always px-4"
              >
                <BranchStats branch={b} />
              </div>
            ))}
          </div>
          {named.length > 1 && (
            <div className="mt-3 flex justify-center gap-1.5" aria-hidden>
              {named.map((b, i) => (
                <span
                  key={b.label}
                  className={cn(
                    "h-1.5 rounded-full transition-all duration-300",
                    i === current ? "w-4 bg-foreground/70" : "w-1.5 bg-border",
                  )}
                />
              ))}
            </div>
          )}
        </div>
      )}
      {unassigned && (
        <div className="rounded-2xl border border-border/60 bg-card p-4">
          <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold">
            <Building2 aria-hidden className="h-3.5 w-3.5 text-muted-foreground" />
            {unassigned.label}
          </p>
          <BranchStats branch={unassigned} />
        </div>
      )}
    </div>
  )
}

const BRANCH_ROWS = [
  { key: "conversations", label: "Conversaciones" },
  { key: "messages", label: "Mensajes" },
  { key: "escalations", label: "Escalamientos" },
  { key: "appointments", label: "Citas" },
] as const

function BranchStats({ branch }: { branch: BranchMetric }) {
  return (
    <dl className="grid grid-cols-4 gap-2 text-center">
      {BRANCH_ROWS.map((r) => (
        <div key={r.key} className="min-w-0">
          <dd className="font-serif text-xl font-medium tabular-nums">{branch[r.key].toLocaleString("es")}</dd>
          <dt className="mt-0.5 truncate text-[10px] leading-3 text-muted-foreground">{r.label}</dt>
        </div>
      ))}
    </dl>
  )
}

function ChartCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-4">
      <p className="mb-1 text-xs font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  )
}

/** Same height as a chart, so a chart without data does not collapse the card. */
function NoData({ message }: { message: string }) {
  return (
    <div className="flex h-[96px] flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-muted-foreground">
      <ChartNoAxesColumn aria-hidden className="h-4 w-4 opacity-60" />
      {message}
    </div>
  )
}

/** Mirrors the dashboard (summary card, KPIs, chart cards) while data loads. */
function MetricsSkeleton() {
  return (
    <div aria-busy="true" className="space-y-7">
      <p role="status" className="sr-only">
        Cargando métricas…
      </p>
      <div aria-hidden className="space-y-3">
        <Skeleton className="h-3.5 w-24" />
        <div className="flex items-center justify-between rounded-2xl border border-border/60 bg-card p-4">
          <div className="space-y-2.5">
            <Skeleton className="h-2.5 w-12" />
            <Skeleton className="h-11 w-24" />
            <Skeleton className="h-2.5 w-32" />
          </div>
          <Skeleton className="h-[88px] w-[88px] rounded-full" />
        </div>
      </div>
      {[0, 1].map((section) => (
        <div key={section} aria-hidden className="space-y-3">
          <Skeleton className="h-3.5 w-28" />
          <div className="grid grid-cols-2 gap-2.5">
            {[0, 1].map((i) => (
              <div key={i} className="rounded-xl border border-border/60 bg-card p-3.5">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="mt-3 h-7 w-14" />
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-border/60 bg-card p-4">
            <Skeleton className="mb-3 h-2.5 w-28" />
            <Skeleton className="h-[110px] w-full rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  )
}

function RankedList({
  label,
  icon: Icon,
  points,
  empty,
  colors: C,
}: {
  label: string
  icon?: LucideIcon
  points: MetricPoint[]
  empty: string
  colors: Palette
}) {
  const max = points.reduce((m, p) => Math.max(m, p.value), 0)
  const total = points.reduce((sum, p) => sum + p.value, 0)
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-4">
      <p className="mb-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {Icon && <Icon aria-hidden className="h-3.5 w-3.5" />}
        {label}
      </p>
      {points.length === 0 ? (
        <NoData message={empty} />
      ) : (
        <ul className="space-y-3">
          {points.map((p) => (
            <li key={p.label}>
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="min-w-0 truncate font-medium">{p.label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  <span className="font-semibold text-foreground">{p.value.toLocaleString("es")}</span>
                  {total > 0 && ` · ${Math.round((p.value / total) * 100)}%`}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <motion.div
                  className="h-full origin-left rounded-full"
                  style={{ width: `${max > 0 ? (p.value / max) * 100 : 0}%`, backgroundColor: C.green }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={tween.base}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function TrendChart({
  label,
  points,
  colors: C,
  highlightLast,
  unit,
  labelPrefix,
}: {
  label: string
  points: MetricPoint[]
  colors: Palette
  highlightLast?: boolean
  unit: string
  labelPrefix?: string
}) {
  return (
    <ChartCard label={label}>
      {points.length > 0 ? (
        <ResponsiveContainer width="100%" height={120}>
          <BarChart data={points} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: C.axis }} />
            <Tooltip
              animationDuration={250}
              content={<MiniTooltip unit={unit} labelPrefix={labelPrefix} />}
              cursor={{ fill: C.cursor }}
            />
            <Bar dataKey="value" animationDuration={300} radius={[5, 5, 0, 0]}>
              {points.map((p, i) => (
                <Cell key={`${p.label}-${i}`} fill={highlightLast && i === points.length - 1 ? C.green : C.greenSoft} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <NoData message="Aún no hay mensajes en este período" />
      )}
    </ChartCard>
  )
}

interface MiniTooltipProps {
  active?: boolean
  payload?: { value: number }[]
  label?: string
  unit: string
  labelPrefix?: string
}

function MiniTooltip({ active, payload, label, unit, labelPrefix }: MiniTooltipProps) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-soft">
      <span className="text-[11px] text-muted-foreground">
        {labelPrefix}
        {label}
      </span>
      <div className="font-semibold tabular-nums">
        {payload[0].value.toLocaleString("es")}
        {NBSP}
        {unit}
      </div>
    </div>
  )
}
