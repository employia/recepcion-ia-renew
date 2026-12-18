-- Notificaciones de la Recepción IA: historial, agrupación de mensajes en el servidor y push del sistema.
-- Proyecto Supabase: recepcion-digital-app. Aplicada como migración `notificaciones_historial_y_push`.
--
-- Qué hace:
--  * `notifications`: historial (solo lectura para el dashboard; nadie lo borra desde la app).
--  * `reply_batches` + trigger en `messages`: el conteo de mensajes respondidos por Valentina ahora vive
--    en la base, no en el navegador, para que funcione con la app cerrada. Misma regla de antes:
--      - Ventana: 60 s sin mensajes nuevos de pacientes -> «Valentina respondió X mensajes».
--      - Tope: 5 min desde el primer mensaje del lote -> «Valentina se encargó de X conversaciones con éxito»
--        (sin contar las que terminaron escaladas; si todas escalaron, no hay aviso).
--    `pg_cron` revisa los lotes abiertos cada 5 s.
--  * Triggers en `appointments` (agendada / reprogramada / cancelada) y `escalations` (nuevo escalamiento).
--  * `push_subscriptions` + función `send-push` (Edge Function) para las notificaciones del sistema.
--
-- Los secretos (claves VAPID y secreto del webhook) NO están en este archivo: viven en Supabase Vault
-- con los nombres push_vapid_public, push_vapid_private, push_vapid_subject y push_webhook_secret.
-- Ningún trigger puede romper el registro de mensajes, citas o escalamientos: todos capturan sus errores.

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- Historial de notificaciones
-- ---------------------------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'replies_window', 'replies_cap',
    'appointment_booked', 'appointment_rescheduled', 'appointment_cancelled',
    'escalation', 'test'
  )),
  employee_id text not null check (employee_id in ('valentina', 'carlos', 'elena', 'steven')),
  title text not null,
  subtitle text not null default '',
  detail text not null default '',
  target_module text not null default 'conversations',
  target_section text,
  dedupe_key text unique,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists notifications_created_at_idx on public.notifications (created_at desc);

alter table public.notifications enable row level security;
drop policy if exists "staff lee notificaciones" on public.notifications;
create policy "staff lee notificaciones" on public.notifications
  for select using (exists (select 1 from public.profiles p where p.id = (select auth.uid())));
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- Última vez que cada persona abrió el historial (para el contador de «sin leer»).
create table if not exists public.notification_state (
  user_id uuid primary key default auth.uid() references auth.users (id),
  last_seen_at timestamptz not null default now()
);
alter table public.notification_state enable row level security;
drop policy if exists "cada usuario lee su estado" on public.notification_state;
create policy "cada usuario lee su estado" on public.notification_state
  for select using ((select auth.uid()) = user_id);
revoke all on public.notification_state from anon, authenticated;
grant select on public.notification_state to authenticated;
grant all on public.notification_state to service_role;

create or replace function public.notificaciones_marcar_vistas()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare v_now timestamptz := now();
begin
  if auth.uid() is null then raise exception 'no autenticado'; end if;
  insert into public.notification_state (user_id, last_seen_at) values (auth.uid(), v_now)
  on conflict (user_id) do update set last_seen_at = excluded.last_seen_at;
  return v_now;
end $$;
revoke all on function public.notificaciones_marcar_vistas() from public, anon;
grant execute on function public.notificaciones_marcar_vistas() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Suscripciones push (una por navegador o teléfono)
-- ---------------------------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "cada usuario lee sus suscripciones" on public.push_subscriptions;
create policy "cada usuario lee sus suscripciones" on public.push_subscriptions
  for select using ((select auth.uid()) = user_id);
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

create or replace function public.push_registrar(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'no autenticado'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid()) then raise exception 'sin perfil'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update set
    user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent, enabled = true, updated_at = now();
end $$;
revoke all on function public.push_registrar(text, text, text, text) from public, anon;
grant execute on function public.push_registrar(text, text, text, text) to authenticated;

