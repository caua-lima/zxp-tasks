# Altitude: verificações, limites e reversão

Registro da entrega que juntou tarefa e cronômetro numa ação só, passou a contar
cada minuto uma vez e trocou o visual do app. Todos os dados usados são sintéticos.

## Antes e depois

"Antes" são as funções da revisão `c504339`; "depois", as desta entrega. As duas
rodaram com os mesmos horários. A e B são tarefas do mesmo projeto, em minutos.

| Caso | | Coluna de A | Rodando | A | B | Total do dia ou período | Projeto |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A e B juntas por 1 h | antes | Fazendo | A e B | 60 | 60 | 60 | 120 |
| | depois | Fazendo | A e B | 60 | 60 | 60 | 60 |
| Concluir no Kanban aos 10 min, olhar 20 min depois | antes | Feito | **A** | 30 | – | 30 | 30 |
| | depois | Feito | nenhum | 10 | – | 10 | 10 |
| Reabrir no mesmo dia após 20 min parada, olhar 5 min depois, B sempre ligada | antes | Feito | só B | 10 | 35 | 35 | 45 |
| | depois | Fazendo | A e B | 15 | 35 | 35 | 35 |
| Reabrir em outro dia, olhar 5 min depois | antes | **Feito** | A | 15 | – | 15 | 15 |
| | depois | Fazendo | A | 15 | – | 15 (10 + 5) | 15 |
| A 9h–10h, B 9h30–10h30 | antes | Fazendo | B | 60 | 60 | 90 | 120 |
| | depois | Fazendo | B | 60 | 60 | 90 | 90 |
| Virada do dia: A 23h40–0h20, B 0h–0h30 | antes | Fazendo | nenhum | 40 | 30 | 70 | 70 |
| | depois | Fazendo | nenhum | 40 | 30 | 50 (40 + 10) | 50 |
| Dois aparelhos sem internet iniciam A às 9h e 9h05, olhar às 9h35 | antes | Fazendo | **A duas vezes** | 65 | – | 35 | 65 |
| | depois | Fazendo | A | 35 | – | 35 | 35 |

Os testes que seguram isso: `src/lib/task-execution.test.ts`, `tempo.test.ts`
(com 400 combinações aleatórias comparadas a uma conta independente),
`sync-execucao.test.ts` e `fluxos.test.ts`.

## Sincronização

Dois defeitos antigos apareceram durante a conferência e foram corrigidos:

- **Duas abas abertas.** Uma tarefa criada numa aba era apagada da nuvem pela
  outra, que lia a referência compartilhada e concluía que ela tinha sido
  excluída. Cada aba agora tem a própria referência (`quadro-da-aba.ts`) e todo
  envio diz de qual versão partiu (`sincronia.ts`). Se outro aparelho gravou no
  meio, o app junta e reenvia, em vez de gravar por cima.
- **Troca de conta no mesmo aparelho.** As tarefas da conta anterior apareciam até
  a primeira sincronização, e continuavam se ela falhasse. Agora nada delas é
  desenhado, avisado ou enviado, e fica uma cópia de segurança local.

Se a nuvem não responde na entrada, o app avisa que as tarefas ainda não chegaram
e tenta de novo sozinho.

## O que foi verificado

| Onde | O quê |
| --- | --- |
| Automático | Lint sem erros (3 avisos que já existiam), TypeScript, testes unitários e build de produção |
| Banco descartável | Testes de integração dos marcos contra um Postgres local temporário |
| Navegador, build de produção local | Concluir e reabrir no quadro do celular, dois cronômetros, recarga, duas abas, troca de conta, queda da nuvem, app aberto sem internet, conta vazia, conta que não é dona |
| Larguras | 320, 375, 390, 430, 768, 1024, 1440, celular deitado (844×390) e equivalente a zoom de 200 %, sem rolagem lateral |
| Gravações | Um minuto de cronômetro ligado não grava nada; pausar grava uma vez |

A nuvem dos testes em navegador era um servidor local que imita o Supabase.

## O que não foi verificado

- Celular de verdade, app instalado nele e aviso chegando com o app fechado.
- Tempo real do Supabase entre dois aparelhos reais. A mescla e a releitura ao
  voltar para o app foram testadas; o canal em si, não.
- A ponte com o ZXP Market em produção.
- Leitor de tela e o ajuste de movimento reduzido ligados no sistema: a regra foi
  conferida no código.

## Limites conhecidos

- Duas abas abertas **sem internet**: o armazenamento do navegador guarda o quadro
  da última que salvou. O que a outra criou só está seguro depois de sincronizar.
- Aparelho que ainda não recebeu esta versão continua gravando do jeito antigo, por
  cima. Abrir o app com internet uma vez em cada aparelho resolve.
- Tempo antigo sem horário registrado aparece separado do total exato.
- O commit `68dfc9b` não compila sozinho: usa um arquivo que entrou no seguinte.

## Como voltar atrás

1. Na `main`, `git revert -m 1 <commit do merge>` e envie. A publicação seguinte
   volta ao app anterior.
2. Não há nada a desfazer no banco: nenhuma tabela, coluna ou variável mudou.
3. Os dados continuam legíveis pela versão anterior. O único campo novo no quadro,
   `limiteDesdeMs`, é opcional.
