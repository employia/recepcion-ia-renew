"use client"

import { useEffect, useMemo, useState } from "react"
import {
  Archive,
  Building2,
  ChevronDown,
  CircleAlert,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  RotateCcw,
  SearchX,
  UserRoundCheck,
} from "lucide-react"
import { useEscalations } from "@/lib/hooks"
import { useRecordManagement } from "@/lib/record-management"
import { ArchivedButton, ArchivedList } from "./managed-records"
import type { Escalation, EscalationTrigger } from "@/lib/types"
import {
  EmptyState,
  Initials,
  SearchBox,
  SegmentedFilter,
  SkeletonList,
  Stat,
  StatusPill,
  Toolbar,
} from "./shared"
import { SwipeRow } from "./swipe-row"

const FILTERS = [
  { id: "all", label: "Todos" },
  { id: "waiting-person", label: "Esperando" },
  { id: "resumed", label: "Resueltos" },
] as const

const TRIGGER_LABEL: Record<EscalationTrigger, string> = {
  "explicit-request": "Petición del paciente",
  complaint: "Queja",
  "failed-attempts": "Dos intentos fallidos",
}

function ago(minutes: number) {
  if (minutes < 60) return `hace ${minutes} min`
  return `hace ${Math.round(minutes / 60)} h`
}

/**
 * Read-only list of conversations handed off to a person. Same interaction as
 * Pacientes: the details open in place, under the row that was clicked.
 */
export function EscalationsModule() {
  const { data, isLoading, error, mutate } = useEscalations()
  const { isManaged, archive, isLoading: recordsLoading } = useRecordManagement()
  const [showArchived, setShowArchived] = useState(false)
  const visibleData = useMemo(() => data?.filter((item) => !isManaged("escalation", item.id)), [data, isManaged])
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<string>("all")
  const [openId, setOpenId] = useState<string | null>(null)

  const options = useMemo(
    () =>
      FILTERS.map((f) => ({
        ...f,
        count: !visibleData ? 0 : f.id === "all" ? visibleData.length : visibleData.filter((e) => e.status === f.id).length,
      })),
    [visibleData],
  )

  const filtered = useMemo(() => {
    if (!visibleData) return []
    const q = query.trim().toLowerCase()
    return visibleData.filter(
      (e) =>
        (filter === "all" || e.status === filter) &&
        (!q || e.patientName.toLowerCase().includes(q) || e.reason.toLowerCase().includes(q)),
    )
  }, [visibleData, query, filter])

  // Once the expand animation ends, make sure the whole row is on screen.
  useEffect(() => {
    if (!openId) return
    const t = setTimeout(() => {
      document.getElementById(`escalation-${openId}`)?.scrollIntoView({
        block: "nearest",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      })
    }, 330)
    return () => clearTimeout(t)
  }, [openId])

  return (
    <div>
      <Toolbar>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <SearchBox value={query} onChange={setQuery} placeholder="Buscar paciente o motivo..." />
          </div>
          <ArchivedButton kind="escalation" active={showArchived} onClick={() => setShowArchived((v) => !v)} />
        </div>
        <SegmentedFilter
          label="Filtrar escalamientos"
          groupId="escalation-filters"
          options={options}
          value={showArchived ? "" : filter}
          onChange={(value) => {
            setShowArchived(false)
            setFilter(value)
          }}
        />
      </Toolbar>

      {showArchived ? (
        <ArchivedList kind="escalation" />
      ) : (isLoading && !data) || recordsLoading ? (
        <SkeletonList rows={4} />
      ) : error && !data ? (
        <EmptyState
          icon={CircleAlert}
          title="No se pudieron cargar los escalamientos"
          description="Vuelve a intentarlo en unos segundos."
          action={{ label: "Reintentar", icon: RefreshCw, onClick: () => void mutate() }}
        />
      ) : visibleData && visibleData.length === 0 ? (
        <EmptyState
          icon={UserRoundCheck}
          title="Sin escalamientos"
          description="Ninguna conversación ha necesitado a una persona. Aquí aparecerán cuando ocurra."
          action={{ label: "Actualizar", icon: RefreshCw, onClick: () => void mutate() }}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Sin resultados"
          description="Ningún escalamiento coincide con la búsqueda o el filtro."
          action={{
            label: "Limpiar filtros",
            onClick: () => {
              setQuery("")
              setFilter("all")
            },
          }}
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((e) => (
            <SwipeRow
              key={e.id}
              actions={[
                { id: "archive", label: "Archivar", icon: Archive, onSelect: () => void archive("escalation", e), tone: "danger" },
              ]}
            >
              <EscalationRow
                escalation={e}
                open={openId === e.id}
                onToggle={() => setOpenId(openId === e.id ? null : e.id)}
                onArchive={() => void archive("escalation", e)}
              />
            </SwipeRow>
          ))}
        </div>
      )}
    </div>
  )
}

