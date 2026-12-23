-- Avisos de marcos, contagens, resumo do dia e lembretes: a cada 5 minutos.
--
-- O agendamento da Vercel no plano gratuito roda só uma vez por dia; este faz
-- o aviso chegar na hora. ANTES de rodar, troque COLE_O_SEGREDO_AQUI pelo
-- mesmo valor de CRON_SECRET na Vercel. Rodar de novo só reagenda.
--
-- Pra desligar:  select cron.unschedule('zxp-marcos');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'zxp-marcos',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://zxp-tasks.vercel.app/api/mark/cron/tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer COLE_O_SEGREDO_AQUI'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);
