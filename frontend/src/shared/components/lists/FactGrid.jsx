// Quadro de informações curtas (rótulo em cima, valor embaixo), usado no topo dos detalhes do Dashboard.
// Usado por:
//   - shared/ui/modals/dashboard/TransactionsDrilldownModal.jsx
//   - shared/ui/modals/dashboard/YearBreakdownModal.jsx

/** `facts`: [{ label, value, tone? }], com o valor ja' em texto. Sem itens, nao mostra nada. */
export default function FactGrid({ facts = [] }) {
  if (facts.length === 0) return null;
  return (
    <dl className="fact-grid">
      {facts.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd className={`num ${f.tone || ''}`}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}
