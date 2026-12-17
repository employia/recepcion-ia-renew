-- Avisos en vivo de Actividad (mensajes respondidos por Valentina, citas agendadas, reprogramadas y canceladas).
-- Proyecto Supabase: recepcion-digital-app. Ya aplicado en la base como migración realtime_actividad_recepcion.
-- Solo agrega las tablas a la publicación realtime; no cambia datos ni políticas RLS.
alter publication supabase_realtime add table public.messages, public.appointments;
