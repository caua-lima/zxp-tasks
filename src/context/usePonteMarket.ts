"use client";

import { Dispatch, SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { todayISO } from "@/lib/date-utils";
import { aplicarResposta, chaveDePendencias, lerResposta, montarPedido, projetoEspelhado } from "@/lib/ponte-market";
import { supabase } from "@/lib/supabase";
import { reconciliarExecucoes } from "@/lib/task-execution";
import { Board } from "@/lib/types";

export type EstadoDaPonte =
  | { estado: "desligada" }
  | { estado: "sincronizando" }
  | { estado: "em-dia" }
  | { estado: "erro"; mensagem: string };

/** Junta as mudanças seguidas (arrastar, digitar) num envio só. */
const ESPERA_MS = 800;
const TENTAR_DE_NOVO_MS = 60_000;
/**
 * Com o app aberto e parado. Cada consulta lê todas as tarefas abertas, e leitura é
 * cobrada (e tem cota) no banco que o time inteiro usa: até 10 abertas, de minuto
 * em minuto; quanto mais tarefas, mais espaçado, até 5 minutos.
 */
const consultaMs = (abertas: number) => Math.min(5 * 60_000, Math.max(60_000, abertas * 6_000));
/** De quanto em quanto tempo confere também as concluídas recentes. */
const COMPLETO_MS = 15 * 60_000;
/** Trocar de aba várias vezes seguidas não vira uma consulta por troca. */
const ENTRE_CONSULTAS_MS = 20_000;

async function chamarPonte(corpo: unknown) {
  const { data } = (await supabase?.auth.getSession()) ?? {};
  const token = data?.session?.access_token;
  if (!token) throw new Error("Entre na sua conta de novo.");
  let r: Response;
  try {
    r = await fetch("/api/market/tarefas", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo),
    });
  } catch {
    throw new Error("Sem internet: sincronizo com o Market quando voltar.");
  }
  const json: unknown = await r.json().catch(() => null);
  if (!r.ok) throw new Error((json as { erro?: string } | null)?.erro ?? "Não consegui falar com o Market.");
  const resposta = lerResposta(json);
  if (!resposta) throw new Error("O Market respondeu algo inesperado.");
  return resposta;
}

/**
 * Mantém o projeto espelhado igual à aba de Tarefas do ZXP Market.
 *
 * `pronta` só fica verdadeira com o quadro já em dia com a nuvem: um aparelho
 * parado há dias não pode levar a versão velha dele pro Market.
 */
export function usePonteMarket(
  board: Board,
  setBoard: Dispatch<SetStateAction<Board>>,
  pronta: boolean
): EstadoDaPonte {
  const ativa = !!projetoEspelhado(board);
  const abertas = useMemo(
    () => board.tasks.filter((t) => typeof t.market === "object" && t.status !== "done" && !t.deletedAt).length,
    [board]
  );
  const pendencias = useMemo(() => chaveDePendencias(board), [board]);
  const [estado, setEstado] = useState<EstadoDaPonte>({ estado: "sincronizando" });
  const [tentativa, setTentativa] = useState(0);

  const quadro = useRef(board);
  useEffect(() => {
    quadro.current = board;
  }, [board]);
  const emCurso = useRef(false);
  const ultima = useRef(0);
  const completoEm = useRef(0);
  const enviadas = useRef("");

  const sincronizar = useCallback(async () => {
    if (emCurso.current) return;
    const completo = Date.now() - completoEm.current > COMPLETO_MS;
    const pedido = montarPedido(quadro.current, { completo });
    if (!pedido) return;
    emCurso.current = true;
    enviadas.current = chaveDePendencias(quadro.current);
    setEstado({ estado: "sincronizando" });
    try {
      const resposta = await chamarPonte(pedido.corpo);
      const agora = new Date().toISOString();
      // Concluída, devolvida pra fila ou tirada de mim por lá: o cronômetro
      // daqui para no mesmo passo. "Fazendo" vindo de lá não liga nada.
      setBoard((b) => reconciliarExecucoes(aplicarResposta(b, pedido, resposta, agora, todayISO()), Date.parse(agora)));
      if (completo) completoEm.current = Date.now();
      setEstado({ estado: "em-dia" });
    } catch (e) {
      setEstado({ estado: "erro", mensagem: e instanceof Error ? e.message : "Não consegui falar com o Market." });
    } finally {
      ultima.current = Date.now();
      emCurso.current = false;
      // O que mudou durante o envio, ou falhou, ainda está pendente.
      setTentativa((n) => n + 1);
    }
  }, [setBoard]);

  // Mudou algo aqui: envia logo. Depois de uma falha, espera antes de insistir.
  const falhou = estado.estado === "erro";
  useEffect(() => {
    if (!pronta || !ativa || !pendencias) return;
    // Deu certo e continua igual: o Market não aceitou. Insistir na hora viraria
    // um pedido por segundo sem fim.
    const insistir = falhou || pendencias === enviadas.current;
    const t = setTimeout(() => void sincronizar(), insistir ? TENTAR_DE_NOVO_MS : ESPERA_MS);
    return () => clearTimeout(t);
  }, [pronta, ativa, pendencias, falhou, tentativa, sincronizar]);

  // Mudou algo lá: consulta ao abrir, ao voltar pro app e de tempos em tempos.
  useEffect(() => {
    if (!pronta || !ativa) return;
    const consultar = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - ultima.current < ENTRE_CONSULTAS_MS) return;
      void sincronizar();
    };
    // `pronta` pisca a cada gravação na nuvem: só a abertura do app consulta por isso.
    const primeira = completoEm.current ? undefined : setTimeout(consultar, ESPERA_MS);
    const intervalo = setInterval(consultar, consultaMs(abertas));
    document.addEventListener("visibilitychange", consultar);
    window.addEventListener("focus", consultar);
    window.addEventListener("online", consultar);
    return () => {
      clearTimeout(primeira);
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", consultar);
      window.removeEventListener("focus", consultar);
      window.removeEventListener("online", consultar);
    };
  }, [pronta, ativa, abertas, sincronizar]);

  return ativa ? estado : { estado: "desligada" };
}
