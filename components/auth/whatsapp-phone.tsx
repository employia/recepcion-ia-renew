"use client"

/* Teléfono con un chat de WhatsApp en bucle (login de escritorio). Demostración: no envía ni recibe nada.
   Direcciones tomadas de renew.com.do; los turnos y la paciente son de ejemplo. */
import { useEffect, useRef, useState } from "react"
import { BatteryFull, Camera, CheckCheck, ChevronLeft, Mic, Phone, Plus, SendHorizontal, Signal, Video, Wifi } from "lucide-react"

const W = 340
const H = 660

const CHATS: [from: "c" | "v", text: string][][] = [
  [
    ["c", "Hola, ¿dónde están ubicados?"],
    ["v", "¡Hola! Soy Valentina, de Renew 😊\nTenemos estas sedes:\n📍 Alma Rosa I\n📍 Alma Rosa I (ampliación)\n📍 Los Mameyes\n📍 San Isidro\n¿Cuál le queda más cerca?"],
    ["c", "Los Mameyes"],
    ["v", "Calle Terminal Esso #37, frente a la calle Eduardo Brito, Los Mameyes, Santo Domingo Este."],
    ["c", "Perfecto, ¡gracias!"],
    ["v", "Con mucho gusto. Aquí estoy para lo que necesite 🙌"],
  ],
  [
    ["c", "Quiero agendar una evaluación"],
    ["v", "¡Claro! ¿En cuál sede le gustaría atenderse?"],
    ["c", "Alma Rosa I"],
    ["v", "Tengo disponible mañana:\n🕙 10:00 a. m.\n🕞 3:30 p. m.\n¿Cuál prefiere?"],
    ["c", "A las 10 está bien"],
    ["v", "Muy bien. ¿A nombre de quién la agendo?"],
    ["c", "Ana Pérez"],
    ["v", "✅ Evaluación agendada\n👤 Ana Pérez\n📍 Alma Rosa I\n🗓️ Mañana, 10:00 a. m.\n¡Le esperamos!"],
  ],
]

type Msg = { from: "c" | "v"; text: string; time: string; read: boolean }
const ROWS = ["qwertyuiop", "asdfghjklñ", "zxcvbnm"]
const plain = (c: string) => c.toLowerCase().normalize("NFD").replace(/[\u0301\u0308]/g, "").normalize("NFC")

