/**
 * Aparece na hora em que se clica num item do menu ou numa aba, enquanto o servidor prepara a página.
 * Sem ele, a tela antiga ficava parada até a resposta chegar e o clique parecia não ter funcionado.
 */
export default function Loading() {
  return (
    <div className="animate-pulse" role="status" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      <div className="mb-6 space-y-2">
        <div className="h-6 w-56 rounded-md bg-line" />
        <div className="h-4 w-80 max-w-full rounded-md bg-line-2" />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 rounded-xl border border-line bg-surface" />
        ))}
      </div>
      <div className="h-72 rounded-xl border border-line bg-surface" />
    </div>
  );
}
