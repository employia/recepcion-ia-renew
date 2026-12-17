-- Evidencia de produccion: conversations, messages y escalations no se pueden borrar ni vaciar
-- (ni desde el dashboard, ni con service_role, ni por cascada). Archivar solo oculta, nunca borra.
create or replace function public.bloquear_borrado_datos()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  raise exception 'Borrado bloqueado en %: los datos de produccion no se eliminan; use archivar.', tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

drop trigger if exists trg_no_delete on public.conversations;
create trigger trg_no_delete before delete on public.conversations
  for each row execute function public.bloquear_borrado_datos();
drop trigger if exists trg_no_truncate on public.conversations;
create trigger trg_no_truncate before truncate on public.conversations
  for each statement execute function public.bloquear_borrado_datos();

drop trigger if exists trg_no_delete on public.messages;
create trigger trg_no_delete before delete on public.messages
  for each row execute function public.bloquear_borrado_datos();
drop trigger if exists trg_no_truncate on public.messages;
create trigger trg_no_truncate before truncate on public.messages
  for each statement execute function public.bloquear_borrado_datos();

drop trigger if exists trg_no_delete on public.escalations;
create trigger trg_no_delete before delete on public.escalations
  for each row execute function public.bloquear_borrado_datos();
drop trigger if exists trg_no_truncate on public.escalations;
create trigger trg_no_truncate before truncate on public.escalations
  for each statement execute function public.bloquear_borrado_datos();

revoke delete, truncate on public.conversations, public.messages, public.escalations from anon, authenticated, service_role;
