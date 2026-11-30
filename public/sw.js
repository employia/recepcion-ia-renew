/* Recepción Digital · service worker
 *
 * Objetivo: que la app abra sin internet (como una app real) mostrando su
 * interfaz y lo último guardado en el dispositivo.
 *
 * Reglas de seguridad:
 *  - Solo GET del mismo origen. Supabase (otro origen) y cualquier petición con
 *    datos de la persona NUNCA pasan por aquí: no se guardan respuestas con datos.
 *  - Aquí solo se guardan archivos de la propia app: HTML del shell, JS/CSS con
 *    hash, fuentes, imágenes y modelos 3D.
 *
 * Subir VERSION invalida todo lo guardado.
 */
const VERSION = "v2"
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
  "<p>No hay conexión en este momento. La app se abrirá sola cuando vuelva internet.</p>" +
  '<button onclick="location.reload()">Reintentar</button></main>' +
  "<script>addEventListener('online',function(){location.reload()});" +
  "setInterval(function(){fetch('/',{cache:'no-store'}).then(function(r){if(r.ok)location.reload()}).catch(function(){})},4000)</script>" +
  "</body></html>"

// Guarda el shell y sus archivos desde la instalación, sin esperar a una
// segunda visita: la primera carga ocurre antes de que el worker controle la
// página, así que sus archivos no pasarían por aquí.
async function precacheShell() {
  const shell = await caches.open(SHELL_CACHE)
  const response = await fetch("/", { cache: "reload" })
  if (!response.ok || response.type !== "basic" || response.redirected) return
  const html = await response.clone().text()
  await shell.put("/", response)
  const assets = await caches.open(ASSET_CACHE)
  const urls = Array.from(new Set(html.match(/\/_next\/static\/[A-Za-z0-9_\-./%]+?\.(?:js|css|woff2)/g) || []))
  await Promise.all(
    urls.map(async (u) => {
      try {
        const r = await fetch(u)
        if (r.ok && r.type === "basic") await assets.put(u, r)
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
      const keep = [SHELL_CACHE, ASSET_CACHE]
      const names = await caches.keys()
      await Promise.all(names.filter((n) => !keep.includes(n)).map((n) => caches.delete(n)))
      await self.clients.claim()
    })(),
  )
})

function isStaticAsset(url) {
  if (url.pathname.startsWith("/_next/static/")) return true
  return /\.(?:png|jpe?g|webp|svg|ico|woff2?|glb|gltf|wasm|js|css)$/i.test(url.pathname)
}

async function trimAssets(cache) {
  const keys = await cache.keys()
  if (keys.length <= MAX_ASSETS) return
  // Los más antiguos primero.
  await Promise.all(keys.slice(0, keys.length - MAX_ASSETS).map((k) => cache.delete(k)))
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone())
    trimAssets(cache)
  }
  return response
}

// Archivos sin hash (imágenes, modelos): responde al instante con lo guardado
// y se actualiza en segundo plano.
async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSET_CACHE)
  const hit = await cache.match(request)
  const refresh = fetch(request)
    .then(async (response) => {
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone())
        trimAssets(cache)
      }
      return response
    })
    .catch(() => undefined)
  if (hit) return hit
  const response = await refresh
  return response || new Response("", { status: 504, statusText: "Sin conexión" })
}

async function navigate(request) {
  const cache = await caches.open(SHELL_CACHE)
  const key = new URL(request.url).pathname
  const cached = await cache.match(key)

  const attempt = async () => {
    try {
      return await fetch(request)
    } catch (error) {
      if (cached) throw error
      await new Promise((resolve) => setTimeout(resolve, 700))
      return fetch(request)
    }
  }

  const network = attempt().then(async (response) => {
    if (response.ok && response.type === "basic" && !response.redirected) {
      await cache.put(key, response.clone())
    }
    return response
  })

  try {
    // Con copia guardada no se espera indefinidamente a una red lenta o caída;
    // si la red responde más tarde, igual deja la copia al día para la próxima vez.
    if (!cached) return await network
    network.catch(() => undefined)
    return await Promise.race([
      network,
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), NAV_TIMEOUT_MS)),
    ])
  } catch {
    if (cached) return cached
    const home = await cache.match("/")
    if (home) return home
    return new Response(OFFLINE_HTML, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    })
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request
  if (request.method !== "GET") return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname === "/sw.js" || url.pathname.startsWith("/api/")) return
  if (url.searchParams.has("_rsc") || request.headers.has("RSC")) return

  if (request.mode === "navigate") {
    event.respondWith(navigate(request))
    return
  }

  if (!isStaticAsset(url)) return

  event.respondWith(
    url.pathname.startsWith("/_next/static/") ? cacheFirst(request) : staleWhileRevalidate(request),
  )
})
