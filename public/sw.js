/* Recepción Digital · service worker de notificaciones del sistema
 *
 * Solo atiende notificaciones push. NO intercepta peticiones (no hay `fetch`): todo va directo a la
 * red, igual que antes. Al activarse borra los cachés de versiones antiguas de la app.
 *
 * Regla de avisos: si la app está a la vista, el aviso y el sonido salen dentro de la app y aquí no
 * se muestra nada (evita el doble aviso). Si la app está cerrada, en segundo plano o con la pantalla
 * bloqueada, se muestra la notificación del sistema (con el sonido del sistema).
 */
self.addEventListener("install", () => {
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const names = await caches.keys()
        await Promise.all(names.map((name) => caches.delete(name)))
      } catch {
        // Nada que limpiar.
      }
      await self.clients.claim()
    })(),
  )
})

function openUrl(module, section) {
  const params = new URLSearchParams({ open: module || "notifications" })
  if (section) params.set("section", section)
  return `/?${params.toString()}`
}

self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: "Recepción Digital", body: event.data ? event.data.text() : "" }
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
      if (windows.some((w) => w.visibilityState === "visible")) return

      const urgent = Boolean(data.urgent)
      await self.registration.showNotification(data.title || "Recepción Digital", {
        body: data.body || "",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: data.id || undefined,
        timestamp: data.createdAt ? Date.parse(data.createdAt) || Date.now() : Date.now(),
        requireInteraction: urgent,
        vibrate: urgent ? [200, 100, 200, 100, 200] : [120, 60, 120],
        data: { module: data.module, section: data.section, url: openUrl(data.module, data.section) },
      })
    })(),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const { module, section, url } = event.notification.data || {}

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
      const target = windows.find((w) => w.visibilityState === "visible") || windows[0]
      if (target) {
        try {
          await target.focus()
        } catch {
          // El navegador puede negar el foco; el mensaje igual llega.
        }
        target.postMessage({ type: "renew:open-module", module, section })
        return
      }
      await self.clients.openWindow(url || "/")
    })(),
  )
})
