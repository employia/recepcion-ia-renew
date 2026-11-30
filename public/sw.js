/* Recepción Digital · service worker
 *
 * Objetivo: que la app abra sin internet (como una app real) mostrando su
 * interfaz.
 *
 * Principio de diseño: ABRE SIEMPRE. Este worker nunca puede convertir una red
 * que funciona en una pantalla de error:
 *  - Guardar copias es secundario: se hace en segundo plano y cualquier fallo
 *    del almacenamiento se ignora; la respuesta de la red se entrega igual.
 *  - Si algo inesperado falla dentro del worker, la petición se hace directo a
 *    la red, como si el worker no existiera.
 *  - Si hay conexión y aun así el worker no logra pedir la página, se da de
 *    baja solo y la app sigue abriendo sin él.
 *
 * Reglas de seguridad:
 *  - Solo GET del mismo origen. Supabase (otro origen) y cualquier petición con
 *    datos de la persona NUNCA pasan por aquí.
 *  - Solo se guardan archivos de la propia app: HTML del shell, JS/CSS, fuentes,
 *    imágenes y modelos 3D.
 *
 * Subir VERSION invalida todo lo guardado.
 */
const VERSION = "v3"
const SHELL_CACHE = "shell-" + VERSION
const ASSET_CACHE = "assets-" + VERSION
const MAX_ASSETS = 220
const NAV_TIMEOUT_MS = 5000

const OFFLINE_HTML =
  '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  "<title>Sin conexión</title>" +
  "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;" +
  "font-family:system-ui,-apple-system,sans-serif;background:#f5f5f7;color:#1d1d1f;padding:24px;text-align:center}" +
  "@media(prefers-color-scheme:dark){body{background:#1f1e1c;color:#f4f1ea}}" +
  "h1{font-size:1.25rem;margin:0 0 .5rem}p{margin:0 0 1.25rem;opacity:.75;max-width:22rem}" +
  "button{font:inherit;font-weight:600;border:0;border-radius:12px;padding:.75rem 1.25rem;background:#203070;color:#fff}" +
  "</style></head><body><main><h1>Sin conexión</h1>" +
  "<p>Su dispositivo no tiene internet en este momento. La app se abrirá sola cuando vuelva la conexión.</p>" +
  '<button onclick="location.reload()">Reintentar</button></main>' +
  "<script>addEventListener('online',function(){location.reload()});" +
  "setInterval(function(){fetch('/',{cache:'no-store'}).then(function(r){if(r.ok)location.reload()}).catch(function(){})},4000)</script>" +
  "</body></html>"

// --- Guardado: siempre secundario ---------------------------------------------

// Prolonga la vida del worker para terminar de guardar. Si el evento ya no está
// activo, simplemente no se guarda: nunca debe afectar la respuesta.
function keep(event, promise) {
  try {
    event.waitUntil(promise)
  } catch {
    // El evento ya terminó.
  }
}

async function put(cacheName, key, response) {
  try {
    const cache = await caches.open(cacheName)
    await cache.put(key, response)
  } catch {
    // Sin espacio o sin permiso de almacenamiento: no es motivo para fallar.
  }
}

async function trimAssets() {
  try {
    const cache = await caches.open(ASSET_CACHE)
    const keys = await cache.keys()
    if (keys.length <= MAX_ASSETS) return
    await Promise.all(keys.slice(0, keys.length - MAX_ASSETS).map((k) => cache.delete(k)))
  } catch {
    // Mantenimiento opcional.
  }
}

async function lookup(cacheName, key) {
  try {
    const cache = await caches.open(cacheName)
    return await cache.match(key)
  } catch {
    return undefined
  }
}

// Guarda el shell y sus archivos desde la instalación, sin esperar a una
// segunda visita (la primera carga ocurre antes de que el worker controle la
// página). Cualquier fallo aquí se ignora.
async function precacheShell() {
  const response = await fetch("/", { cache: "reload" })
  if (!response.ok || response.type !== "basic" || response.redirected) return
  const html = await response.clone().text()
  await put(SHELL_CACHE, "/", response)
  const urls = Array.from(new Set(html.match(/\/_next\/static\/[A-Za-z0-9_\-./%]+?\.(?:js|css|woff2)/g) || []))
  await Promise.all(
    urls.map(async (u) => {
      try {
        const r = await fetch(u)
        if (r.ok && r.type === "basic") await put(ASSET_CACHE, u, r)
      } catch {
        // Se guardará la próxima vez que se pida con conexión.
      }
    }),
  )
}

