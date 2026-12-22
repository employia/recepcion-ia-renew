"use client"

import Image from "next/image"
import { CalendarDays, Sparkles, Star, Store } from "lucide-react"
import { WhatsAppPhone } from "@/components/auth/whatsapp-phone"
import { CANVAS_H, CANVAS_W, useLayoutEditor } from "@/components/auth/layout-editor"

/**
 * Panel de marca del login (solo escritorio).
 *
 * La composición está dibujada
 * sobre un lienzo de 1200 × 896 y todo se mide en `cqw`, así que escala completo
 * con el ancho de su contenedor sin cambiar las proporciones. Siempre usa colores
 * claros porque es una pieza de marca (no cambia con el tema).
 *
 * Imágenes en /public/images (ya optimizadas en WebP; `images.unoptimized` está activo,
 * así que si se reemplazan hay que subirlas con peso y tamaño razonables).
 */

/** Píxeles del lienzo de diseño → unidades de contenedor. */
const u = (n: number) => `${(n / CANVAS_W) * 100}cqw`

const box = (x: number, y: number, w?: number, h?: number) => ({
  position: "absolute" as const,
  left: u(x),
  top: u(y),
  ...(w !== undefined && { width: u(w) }),
  ...(h !== undefined && { height: u(h) }),
})

const NAVY = "#1d2a5e"
const ORANGE = "#f06020" // naranja del isotipo de Renew
const BLUE = "#1d6fd8"
const CARD_SHADOW = "0 24px 48px -16px rgba(20,30,70,0.30), 0 3px 8px rgba(20,30,70,0.10)"

const APPOINTMENTS = [
  { label: "Agenda", date: "08/10/26", time: "7:30 AM", confirmed: true, highlight: false },
  { label: "Cita", date: "06/10/26", time: "11:30 AM", confirmed: false, highlight: true },
  { label: "Médica", date: "02/10/26", time: "4:45 PM", confirmed: false, highlight: false },
] as const

