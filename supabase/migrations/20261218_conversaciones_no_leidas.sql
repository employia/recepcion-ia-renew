-- Mensajes nuevos por conversación (módulo Conversaciones).
-- Proyecto Supabase: recepcion-digital-app.
--
-- El «leído» es del equipo de Renew (una sola credencial, PC y móvil a la vez), no de cada persona.
-- Solo cuentan los mensajes del paciente (actor patient, dirección inbound). Se guarda cuántos de
-- esos mensajes tenía la conversación cuando alguien la abrió, en vez de una hora: los mensajes se
-- guardan con la hora de WhatsApp, unos segundos antes de que el flujo los inserte, y comparar por
-- hora podría dejar sin contar un mensaje que llega justo mientras alguien abre la conversación.
-- Aditiva: no cambia datos ni políticas existentes.

create table if not exists public.conversation_reads (
  conversation_id uuid primary key references public.conversations (id) on delete cascade,
  patients_read integer not null default 0,
  read_at timestamptz not null default now()
);
alter table public.conversation_reads enable row level security;
drop policy if exists "staff lee estado de lectura" on public.conversation_reads;
create policy "staff lee estado de lectura" on public.conversation_reads
  for select using (exists (select 1 from public.profiles p where p.id = (select auth.uid())));
revoke all on public.conversation_reads from anon, authenticated;
grant select on public.conversation_reads to authenticated;
grant all on public.conversation_reads to service_role;

-- Las conversaciones que ya existen quedan como leídas, para que el historial no se llene de contadores.
insert into public.conversation_reads (conversation_id, patients_read)
select c.id, (select count(*)::int from public.messages m
              where m.conversation_id = c.id and m.actor = 'patient' and m.direction = 'inbound')
from public.conversations c
on conflict (conversation_id) do nothing;

-- Marca una conversación como leída por el equipo. Nunca retrocede.
create or replace function public.conversaciones_marcar_leida(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception 'no autorizado';
  end if;
  select count(*)::int into v_count from public.messages m
    where m.conversation_id = p_conversation and m.actor = 'patient' and m.direction = 'inbound';
  insert into public.conversation_reads (conversation_id, patients_read, read_at)
  values (p_conversation, v_count, now())
  on conflict (conversation_id) do update
    set patients_read = greatest(public.conversation_reads.patients_read, excluded.patients_read),
        read_at = excluded.read_at;
end $$;
revoke all on function public.conversaciones_marcar_leida(uuid) from public, anon;
grant execute on function public.conversaciones_marcar_leida(uuid) to authenticated;

-- Conversaciones con mensajes del paciente sin leer y cuántos son. Respeta RLS (solo el equipo).
create or replace function public.conversaciones_no_leidas()
returns table (conversation_id uuid, unread integer)
language sql
stable
set search_path = public
as $$
  select m.conversation_id, (count(*) - coalesce(max(r.patients_read), 0))::int as unread
  from public.messages m
  left join public.conversation_reads r on r.conversation_id = m.conversation_id
  where m.actor = 'patient' and m.direction = 'inbound'
  group by m.conversation_id
  having count(*) > coalesce(max(r.patients_read), 0)
$$;
revoke all on function public.conversaciones_no_leidas() from public, anon;
grant execute on function public.conversaciones_no_leidas() to authenticated;
