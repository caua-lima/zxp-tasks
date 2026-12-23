"use client";

import { useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { Task } from "@/lib/types";
import { Icone } from "../ui/Icone";
import { useCliqueNoFundo } from "./Modal";
import { useCamada } from "./useCamada";

export interface Command {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

interface CommandPaletteProps {
  commands: Command[];
  onOpenTask: (task: Task) => void;
  onClose: () => void;
}

export function CommandPalette({ commands, onOpenTask, onClose }: CommandPaletteProps) {
  const { tasks } = useApp();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useCamada(ref, true, onClose);
  const fundo = useCliqueNoFundo(onClose);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cmds = commands.filter((c) => !q || c.label.toLowerCase().includes(q));
    const matched: Command[] = [];
    if (q.length >= 2) {
      for (const t of tasks) {
        if (t.deletedAt || t.archivedAt) continue;
        if (t.title.toLowerCase().includes(q)) {
          matched.push({
            id: `task-${t.id}`,
            label: t.title,
            hint: "Tarefa",
            run: () => onOpenTask(t),
          });
        }
      }
    }
    // Quem digitou um nome quer a tarefa; os comandos vêm depois.
    return [...matched.slice(0, 8), ...cmds].slice(0, 14);
  }, [commands, query, tasks, onOpenTask]);

  function escolher(item: { run: () => void } | undefined) {
    if (!item) return;
    onClose();
    item.run();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const novo = Math.max(0, Math.min(results.length - 1, index + (e.key === "ArrowDown" ? 1 : -1)));
      setIndex(novo);
      ref.current?.querySelector(`#comando-${novo}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      escolher(results[index]);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-[#050a14]/75 p-3 pt-[calc(env(safe-area-inset-top)+12px)] sm:pt-[12vh]"
      {...fundo}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Buscar ou executar"
        tabIndex={-1}
        className="w-full max-w-lg overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--sidebar)] shadow-2xl outline-none"
      >
        <div className="flex items-center gap-2 border-b border-[var(--border)] pl-4 pr-2 focus-within:border-[var(--focus)]">
          <Icone nome="busca" className="text-[var(--muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded
            aria-controls="comandos"
            aria-activedescendant={results.length > 0 ? `comando-${index}` : undefined}
            placeholder="Buscar tarefa ou comando"
            aria-label="Buscar tarefa ou executar comando"
            className="min-h-[56px] min-w-0 flex-1 bg-transparent text-base text-[var(--foreground)] placeholder:text-[var(--muted)] focus-visible:outline-none!"
          />
          <button onClick={onClose} aria-label="Fechar busca" className="botao botao-icone bg-transparent">
            <Icone nome="fechar" />
          </button>
        </div>
        <ul id="comandos" role="listbox" aria-label="Resultados" className="max-h-[min(60dvh,420px)] overflow-y-auto p-1.5">
          {results.length === 0 && (
            <li className="px-4 py-5 text-sm text-[var(--muted)]">Nada com “{query.trim()}”.</li>
          )}
          {results.map((item, i) => (
            <li
              key={item.id}
              id={`comando-${i}`}
              role="option"
              aria-selected={i === index}
              onMouseMove={() => setIndex(i)}
              onClick={() => escolher(item)}
              className="item justify-between"
            >
              <span className="min-w-0 truncate">{item.label}</span>
              {item.hint && <kbd className="shrink-0 font-[family-name:var(--font-sans)] text-xs text-[var(--muted)]">{item.hint}</kbd>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
