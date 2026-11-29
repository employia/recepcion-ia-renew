"use client"

import { WifiOff } from "lucide-react"
import { useOffline } from "@/lib/offline"

/** Small pill shown while there is no connection: the app is in read-only mode. */
export function OfflineBanner() {
  const offline = useOffline()
  if (!offline) return null
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ top: "max(0.5rem, env(safe-area-inset-top))" }}
      className="pointer-events-none fixed left-1/2 z-[60] flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-float animate-in fade-in duration-300 motion-reduce:animate-none"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="truncate">Sin conexión · modo lectura</span>
    </div>
  )
}
