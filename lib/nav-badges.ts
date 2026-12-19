"use client"

import { useEscalations } from "./hooks"
import { useRecordManagement } from "./record-management"
import { useUnreadCount } from "./notifications"

/**
 * Counters shown next to navigation entries: escalations that still wait for a
 * person and unread notifications. Shared by the desktop rail and the phone's
 * modules sheet so both always agree.
 */
export function useNavBadges() {
  const { data: escalations } = useEscalations()
  const { records } = useRecordManagement()
  const unread = useUnreadCount()
  const waiting =
    escalations?.filter(
      (e) => e.status === "waiting-person" && !records.some((record) => record.key === `escalation:${e.id}`),
    ).length ?? 0
  return { escalations: waiting, notifications: unread }
}
