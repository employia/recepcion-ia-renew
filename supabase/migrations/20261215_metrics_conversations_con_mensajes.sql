-- Métricas: "Conversaciones" cuenta solo las que tienen al menos un mensaje.
-- Una conversación sin mensajes (p. ej. creada por dashboard_registrar_cita al
-- agendar un contacto que nunca escribió) no la atendió Valentina y desajustaba
-- "Conversaciones" frente a "Valentina atendió". Afecta a conversaciones,
-- sucursales y la tasa de escalamiento, que comparten el mismo CTE `convs`.
-- Proyecto Supabase: recepcion-digital-app.
do $$
declare
  d text;
  nuevo text;
begin
  select pg_get_functiondef(p.oid) into d
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'metrics_summary';

  nuevo := replace(
    d,
    'convs as (select * from public.conversations where created_at >= now() - interval ''30 days''),',
    'convs as (select * from public.conversations where created_at >= now() - interval ''30 days'' and message_count > 0),'
  );

  if nuevo = d then
    raise exception 'metrics_summary: no se encontro el CTE convs a modificar';
  end if;

  execute nuevo;
end $$;
