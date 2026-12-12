"use client"

import { useMemo, useState } from "react"
import {
  ArrowLeft,
  Bot,
  CheckCheck,
  CircleAlert,
  ExternalLink,
  Headset,
  MessageCircle,
  MessagesSquare,
  RefreshCw,
  Search,
  SearchX,
  UserRound,
} from "lucide-react"
import { useConversations } from "@/lib/hooks"
import { useRecordManagement } from "@/lib/record-management"
import { SwipeRow } from "./swipe-row"
import {
  EmptyState,
  FilterChips,
  Initials,
  RowCard,
  SearchBox,
  SkeletonList,
  StatusPill,
  Toolbar,
} from "./shared"
import type { Conversation, ConversationMessage } from "@/lib/types"

const FILTERS = [
  { id: "all", label: "Todas" },
  { id: "attending", label: "Atendiendo" },
  { id: "waiting-human", label: "Esperando" },
  { id: "resolved", label: "Resueltas" },
] as const

function MessageBubble({ message }: { message: ConversationMessage }) {
  const isPatient = message.actor === "patient"
  const isHuman = message.actor === "human"

  return (
    <div className={`flex ${isPatient ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 ${isPatient
        ? "rounded-tl-md border border-border bg-card"
        : isHuman
          ? "rounded-tr-md bg-amber-50 text-stone-800 dark:bg-amber-950/40 dark:text-amber-100"
          : "rounded-tr-md bg-brand/10 text-foreground"
      }`}>
        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-65">
          {isPatient ? <UserRound className="size-3" /> : isHuman ? <Headset className="size-3" /> : <Bot className="size-3" />}
          {isPatient ? "Paciente" : isHuman ? "Equipo Renew" : "Valentina"}
        </div>
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.body}</p>
        <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] opacity-55">
          <span>{message.time}</span>
          {!isPatient && <CheckCheck className="size-3" />}
        </div>
      </div>
    </div>
  )
}

function ConversationDetail({
  conversation,
  onBack,
}: {
  conversation: Conversation
  onBack: () => void
}) {
  const messages = conversation.recentMessages ?? []

  return (
    <section className="flex min-h-[480px] flex-col overflow-hidden rounded-2xl border border-border bg-background">
      <header className="flex items-center gap-3 border-b border-border px-3 py-3">
        <button
          onClick={onBack}
          aria-label="Volver a la bandeja"
          className="press flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary md:hidden"
        >
          <ArrowLeft className="size-4" />
        </button>
        <Initials name={conversation.patientName} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{conversation.patientName}</p>
          <p className="truncate text-xs text-muted-foreground">{conversation.intent}</p>
        </div>
        <StatusPill status={conversation.status} />
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto bg-secondary/20 px-3 py-4 sm:px-4">
        <div className="mx-auto mb-4 max-w-[250px] rounded-full bg-card px-3 py-1.5 text-center text-[10px] text-muted-foreground shadow-sm">
          Vista previa de mensajes recientes
        </div>
        {messages.length > 0 ? (
          messages.map((message) => <MessageBubble key={message.id} message={message} />)
        ) : (
          <div className="py-12 text-center text-sm text-muted-foreground">
            Todavía no hay mensajes disponibles para esta conversación.
          </div>
        )}
        <div className="relative mt-5 overflow-hidden rounded-xl border border-dashed border-border bg-card/80 px-4 py-4 text-center">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-background/90 to-transparent" />
          <p className="text-xs font-semibold">¿Necesitas revisar mensajes anteriores?</p>
          <p className="mt-1 text-xs text-muted-foreground">
            El historial completo y las respuestas se gestionan desde WhatsApp Business.
          </p>
          <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-xs font-medium text-muted-foreground">
            <ExternalLink className="size-3.5" />
            Acceso a WhatsApp pendiente de conectar
          </div>
        </div>
      </div>

      <footer className="border-t border-border bg-card px-3 py-3">
        <p className="text-center text-xs text-muted-foreground">
          Esta vista es de solo lectura. No puedes enviar mensajes desde Oficina IA.
        </p>
      </footer>
    </section>
  )
}