self.addEventListener("install", (event) => {
  self.skipWaiting()
  event.waitUntil(precacheShell().catch(() => undefined))
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keep = [SHELL_CACHE, ASSET_CACHE]
        const names = await caches.keys()
        await Promise.all(names.filter((n) => !keep.includes(n)).map((n) => caches.delete(n)))
      } catch {
        // Los cachés viejos se limpian en la próxima activación.
      }
      await self.clients.claim()
    })(),
  )
})

// --- Archivos estáticos ---------------------------------------------------------

function isStaticAsset(url) {
  if (url.pathname.startsWith("/_next/static/")) return true
  return /\.(?:png|jpe?g|webp|svg|ico|woff2?|glb|gltf|wasm|js|css)$/i.test(url.pathname)
}

// Archivos con hash: lo guardado siempre es válido.
async function cacheFirst(event) {
  const request = event.request
  const hit = await lookup(ASSET_CACHE, request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok && response.type === "basic") {
    keep(event, put(ASSET_CACHE, request, response.clone()).then(trimAssets))
  }
  return response
}

// Archivos sin hash (imágenes, modelos): responde con lo guardado y se
// actualiza en segundo plano.
async function staleWhileRevalidate(event) {
  const request = event.request
  const hit = await lookup(ASSET_CACHE, request)
  const refresh = fetch(request)
    .then((response) => {
      if (response.ok && response.type === "basic") {
        keep(event, put(ASSET_CACHE, request, response.clone()).then(trimAssets))
      }
      return response
    })
    .catch(() => undefined)
  if (hit) {
    keep(event, refresh)
    return hit
  }
  const response = await refresh
  return response || new Response("", { status: 504, statusText: "Sin conexión" })
}

// --- Páginas --------------------------------------------------------------------

function isOffline() {
  return self.navigator && self.navigator.onLine === false
}

async function navigate(event) {
  const request = event.request
  const key = new URL(request.url).pathname
  const cached = await lookup(SHELL_CACHE, key)

  const network = fetch(request).then((response) => {
    if (response.ok && response.type === "basic" && !response.redirected) {
      keep(event, put(SHELL_CACHE, key, response.clone()))
    }
    return response
  })

  try {
    if (!cached) return await network
    // Con copia guardada no se espera indefinidamente a una red lenta o caída.
    network.catch(() => undefined)
    return await Promise.race([
      network,
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), NAV_TIMEOUT_MS)),
    ])
  } catch {
    if (cached) return cached
    const home = await lookup(SHELL_CACHE, "/")
    if (home) return home
    // Sin copia: la pantalla propia solo se muestra si el dispositivo de verdad
    // no tiene conexión.
    if (isOffline()) {
      return new Response(OFFLINE_HTML, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      })
    }
    // Hay conexión pero el worker no pudo pedir la página: se da de baja y se
    // intenta directo. La app abre igual y las próximas cargas ya no pasan por aquí.
    try {
      await self.registration.unregister()
    } catch {
      // Ya estaba dado de baja.
    }
    return fetch(request.url, { credentials: "same-origin" })
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request
  if (request.method !== "GET") return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname === "/sw.js" || url.pathname.startsWith("/api/")) return
  if (url.searchParams.has("_rsc") || request.headers.has("RSC")) return

  let handler
  if (request.mode === "navigate") {
    handler = navigate
  } else if (isStaticAsset(url)) {
    handler = url.pathname.startsWith("/_next/static/") ? cacheFirst : staleWhileRevalidate
  } else {
    return
  }

  // Si el worker falla por cualquier motivo inesperado, la petición va directo
  // a la red, como si el worker no existiera.
  event.respondWith(handler(event).catch(() => fetch(request)))
})
