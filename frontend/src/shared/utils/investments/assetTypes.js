// Nome e cor de cada tipo de ativo (ações, FII, renda fixa...), iguais em todas as telas de investimentos.
// Usado por:
//   - pages/investments/portfolio/Portfolio.jsx
//   - pages/investments/portfolio/components/AllocationCard.jsx
//   - pages/investments/portfolio/components/AssetsTable.jsx
//   - shared/ui/modals/investments/AssetDetailModal.jsx

export const ASSET_TYPE_LABELS = {
  renda_fixa: 'Renda fixa',
  acoes: 'Ações',
  fii: 'FII',
  fundos: 'Fundos',
  etf: 'ETF',
  cripto: 'Cripto',
  outro: 'Outro',
  // Agrupamento da carteira: o que esta numa corretora em moeda estrangeira.
  exterior: 'Exterior',
};

export const ASSET_TYPE_COLORS = {
  renda_fixa: '#0F5C5C',
  acoes: '#C0912F',
  fii: '#3D7A8C',
  fundos: '#7A4FE0',
  etf: '#2E7D5B',
  cripto: '#A6432C',
  outro: '#8B9A97',
  exterior: '#4A5FBF',
};

export function assetTypeLabel(type) {
  return ASSET_TYPE_LABELS[type] || type;
}

export function assetTypeColor(type) {
  return ASSET_TYPE_COLORS[type] || ASSET_TYPE_COLORS.outro;
}

// Grupo do ativo na carteira: o tipo dele, ou "exterior" quando esta numa
// corretora em outra moeda (o dinheiro esta fora do pais, qualquer que seja o tipo).
export function portfolioGroup(asset) {
  return asset.currency && asset.currency !== 'BRL' ? 'exterior' : asset.type;
}
