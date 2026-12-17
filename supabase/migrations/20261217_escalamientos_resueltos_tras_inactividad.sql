-- Un escalamiento queda retomado = resuelto cuando pasan 10 minutos sin mensajes
-- de Valentina ni del personal de Renew (mismo plazo que el bloqueo en n8n).
-- resume_at sigue siendo el plazo mínimo desde el escalamiento.
create or replace function public.dashboard_reanudar_escalamientos()
returns void
language sql
set search_path to 'public'
as $function$
  with due as (
    select e.id,
      greatest(e.resume_at, (
        select max(m.created_at) + interval '10 minutes'
        from public.messages m
        where m.conversation_id = e.conversation_id
          and m.direction = 'outbound'
          and m.created_at >= e.created_at
      )) as at
    from public.escalations e
    where e.status = 'waiting-person' and e.resume_at is not null
  )
  update public.escalations e set status = 'resumed', resumed_at = due.at
    from due
    where e.id = due.id and due.at <= now();

  update public.conversations c set status = 'resolved'
    where c.status = 'waiting-human'
      and not exists (select 1 from public.escalations e where e.conversation_id = c.id and e.status = 'waiting-person');
$function$;

-- Conversaciones ya retomadas en las que el paciente no ha vuelto a escribir.
update public.conversations c set status = 'resolved'
  where c.status = 'attending'
    and exists (select 1 from public.escalations e where e.conversation_id = c.id and e.status = 'resumed')
    and not exists (select 1 from public.escalations e where e.conversation_id = c.id and e.status = 'waiting-person')
    and not exists (
      select 1 from public.messages m
      where m.conversation_id = c.id and m.direction = 'inbound'
        and m.created_at > (select max(e.resumed_at) from public.escalations e where e.conversation_id = c.id)
    );