function EscalationRow({
  escalation: e,
  open,
  onToggle,
  onArchive,
}: {
  escalation: Escalation
  open: boolean
  onToggle: () => void
  onArchive: () => void
}) {
  const waiting = e.status === "waiting-person"
  return (
    <div
      id={`escalation-${e.id}`}
      className={`scroll-mt-32 scroll-mb-4 rounded-xl border transition-colors duration-300 ${
        open
          ? "border-brand/40 bg-brand/5"
          : "border-border/70 bg-card hover:border-border hover:bg-surface-raised"
      }`}
    >
      <button
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`escalation-${e.id}-details`}
        className="flex w-full items-start gap-3 rounded-xl p-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Initials name={e.patientName} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-sm font-semibold">{e.patientName}</p>
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
              {ago(e.minutesAgo)}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{e.reason}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <StatusPill status={e.status} />
            <span className="truncate text-[11px] text-muted-foreground">{e.branchName}</span>
          </div>
        </div>
        <ChevronDown
          aria-hidden
          className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <div
        id={`escalation-${e.id}-details`}
        role="region"
        aria-label={`Detalle del escalamiento de ${e.patientName}`}
        className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className="space-y-3 px-3.5 pb-3.5">
            <div className="grid grid-cols-2 gap-2.5">
              <Stat icon={<CircleAlert className="h-3.5 w-3.5" />} label="Disparador" value={TRIGGER_LABEL[e.trigger]} />
              <Stat icon={<Building2 className="h-3.5 w-3.5" />} label="Sucursal" value={e.branchName} />
              <Stat icon={<Phone className="h-3.5 w-3.5" />} label="Teléfono" value={e.phone} />
              <Stat
                icon={<MessageSquare className="h-3.5 w-3.5" />}
                label="Último mensaje"
                value={e.lastMessageTime}
              />
            </div>

            <ul className="space-y-1.5 text-xs">
              <li className="flex items-start gap-2 text-muted-foreground">
                <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Correo enviado al equipo de Renew a las{" "}
                  <span className="text-foreground">{e.noticeTime}</span>
                </span>
              </li>
              <li className="flex items-start gap-2 text-muted-foreground">
                <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {waiting ? (
                    <>
                      La recepción digital está en pausa en esta conversación y la retomará{" "}
                      <span className="text-foreground">10 min después del último mensaje</span>.
                    </>
                  ) : (
                    <>
                      Resuelto: la recepción digital retomó la conversación a las{" "}
                      <span className="text-foreground">{e.resumedTime}</span>.
                    </>
                  )}
                </span>
              </li>
            </ul>

            <div className="rounded-xl bg-secondary/60 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Resumen
              </p>
              <p className="mt-1 text-xs leading-relaxed text-foreground/90">{e.summary}</p>
            </div>
            {/* Mouse / trackpad: buttons. Touch: the same actions live in SwipeRow; here they stay only for screen readers. */}
            <div className="flex gap-2 pointer-coarse:sr-only">
              <button onClick={onArchive} className="press inline-flex min-h-10 items-center gap-2 rounded-xl border border-transparent bg-signout px-3 text-xs font-semibold text-white hover:opacity-90">
                <Archive aria-hidden className="size-3.5" /> Archivar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