function ConversationRow({
  conversation,
  selected,
  onSelect,
}: {
  conversation: Conversation
  selected: boolean
  onSelect: () => void
}) {
  const latest = conversation.recentMessages?.[conversation.recentMessages.length - 1]

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`press w-full rounded-xl border p-3 text-left transition-colors ${selected
        ? "border-brand/40 bg-brand/5"
        : "border-border bg-card hover:bg-secondary/60"
      }`}
    >
      <div className="flex items-start gap-3">
        <Initials name={conversation.patientName} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-sm font-semibold">{conversation.patientName}</p>
            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{conversation.time}</span>
          </div>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {latest?.body ?? conversation.intent}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <StatusPill status={conversation.status} />
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
              <MessageCircle className="size-3" />
              {conversation.messages}
            </span>
          </div>
        </div>
      </div>
    </button>
  )
}

export function ConversationsModule() {
  const { data, isLoading, error, mutate } = useConversations()
  const { isManaged, archive, moveToTrash, isLoading: recordsLoading } = useRecordManagement()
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
        count: !visibleData ? 0 : f.id === "all" ? visibleData.length : visibleData.filter((c) => c.status === f.id).length,
      })),
    [visibleData],
  )

  const filtered = useMemo(() => {
    if (!visibleData) return []
    const q = query.trim().toLowerCase()
    return visibleData.filter(
      (c) =>
        (filter === "all" || c.status === filter) &&
        (!q || c.patientName.toLowerCase().includes(q) || c.intent.toLowerCase().includes(q)),
    )
  }, [visibleData, query, filter])

  const selected = filtered.find((c) => c.id === selectedId) ?? null

  return (
    <div>
      <div className="mb-3 rounded-xl border border-amber-200/70 bg-amber-50/70 px-3 py-2.5 dark:border-amber-900/60 dark:bg-amber-950/20">
        <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
          Vista preliminar · Datos de demostración. La conexión con YCloud aún no está activa.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className={selected ? "hidden md:block" : "block"}>
          <Toolbar>
            <SearchBox value={query} onChange={setQuery} placeholder="Buscar paciente o motivo..." />
            <FilterChips options={options} value={filter} onChange={(value) => { setFilter(value); setSelectedId(null) }} />
          </Toolbar>

          {(isLoading && !data) || recordsLoading ? (
            <SkeletonList />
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
              action={{ label: "Limpiar filtros", onClick: () => { setQuery(""); setFilter("all") } }}
            />
          ) : (
            <div className="space-y-2">
              {filtered.map((conversation) => (
                <SwipeRow
                  key={conversation.id}
                  actions={[
                    { id: "archive", label: "Archivar", icon: MessageCircle, onSelect: () => void archive("conversation", conversation), tone: "brand" },
                    { id: "trash", label: "Eliminar", icon: MessageCircle, onSelect: () => void moveToTrash("conversation", conversation), tone: "danger" },
                  ]}
                >
                  <ConversationRow
                    conversation={conversation}
                    selected={selectedId === conversation.id}
                    onSelect={() => setSelectedId(conversation.id)}
                  />
                </SwipeRow>
              ))}
            </div>
          )}
        </div>

        <div className={selected ? "block" : "hidden md:block"}>
          {selected ? (
            <ConversationDetail conversation={selected} onBack={() => setSelectedId(null)} />
          ) : (
            <div className="hidden min-h-[480px] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-secondary/20 px-6 text-center md:flex">
              <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-card text-muted-foreground shadow-sm">
                <MessagesSquare className="size-5" />
              </div>
              <p className="text-sm font-semibold">Selecciona una conversación</p>
              <p className="mt-1 max-w-[240px] text-xs text-muted-foreground">
                Aquí podrás revisar los mensajes recientes de cada paciente.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
