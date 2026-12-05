// Bloco cinza animado que ocupa o lugar do conteúdo enquanto carrega.
// Usado por: vários arquivos (19 no total)

export default function Skeleton({ width, height, radius = 6, style }) {
  return (
    <div
      className="skeleton"
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}
