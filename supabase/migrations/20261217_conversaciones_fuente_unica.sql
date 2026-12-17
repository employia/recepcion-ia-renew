-- 1. Una sola definición de "conversación" para Conversaciones y Métricas:
--    Valentina respondió al menos una vez en los últimos 30 días.
create or replace view public.dashboard_conversaciones
with (security_invoker = true) as
  select c.* from public.conversations c
  where exists (
    select 1 from public.messages m
    where m.conversation_id = c.id and m.actor = 'valentina'
      and m.created_at >= now() - interval '30 days'
  );
revoke all on public.dashboard_conversaciones from anon, authenticated;
grant select on public.dashboard_conversaciones to authenticated;

do $$
declare
  d text := pg_get_functiondef('public.metrics_summary()'::regprocedure);
  old_txt text := 'convs as (select * from public.conversations where id in (select conversation_id from msgs where actor = ''valentina'')),';
begin
  if position(old_txt in d) = 0 then
    raise exception 'metrics_summary: no se encontro el CTE convs';
  end if;
  execute replace(d, old_txt, 'convs as (select * from public.dashboard_conversaciones),');
end $$;

-- 2. Archivados y papelera en la base (antes: IndexedDB de cada dispositivo).
create table public.dashboard_registros_ocultos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  record_key text not null,
  kind text not null check (kind in ('conversation', 'escalation')),
  status text not null check (status in ('archived', 'trash', 'deleted')),
  data jsonb,
  moved_at timestamptz not null default now(),
  primary key (user_id, record_key)
);
alter table public.dashboard_registros_ocultos enable row level security;
revoke all on public.dashboard_registros_ocultos from anon, authenticated;
grant select, insert, update, delete on public.dashboard_registros_ocultos to authenticated;
create policy "cada usuario gestiona sus registros" on public.dashboard_registros_ocultos
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
