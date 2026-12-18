// Envía una notificación del historial (`notifications`) a todos los dispositivos suscritos.
// Lo llama la base de datos (trigger notifications_push, vía pg_net) con el secreto del webhook;
// no es una API pública, por eso verify_jwt está apagado y la función se autentica con ese secreto.
// Las claves VAPID y el secreto viven en Supabase Vault y se leen con la función push_config().
import { createClient } from "npm:@supabase/supabase-js@2"
import webpush from "npm:web-push@3.6.7"

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405)

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  })

  const { data: cfg, error: cfgError } = await admin.rpc("push_config")
  if (cfgError || !cfg?.secret || !cfg?.public || !cfg?.private) return json({ error: "not_configured" }, 500)
  if (!sameSecret(req.headers.get("x-webhook-secret") ?? "", cfg.secret)) return json({ error: "unauthorized" }, 401)

  let id: string | undefined
  try {
    id = (await req.json())?.id
  } catch {
    return json({ error: "bad_request" }, 400)
  }
  if (!id) return json({ error: "bad_request" }, 400)

  const { data: n } = await admin.from("notifications").select("*").eq("id", id).maybeSingle()
  if (!n) return json({ error: "not_found" }, 404)

  const { data: subs } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("enabled", true)
  if (!subs?.length) return json({ sent: 0, failed: 0, disabled: 0 })

  webpush.setVapidDetails(cfg.subject || "https://github.com/employia/recepcion-ia-renew", cfg.public, cfg.private)

  const urgent = n.kind === "escalation"
  const payload = JSON.stringify({
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: [n.subtitle, n.detail].filter(Boolean).join("\n"),
    module: n.target_module,
    section: n.target_section,
    urgent,
    createdAt: n.created_at,
  })

  const results = await Promise.allSettled(
    subs.map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        TTL: 3600,
        urgency: urgent ? "high" : "normal",
      }),
    ),
  )

  // Un dispositivo que ya no existe (404/410) se apaga, sin borrar la fila.
  const dead: string[] = []
  let failed = 0
  results.forEach((r, i) => {
    if (r.status === "fulfilled") return
    failed++
    const status = (r.reason as { statusCode?: number })?.statusCode
    if (status === 404 || status === 410) dead.push(subs[i].id)
  })
  if (dead.length) await admin.from("push_subscriptions").update({ enabled: false }).in("id", dead)

  return json({ sent: results.length - failed, failed, disabled: dead.length })
})
