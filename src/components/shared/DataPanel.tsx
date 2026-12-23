"use client";

import { useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { useAuth } from "@/context/AuthContext";
import { BackupValidation, estimateSizeKb, validateBackup } from "@/lib/task-backup";
import { todayISO } from "@/lib/date-utils";
import { lastBackupDate } from "@/lib/storage";
import { Modal } from "./Modal";
import { ConfirmDialog } from "./ConfirmDialog";
import { useToast } from "./Toast";
import { Icone } from "../ui/Icone";

export function DataPanel({ onClose }: { onClose: () => void }) {
  const { board, tasks, topics, exportData, importData, restoreTask, purgeTask, emptyTrash } =
    useApp();
  const { user } = useAuth();
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ json: string; validation: BackupValidation } | null>(
    null
  );
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState<string | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);

  const trash = tasks.filter((t) => t.deletedAt);
  const active = tasks.filter((t) => !t.deletedAt);

  function handleExport() {
    const blob = new Blob([exportData()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `zxp-tasks-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup exportado.");
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const json = await file.text();
    e.target.value = "";
    const validation = validateBackup(json);
    if (!validation.valid) {
      showToast(validation.error ?? "Arquivo inválido.");
      return;
    }
    setPending({ json, validation });
  }

  function runImport(mode: "merge" | "replace") {
    if (!pending) return;
    const report = importData(pending.json, mode);
    setPending(null);
    if (!report) {
      showToast("Não foi possível importar esse arquivo.");
      return;
    }
    showToast(
      `Importado: ${report.tasksAdded} tarefas, ${report.topicsAdded} projetos, ` +
        `${report.scheduleAdded} blocos de cronograma` +
        (report.duplicatesSkipped > 0 ? `. ${report.duplicatesSkipped} já existiam` : "")
    );
  }

  const last = lastBackupDate();

  return (
    <>
      <Modal title="Dados e backup" onClose={onClose} wide>
        <div className="space-y-6">
          <section aria-label="Backup">
            <p className="text-sm text-[var(--muted)]">
              {user
                ? "Seus dados já acompanham a sua conta em qualquer aparelho. O arquivo de backup é uma cópia extra, pra guardar com você."
                : "Seus dados ficam somente neste navegador. Exporte um backup antes de limpar os dados dele."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={handleExport} className="botao botao-primario">
                <Icone nome="baixar" tamanho={18} />
                Exportar backup
              </button>
              <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={handleFile} />
              <button type="button" onClick={() => fileRef.current?.click()} className="botao">
                Importar backup
              </button>
            </div>
            <p className="mt-3 text-sm tabular-nums text-[var(--muted)]">
              Última cópia automática neste aparelho: {last ? new Date(last).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "nenhuma ainda"}
            </p>
          </section>

          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Tarefas", value: active.length },
              { label: "Projetos", value: topics.filter((t) => !t.deletedAt).length },
              { label: "Na lixeira", value: trash.length },
              { label: "Tamanho", value: `${estimateSizeKb(board)} KB` },
            ].map((s) => (
              <div key={s.label} className="flex flex-col-reverse rounded-2xl bg-[var(--surface)] p-3">
                <dt className="text-sm text-[var(--muted)]">{s.label}</dt>
                <dd className="font-[family-name:var(--font-display)] text-xl font-semibold tabular-nums text-[var(--foreground)]">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>

          <section aria-labelledby="dados-lixeira">
            <div className="flex min-h-11 items-center justify-between gap-2">
              <h3 id="dados-lixeira" className="titulo-secao text-[var(--foreground)]">
                Lixeira
              </h3>
              {trash.length > 0 && (
                <button type="button" onClick={() => setConfirmEmpty(true)} className="botao botao-menor text-[var(--danger)]">
                  Esvaziar
                </button>
              )}
            </div>
            {trash.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">Nada na lixeira.</p>
            ) : (
              <ul className="mt-1 space-y-2">
                {trash.map((t) => {
                  const projeto = topics.find((x) => x.id === t.topicId);
                  return (
                    <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-[var(--surface)] p-3">
                      <span className="min-w-0 flex-1 basis-48 break-words text-[15px] text-[var(--foreground)]">
                        {t.title}
                        {projeto && (
                          <span className="block text-xs text-[var(--muted)]">
                            {projeto.name}
                            {projeto.deletedAt && " (excluído)"}
                          </span>
                        )}
                      </span>
                      <span className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            restoreTask(t.id);
                            showToast("Tarefa restaurada.");
                          }}
                          aria-label={`Restaurar: ${t.title}`}
                          className="botao botao-menor"
                        >
                          Restaurar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPurge(t.id)}
                          aria-label={`Excluir de vez: ${t.title}`}
                          className="botao botao-menor text-[var(--danger)]"
                        >
                          Excluir
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </Modal>

      {pending && !confirmReplace && (
        <Modal
          title="Importar backup"
          onClose={() => setPending(null)}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setPending(null)} className="botao">
                Cancelar
              </button>
              <button type="button" onClick={() => setConfirmReplace(true)} className="botao text-[var(--danger)]">
                Substituir tudo
              </button>
              <button type="button" onClick={() => runImport("merge")} className="botao botao-primario">
                Mesclar
              </button>
            </div>
          }
        >
          <div className="space-y-4 text-[15px]">
            <p className="text-[var(--muted)]">
              <strong className="text-[var(--foreground)]">Mesclar</strong> mantém o que já existe e adiciona o que falta.{" "}
              <strong className="text-[var(--foreground)]">Substituir tudo</strong> troca os dados atuais pelos do arquivo.
            </p>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-2xl bg-[var(--surface)] p-3 text-sm">
              {[
                ["Projetos", pending.validation.topics],
                ["Tarefas", pending.validation.tasks],
                ["Blocos de cronograma", pending.validation.schedule],
                ["Metas", pending.validation.metas],
                ["Programações", pending.validation.programacoes],
                ["Grupos", pending.validation.groups],
                ["Revisões semanais", pending.validation.weeklyReviews],
                ["Dias com foco marcado", pending.validation.dailyFocusDays],
              ].map(([label, value]) => (
                <li key={label} className="flex justify-between gap-2 text-[var(--foreground)]">
                  <span className="text-[var(--muted)]">{label}</span>
                  <span className="tabular-nums">{value}</span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-[var(--muted)]">Uma cópia dos dados atuais fica guardada neste aparelho antes de qualquer mudança.</p>
          </div>
        </Modal>
      )}

      {pending && confirmReplace && (
        <ConfirmDialog
          title="Substituir todos os dados?"
          message="Projetos, tarefas, cronograma e metas de agora são trocados pelo conteúdo do arquivo. Uma cópia fica guardada neste aparelho, mas não há botão de desfazer."
          confirmLabel="Substituir tudo"
          danger
          onCancel={() => setConfirmReplace(false)}
          onConfirm={() => {
            setConfirmReplace(false);
            runImport("replace");
          }}
        />
      )}

      {confirmEmpty && (
        <ConfirmDialog
          title="Esvaziar lixeira"
          message={`Isso apaga definitivamente ${trash.length} ${trash.length === 1 ? "tarefa" : "tarefas"}. Uma cópia fica guardada neste aparelho, mas não há botão de desfazer.`}
          confirmLabel="Apagar definitivamente"
          danger
          onCancel={() => setConfirmEmpty(false)}
          onConfirm={() => {
            emptyTrash();
            setConfirmEmpty(false);
            showToast("Lixeira esvaziada.");
          }}
        />
      )}

      {confirmPurge && (
        <ConfirmDialog
          title="Excluir definitivamente"
          message="Essa tarefa some de vez. Uma cópia fica guardada neste aparelho, mas não há botão de desfazer."
          confirmLabel="Apagar definitivamente"
          danger
          onCancel={() => setConfirmPurge(null)}
          onConfirm={() => {
            purgeTask(confirmPurge);
            setConfirmPurge(null);
            showToast("Tarefa apagada.");
          }}
        />
      )}
    </>
  );
}
