-- El dashboard (anon / authenticated) nunca puede borrar datos de produccion.
-- El borrado manual desde Supabase (postgres / service_role) sigue permitido.
drop trigger if exists trg_no_delete on public.conversations;
drop trigger if exists trg_no_truncate on public.conversations;
drop trigger if exists trg_no_delete on public.messages;
drop trigger if exists trg_no_truncate on public.messages;
drop trigger if exists trg_no_delete on public.escalations;
drop trigger if exists trg_no_truncate on public.escalations;
drop function if exists public.bloquear_borrado_datos();

revoke delete, truncate on public.conversations, public.messages, public.escalations, public.appointments from anon, authenticated;
grant delete, truncate on public.conversations, public.messages, public.escalations, public.appointments to service_role;