-- Apaga las notificaciones del sistema en ese dispositivo (no borra la fila).
create or replace function public.push_desactivar(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.push_subscriptions set enabled = false, updated_at = now()
  where endpoint = p_endpoint and user_id = auth.uid();
$$;
revoke all on function public.push_desactivar(text) from public, anon;
grant execute on function public.push_desactivar(text) to authenticated;

-- Clave pública VAPID: el navegador la necesita para suscribirse. No es secreta.
create or replace function public.push_public_key()
returns text
language sql
security definer
set search_path = public, vault
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_public';
$$;
revoke all on function public.push_public_key() from public, anon;
grant execute on function public.push_public_key() to authenticated;

-- Configuración completa (con secretos): solo la Edge Function, con service_role.
create or replace function public.push_config()
returns jsonb
language sql
security definer
set search_path = public, vault
as $$
  select jsonb_build_object(
    'public',  (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_public'),
    'private', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_private'),
    'subject', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_subject'),
    'secret',  (select decrypted_secret from vault.decrypted_secrets where name = 'push_webhook_secret')
  );
$$;
revoke all on function public.push_config() from public, anon, authenticated;
grant execute on function public.push_config() to service_role;

-- ---------------------------------------------------------------------------------------------
-- Ayudas de texto (misma salida que el dashboard)
-- ---------------------------------------------------------------------------------------------
create or replace function public.dashboard_branch_name(p_id text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_id is null then 'Sin sucursal identificada'
    when p_id = 'alma-rosa-1-principal' then 'Alma Rosa I Principal'
    when p_id = 'alma-rosa-1-ampliacion' then 'Alma Rosa I Ampliación'
    when p_id = 'los-mameyes' then 'Los Mameyes'
    when p_id = 'san-isidro' then 'San Isidro'
    else p_id
  end;
$$;

create or replace function public.dashboard_fecha_corta(p_date date)
returns text
language sql
immutable
set search_path = public
as $$
  select case when p_date is null then '' else
    (array['dom','lun','mar','mié','jue','vie','sáb'])[extract(dow from p_date)::int + 1] || ', '
    || extract(day from p_date)::int || ' '
    || (array['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'])[extract(month from p_date)::int]
  end;
$$;

create or replace function public.dashboard_hora_local(p_ts timestamptz)
returns text
language sql
immutable
set search_path = public
as $$
  select to_char(p_ts at time zone 'America/Santo_Domingo', 'FMHH12:MI AM');
$$;

-- ---------------------------------------------------------------------------------------------
-- Lotes de mensajes respondidos por Valentina
-- ---------------------------------------------------------------------------------------------
create table if not exists public.reply_batches (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  -- Último mensaje de un paciente (o apertura del lote): de aquí cuenta la ventana de 60 s.
  window_from timestamptz not null default now(),
  last_reply_at timestamptz,
  replies integer not null default 0,
  conversation_ids uuid[] not null default '{}',
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_kind text check (closed_kind in ('window', 'cap')),
  closed_at timestamptz
);
-- Solo puede haber un lote abierto a la vez.
create unique index if not exists reply_batches_one_open on public.reply_batches ((true)) where status = 'open';
alter table public.reply_batches enable row level security;
revoke all on public.reply_batches from anon, authenticated;
grant all on public.reply_batches to service_role;

create or replace function public.notif_lote_mensaje()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    if new.actor = 'patient' and new.direction = 'inbound' then
      -- Mensaje de paciente: abre el lote o reinicia la ventana.
      insert into public.reply_batches (started_at, window_from) values (now(), now())
      on conflict ((true)) where status = 'open' do update set window_from = now();
    elsif new.actor = 'valentina' and new.direction = 'outbound' then
      -- Respuesta de Valentina: se suma al lote abierto (o abre uno).
      insert into public.reply_batches (started_at, window_from, last_reply_at, replies, conversation_ids)
      values (now(), now(), now(), 1, array[new.conversation_id])
      on conflict ((true)) where status = 'open' do update set
        last_reply_at = now(),
        replies = public.reply_batches.replies + 1,
        conversation_ids = case
          when new.conversation_id = any (public.reply_batches.conversation_ids) then public.reply_batches.conversation_ids
          else public.reply_batches.conversation_ids || new.conversation_id
        end;
    end if;
  exception when others then
    null; -- un fallo aquí nunca debe impedir registrar el mensaje
  end;
  return new;
end $$;

drop trigger if exists messages_notif_lote on public.messages;
create trigger messages_notif_lote after insert on public.messages
  for each row execute function public.notif_lote_mensaje();

-- Cierra los lotes que ya se calmaron (ventana de 60 s) o llegaron al tope de 5 min.
create or replace function public.dashboard_cerrar_lotes()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b record;
  v_kind text;
  v_esc uuid[];
  v_ids uuid[];
  v_names text[];
  v_listed text;
  v_n integer;
  v_title text;
begin
  for b in
    select * from public.reply_batches
    where status = 'open'
      and (now() >= window_from + interval '60 seconds' or now() >= started_at + interval '5 minutes')
    order by started_at
    for update skip locked
  loop
    -- Gana el plazo que venció primero.
    v_kind := case when b.window_from + interval '60 seconds' <= b.started_at + interval '5 minutes' then 'window' else 'cap' end;
    update public.reply_batches set status = 'closed', closed_kind = v_kind, closed_at = now() where id = b.id;
    if b.replies = 0 then continue; end if;

    begin
      select coalesce(array_agg(distinct e.conversation_id), '{}') into v_esc
      from public.escalations e
      where e.conversation_id = any (b.conversation_ids) and e.created_at >= b.started_at;

      if v_kind = 'window' then
        v_ids := b.conversation_ids;
      else
        select coalesce(array_agg(c), '{}') into v_ids from unnest(b.conversation_ids) c where not (c = any (v_esc));
        if cardinality(v_ids) = 0 then continue; end if;
      end if;

      select array_agg(nm order by first_ord) into v_names
      from (
        select coalesce(c.display_title, 'Contacto sin identificar') as nm, min(u.ord) as first_ord
        from unnest(v_ids) with ordinality as u(id, ord)
        left join public.conversations c on c.id = u.id
        group by 1
      ) t;

      v_listed := array_to_string(v_names[1:3], ', ')
        || case when cardinality(v_names) > 3 then ' y ' || (cardinality(v_names) - 3) || ' más' else '' end;

      if v_kind = 'window' then
        v_n := b.replies;
        v_title := 'Valentina respondió ' || v_n || case when v_n = 1 then ' mensaje' else ' mensajes' end;
      else
        v_n := cardinality(v_ids);
        v_title := 'Valentina se encargó de ' || v_n || case when v_n = 1 then ' conversación' else ' conversaciones' end || ' con éxito';
      end if;

      insert into public.notifications (kind, employee_id, title, subtitle, detail, target_module, dedupe_key, meta)
      values (
        case when v_kind = 'window' then 'replies_window' else 'replies_cap' end,
        'valentina', v_title, coalesce(v_listed, ''),
        'Última respuesta ' || public.dashboard_hora_local(coalesce(b.last_reply_at, b.started_at)),
        'conversations', 'batch:' || b.id,
        jsonb_build_object('replies', b.replies, 'conversations', cardinality(v_ids))
      )
      on conflict (dedupe_key) do nothing;
    exception when others then
      null;
    end;
  end loop;
end $$;
revoke all on function public.dashboard_cerrar_lotes() from public, anon, authenticated;
grant execute on function public.dashboard_cerrar_lotes() to service_role;

-- ---------------------------------------------------------------------------------------------
-- Citas y escalamientos
-- ---------------------------------------------------------------------------------------------
create or replace function public.notif_cita()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_name text := 'Contacto sin identificar';
  v_place text;
  v_when text;
  v_stamp timestamptz;
begin
  begin
    if tg_op = 'INSERT' then
      if new.status = 'cancelled' then return new; end if;
      v_kind := 'booked';
      v_stamp := new.created_at;
    else
      if new.status = 'cancelled' and old.status <> 'cancelled' then
        v_kind := 'cancelled';
      elsif new.status <> 'cancelled' and new.reschedules > old.reschedules then
        v_kind := 'rescheduled';
      else
        return new;
      end if;
      v_stamp := new.updated_at;
    end if;

    if new.conversation_id is not null then
      select coalesce(c.display_title, v_name) into v_name from public.conversations c where c.id = new.conversation_id;
      v_name := coalesce(v_name, 'Contacto sin identificar');
    end if;
    v_place := concat_ws(' · ', nullif(new.service, ''), public.dashboard_branch_name(new.branch_id));
    v_when := btrim(concat_ws(' ', public.dashboard_fecha_corta(new.appointment_date), new.appointment_time));

    insert into public.notifications (kind, employee_id, title, subtitle, detail, target_module, target_section, meta)
    values (
      'appointment_' || case v_kind when 'booked' then 'booked' when 'rescheduled' then 'rescheduled' else 'cancelled' end,
      'elena',
      case v_kind when 'booked' then 'Cita agendada' when 'rescheduled' then 'Cita reprogramada' else 'Cita cancelada' end,
      v_name || ' · ' || public.dashboard_hora_local(v_stamp),
      concat_ws(' · ', nullif(v_place, ''), nullif(case when v_kind = 'rescheduled' then 'nueva fecha ' || v_when else v_when end, '')),
      'metrics', 'metrics-appointments',
      jsonb_build_object('appointment_id', new.id)
    );
  exception when others then
    null;
  end;
  return new;
end $$;

drop trigger if exists appointments_notif on public.appointments;
create trigger appointments_notif after insert or update on public.appointments
  for each row execute function public.notif_cita();

create or replace function public.notif_escalamiento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_name text := 'Contacto sin identificar';
begin
  begin
    select coalesce(c.display_title, v_name) into v_name from public.conversations c where c.id = new.conversation_id;
    insert into public.notifications (kind, employee_id, title, subtitle, detail, target_module, dedupe_key, meta)
    values (
      'escalation', 'steven', 'Nuevo escalamiento',
      coalesce(v_name, 'Contacto sin identificar') || ' · ' || public.dashboard_branch_name(new.branch_id),
      new.reason, 'escalations', 'esc:' || new.id,
      jsonb_build_object('escalation_id', new.id)
    )
    on conflict (dedupe_key) do nothing;
  exception when others then
    null;
  end;
  return new;
end $$;

drop trigger if exists escalations_notif on public.escalations;
create trigger escalations_notif after insert on public.escalations
  for each row execute function public.notif_escalamiento();

-- ---------------------------------------------------------------------------------------------
-- Envío push: cada notificación nueva avisa a la Edge Function `send-push`
-- ---------------------------------------------------------------------------------------------
create or replace function public.notif_enviar_push()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_secret text;
begin
  begin
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
    if v_secret is null then return new; end if;
    perform net.http_post(
      url := 'https://scwhujwxpdijekzxmyco.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
      body := jsonb_build_object('id', new.id),
      timeout_milliseconds := 5000
    );
  exception when others then
    null; -- sin push, la notificación igual queda en el historial
  end;
  return new;
end $$;

drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications
  for each row execute function public.notif_enviar_push();

-- ---------------------------------------------------------------------------------------------
-- Tiempo real y reloj
-- ---------------------------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

do $$
begin
  perform cron.unschedule('dashboard-cerrar-lotes');
exception when others then
  null;
end $$;
select cron.schedule('dashboard-cerrar-lotes', '5 seconds', 'select public.dashboard_cerrar_lotes()');
