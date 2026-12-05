// Marca do Atmos (relógio sobre fundo verde) em SVG; usada nas telas de entrada e nos relatórios.
// Usado por:
//   - pages/reports/components/ReportShell.jsx
//   - shared/components/layout/AuthShell.jsx

export default function BrandLogo({ className = 'logo', size }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="1" y="1" width="38" height="38" rx="10" fill="#0F5C5C" />
      <circle cx="20" cy="20" r="11.5" stroke="#EEF2F0" strokeWidth="2" />
      <circle cx="20" cy="20" r="2.6" fill="#C0912F" />
      <line x1="20" y1="20" x2="20" y2="11.3" stroke="#EEF2F0" strokeWidth="2" strokeLinecap="round" />
      <line x1="20" y1="20" x2="26" y2="23.2" stroke="#C0912F" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
