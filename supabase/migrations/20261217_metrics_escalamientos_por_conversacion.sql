-- Métricas (recepcion-digital-app): los escalamientos se cuentan por conversación,
-- con la misma definición de "conversación" (Valentina respondió al menos una vez).
-- Así "Sin escalar a Renew" + "Pasados a una persona" = "Conversaciones".
-- Total, en espera, retomadas, tasa, motivos y sucursales salen del mismo CTE `esc`.
do $$
declare
  d text;

  procedure_name constant text := 'public.metrics_summary()';
  old_txt text[] := array[
    'esc as (select * from public.escalations where created_at >= now() - interval ''30 days''),',
    'else (select count(*) from public.escalations where status = ''waiting-person'') end,',
    'else (select count(*) from esc where status = ''resumed'') end,'
  ];
  new_txt text[] := array[
    '-- Una fila por conversacion escalada (solo las que cuentan como conversacion).
-- Motivo: el del primer escalamiento. Sucursal: la de la conversacion.
esc as (
  select c.id as conversation_id, c.branch_id,
    bool_or(e.status = ''waiting-person'') as waiting,
    (array_agg(e.trigger order by e.created_at))[1] as trigger
  from public.escalations e
  join convs c on c.id = e.conversation_id
  where e.created_at >= now() - interval ''30 days''
  group by c.id, c.branch_id
),',
    'else (select count(*) from esc where waiting) end,',
    'else (select count(*) from esc where not waiting) end,'
  ];
begin
  d := pg_get_functiondef(procedure_name::regprocedure);
  for i in 1 .. array_length(old_txt, 1) loop
    if position(old_txt[i] in d) = 0 then
      raise exception 'metrics_summary: no se encontro el fragmento %', i;
    end if;
    d := replace(d, old_txt[i], new_txt[i]);
  end loop;
  execute d;
end $$;
