/* Recepción Digital · limpieza de service worker
 *
 * La app ya no usa service worker. Este archivo existe solo para que los
 * navegadores que instalaron una versión anterior se la quiten solos: borra
 * sus cachés, se da de baja y recarga las pestañas abiertas.
 * No intercepta ninguna petición: todo va directo a la red.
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
      try {
        await self.registration.unregister()
      } catch {
        // Ya estaba dado de baja.
      }
      try {
        const windows = await self.clients.matchAll({ type: "window" })
        await Promise.all(windows.map((client) => client.navigate(client.url).catch(() => undefined)))
      } catch {
        // Si no se puede recargar, la próxima visita ya carga sin worker.
      }
    })(),
  )
})
