import { BRANCHES, NO_BRANCH_LABEL } from "./employees"
import { supabase } from "./supabase"
import type { BranchMetric, MetricPoint, MetricsData } from "./types"

/**
 * Single entry point for MÉTRICAS data.
 *
 * Calls the metrics_summary() function of the "recepcion-digital-app" project,
 * which aggregates the last 30 days of conversations, messages and escalations
 * (read-only, under the signed-in user's Row Level Security). A missing value
 * is `null` ("no data"), never zero. Throws on failure so the dashboard shows
 * its error state. Resolves to `null` while there is no activity at all, so the
 * dashboard keeps its explanatory empty state.
 */

const TIME_ZONE = "America/Santo_Domingo"

function dayLabel(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es", { weekday: "short", timeZone: TIME_ZONE })
}

function weekLabel(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es", { day: "numeric", month: "short", timeZone: TIME_ZONE })
}

function relabel(points: MetricPoint[] | null | undefined, label: (value: string) => string): MetricPoint[] {
  return (points ?? []).map((p) => ({ ...p, label: label(p.label) }))
}

export async function fetchMetrics(): Promise<MetricsData | null> {
  const { data, error } = await supabase.rpc("metrics_summary")
  if (error) throw error
  const raw = data as MetricsData | null
  if (!raw) return null
  if (raw.activity.received === null && raw.activity.conversations === null) return null

  return {
    ...raw,
    // A null label comes from conversations whose branch is not identified yet.
    // A null label comes from conversations whose branch is not identified yet.
    branches: (raw.branches ?? []).map((p): BranchMetric => {
      const id = p.label as string | null
      return { ...p, label: id ? (BRANCHES.find((b) => b.id === id)?.name ?? id) : NO_BRANCH_LABEL }
    }),
    valentina: { ...raw.valentina, weekly: relabel(raw.valentina?.weekly, dayLabel) },
    appointments: { ...raw.appointments, weekly: relabel(raw.appointments?.weekly, dayLabel) },
    trends: {
      weekly: relabel(raw.trends.weekly, dayLabel),
      monthly: relabel(raw.trends.monthly, weekLabel),
    },
  }
}
