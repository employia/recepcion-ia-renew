// Domain types for Renew IA.
// Read-only visualization layer. No mutations anywhere in the app.

/** Sections reachable from the App Sidebar. "office" means no dashboard is open. */
/** Sections of a dashboard that can be opened directly. */
export type ModuleSection = "metrics-appointments"

export type ModuleId = "office" | "conversations" | "escalations" | "metrics" | "notifications" | "account"

export type EmployeeId = "valentina" | "carlos" | "elena" | "steven"

/**
 * Presence of an employee. "attention" (amber warning) is reserved for when a
 * real signal says a person must step in; nothing sets it today.
 */
export type EmployeeStatus = "working" | "resting" | "attention"

export interface Employee {
  id: EmployeeId
  name: string
  /** Job title, e.g. "Recepcionista IA". */
  role: string
  /** Department the employee belongs to. */
  department: string
  /** One-line description shown under the name in the profile. */
  tagline: string
  /** Short paragraph presenting who the employee is. */
  summary: string
  /** Responsibilities listed in the profile. */
  duties: string[]
  /** Dashboard that is this employee's main tool, when there is one. */
  tool?: {
    module: Exclude<ModuleId, "office" | "account">
    label: string
    /** Section of the dashboard to scroll to when it opens (see ModuleSection). */
    section?: ModuleSection
  }
  /** Static frame of the avatar shown in the profile. */
  portrait: string
  /** Where the face sits in the portrait, as [x, y] fractions — used to crop round thumbnails. */
  portraitFace: [number, number]
  // Position of the workstation in the 3D office (x, z on the floor plane)
  station: [number, number]
  // Rotation of the person/desk in radians around Y
  rotation: number
  accent: string
  // URL of the fused GLB model (person + chair + desk as one piece)
  model: string
  // Presence state
  status: EmployeeStatus
}

export interface Branch {
  id: string
  name: string
  label: string
}

export type ConversationStatus =
  | "attending" // Valentina atendiendo
  | "resolved" // Conversación resuelta
  | "waiting-human" // Esperando humano

export interface ConversationMessage {
  id: string
  actor: "patient" | "valentina" | "human"
  direction: "inbound" | "outbound"
  body: string
  time: string
}

export interface Conversation {
  id: string
  /** null until the digital receptionist identifies the branch during the chat. */
  branchId: string | null
  patientName: string
  messages: number
  /** Mensajes del paciente que el equipo de Renew aún no ha leído (0 o ausente: ninguno). */
  unread?: number
  status: ConversationStatus
  time: string
  intent: string
  /** Recent messages shown in the read-only conversation preview. */
  recentMessages?: ConversationMessage[]
}

/** A conversation handed off to a person. The digital reception is paused on it
 * until five minutes pass without messages from either side, then it resumes. */
export type EscalationStatus = "waiting-person" | "resumed"

export type EscalationTrigger = "explicit-request" | "complaint" | "failed-attempts"

export interface Escalation {
  id: string
  branchId: string | null
  /** "Sin sucursal identificada" while the branch is unknown. */
  branchName: string
  patientName: string
  phone: string
  /** One line: why a person is needed. */
  reason: string
  trigger: EscalationTrigger
  status: EscalationStatus
  /** Minutes since the handoff — drives the "hace 6 min" label and the ordering. */
  minutesAgo: number
  /** Clock time the team was notified by email. */
  noticeTime: string
  /** Clock time of the patient's last message. */
  lastMessageTime: string
  /** Clock time the digital reception took the conversation back (status "resumed"). */
  resumedTime?: string
  /** Two or three lines: what the patient asked and what was answered. */
  summary: string
}

export interface MetricPoint {
  label: string
  value: number
}

/** One branch row of the MÉTRICAS "Por sucursal" block. `label` is the branch name once mapped. */
export interface BranchMetric {
  label: string
  conversations: number
  messages: number
  escalations: number
  appointments: number
}

/**
 * Everything the MÉTRICAS dashboard can show. Every field is nullable or
 * empty: a missing value means "no data", never zero. The shape is independent
 * of any Renew internal database or program.
 */
export interface MetricsData {
  activity: {
    /** Messages Renew received from patients (never Valentina's replies). */
    received: number | null
    conversations: number | null
    hourly: MetricPoint[]
  }
  valentina: {
    /** Messages Valentina sent, counted apart from the ones patients send. */
    sent: number | null
    weekly: MetricPoint[]
  }
  attention: {
    avgResponseSeconds: number | null
  }
  performance: {
    attended: number | null
    /** Conversations Valentina replied to that were never escalated to Renew. */
    unescalated: number | null
    errors: number | null
  }
  escalations: {
    total: number | null
    waiting: number | null
    resumed: number | null
    /** Share of conversations that needed a person (0 to 1). */
    rate: number | null
    byTrigger: MetricPoint[]
  }
  appointments: {
    total: number | null
    /** Scheduled and not cancelled, and their date and time have not passed yet. */
    active: number | null
    /** Scheduled and not cancelled, but their date and time already passed. */
    expired: number | null
    rescheduled: number | null
    cancelled: number | null
    byService: MetricPoint[]
    weekly: MetricPoint[]
  }
  branches: BranchMetric[]
  trends: {
    weekly: MetricPoint[]
    monthly: MetricPoint[]
  }
}
