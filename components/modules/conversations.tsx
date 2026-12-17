"use client"

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { LayoutGroup, MotionConfig, motion } from "motion/react"
import {
  Archive,
  ArrowLeft,
  CircleAlert,
  ExternalLink,
  Lock,
  MessageCircle,
  MessagesSquare,
  RefreshCw,
  SearchX,
} from "lucide-react"
import { useConversations } from "@/lib/hooks"
import { useRecordManagement } from "@/lib/record-management"
import { ArchivedButton, ArchivedList } from "./managed-records"
import { fadeUp, spring } from "@/lib/motion"
import { SwipeRow } from "./swipe-row"
import { EmptyState, Initials, SearchBox, Skeleton, type ChipOption } from "./shared"
import type { Conversation, ConversationMessage, ConversationStatus } from "@/lib/types"

const FILTERS = [
  { id: "all", label: "Todas" },
  { id: "valentina", label: "Valentina" },
  { id: "waiting-human", label: "Esperando a Renew" },
] as const

// Two modes only: Valentina is handling it, or it is waiting for someone at Renew.
// Conversations marked "resolved" in the data are shown under Valentina.
const isWaiting = (c: Conversation) => c.status === "waiting-human"
const matchesFilter = (c: Conversation, filter: string) =>
  filter === "all" || (filter === "waiting-human" ? isWaiting(c) : !isWaiting(c))

// The module is a window onto the inbox, not the inbox: it shows the conversations that
// matter most and sends people to WhatsApp to read the full history or to reply.
const PREVIEW_LIMIT = 5
const WHATSAPP_INBOX_URL = process.env.NEXT_PUBLIC_WHATSAPP_INBOX_URL ?? "https://web.whatsapp.com"
const FADE_MASK = "linear-gradient(to bottom, #000 calc(100% - 7rem), transparent)"

/**
 * Layout is decided by the room the module has, not by the device: the panel is
 * ~400–560 px wide beside the office on desktop and full width on tablets.
 * Below 640 px the inbox is a list that opens a conversation; from 640 px on it
 * is a list with the conversation beside it. The root is the `conv` container.
 */

/* ---------- Status ---------- */

// Colour only draws the eye where a person has to act ("Esperando").
const STATUS_META: Record<ConversationStatus, { label: string; dot: string; text: string }> = {
  attending: { label: "Valentina", dot: "bg-brand", text: "text-muted-foreground" },
  "waiting-human": { label: "Esperando a Renew", dot: "bg-warning", text: "font-medium text-warning-ink" },
  resolved: { label: "Valentina", dot: "bg-brand", text: "text-muted-foreground" },
}

function StatusLabel({ status }: { status: ConversationStatus }) {
  const meta = STATUS_META[status] ?? { label: status, dot: "bg-muted-foreground", text: "text-muted-foreground" }
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 text-xs ${meta.text}`}>
      <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${meta.dot}`} />
      <span className="truncate">{meta.label}</span>
    </span>
  )
}

/* ---------- Filters ---------- */

function FilterTabs({
  options,
  value,
  onChange,
}: {
  options: ChipOption[]
  value: string
  onChange: (id: string) => void
}) {
  const baseId = useId()

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return
    e.preventDefault()
    const current = options.findIndex((o) => o.id === value)
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? options.length - 1
          : (current + (e.key === "ArrowRight" ? 1 : -1) + options.length) % options.length
    onChange(options[next].id)
    document.getElementById(`${baseId}-${options[next].id}`)?.focus()
  }

  return (
    <LayoutGroup id="conversation-filters">
      <div
        role="tablist"
        aria-label="Filtrar conversaciones"
        onKeyDown={onKeyDown}
        className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)] gap-0.5 rounded-xl bg-secondary p-0.5"
      >
        {options.map((o) => {
          const active = o.id === value
          return (
            <button
              key={o.id}
              id={`${baseId}-${o.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(o.id)}
              className={`relative isolate flex min-h-12 min-w-0 flex-col items-center justify-center rounded-[10px] px-0.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="conversation-filter-pill"
                  transition={spring.snappy}
                  style={{ borderRadius: 10 }}
                  className="absolute inset-0 -z-10 bg-card shadow-soft dark:bg-input"
                />
              )}
              <span className="text-[15px] font-semibold leading-5 tabular-nums">{o.count}</span>
              <span className="max-w-full truncate text-xs font-medium leading-4 @max-[300px]/conv:text-[11px]">{o.label}</span>
            </button>
          )
        })}
      </div>
    </LayoutGroup>
  )
}

/* ---------- List ---------- */

