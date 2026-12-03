/**
 * Renew isotipo (botón de tema).
 * - Tema claro: isotipo normal (azul marino + naranja). Con `outlineOnHover`, al hacer hover
 *   sobre el `group` padre (fondo azul marino) se le dibuja un borde blanco fino y uniforme
 *   (dilatación del contorno) para que su parte azul marino no se pierda con el fondo.
 * - Tema oscuro: isotipo blanco, pensado para ir sobre un círculo naranja.
 */
const OUTLINE_ID = "renew-mark-outline"
// Clase literal (Tailwind solo detecta clases escritas completas): el id debe coincidir con OUTLINE_ID.
const WHITE_OUTLINE = "group-hover:[filter:url(#renew-mark-outline)]"

export function RenewMark({ className, outlineOnHover = false }: { className: string; outlineOnHover?: boolean }) {
  return (
    <>
      {outlineOnHover ? (
        <svg aria-hidden focusable="false" width="0" height="0" style={{ position: "absolute" }}>
          <defs>
            <filter id={OUTLINE_ID} x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
              <feMorphology in="SourceAlpha" operator="dilate" radius="1.4" result="grown" />
              <feFlood floodColor="#ffffff" result="white" />
              <feComposite in="white" in2="grown" operator="in" result="outline" />
              <feMerge>
                <feMergeNode in="outline" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
        </svg>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/renew-symbol.svg"
        alt=""
        aria-hidden
        draggable={false}
        className={`${className} dark:hidden ${outlineOnHover ? WHITE_OUTLINE : ""}`}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/renew-symbol-white.svg" alt="" aria-hidden draggable={false} className={`${className} hidden dark:block`} />
    </>
  )
}
