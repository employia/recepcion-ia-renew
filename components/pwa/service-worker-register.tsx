"use client"

import { useEffect } from "react"

/**
 * Registers the service worker (public/sw.js) so the app opens without a
 * connection. Production only: in development a worker would serve stale files
 * and fight hot reload.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {
        // Not fatal: without the worker the app simply needs a connection to open.
      })
  }, [])
  return null
}
