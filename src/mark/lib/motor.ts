/**
 * Motor de notificações.
 *
 * Roda a cada poucos minutos (cron) e também quando o app é aberto. Decide o
 * que está "vencido" para cada usuário e dispara o push — sempre gravando um
 * registro em `Enviada` ANTES de enviar, para que dois ticks simultâneos nunca
 * mandem a mesma notificação duas vezes. Se nenhum aparelho recebeu por uma
 * falha passageira, o registro é desfeito e o próximo tick tenta de novo.
 */
import { prisma } from "@/mark/lib/db";
import { enviarPush, type Payload } from "@/mark/lib/push";
import { DIA, preset, situacao } from "@/mark/lib/habitos";
import { diaLocal, duracaoExtenso, horaLocal, reais, rotuloMs, impacto } from "@/mark/lib/formato";
import { textoContagem, textoFoco } from "@/mark/lib/mensagens";
import { decidirLembrete, minutosLocais } from "@/mark/lib/rastreio/lembrete";
import { avisoDaHoraDificil, avisoDoDesde, avisosDoMarco, emSilencio } from "@/mark/lib/avisos-marcos";
import { simboloDaContagem, simboloDoMarco } from "@/mark/lib/deteccao";
import { doseVigente } from "@/mark/lib/rastreio/medicamento";
import { tabelaAusente } from "@/mark/lib/servicos/preferencias";

const EPOCH = new Date(0);

type Item = {
  tipo: string;
  refId: string;
  chave: string;
  ciclo: Date;
  payload: Payload;
  /** o que fica gravado em `Enviada`, quando não deve ser o texto enviado (ex.: lembrete de saúde) */
  registro?: { titulo: string; corpo: string };
};

/**
 * Grava o registro e envia. Retorna false se já tinha sido enviada antes.
 */
async function despachar(userId: string, item: Item, mudo = false): Promise<boolean> {
  let id: string;
  try {
    const registro = await prisma.enviada.create({
      select: { id: true },
      data: {
        userId,
        tipo: item.tipo,
        refId: item.refId,
        chave: item.chave,
        ciclo: item.ciclo,
        titulo: item.registro?.titulo ?? item.payload.titulo,
        corpo: item.registro?.corpo ?? item.payload.corpo,
      },
    });
    id = registro.id;
  } catch {
    return false; // violação de unique = já enviada
  }
  if (mudo) return false;
  const entrega = await enviarPush(userId, { ...item.payload, renovar: true }).catch(() => ({ entregues: 0, passageiras: 1 }));
  if (entrega.entregues === 0 && entrega.passageiras > 0) {
    // Quem chama só repete enquanto o aviso ainda está na hora dele.
    await prisma.enviada.delete({ where: { id } }).catch(() => {});
    return false;
  }
  return entrega.entregues > 0;
}

function dentroDaJanela(hora: number, alvo: number, largura = 3) {
  return hora >= alvo && hora < alvo + largura;
}

/** Diferença em dias de calendário no fuso do usuário. */
function diasDeCalendario(tz: string, de: Date, ate: Date): number {
  const a = Date.parse(`${diaLocal(tz, de)}T00:00:00Z`);
  const b = Date.parse(`${diaLocal(tz, ate)}T00:00:00Z`);
  return Math.round((b - a) / DIA);
}

const linhaDoMarco = (x: { simbolo: string; decorrido: number; p: { sufixo: string } }) =>
  `${x.simbolo} ${duracaoExtenso(x.decorrido)} ${x.p.sufixo}`;

export type Resultado = { enviadas: number; detalhes: string[] };

