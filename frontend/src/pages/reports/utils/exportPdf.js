// Gera o PDF do relatório direto no navegador (A4, várias páginas) e baixa o arquivo, sem abrir a impressão.
// Usado por: pages/reports/components/ReportShell.jsx

const PAGE_W_MM = 210;
const PAGE_H_MM = 297;
const MARGIN_V_MM = 10;
const BREAKABLE =
  '.rv-t tbody tr, .rv-bar, .rv-k, .rv-check li, .rv-note, .rv-list li, .rv-src, .rv-chart, .rv-empty, .rv-head, .rv-sum';

/** Posições (em px, relativas ao topo do papel) onde dá para cortar a página sem partir uma linha ao meio. */
function breakPoints(paper) {
  const top = paper.getBoundingClientRect().top;
  const points = new Set();
  paper.querySelectorAll(BREAKABLE).forEach((el) => points.add(Math.round(el.getBoundingClientRect().bottom - top)));
  return [...points].sort((a, b) => a - b);
}

function safeName(text) {
  return text
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function downloadReportPdf(paper, fileTitle) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')]);

  const width = 940;
  const points = breakPoints(paper);
  const scale = 2;
  const canvas = await html2canvas(paper, {
    scale,
    backgroundColor: '#ffffff',
    useCORS: true,
    windowWidth: 1100,
    onclone: (doc) => {
      const el = doc.querySelector('.rv-paper');
      el.style.cssText += `;width:${width}px;max-width:${width}px;box-shadow:none;border:0;border-radius:0;margin:0;`;
      doc.querySelectorAll('.rv-tw').forEach((n) => (n.style.overflow = 'visible'));
    },
  });

  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const mmPerPx = PAGE_W_MM / (canvas.width / scale);
  const pageHpx = Math.floor((PAGE_H_MM - MARGIN_V_MM * 2) / mmPerPx);
  const totalPx = canvas.height / scale;

  // Define onde cada pagina termina: no ultimo ponto de corte que ainda cabe.
  const cuts = [];
  let start = 0;
  while (start < totalPx - 1) {
    const limit = start + pageHpx;
    if (limit >= totalPx) {
      cuts.push([start, totalPx]);
      break;
    }
    const fit = points.filter((p) => p > start + pageHpx * 0.35 && p <= limit);
    const end = fit.length ? fit[fit.length - 1] : limit;
    cuts.push([start, end]);
    start = end;
  }

  cuts.forEach(([from, to], i) => {
    if (i > 0) pdf.addPage();
    const slice = document.createElement('canvas');
    slice.width = canvas.width;
    slice.height = Math.max(1, Math.round((to - from) * scale));
    slice
      .getContext('2d')
      .drawImage(canvas, 0, Math.round(from * scale), canvas.width, slice.height, 0, 0, slice.width, slice.height);
    pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 0, MARGIN_V_MM, PAGE_W_MM, (to - from) * mmPerPx);
    pdf.setFontSize(8);
    pdf.setTextColor(120);
    pdf.text(`Página ${i + 1} de ${cuts.length}`, PAGE_W_MM - 12, PAGE_H_MM - 5, { align: 'right' });
  });

  pdf.save(`${safeName(fileTitle)}.pdf`);
}