function ConversationRow({
  conversation,
  selected,
  divider,
  onSelect,
}: {
  conversation: Conversation
  selected: boolean
  divider: boolean
  onSelect: () => void
}) {
  const latest = conversation.recentMessages?.[conversation.recentMessages.length - 1]

  return (
    <button
      type="button"
      id={`conversation-row-${conversation.id}`}
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={`relative flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
        selected ? "bg-brand/[0.08]" : "hover:bg-secondary/70"
      } ${divider && !selected ? "after:absolute after:bottom-0 after:left-[3.75rem] after:right-3 after:h-px after:bg-border/70" : ""}`}
    >
      <span className="shrink-0 rounded-full bg-card">
        <Initials name={conversation.patientName} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[15px] font-semibold leading-5">{conversation.patientName}</span>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{conversation.time}</span>
        </span>
        <span className="mt-0.5 block truncate text-[13px] leading-[18px] text-muted-foreground">
          {latest?.body ?? conversation.intent}
        </span>
        <span className="mt-1.5 flex items-center justify-between gap-2">
          <StatusLabel status={conversation.status} />
          <span className="inline-flex shrink-0 items-center gap-1 text-xs tabular-nums text-muted-foreground">
            <MessageCircle aria-hidden className="size-3.5" />
            {conversation.messages}
            <span className="sr-only"> mensajes</span>
          </span>
        </span>
      </span>
    </button>
  )
}

