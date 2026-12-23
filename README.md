# ZXP Tasks

App pessoal de tarefas, cronograma e metas — Next.js (App Router) + React,
com Supabase como camada opcional de sincronização entre aparelhos e um
service worker para uso como PWA offline.

## Arquitetura em uma frase

O estado inteiro do app é um único `Board` (tópicos, tarefas, cronograma,
metas, programações, revisões...) guardado no `localStorage` do navegador e,
quando há login, espelhado numa única linha jsonb por usuário no Postgres do
Supabase — sincronizado por Realtime mais uma reconciliação ao voltar o
foco/ficar online. A lógica de negócio vive em funções puras testáveis sob
`src/lib/*.ts`; componentes React e o `AppContext` são wrappers finos por
cima delas.

Leia `AGENTS.md` antes de mexer em código específico de Next.js — esta
versão tem diferenças do Next.js "de sempre", documentadas em
`node_modules/next/dist/docs/`.

## Configuração

1. `npm install`
2. Copie `.env.local.example` para `.env.local` e preencha o que for usar
   (cada bloco do arquivo explica onde pegar o valor e o que fica exposto
   ao navegador vs. o que é só de servidor):
   - **Supabase** (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`)
     — sincronização entre aparelhos. Sem isso o app funciona só localmente
     neste navegador.
   - **Web Push** (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
     `VAPID_SUBJECT`) — avisos que saem de um aparelho e chegam nos outros.
     Gere o par com `npx web-push generate-vapid-keys`.
   - **Ponte com o ZXP Finance** (`TASKS_FINANCE_BRIDGE_SECRET`,
     `SUPABASE_SERVICE_ROLE_KEY`, `TASKS_OWNER_USER_ID`) — endpoint
     `/api/desejos-em-aberto`, só leitura, usado por outro app (repositório
     separado) para ler os desejos em aberto. Opcional.
3. Se for usar Supabase, rode uma vez no SQL Editor do projeto, nesta ordem:
   - `supabase/boards.sql` — tabela `boards` (schema + RLS) onde cada conta
     guarda o próprio quadro.
   - `supabase/realtime-boards.sql` — liga a replicação em tempo real por
     cima da tabela acima (sem isto o app ainda sincroniza, só que apenas ao
     voltar o foco, não instantaneamente).
   - `supabase/push-subscriptions.sql` — tabela de inscrições de Web Push,
     uma linha por aparelho.
   - `supabase/despertador-cron.sql` — opcional: faz o Supabase chamar
     `/api/despertador` a cada minuto, que é o que dispara o despertador das
     programações com o app fechado. Exige `DESPERTADOR_SECRET`,
     `SUPABASE_SERVICE_ROLE_KEY` e as chaves VAPID na Vercel; troque a URL e
     o segredo dentro do arquivo antes de rodar.
   Rodar os três primeiros de novo não tem problema: cada um confere o que já existe
   antes de agir.
4. Para a tela "Gerenciar acessos", preencha `SUPABASE_SERVICE_ROLE_KEY` e rode
   `supabase/dono.sql` com o seu e-mail — só a conta marcada ali vê e usa a tela.
5. `npm run dev` e abra `http://localhost:3000`.

### Marcos, contagem, sono e ajuda

Vieram do ZXP Mark e vivem em `src/mark`, `src/app/(mark)` e `src/app/api/mark`.
Usam um Postgres próprio (Prisma), separado do quadro. O login é o mesmo:
`/api/mark/sessao` confere o token do Supabase e abre a sessão dessas telas. O
dono do app (`supabase/dono.sql`) usa a conta de administrador que já existia
no ZXP Mark; as demais começam vazias.

Na Vercel: `DATABASE_URL`, `AUTH_SECRET`, `CRON_SECRET` e as chaves VAPID. Para
os avisos saírem na hora, rode `supabase/marcos-cron.sql` com o `CRON_SECRET`.
Sem as variáveis, o resto do app funciona e essas telas dizem o que falta.

Os testes que usam banco só rodam com `ZXP_TESTE_DB=1`; aponte `DATABASE_URL`
para um Postgres local e descartável, nunca para o de produção.

### União com o ZXP Market

O dono pode unir UM projeto à aba de Tarefas do ZXP Market (botão "Unir com as
tarefas do ZXP Market", dentro do projeto). A partir daí as tarefas desse projeto
e as que estão atribuídas a ele no Market são a mesma lista: título, descrição,
status, prioridade, prazo e exclusão andam nos dois sentidos. As tarefas do resto
do time nunca vêm para cá.

- Mudou aqui: vai em ~2 segundos. Mudou lá: chega ao voltar para o app, ou sozinho
  com ele aberto (de 1 em 1 minuto; mais espaçado, até 5, com muitas tarefas).
- Excluir em um lado exclui no outro, inclusive o que outra pessoa pediu. Aqui vai
  para a lixeira; restaurar recria no Market.
- Levar para outro projeto não é excluir: só sai do Market o que o dono criou.
- Excluir o projeto inteiro desliga a união e não apaga nada no Market.
- Checklist, recorrência, metas e tempo ficam só aqui.

Na Vercel deste app: `ZXP_MARKET_URL` e `ZXP_PONTE_SEGREDO`. Na do ZXP Market: o
mesmo `ZXP_PONTE_SEGREDO` e `ZXP_PONTE_EMAIL` (o login do dono lá). As regras ficam
em `src/lib/ponte-market.ts`; do outro lado, em `lib/ponte-tasks-run.ts`.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento (Turbopack). |
| `npm run build` | Build de produção. |
| `npm start` | Serve o build de produção. |
| `npm run lint` | ESLint. |
| `npm test` | Roda todo arquivo `*.test.ts` sob `src/` com o test runner nativo do Node (via `tsx`). |

## Testes

Os testes cobrem a lógica pura em `src/lib/*.ts` (nenhum mock de DOM ou de
rede) e rodam com `node --import tsx --test`. Novo arquivo `algo.test.ts` em
qualquer lugar sob `src/` é descoberto automaticamente — não precisa
registrar em lugar nenhum.
