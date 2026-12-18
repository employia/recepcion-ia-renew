import { BarChart3, Bell, Building2, MessagesSquare, Settings, UserRoundCheck, type LucideIcon } from "lucide-react"
import type { EmployeeId, ModuleId } from "./types"

export interface NavItem {
  id: ModuleId
  label: string
  description: string
  icon: LucideIcon
  /** Employee whose work this section shows. */
  owner?: EmployeeId
  /** Shown under the title of the section when it is open. */
  subtitle: string
}

export const NAV_ITEMS: NavItem[] = [
  { id: "office", label: "Oficina", description: "Vista general del equipo", icon: Building2, subtitle: "" },
  {
    id: "conversations",
    label: "Conversaciones",
    description: "Lo que Valentina atiende",
    icon: MessagesSquare,
    owner: "valentina",
    subtitle: "Chats de Valentina",
  },
  {
    id: "escalations",
    label: "Escalamientos",
    description: "Casos que necesitan a una persona",
    icon: UserRoundCheck,
    owner: "steven",
    subtitle: "Casos escalados a Renew",
  },
  {
    id: "metrics",
    label: "Métricas",
    description: "El rendimiento que analiza Carlos",
    icon: BarChart3,
    owner: "carlos",
    subtitle: "Cifras de la recepción",
  },
]

export const SETTINGS_ITEM: NavItem = {
  id: "account",
  label: "Configuración",
  description: "Cuenta, equipo y apariencia",
  icon: Settings,
  subtitle: "Cuenta y apariencia",
}

/** Se abre desde la campana flotante (no está en la barra lateral). */
export const NOTIFICATIONS_ITEM: NavItem = {
  id: "notifications",
  label: "Notificaciones",
  description: "Historial de avisos del equipo",
  icon: Bell,
  subtitle: "Todo lo que le hemos avisado",
}

export function navItem(id: ModuleId): NavItem {
  if (id === "account") return SETTINGS_ITEM
  if (id === "notifications") return NOTIFICATIONS_ITEM
  return NAV_ITEMS.find((n) => n.id === id) ?? NAV_ITEMS[0]
}
