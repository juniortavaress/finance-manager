// Estado vazio de um card: ícone, título, subtítulo e ação opcional.
// Usado por: vários arquivos (16 no total)

/** Estado vazio de um card: icone, titulo, subtitulo e acao opcionais, no centro. */
export default function EmptyState({ icon: Icon, title, subtitle, actionLabel, onAction }) {
  return (
    <div className="empty-block">
      <span className="empty-block-icon">
        <Icon aria-hidden="true" />
      </span>
      <strong>{title}</strong>
      {subtitle && <p className="empty-block-sub">{subtitle}</p>}
      {/* O espaco da acao existe mesmo sem botao, para cards lado a lado ficarem alinhados. */}
      <div className="empty-block-action">
        {onAction && (
          <button type="button" onClick={onAction}>
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}
