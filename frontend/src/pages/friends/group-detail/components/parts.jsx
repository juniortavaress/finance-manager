// Peças pequenas da tela do grupo: avatar, seta e chevron.
// Usado por:
//   - pages/friends/group-detail/components/GroupBalancesTab.jsx
//   - pages/friends/group-detail/components/GroupExpensesTab.jsx
//   - pages/friends/group-detail/components/GroupSettingsTab.jsx
//   - pages/friends/group-detail/components/GroupStatsTab.jsx

import { avatarColors, initials } from '../../../../shared/utils/friends/friendsUi';

export function Avatar({ person, size = 'm' }) {
  const [bg, fg] = avatarColors(person?.id);
  return (
    <span className={`am-av ${size}`} style={{ background: bg, color: fg }}>
      {initials(person?.name)}
    </span>
  );
}

export const Chevron = () => (
  <svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export const Arrow = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--ink-faint)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
