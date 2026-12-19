"use client"

import { mutate } from "swr"
import { SWR_KEYS } from "./hooks"
import { supabase } from "./supabase"
import type { Conversation } from "./types"

/**
 * El equipo de Renew leyó una conversación: el contador de mensajes nuevos del paciente se apaga.
 * El estado vive en la base (lo comparten PC y móvil); aquí se actualiza la bandeja al instante y,
 * si la base no responde, se vuelve a pedir el estado real.
 */
export async function markConversationRead(id: string): Promise<void> {
  void mutate(
    SWR_KEYS.conversations,
    (current?: Conversation[]) => current?.map((c) => (c.id === id && c.unread ? { ...c, unread: 0 } : c)),
    { revalidate: false },
  )
  const { error } = await supabase.rpc("conversaciones_marcar_leida", { p_conversation: id })
  if (error) void mutate(SWR_KEYS.conversations)
}
