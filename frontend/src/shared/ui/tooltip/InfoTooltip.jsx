// Ícone "i" que mostra um texto explicativo na bolha do app.
// Usado por:
//   - pages/investments/overview/Investments.jsx
//   - shared/ui/modals/friends/friends-list/AddFriendModal.jsx

import { IconInfo } from '../../components/icons/index';

/** Icone "i" que mostra `text` na bolha do app ao passar o mouse ou focar (ver TooltipProvider). */
export default function InfoTooltip({ text }) {
  return (
    <span className="info-tooltip" data-tooltip={text} tabIndex={0}>
      <IconInfo className="info-tooltip-icon" />
    </span>
  );
}