function ListSkeleton() {
  return (
    <div aria-busy="true" className="-mx-2">
      <p role="status" className="sr-only">
        Cargando…
      </p>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} aria-hidden className="flex items-start gap-3 px-3 py-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3 w-10" />
            </div>
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ---------- WhatsApp hand-off ---------- */

function WhatsAppHandoff({ faded }: { faded: boolean }) {
  return (
    <div className={`flex flex-col items-center px-4 pb-2 text-center ${faded ? "-mt-3" : "mt-4"}`}>
      <p className="text-[15px] font-semibold leading-5">¿Necesitas consultar el historial completo?</p>
      <p className="mt-1 max-w-[19rem] text-[13px] leading-5 text-muted-foreground">
        Para ver todos los mensajes o atender una conversación, continúa en WhatsApp.
      </p>
      <a
        href={WHATSAPP_INBOX_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="press mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground transition-colors duration-150 hover:bg-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
      >
        Abrir WhatsApp
        <ExternalLink aria-hidden className="size-4" />
        <span className="sr-only">(se abre en una pestaña nueva)</span>
      </a>
    </div>
  )
}

/* ---------- Conversation ---------- */

const ACTOR = {
  patient: { name: "Paciente", label: "text-muted-foreground", bubble: "border border-border bg-card" },
  valentina: { name: "Valentina", label: "text-brand-ink", bubble: "bg-brand/10" },
  human: { name: "Equipo Renew", label: "text-warning-ink", bubble: "bg-warning/15" },
} as const

interface MessageRun {
  actor: ConversationMessage["actor"]
  messages: ConversationMessage[]
}

/** Consecutive messages from the same sender share one name label. */
function groupMessages(messages: ConversationMessage[]): MessageRun[] {
  const runs: MessageRun[] = []
  for (const message of messages) {
    const last = runs[runs.length - 1]
    if (last && last.actor === message.actor) last.messages.push(message)
    else runs.push({ actor: message.actor, messages: [message] })
  }
  return runs
}

function MessageGroup({ run }: { run: MessageRun }) {
  const style = ACTOR[run.actor]
  const outgoing = run.actor !== "patient"

  return (
    <div className={`flex flex-col gap-1 ${outgoing ? "items-end" : "items-start"}`}>
      <p className={`px-1 text-xs font-medium ${style.label}`}>{style.name}</p>
      {run.messages.map((message, i) => (
        <div
          key={message.id}
          className={`max-w-[85%] rounded-[20px] px-3.5 py-2 ${style.bubble} ${
            i === run.messages.length - 1 ? (outgoing ? "rounded-br-md" : "rounded-bl-md") : ""
          }`}
        >
          <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.4]">{message.body}</p>
          <p className="mt-0.5 text-right text-xs tabular-nums text-muted-foreground">{message.time}</p>
        </div>
      ))}
    </div>
  )
}

function ConversationDetail({ conversation, onBack, onArchive }: { conversation: Conversation; onBack: () => void; onArchive: () => void }) {
  const messages = conversation.recentMessages ?? []
  const runs = useMemo(() => groupMessages(messages), [messages])
  const titleRef = useRef<HTMLHeadingElement>(null)

  // When the list is hidden (narrow layout) the clicked row disappears with it,
  // so keyboard and screen-reader focus moves to the conversation's title.
  useEffect(() => {
    const list = document.getElementById("conversation-list")
    if (list && getComputedStyle(list).display === "none") titleRef.current?.focus({ preventScroll: true })
  }, [conversation.id])

  return (
    <motion.section
      aria-label={`Conversación con ${conversation.patientName}`}
      variants={fadeUp}
      initial="hidden"
      animate="visible"
      className="-mx-5 -mt-4 flex min-h-[calc(100dvh_-_6rem)] flex-col @[640px]/conv:sticky @[640px]/conv:top-0 @[640px]/conv:mx-0 @[640px]/conv:mt-0 @[640px]/conv:h-[max(26rem,calc(100dvh_-_8rem))] @[640px]/conv:min-h-0 @[640px]/conv:overflow-hidden @[640px]/conv:rounded-2xl @[640px]/conv:border @[640px]/conv:border-border"
    >
      <header className="sticky -top-4 z-10 flex items-center gap-3 border-b border-border bg-card py-2.5 pl-3 pr-5 @[640px]/conv:static @[640px]/conv:px-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Volver a la bandeja"
          className="press -ml-1 flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground @[640px]/conv:hidden"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <Initials name={conversation.patientName} />
        <div className="min-w-0 flex-1">
          <h3 ref={titleRef} tabIndex={-1} className="truncate text-[15px] font-semibold leading-5 outline-none">
            {conversation.patientName}
          </h3>
          <p className="truncate text-[13px] leading-[18px] text-muted-foreground">{conversation.intent}</p>
        </div>
        <StatusLabel status={conversation.status} />
        {/* Mouse / trackpad: button. Touch: the same action lives in SwipeRow. */}
        <button
          type="button"
          onClick={onArchive}
          className="press inline-flex min-h-10 items-center gap-2 rounded-xl bg-signout px-3 text-xs font-semibold text-white hover:opacity-90 pointer-coarse:sr-only"
        >
          <Archive aria-hidden className="size-3.5" /> Archivar
        </button>
      </header>

      <div className="scroll-slim flex-1 bg-background px-5 py-4 @[640px]/conv:min-h-0 @[640px]/conv:overflow-y-auto @[640px]/conv:overscroll-y-contain @[640px]/conv:px-4">
        <p className="mb-4 text-center text-xs text-muted-foreground">Vista previa de mensajes recientes</p>
        {runs.length > 0 ? (
          <div className="space-y-4">
            {runs.map((run) => (
              <MessageGroup key={run.messages[0].id} run={run} />
            ))}
          </div>
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">
            Todavía no hay mensajes disponibles para esta conversación.
          </p>
        )}
      </div>

      <footer className="flex items-start gap-3 border-t border-border bg-card px-5 py-3 @[640px]/conv:px-4">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 text-[13px] leading-5">
          <p className="font-medium">Esta vista es de solo lectura. No puedes enviar mensajes desde Oficina IA.</p>
          <p className="text-muted-foreground">
            El historial completo y las respuestas se gestionan desde WhatsApp Business.
          </p>
        </div>
      </footer>
    </motion.section>
  )
}

/* ---------- Module ---------- */

export function ConversationsModule() {
  const { data, isLoading, error, mutate } = useConversations()
  const { isManaged, archive, isLoading: recordsLoading } = useRecordManagement()
  const [showArchived, setShowArchived] = useState(false)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<string>("all")
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const visibleData = useMemo(
    () => data?.filter((item) => !isManaged("conversation", item.id)),
    [data, isManaged],
  )

  const options = useMemo(
    () =>
      FILTERS.map((f) => ({
        ...f,
        count: !visibleData ? 0 : visibleData.filter((c) => matchesFilter(c, f.id)).length,
      })),
    [visibleData],
  )

  // Archived ones are still counted in Métricas; say so to reconcile both totals.
  const hiddenCount = (data?.length ?? 0) - (visibleData?.length ?? 0)

  const filtered = useMemo(() => {
    if (!visibleData) return []
    const q = query.trim().toLowerCase()
    return visibleData.filter(
      (c) =>
        matchesFilter(c, filter) &&
        (!q || c.patientName.toLowerCase().includes(q) || c.intent.toLowerCase().includes(q)),
    )
  }, [visibleData, query, filter])

  // People waiting for a human come first (order is otherwise untouched), then cap the preview.
  const preview = useMemo(
    () => [...filtered.filter(isWaiting), ...filtered.filter((c) => !isWaiting(c))].slice(0, PREVIEW_LIMIT),
    [filtered],
  )
  const hasMore = filtered.length > PREVIEW_LIMIT

  const selected = preview.find((c) => c.id === selectedId) ?? null

  // Back to the list: keyboard focus returns to the row that was open.
  function closeConversation() {
    const id = selectedId
    setSelectedId(null)
    requestAnimationFrame(() => document.getElementById(`conversation-row-${id}`)?.focus())
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="@container/conv">
        <div className="grid gap-4 @[640px]/conv:grid-cols-[minmax(17rem,19rem)_minmax(0,1fr)]">
          <div id="conversation-list" className={`min-w-0 ${selected ? "hidden @[640px]/conv:block" : "block"}`}>
            <div className="sticky -top-4 z-10 -mx-5 -mt-4 space-y-3 border-b border-border/60 bg-card px-5 pb-3 pt-4 @[640px]/conv:mx-0 @[640px]/conv:px-0">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <SearchBox value={query} onChange={setQuery} placeholder="Buscar paciente o motivo…" />
                </div>
                <ArchivedButton
                  kind="conversation"
                  active={showArchived}
                  onClick={() => {
                    setShowArchived((v) => !v)
                    setSelectedId(null)
                  }}
                />
              </div>
              <FilterTabs
                options={options}
                value={showArchived ? "" : filter}
                onChange={(value) => {
                  setShowArchived(false)
                  setFilter(value)
                  setSelectedId(null)
                }}
              />
              {hiddenCount > 0 && !recordsLoading && (
                <p className="text-center text-xs text-muted-foreground">
                  Más {hiddenCount} archivadas ({data?.length} en total)
                </p>
              )}
            </div>

            <div className="mt-2">
              {showArchived ? (
                <ArchivedList kind="conversation" />
              ) : (isLoading && !data) || recordsLoading ? (
                <ListSkeleton />
              ) : error && !data ? (
                <EmptyState
                  icon={CircleAlert}
                  title="No se pudieron cargar las conversaciones"
                  description="Vuelve a intentarlo en unos segundos."
                  action={{ label: "Reintentar", icon: RefreshCw, onClick: () => void mutate() }}
                />
              ) : visibleData && visibleData.length === 0 ? (
                <EmptyState
                  icon={MessagesSquare}
                  title="Aún no hay conversaciones"
                  description="Cuando la recepción digital atienda a alguien, la conversación aparecerá aquí."
                  action={{ label: "Actualizar", icon: RefreshCw, onClick: () => void mutate() }}
                />
              ) : filtered.length === 0 ? (
                <EmptyState
                  icon={SearchX}
                  title="Sin resultados"
                  description="Ninguna conversación coincide con la búsqueda o el filtro."
                  action={{
                    label: "Limpiar filtros",
                    onClick: () => {
                      setQuery("")
                      setFilter("all")
                    },
                  }}
                />
              ) : (
                <>
                  <p role="status" className="sr-only">
                    {preview.length} {preview.length === 1 ? "conversación" : "conversaciones"}
                  </p>
                  <div
                    className="-mx-2"
                    style={hasMore ? { maskImage: FADE_MASK, WebkitMaskImage: FADE_MASK } : undefined}
                  >
                    {preview.map((conversation, index) => (
                      <SwipeRow
                        key={conversation.id}
                        actions={[
                          { id: "archive", label: "Archivar", icon: Archive, onSelect: () => void archive("conversation", conversation), tone: "danger" },
                        ]}
                      >
                        <ConversationRow
                          conversation={conversation}
                          selected={selectedId === conversation.id}
                          divider={index < preview.length - 1}
                          onSelect={() => setSelectedId(conversation.id)}
                        />
                      </SwipeRow>
                    ))}
                  </div>
                  <WhatsAppHandoff faded={hasMore} />
                </>
              )}
            </div>
          </div>

          <div className={selected ? "block" : "hidden @[640px]/conv:block"}>
            {selected ? (
              <ConversationDetail key={selected.id} conversation={selected} onBack={closeConversation} onArchive={() => void archive("conversation", selected)} />
            ) : (
              <div className="sticky top-0 h-[max(26rem,calc(100dvh_-_8rem))] flex-col items-center justify-center rounded-2xl bg-secondary/50 px-6 text-center @[640px]/conv:flex">
                <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-card text-muted-foreground shadow-soft">
                  <MessagesSquare aria-hidden className="size-5" />
                </div>
                <p className="text-[15px] font-semibold">Selecciona una conversación</p>
                <p className="mt-1 max-w-[240px] text-[13px] leading-5 text-muted-foreground">
                  Aquí podrás revisar los mensajes recientes de cada paciente.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </MotionConfig>
  )
}