export function RenewReceptionShowcase() {
  const { at, artRef } = useLayoutEditor()

  return (
    <>
      <section
        aria-label="La recepción digital de Renew"
        className="w-full select-none"
        ref={artRef as React.RefObject<HTMLElement>}
        style={{ containerType: "inline-size", aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}
      >
        <div className="relative h-full w-full font-sans" style={{ color: NAVY }}>
          {/* Logotipo (completo, con lema) + su línea divisora de 2 px (una sola pieza: se mueven y se escalan juntos).
              Las medidas de la línea están en el espacio local del logo (posición visual original: x=331, y=12, 150 px de largo). */}
          <div data-piece="logo" style={at("logo")}>
            <Image
              src="/images/renew-logo-full.webp"
              alt="Renew — Centro de Terapia Física & Rehabilitación. Fortaleciendo & Restaurando su Salud"
              width={640}
              height={426}
              draggable={false}
              style={{ width: "100%", height: "auto", display: "block" }}
            />
            <span
              aria-hidden
              style={{
                position: "absolute",
                left: u(313.76),
                top: u(30.28),
                width: "2.46px",
                height: u(137.7),
                borderRadius: "1px",
                background: "#c9cdd6",
              }}
            />
          </div>

          {/* Ícono de WhatsApp (pieza independiente del logo y de su línea) */}
          <div data-piece="whatsapp" style={at("whatsapp")}>
            <Image
              src="/images/whatsapp-icon.webp"
              alt="WhatsApp"
              width={182}
              height={182}
              draggable={false}
              style={{ display: "block", width: "100%", height: "100%" }}
            />
          </div>

          {/* CONJUNTO: fotos, sello ISO, agenda e insignia (coordenadas relativas al conjunto: origen = 497, 98) */}
          <div data-piece="conjunto" style={at("conjunto")}>
            {/* Foto de la recepción (espacio Renew) */}
            <div
              className="overflow-hidden"
              style={{ ...box(0, 130, 252, 280), borderRadius: u(24), boxShadow: CARD_SHADOW, zIndex: 1 }}
            >
              <Image
                src="/images/renew-recepcion.webp"
                alt="Recepción de Renew"
                fill
                sizes="25vw"
                className="object-cover"
                draggable={false}
                style={{ objectPosition: "50% 38%" }}
              />
              <div
                aria-hidden
                className="absolute flex items-center justify-center"
                style={{
                  ...box(16, 17, 33, 33),
                  borderRadius: u(9),
                  background: "rgba(255,255,255,0.88)",
                  color: "#6b7186",
                }}
              >
                <Store strokeWidth={2} style={{ width: u(19), height: u(19) }} />
              </div>
            </div>

            {/* Foto del equipo */}
            <div
              className="overflow-hidden"
              style={{ ...box(238, 0, 325, 500), borderRadius: u(26), boxShadow: CARD_SHADOW, zIndex: 2, background: "#777" }}
            >
              <Image
                src="/images/renew-equipo.webp"
                alt="Equipo de recepción de Renew"
                fill
                sizes="30vw"
                className="object-cover"
                draggable={false}
                style={{ objectPosition: "50% 50%" }}
              />
              {/* barra de progreso tipo historia */}
              <div aria-hidden className="absolute" style={{ ...box(23, 22, 279, 5), borderRadius: u(3), background: "rgba(255,255,255,0.45)" }}>
                <div className="h-full" style={{ width: "45%", borderRadius: u(3), background: "#fff" }} />
              </div>
            </div>

            {/* Insignia 2017 */}
            <div
              aria-hidden
              className="flex items-center"
              style={{
                ...box(484, 65, 110, 44),
                borderRadius: u(12),
                background: "#2b3566",
                color: "#d5dcf3",
                gap: u(9),
                paddingLeft: u(14),
                zIndex: 6,
                boxShadow: "0 8px 16px -6px rgba(20,30,70,0.4)",
                fontSize: u(22),
                fontWeight: 500,
                lineHeight: 1,
              }}
            >
              <CalendarDays strokeWidth={2} style={{ width: u(24), height: u(24), color: "#f58a3b" }} />
              <span className="tabular-nums">2017</span>
            </div>

            {/* Tarjeta de agenda */}
            <div
              aria-hidden
              style={{ ...box(66, 352, 239, 345), borderRadius: u(30), background: "#fff", boxShadow: CARD_SHADOW, zIndex: 4 }}
            >
              <div
                className="flex items-center justify-center text-white"
                style={{ ...box(17, 16, 33, 31), borderRadius: u(9), background: BLUE }}
              >
                <Star fill="currentColor" strokeWidth={0} style={{ width: u(18), height: u(18) }} />
              </div>

              <div
                className="overflow-hidden"
                style={{ ...box(14, 56, 211, 236), borderRadius: u(12), border: `${u(1.5)} solid #dde0e7`, background: "#fff" }}
              >
                <Image
                  src="/brand/renew-symbol.svg"
                  alt=""
                  width={99}
                  height={193}
                  draggable={false}
                  style={{ ...box(93, 8, 25), height: "auto" }}
                />
                <div style={{ ...box(8, 64, 195, 168), lineHeight: 1 }}>
                  {APPOINTMENTS.map((a, i) => (
                    <div key={a.label} style={{ position: "relative", height: u(56), borderTop: i ? `${u(1.5)} solid #e4e6ec` : undefined }}>
                      <div style={{ ...box(6, 5), fontSize: u(19), fontWeight: 700, color: "#1b2340" }}>{a.label}</div>
                      {a.confirmed && (
                        <div
                          className="flex items-center justify-center text-white"
                          style={{ ...box(167, 5, 19, 19), borderRadius: "50%", background: BLUE, fontSize: u(12) }}
                        >
                          ✓
                        </div>
                      )}
                      <div
                        className="flex items-center justify-between"
                        style={{
                          ...box(0, 29, 195, 25),
                          borderRadius: u(7),
                          paddingInline: u(6),
                          background: a.highlight ? "#e9ebf0" : undefined,
                          fontSize: u(16.5),
                        }}
                      >
                        <span style={{ color: "#555d73" }}>{a.date}</span>
                        <span className="tabular-nums" style={{ fontWeight: 600, color: "#1b2340" }}>{a.time}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ ...box(17, 305, 180, 14), borderRadius: u(7), background: "#e6e8ed" }} />
              <div style={{ ...box(17, 326, 138, 12), borderRadius: u(6), background: "#e6e8ed" }} />
            </div>

            {/* Sello ISO */}
            <Image
              src="/images/renew-iso.webp"
              alt="Empresa certificada ISO 9001-2015"
              width={420}
              height={420}
              draggable={false}
              style={{ ...box(291, 437, 194, 194), zIndex: 5, filter: "drop-shadow(0 14px 18px rgba(20,40,90,0.30))" }}
            />
          </div>

          {/* Teléfono con el chat de WhatsApp en vivo (abajo a la izquierda, donde estaba el titular). */}
          {/* Titular, descripción y etiquetas (abajo a la izquierda). */}
          <h2 data-piece="titular" style={{ ...at("titular"), margin: 0, color: "#1f2233", fontSize: u(92), lineHeight: 1.1, fontWeight: 500, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>
            Respondiendo
            <br />
            y Agendando
          </h2>
          <div data-piece="instante" style={{ ...at("instante"), color: "#1f2233", fontSize: u(92), lineHeight: 1.1, fontWeight: 500, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>
            al{" "}
            <span style={{ display: "inline-block", background: "#ff5a00" /* más vivo que ORANGE: en monitor se veía apagado */, color: "#fff", borderRadius: u(20), padding: `0 ${u(22)}`, lineHeight: 1.08 }}>
                INSTANTE
              </span>
          </div>
          <div data-piece="detalle" style={at("detalle")}>
            <p style={{ margin: 0, fontSize: u(33), lineHeight: 1.42, color: "#4b5273", whiteSpace: "nowrap" }}>
              Responde mensajes automáticamente y
              <br />
              agenda citas de evaluación 24/7 por
              <br />
              WhatsApp para Renew.
            </p>
            <ul className="flex" style={{ listStyle: "none", margin: `${u(40)} 0 0`, padding: 0, gap: u(15), fontSize: u(23), fontWeight: 500, color: NAVY, whiteSpace: "nowrap" }}>
              {(
                [
                  [Sparkles, "Respuestas automáticas", "#22b85a"],
                  [CalendarDays, "Citas de evaluación", NAVY],
                ] as const
              ).map(([Icon, label, color]) => (
                <li key={label} className="flex items-center bg-white" style={{ height: u(52), gap: u(10), padding: `0 ${u(18)}`, borderRadius: u(26), border: "1px solid #e2e4ec" }}>
                  <Icon aria-hidden style={{ width: u(26), height: u(26), color }} />
                  {label}
                </li>
              ))}
            </ul>
          </div>

          <div data-piece="telefono" style={at("telefono")}>
            <WhatsAppPhone />
          </div>
        </div>
      </section>
    </>
  )
}
