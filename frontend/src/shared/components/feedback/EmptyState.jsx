// Estado vazio de um card: ícone, título, subtítulo e ação opcional.
// Usado por: vários arquivos (36 no total)

/** Estado vazio de um card: icone, titulo, subtitulo e acao opcionais, no centro. */
export default function EmptyState({ icon: Icon, title, subtitle, actionLabel, onAction }) {
  return (
    <div className="empty-block">
      <span className="empty-block-icon">
        <Icon aria-hidden="true" />
      </span>
      <strong>{title}</strong>
      {subtitle && <p className="empty-block-sub">{subtitle}</p>}
      {onAction && (
        <button type="button" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
