import type { Employee, EmployeeStatus } from "@/lib/types"

export const STATUS_LABEL: Record<EmployeeStatus, string> = {
  working: "Trabajando",
  resting: "En pausa",
  attention: "Requiere atención",
}

// Green = working, neutral = paused, amber = a person must step in. Independent of the theme accent.
const STATUS_BG: Record<EmployeeStatus, string> = {
  working: "bg-success",
  resting: "bg-muted-foreground/60",
  attention: "bg-warning",
}

/** Small colored dot for an employee's presence. */
export function StatusDot({
  status,
  className = "h-1.5 w-1.5",
  presence = false,
  blink = false,
}: {
  status: EmployeeStatus
  className?: string
  /** Bright "Trabajando" green; used only in the floating team bar. */
  presence?: boolean
  /** Blinks like a live "on" light (same .led-blink as the login). Only the "working" green blinks. */
  blink?: boolean
}) {
  const working = presence && status === "working"
  const bg = working ? "bg-presence" : STATUS_BG[status]
  if (blink && working) {
    // The ring and backing stay fixed; only the green fill blinks (opacity only).
    return (
      <span aria-hidden className={`inline-block shrink-0 rounded-full bg-card ${className}`}>
        <span className={`led-blink block h-full w-full rounded-full ${bg}`} />
      </span>
    )
  }
  return <span aria-hidden className={`inline-block shrink-0 rounded-full ${bg} ${className}`} />
}

/** Round close-up of an employee's face, cropped from their portrait, with an optional presence badge. */
export function Thumb({
  employee,
  size,
  badge = false,
  presence = false,
  blink = false,
}: {
  employee: Employee
  size: number
  badge?: boolean
  presence?: boolean
  blink?: boolean
}) {
  const zoom = 3.6 // portrait is shown 3.6x wider than the circle
  const imgW = size * zoom
  const imgH = imgW * 1.05
  const [fx, fy] = employee.portraitFace
  const pos = (f: number, img: number) => `${Math.min(Math.max((f * img - size / 2) / (img - size), 0), 1) * 100}%`
  return (
    <span className="relative shrink-0" style={{ width: size, height: size }}>
      <span
        aria-hidden
        className="block rounded-full border border-border bg-secondary"
        style={{
          width: size,
          height: size,
          backgroundImage: `url(${employee.portrait})`,
          backgroundSize: `${zoom * 100}%`,
          backgroundPosition: `${pos(fx, imgW)} ${pos(fy, imgH)}`,
          backgroundRepeat: "no-repeat",
        }}
      />
      {badge && (
        <StatusDot
          status={employee.status}
          presence={presence}
          blink={blink}
          className="absolute -bottom-0.5 -right-0.5 h-3 w-3 ring-2 ring-card"
        />
      )}
    </span>
  )
}
