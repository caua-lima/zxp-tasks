/** Trilho com a parte feita. O número vai sempre escrito ao lado. */
export function Barra({ fracao }: { fracao: number }) {
  return (
    <span aria-hidden="true" className="block h-2.5 overflow-hidden rounded-full bg-[var(--surface3)]">
      <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.min(1, fracao) * 100}%` }} />
    </span>
  );
}