export async function processarUsuario(userId: string, agora = new Date()): Promise<Resultado> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      marcos: { where: { ativo: true, arquivadoEm: null }, orderBy: { criadoEm: "asc" } },
      // Arquivar uma contagem também a silencia: sem isso arquivar só esconderia
      // e os avisos diários continuariam chegando.
      contagens: { where: { arquivadoEm: null } },
      _count: { select: { inscricoes: true } },
    },
  });
  if (!u) return { enviadas: 0, detalhes: [] };

  // Sem nenhum dispositivo inscrito não há o que enviar — e não queremos
  // "queimar" os registros de dedupe antes da pessoa ativar as notificações.
  if (u._count.inscricoes === 0) return { enviadas: 0, detalhes: ["sem dispositivos"] };

  const tz = u.timezone || "America/Sao_Paulo";
  const hora = horaLocal(tz, agora);
  const hoje = diaLocal(tz, agora);
  const detalhes: string[] = [];
  let enviadas = 0;

  /* ------------------------------ marcos -------------------------------- */
  // Quanto cada um já juntou, para o meio-dia e a noite falarem de todos.
  const andamento = u.marcos
    .map((m) => ({ m, p: preset(m.preset), simbolo: simboloDoMarco(m), decorrido: agora.getTime() - m.cicloInicio.getTime() }))
    .filter((x) => x.decorrido >= 0);

  if (u.notifMarcos && !emSilencio(hora)) {
    const doMarco = (id: string, chave: string, ciclo: Date, texto: { titulo: string; corpo: string }): Item => ({
      tipo: "marco",
      refId: id,
      chave,
      ciclo,
      payload: {
        titulo: texto.titulo,
        corpo: texto.corpo,
        url: `/marcos/${id}`,
        // Uma etiqueta por aviso: com uma só por marco, o de 12 horas trocava o
        // de 6 horas que ainda estava na tela, sem tocar.
        tag: `marco-${id}-${chave}`,
        urgente: true,
        acoes: [
          { acao: "abrir", titulo: "Ver marco" },
          { acao: "conquistas", titulo: "Conquistas" },
        ],
      },
    });

    for (const { m } of andamento) {
      const enviados = new Set(
        (await prisma.enviada.findMany({ where: { refId: m.id, ciclo: m.cicloInicio }, select: { chave: true } })).map((e) => e.chave)
      );
      const st = impacto(m, agora.getTime());
      const extras: string[] = [];
      if (st.dinheiroEconomizado && st.dinheiroEconomizado >= 1) extras.push(`${reais(st.dinheiroEconomizado)} economizados`);
      if (st.unidadesEvitadas && st.unidadesEvitadas >= 1) extras.push(`${st.unidadesEvitadas} ${st.unidadeNome} a menos`);

      for (const a of avisosDoMarco({ ...m, melhorMs: Number(m.melhorMs) }, enviados, agora, tz, extras)) {
        if (await despachar(userId, doMarco(m.id, a.chave, m.cicloInicio, a), a.mudo)) {
          enviadas++;
          detalhes.push(`marco → ${a.chave}`);
        }
      }
    }

    // Um por vez, do primeiro marco que tiver um horário ruim chegando; cada marco, uma vez por dia.
    const recaidas = await prisma.recaida.findMany({
      where: { marcoId: { in: andamento.map((x) => x.m.id) } },
      orderBy: { quando: "desc" },
      take: 300,
      select: { marcoId: true, quando: true },
    });
    for (const { m } of andamento) {
      const texto = avisoDaHoraDificil(
        { ...m, melhorMs: Number(m.melhorMs) },
        recaidas.filter((r) => r.marcoId === m.id).map((r) => r.quando),
        agora,
        tz
      );
      if (!texto) continue;
      const item = doMarco(m.id, `dificil-${hoje}`, EPOCH, texto);
      item.payload.url = "/ajuda?sos=1";
      item.payload.acoes = [
        { acao: "sos", titulo: "Estou com vontade" },
        { acao: "marcos", titulo: "Ver meus marcos" },
      ];
      if (await despachar(userId, item)) {
        enviadas++;
        detalhes.push("hora difícil");
      }
      break;
    }

    // Contagens "desde": semana, meses e aniversários, na hora do resumo.
    if (dentroDaJanela(hora, Math.max(7, u.horaResumo))) {
      const desde = await prisma.acompanhamento.findMany({
        where: { userId, arquivadoEm: null },
        select: { id: true, titulo: true, categoria: true, emoji: true, inicio: true },
      });
      for (const a of desde) {
        const aviso = avisoDoDesde(a, agora, tz);
        if (!aviso) continue;
        const ok = await despachar(userId, {
          tipo: "desde",
          refId: a.id,
          chave: aviso.chave,
          ciclo: a.inicio,
          payload: {
            titulo: aviso.titulo,
            corpo: aviso.corpo,
            url: `/contagem/desde/${a.id}`,
            tag: `desde-${a.id}-${aviso.chave}`,
            acoes: [{ acao: "abrir", titulo: "Ver" }],
          },
        });
        if (ok) {
          enviadas++;
          detalhes.push(`desde → ${aviso.chave}`);
        }
      }
    }
  }

  /* ---------------------------- contagens ------------------------------- */
  for (const c of u.contagens) {
    if (!c.notificar) continue;
    const restante = c.alvo.getTime() - agora.getTime();

    const simbolo = simboloDaContagem(c);

    if (restante <= 0) {
      if (emSilencio(hora)) continue;
      // Chegou o dia. Se passou mais de um dia sem conseguir avisar, só registra.
      const ok = await despachar(userId, {
        tipo: "contagem",
        refId: c.id,
        chave: "chegou",
        ciclo: c.alvo,
        payload: {
          titulo: `${simbolo} CHEGOU O DIA: ${c.titulo}`,
          corpo: c.descricao?.trim()
            ? `${c.descricao.trim()}\n\nÉ hoje. Aproveita.`
            : "É hoje. Você contou os dias até aqui — aproveita cada minuto.",
          url: "/contagem",
          tag: `contagem-${c.id}`,
        },
      }, restante < -DIA);
      if (ok) {
        enviadas++;
        detalhes.push(`contagem ${c.titulo} → chegou`);
      }
      continue;
    }

    const faltam = diasDeCalendario(tz, agora, c.alvo);

    // Com aviso diário ligado, sai um por dia com a contagem — e a lista de
    // marcos é ignorada, senão os dois cairiam juntos no mesmo dia.
    if (!c.avisoDiario && !c.avisos.includes(faltam)) continue;
    // Cada contagem tem o seu horário: a viagem pode avisar ao meio-dia
    // mesmo com o resumo do app saindo às 8.
    if (!dentroDaJanela(hora, c.horaAviso)) continue;

    const principal = u.marcos[0];
    const texto = textoContagem({
      titulo: c.titulo,
      emoji: simbolo,
      descricao: c.descricao,
      faltaMs: restante,
      dias: faltam,
      progresso: Math.max(
        0,
        Math.min(1, (agora.getTime() - c.criadoEm.getTime()) / Math.max(1, c.alvo.getTime() - c.criadoEm.getTime()))
      ),
      marco: principal
        ? {
            sufixo: preset(principal.preset).sufixo,
            decorridoMs: agora.getTime() - principal.cicloInicio.getTime(),
            dinheiro: impacto(
              {
                preset: principal.preset,
                cicloInicio: principal.cicloInicio,
                unidadesPorDia: principal.unidadesPorDia,
                gastoDiario: principal.gastoDiario,
              },
              agora.getTime()
            ).dinheiroEconomizado,
          }
        : null,
      // A data do dia varia a frase sem sortear: relendo a mesma notificação
      // o texto é o mesmo, mas amanhã é outro.
      semente: Number(hoje.replaceAll("-", "")),
    });

    const ok = await despachar(userId, {
      tipo: "contagem",
      refId: c.id,
      // Diário usa a data como chave; por marco, o número de dias. Assim os
      // dois modos convivem sem colidir no índice de deduplicação.
      chave: c.avisoDiario ? `diario-${hoje}` : `d-${faltam}`,
      ciclo: c.alvo,
      payload: {
        ...texto,
        url: "/contagem",
        tag: `contagem-${c.id}`,
        // Na reta final a notificação fica na tela até você tocar.
        urgente: faltam <= 1,
        acoes: [
          { acao: "abrir", titulo: "Ver contagem" },
          { acao: "marcos", titulo: "Meus marcos" },
        ],
      },
    });
    if (ok) {
      enviadas++;
      detalhes.push(`contagem ${c.titulo} → ${c.avisoDiario ? "diário" : `d-${faltam}`} (faltam ${faltam})`);
    }
  }

  /* ------------------------- resumo da manhã ---------------------------- */
  if (u.notifResumoDiario && dentroDaJanela(hora, u.horaResumo) && (u.marcos.length || u.contagens.length)) {
    const linhas: string[] = [];
    for (const { p, simbolo, decorrido } of andamento.slice(0, 4)) {
      const prox = p.marcos.find((x) => x.ms > decorrido);
      linhas.push(`${simbolo} ${duracaoExtenso(decorrido)} ${p.sufixo}${prox ? `. Próximo: ${rotuloMs(prox.ms)}` : ""}`);
    }
    const proxima = u.contagens
      .filter((c) => c.alvo.getTime() > agora.getTime())
      .sort((a, b) => a.alvo.getTime() - b.alvo.getTime())[0];
    if (proxima) {
      const faltam = diasDeCalendario(tz, agora, proxima.alvo);
      linhas.push(`${simboloDaContagem(proxima)} ${proxima.titulo}: faltam ${faltam} ${faltam === 1 ? "dia" : "dias"}`);
    }

    if (linhas.length) {
      const ok = await despachar(userId, {
        tipo: "resumo",
        refId: userId,
        chave: `resumo-${hoje}`,
        ciclo: EPOCH,
        payload: {
          titulo: `Bom dia, ${u.nome.split(" ")[0]}`,
          corpo: linhas.join("\n"),
          url: "/marcos",
          tag: "resumo",
          acoes: [{ acao: "abrir", titulo: "Ver meus marcos" }],
        },
      });
      if (ok) {
        enviadas++;
        detalhes.push("resumo diário");
      }
    }
  }

  /* --------------------------- foco do meio-dia ------------------------- */
  // O terceiro toque do dia. A tarde é onde a maioria escorrega, e é também
  // onde lembrar da recompensa funciona melhor do que lembrar da regra.
  if (u.notifFoco && dentroDaJanela(hora, u.horaFoco) && andamento.length) {
    // Fala do que está mais perto de um marco, e lista os outros embaixo.
    const falta = (x: (typeof andamento)[number]) => (situacao(x.m.preset, x.decorrido).proximo?.ms ?? Infinity) - x.decorrido;
    const [principal, ...outros] = [...andamento].sort((a, b) => falta(a) - falta(b));
    const { m, p, decorrido } = principal;
    const s = situacao(m.preset, decorrido);

    const proxima = u.contagens
      .filter((c) => c.notificar && c.alvo.getTime() > agora.getTime())
      .sort((a, b) => a.alvo.getTime() - b.alvo.getTime())[0];

    const texto = textoFoco({
      primeiroNome: u.nome.split(" ")[0],
      sufixo: p.sufixo,
      decorridoMs: decorrido,
      proximoTitulo: s.proximo?.titulo ?? null,
      proximoFaltaMs: s.proximo ? s.proximo.ms - decorrido : null,
      dinheiro: impacto(
        { preset: m.preset, cicloInicio: m.cicloInicio, unidadesPorDia: m.unidadesPorDia, gastoDiario: m.gastoDiario },
        agora.getTime()
      ).dinheiroEconomizado,
      recompensa: proxima
        ? { titulo: proxima.titulo, dias: diasDeCalendario(tz, agora, proxima.alvo) }
        : null,
      semente: Number(hoje.replaceAll("-", "")),
    });

    const ok = await despachar(userId, {
      tipo: "foco",
      refId: userId,
      chave: `foco-${hoje}`,
      ciclo: EPOCH,
      payload: {
        titulo: texto.titulo,
        corpo: [texto.corpo, ...outros.slice(0, 3).map(linhaDoMarco)].join("\n"),
        url: "/marcos",
        tag: "foco",
        acoes: [
          { acao: "abrir", titulo: "Ver meus marcos" },
          { acao: "sos", titulo: "Estou com vontade" },
        ],
      },
    });
    if (ok) {
      enviadas++;
      detalhes.push("foco do meio-dia");
    }
  }

  /* --------------------------- fecho da noite --------------------------- */
  if (u.notifNoite && dentroDaJanela(hora, u.horaNoite) && andamento.length) {
    const ok = await despachar(userId, {
      tipo: "noite",
      refId: userId,
      chave: `noite-${hoje}`,
      ciclo: EPOCH,
      payload: {
        titulo: "🌙 Mais um dia fechado",
        corpo: [...andamento.slice(0, 4).map(linhaDoMarco), "Dormir é a forma mais fácil de ganhar as próximas 8 horas."].join("\n"),
        url: "/marcos",
        tag: "noite",
        acoes: [{ acao: "abrir", titulo: "Ver meus marcos" }],
      },
    });
    if (ok) {
      enviadas++;
      detalhes.push("fecho da noite");
    }
  }

  /* ------------------- lembrete de medicamento (opt-in) ------------------ */
  // Só para quem ligou o lembrete de um acompanhamento e informou o horário. O texto padrão é
  // neutro; nome e dose só vão na notificação se a pessoa escolheu o texto detalhado. Em `Enviada`
  // fica sempre o texto neutro: o registro de envios não guarda nome de medicamento.
  try {
    const tratamentos = await prisma.tratamento.findMany({
      where: { userId, lembrete: true, arquivadoEm: null, horario: { not: null } },
      include: { doses: true, tomadas: { where: { dia: hoje }, select: { id: true } } },
    });
    for (const t of tratamentos) {
      const texto = decidirLembrete({
        lembrete: t.lembrete,
        lembreteDetalhado: t.lembreteDetalhado,
        horario: t.horario,
        arquivado: false,
        nome: t.nome,
        dose: doseVigente(t.doses, agora.getTime())?.descricao ?? null,
        registradoHoje: t.tomadas.length > 0,
        minutosAgora: minutosLocais(tz, agora),
      });
      if (!texto) continue;
      const neutro = decidirLembrete({ lembrete: true, lembreteDetalhado: false, horario: t.horario, arquivado: false, nome: t.nome, dose: null, registradoHoje: false, minutosAgora: minutosLocais(tz, agora) })!;
      const ok = await despachar(userId, {
        tipo: "medicamento",
        refId: t.id,
        chave: `med-${hoje}`,
        ciclo: EPOCH,
        payload: { ...texto, url: `/temas/${t.medicamentoId}`, tag: `med-${t.id}`, acoes: [{ acao: "abrir", titulo: "Abrir o app" }] },
        registro: neutro,
      });
      if (ok) {
        enviadas++;
        detalhes.push("lembrete de registro");
      }
    }
  } catch (e) {
    // Banco ainda sem as tabelas novas: nada a lembrar, e o resto do motor segue.
    if (!tabelaAusente(e)) console.error("[motor] lembrete de medicamento", userId, e);
  }

  return { enviadas, detalhes };
}

/** Percorre todos os usuários que têm ao menos um dispositivo inscrito. */
export async function processarTodos(agora = new Date()) {
  const usuarios = await prisma.user.findMany({
    where: { inscricoes: { some: {} } },
    select: { id: true },
  });

  let total = 0;
  const detalhes: string[] = [];
  for (const u of usuarios) {
    try {
      const r = await processarUsuario(u.id, agora);
      total += r.enviadas;
      detalhes.push(...r.detalhes);
    } catch (e) {
      console.error("[motor] erro no usuário", u.id, e);
    }
  }
  return { usuarios: usuarios.length, enviadas: total, detalhes };
}
