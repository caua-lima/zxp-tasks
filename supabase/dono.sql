-- Marca a conta que pode abrir "Gerenciar acessos" (rota /api/acessos).
--
-- Fica em raw_app_meta_data, que só o servidor e este editor alteram: o
-- usuário não consegue se promover pelo navegador. Troque o e-mail, rode no
-- SQL Editor do Supabase e depois saia e entre de novo no app.
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"papel":"dono"}'::jsonb
where email = lower('SEU_EMAIL')
returning email;
