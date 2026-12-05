// Lista de pessoas com checkbox para escolher quem entra (usada ao adicionar membros a um grupo).
// Usado por: shared/ui/modals/friends/group-detail/AddGroupMemberModal.jsx

import { IconCheck } from '../../../../components/icons/index';
import { avatarColors, initials } from '../../../../utils/friends/friendsUi';

/** Mesmo visual da lista "Quem participa" do modal de novo grupo: clicar na linha marca ou desmarca. */
export default function ParticipantPicker({ candidates, selectedIds, onChange }) {
  const selected = new Set(selectedIds.map(String));

  function toggle(id) {
    onChange(selected.has(String(id)) ? selectedIds.filter((x) => String(x) !== String(id)) : [...selectedIds, id]);
  }

  return (
    <div className="am-plist">
      {candidates.map((c) => {
        const [bg, fg] = avatarColors(c.id);
        const on = selected.has(String(c.id));
        return (
          <div className="am-prow" key={c.id} onClick={() => toggle(c.id)}>
            <span className={`am-ck${on ? ' on' : ''}`}>{on && <IconCheck />}</span>
            <span className="am-av m" style={{ background: bg, color: fg }}>{initials(c.name)}</span>
            <div className="nm">
              {c.name} {c.is_placeholder && <span className="am-tag o">sem conta</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
