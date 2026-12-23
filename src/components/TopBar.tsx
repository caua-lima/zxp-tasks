"use client";

import { SortKey, TaskFilters } from "@/lib/task-filters";
import { TaskEnergy, TaskPriority } from "@/lib/types";
import { ENERGY_LABEL, ENERGY_ORDER, PRIORITY_LABEL, PRIORITY_ORDER } from "@/lib/priority";
import { Icone } from "./ui/Icone";
import { ZxpMark } from "./ZxpMark";

interface TopBarProps {
  title: string;
  filters: TaskFilters;
  onChangeFilters: (filters: TaskFilters) => void;
  sortKey: SortKey;
  onChangeSort: (key: SortKey) => void;
  /**
   * "full" = mapa (busca, prioridade, energia, ordem, ocultar feitas).
   * "priority" = Hoje, onde ordenar/ocultar não fazem sentido porque as seções
   * já são semânticas — mas filtrar por prioridade faz.
   */
  filterMode: "full" | "priority" | "none";
  onOpenData: () => void;
  onOpenPalette: () => void;
}

export function TopBar({
  title,
  filters,
  onChangeFilters,
  sortKey,
  onChangeSort,
  filterMode,
  onOpenData,
  onOpenPalette,
}: TopBarProps) {
  const full = filterMode === "full";
  const mudar = (parte: Partial<TaskFilters>) => onChangeFilters({ ...filters, ...parte });
  // Só conta o que vale NESTA tela: um filtro de energia ligado no mapa não
  // age em Hoje, e "Limpar" ali não teria o que limpar.
  const ativos =
    !!filters.search?.trim() ||
    !!filters.priority ||
    (full && (!!filters.energy || !!filters.onlyOverdue || !!filters.hideDone));

  return (
    <header className="shrink-0 border-b border-[var(--border)] bg-[var(--background)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center justify-between gap-2 pl-4 pr-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* No celular o menu fica guardado, e com ele sumia a única marca da
              tela. No desktop ela já está no topo do menu. */}
          <span className="md:hidden">
            <ZxpMark size={26} />
          </span>
          <h2 className="truncate text-[15px] font-semibold text-[var(--foreground)]">{title}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button onClick={onOpenPalette} className="botao px-3 sm:pr-2.5" aria-label="Buscar ou executar">
            <Icone nome="busca" tamanho={18} />
            <span className="hidden sm:inline">Buscar ou executar</span>
            <kbd className="hidden rounded-md border border-[var(--border)] px-1.5 py-0.5 font-[family-name:var(--font-sans)] text-xs font-medium text-[var(--muted)] lg:inline">
              Ctrl K
            </kbd>
          </button>
          <button onClick={onOpenData} className="botao px-3" aria-label="Dados e backup">
            <Icone nome="dados" tamanho={18} />
            <span className="hidden sm:inline">Dados</span>
          </button>
        </div>
      </div>

      {filterMode !== "none" && (
        <div
          role="group"
          aria-label="Filtrar tarefas desta tela"
          className="sem-barra flex items-center gap-2 overflow-x-auto border-t border-[var(--border)] px-4 py-2 md:flex-wrap"
        >
          <input
            type="search"
            value={filters.search ?? ""}
            onChange={(e) => mudar({ search: e.target.value })}
            placeholder="Filtrar tarefas"
            aria-label="Filtrar tarefas pelo nome"
            className="campo campo-menor w-40 shrink-0 sm:w-52"
          />
          <select
            value={filters.priority ?? "all"}
            onChange={(e) => mudar({ priority: e.target.value === "all" ? null : (e.target.value as TaskPriority) })}
            aria-label="Filtrar por prioridade"
            className="campo campo-menor shrink-0"
          >
            <option value="all">Toda prioridade</option>
            {PRIORITY_ORDER.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
          {full && (
            <>
              <select
                value={filters.energy ?? "all"}
                onChange={(e) => mudar({ energy: e.target.value === "all" ? null : (e.target.value as TaskEnergy) })}
                aria-label="Filtrar por energia"
                className="campo campo-menor shrink-0"
              >
                <option value="all">Toda energia</option>
                {ENERGY_ORDER.map((en) => (
                  <option key={en} value={en}>
                    {ENERGY_LABEL[en]}
                  </option>
                ))}
              </select>
              <select
                value={sortKey}
                onChange={(e) => onChangeSort(e.target.value as SortKey)}
                aria-label="Ordenar por"
                className="campo campo-menor shrink-0"
              >
                <option value="priority">Por prioridade</option>
                <option value="dueDate">Por prazo</option>
                <option value="createdAt">Por criação</option>
                <option value="updatedAt">Por atualização</option>
              </select>
              <button
                type="button"
                onClick={() => mudar({ onlyOverdue: !filters.onlyOverdue })}
                aria-pressed={!!filters.onlyOverdue}
                className="botao botao-menor shrink-0"
              >
                Só atrasadas
              </button>
              <button
                type="button"
                onClick={() => mudar({ hideDone: !filters.hideDone })}
                aria-pressed={!!filters.hideDone}
                className="botao botao-menor shrink-0"
              >
                Ocultar concluídas
              </button>
            </>
          )}
          {ativos && (
            <button
              type="button"
              onClick={() =>
                mudar(
                  full
                    ? { search: "", priority: null, energy: null, onlyOverdue: false, hideDone: false }
                    : { search: "", priority: null }
                )
              }
              className="botao botao-menor shrink-0"
            >
              <Icone nome="fechar" tamanho={16} />
              Limpar filtros
            </button>
          )}
        </div>
      )}
    </header>
  );
}