export function WhatsAppPhone() {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [draft, setDraft] = useState("")
  const [keyboard, setKeyboard] = useState(false)
  const [typing, setTyping] = useState(false)
  const [fading, setFading] = useState(false)

  useEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => setScale(el.clientWidth / W))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const time = (i: number) => `9:${String(41 + Math.floor(i / 3)).padStart(2, "0")}`
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMsgs(CHATS[1].map(([from, text], i) => ({ from, text, time: time(i), read: true })))
      return
    }
    let alive = true
    let timer = 0
    const wait = (ms: number) => new Promise<void>((ok) => (timer = window.setTimeout(ok, ms)))
    async function run() {
      for (let n = 0; alive; n = (n + 1) % CHATS.length) {
        setMsgs([])
        setFading(false)
        await wait(900)
        for (const [i, [from, text]] of CHATS[n].entries()) {
          if (!alive) return
          if (from === "c") {
            setKeyboard(true)
            await wait(500)
            for (let k = 1; k <= text.length && alive; k++) {
              setDraft(text.slice(0, k))
              await wait(text[k - 1] === " " ? 110 : 45 + ((k * 37) % 50))
            }
            await wait(400)
            setDraft("")
            setMsgs((m) => [...m, { from, text, time: time(i), read: false }])
            await wait(500)
            setKeyboard(false)
            setMsgs((m) => m.map((x) => ({ ...x, read: true })))
            await wait(300)
          } else {
            setTyping(true)
            await wait(Math.min(2200, 800 + text.length * 10))
            setTyping(false)
            setMsgs((m) => [...m, { from, text, time: time(i), read: true }])
            await wait(Math.min(3000, 900 + text.length * 15))
          }
        }
        await wait(2500)
        setFading(true)
        await wait(500)
      }
    }
    void run()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [])

  const last = plain(draft.slice(-1))

  return (
    <div ref={box} role="img" aria-label="Demostración: Valentina responde por WhatsApp sobre ubicaciones y agenda una evaluación" style={{ width: "100%", aspectRatio: `${W} / ${H}`, position: "relative" }}>
      <style>{`@keyframes wa-in{from{opacity:0;transform:translateY(10px) scale(.96)}}@keyframes wa-dot{0%,60%,100%{opacity:.3;transform:none}30%{opacity:1;transform:translateY(-4px)}}`}</style>
      <div aria-hidden style={{ position: "absolute", top: 0, left: 0, width: W, height: H, transform: `scale(${scale})`, transformOrigin: "0 0" }}
        className="rounded-[54px] bg-[#16171b] p-[10px] text-[#111b21] shadow-[0_30px_60px_-20px_rgba(20,30,70,0.5)]">
        <div className="relative flex h-full flex-col overflow-hidden rounded-[45px] bg-[#efeae2]">
          <div className="bg-[#f6f6f6]">
            <div className="flex h-11 items-center justify-between px-7 text-[14px] font-semibold">
              <span>9:41</span>
              <span className="absolute left-1/2 top-2.5 h-7 w-24 -translate-x-1/2 rounded-full bg-black" />
              <span className="flex items-center gap-1"><Signal size={14} /><Wifi size={14} /><BatteryFull size={18} /></span>
            </div>
            <div className="flex items-center gap-2 border-b border-black/10 px-2 pb-2">
              <ChevronLeft size={24} className="text-[#007aff]" />
              <span className="flex size-9 items-center justify-center rounded-full border border-black/10 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/renew-symbol.svg" alt="" className="h-6" />
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block text-[15px]">Renew</b>
                <span className="block text-[11.5px] text-[#667781]">{typing ? "escribiendo…" : "Cuenta de empresa"}</span>
              </span>
              <Video size={21} className="text-[#007aff]" />
              <Phone size={19} className="mx-2 text-[#007aff]" />
            </div>
          </div>

          <div className={`flex min-h-0 flex-1 flex-col justify-end gap-1.5 overflow-hidden px-3 py-2 transition-opacity duration-500 ${fading ? "opacity-0" : ""}`}>
            <span className="mb-1 shrink-0 self-center rounded-lg bg-white px-2.5 py-1 text-[11px] text-[#54656f] shadow-sm">Hoy</span>
            {msgs.map((m, i) => (
              <div key={i} style={{ animation: "wa-in .3s ease-out" }}
                className={`max-w-[84%] shrink-0 whitespace-pre-line rounded-xl px-2.5 py-1.5 text-[13.5px] leading-[1.35] shadow-sm ${m.from === "c" ? "self-end rounded-tr-sm bg-[#d9fdd3]" : "self-start rounded-tl-sm bg-white"}`}>
                {m.text}
                <span className="float-right ml-2 mt-1.5 flex items-center gap-0.5 text-[10px] leading-none text-[#667781]">
                  {m.time}
                  {m.from === "c" && <CheckCheck size={14} className={m.read ? "text-[#53bdeb]" : ""} />}
                </span>
              </div>
            ))}
            {typing && (
              <div className="flex shrink-0 gap-1 self-start rounded-xl rounded-tl-sm bg-white px-3 py-3 shadow-sm">
                {[0, 1, 2].map((d) => <span key={d} className="size-2 rounded-full bg-[#8696a0]" style={{ animation: `wa-dot 1s ${d * 0.15}s infinite` }} />)}
              </div>
            )}
          </div>

          <div className="flex items-end gap-2 bg-[#f6f6f6] px-2.5 py-2">
            <Plus size={24} className="mb-1 text-[#007aff]" />
            <div className="min-h-8 min-w-0 flex-1 rounded-2xl border border-black/10 bg-white px-3 py-1.5 text-[13.5px] leading-[1.35]">
              {draft}
              {keyboard && <span className="ml-px inline-block h-4 w-0.5 animate-pulse bg-[#007aff] align-text-bottom" />}
            </div>
            {draft ? (
              <span className="flex size-8 items-center justify-center rounded-full bg-[#25d366] text-white"><SendHorizontal size={17} /></span>
            ) : (
              <><Camera size={22} className="mb-1 text-[#007aff]" /><Mic size={22} className="mb-1 text-[#007aff]" /></>
            )}
          </div>

          <div className="overflow-hidden bg-[#d1d4db] transition-[height] duration-300" style={{ height: keyboard ? 186 : 0 }}>
            <div className="flex flex-col gap-2 px-1 pt-2">
              {ROWS.map((row) => (
                <div key={row} className="flex justify-center gap-1">
                  {[...row].map((k) => (
                    <span key={k} className={`flex h-9 w-[25.5px] items-center justify-center rounded-md text-[17px] shadow-[0_1px_0_#898a8d] ${last === k ? "scale-125 bg-[#aab0bb]" : "bg-white"}`}>{k}</span>
                  ))}
                </div>
              ))}
              <span className={`mx-auto flex h-9 w-44 items-center justify-center rounded-md text-[13px] shadow-[0_1px_0_#898a8d] ${last === " " ? "bg-[#aab0bb]" : "bg-white"}`}>espacio</span>
            </div>
          </div>
          <div className="flex h-5 items-center justify-center bg-[#f6f6f6]"><span className="h-1 w-28 rounded-full bg-black" /></div>
        </div>
      </div>
    </div>
  )
}
