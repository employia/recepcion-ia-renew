-- Métricas (proyecto Supabase recepcion-digital-app). Ya aplicado en la base como
-- las migraciones 20261217034856 y 20261217035426; este archivo sincroniza el repo.
-- 1. Una conversación cuenta solo si Valentina respondió al menos una vez.
-- 2. performance.unescalated: esas conversaciones sin ningún escalamiento a Renew.
do $$
declare
  d text;
  n text;
begin
  d := pg_get_functiondef('public.metrics_summary()'::regprocedure);

  n := replace(
    d,
    'convs as (select * from public.conversations where created_at >= now() - interval ''30 days'' and message_count > 0),',
    'convs as (select * from public.conversations where id in (select conversation_id from msgs where actor = ''valentina'')),'
  );
  if n = d then
    raise exception 'metrics_summary: no se encontro el CTE convs a modificar';
  end if;

  d := n;
  n := replace(
    d,
    '''errors'', null',
    '''unescalated'', case when (select count(*) from convs) = 0 then null
      else (select count(*) from convs c where not exists (select 1 from esc e where e.conversation_id = c.id)) end,
    ''errors'', null'
  );
  if n = d then
    raise exception 'metrics_summary: no se encontro la clave errors';
  end if;

  execute n;
end $$;
