// Legenda "menos → mais" dos calendários de gasto.
// Usado por:
//   - pages/dashboard/components/DailyHeatmapCard.jsx
//   - pages/dashboard/components/YearHeatmapCard.jsx

export default function HeatScale() {
  return (
    <div className="dash-cal-scale">
      menos
      <span aria-hidden="true">
        {[15, 35, 55, 75, 95].map((v) => (
          <i key={v} style={{ '--heat': `${v}%` }} />
        ))}
      </span>
      mais
      <span className="dash-cal-scale-note">valores em R$</span>
    </div>
  );
}
