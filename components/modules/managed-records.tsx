"use client"

import { Archive, MessageSquare, RotateCcw, Trash2, UserRoundCheck } from "lucide-react"
import { useRecordManagement, type ManagedRecord, type RecordKind } from "@/lib/record-management"

function recordTitle(record: ManagedRecord) {
  return record.data?.patientName ?? "Elemento"
}

function recordDetail(record: ManagedRecord) {
  if (!record.data) return ""
  return record.kind === "conversation"
    ? (record.data as Extract<NonNullable<ManagedRecord["data"]>, { intent: string }>).intent
    : (record.data as Extract<NonNullable<ManagedRecord["data"]>, { reason: string }>).reason
}

/**
 * Button for the top of Conversaciones / Escalamientos that opens the archived
 * items of that module. Archived items can only be restored, never deleted.
 */
export function ArchivedButton({
  kind,
  active,
  onClick,
}: {
  kind: RecordKind
  active: boolean
  onClick: () => void
}) {
  const { records } = useRecordManagement()
  const count = records.filter((record) => record.kind === kind).length
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={`Archivados (${count})`}
      title="Archivados"
      className={`press relative flex size-11 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        active ? "border-transparent bg-secondary text-foreground" : "border-input bg-background text-muted-foreground hover:bg-secondary hover:text-foreground"
      }`}
    >
      <Trash2 aria-hidden className="size-[18px]" />
      {count > 0 && (
        <span aria-hidden className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-foreground px-1 text-center text-[10px] font-semibold leading-[18px] tabular-nums text-background">
          {count}
        </span>
      )}
    </button>
  )
}

/** Archived items of one module. The only action is restore. */
export function ArchivedList({ kind }: { kind: RecordKind }) {
  const { records, isLoading, restore } = useRecordManagement()
  const items = records.filter((record) => record.kind === kind).sort((a, b) => b.movedAt - a.movedAt)
  const plural = kind === "conversation" ? "conversaciones" : "escalamientos"

  if (isLoading) {
    return <div className="flex min-h-52 items-center justify-center text-sm text-muted-foreground" aria-busy="true">Cargando archivados…</div>
  }

  if (items.length === 0) {
    return (
      <div className="flex min-h-[min(40vh,20rem)] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-raised px-6 py-10 text-center">
        <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground"><Archive aria-hidden className="size-5" /></span>
        <h3 className="font-serif text-xl font-medium">Todavía no hay archivados</h3>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">Las {plural} que archives aparecerán aquí y podrás restaurarlas.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {items.length} {items.length === 1 ? "archivado" : "archivados"}
      </p>
      {items.map((record) => {
        if (!record.data) return null
        const Icon = record.kind === "conversation" ? MessageSquare : UserRoundCheck
        return (
          <article key={record.key} className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card p-4 sm:flex-row sm:items-center">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-brand-ink"><Icon aria-hidden className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-sm font-semibold">{recordTitle(record)}</h3>
              <p className="mt-1 truncate text-xs text-muted-foreground">{recordDetail(record)}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">Archivado el {new Date(record.movedAt).toLocaleDateString("es-DO", { dateStyle: "medium" })}</p>
            </div>
            <button
              onClick={() => void restore(record)}
              className="press inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold hover:bg-secondary"
            >
              <RotateCcw aria-hidden className="size-3.5" /> Restaurar
            </button>
          </article>
        )
      })}
    </div>
  )
}
