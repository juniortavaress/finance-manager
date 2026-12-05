// Aba Ajustes do grupo: membros, convidar e preferências (ex.: simplificar dívidas).
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { useToast } from "../../../../shared/ui/toast/ToastContext";
import RowMenu from "../../../../shared/components/lists/RowMenu";
import { Avatar, Chevron } from "./parts";

export default function GroupSettingsTab({
  group,
  members,
  myId,
  isAdmin,
  owes,
  quite,
  owedText,
  onPatch,
  onAddMember,
  onRemoveMember,
  onEdit,
  onLeave,
  onArchive,
  onDelete,
}) {
  const { showSuccess } = useToast();
  const inviteUrl = group.invite_token
    ? `${window.location.origin}/convite/grupo/${group.invite_token}`
    : "";

  function copyInvite() {
    navigator.clipboard
      .writeText(inviteUrl)
      .then(() => showSuccess("Link copiado."));
  }

  function shareInvite() {
    const text = `Entra no grupo "${group.name}" no Atmos pra gente dividir as contas: ${inviteUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener",
    );
  }

  return (
    <div className="am-two" style={{ gridTemplateColumns: "1.3fr 1fr" }}>
      <div className="am-card">
        <div className="am-card-h">
          <h3>Membros</h3>
          <a
            style={{ fontSize: 12, color: "var(--teal)", cursor: "pointer" }}
            onClick={onAddMember}
          >
            Adicionar
          </a>
        </div>
        {members.map((m) => (
          <div className="am-row static" key={m.id}>
            <Avatar person={m.user} />
            <div className="tx">
              <div className="t1">
                {m.user_id === myId ? "Você" : m.user?.name}{" "}
                {m.user_id === group.created_by && (
                  <span className="am-tag v">admin</span>
                )}{" "}
                {m.user?.is_placeholder && (
                  <span className="am-tag o">sem conta</span>
                )}
              </div>
              <div className="t2">
                {m.user_id === group.created_by
                  ? "criou o grupo"
                  : m.user?.email || "adicionado sem conta no app"}
              </div>
            </div>
            {m.user_id !== myId && isAdmin && (
              <button
                type="button"
                className="am-btn"
                style={{ border: "none" }}
                disabled={m.balance < 0}
                title={m.balance < 0 ? "Essa pessoa ainda deve no grupo" : ""}
                onClick={() => onRemoveMember(m.user_id)}
              >
                Remover
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="am-col">
        <div className="am-card">
          <div className="am-card-h">
            <h3>Convidar</h3>
          </div>
          <div className="am-pad">
            {group.invite_enabled ? (
              <>
                <div className="am-mini" style={{ marginBottom: 8 }}>
                  Quem abrir este link entra no grupo (quem não tem conta cria
                  uma antes).
                </div>
                <div className="am-link">
                  <span>{inviteUrl}</span>
                  <RowMenu
                    label="Opções do link"
                    items={[
                      {
                        key: "new",
                        label: "Gerar novo link",
                        onSelect: () =>
                          onPatch(
                            { regenerate_invite: true },
                            "Novo link gerado.",
                          ),
                      },
                      {
                        key: "off",
                        label: "Desativar link",
                        danger: true,
                        onSelect: () =>
                          onPatch(
                            { invite_enabled: false },
                            "Link desativado.",
                          ),
                      },
                    ]}
                  />
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button
                    type="button"
                    className="am-btn g"
                    style={{ flex: 1 }}
                    onClick={shareInvite}
                  >
                    Enviar no WhatsApp
                  </button>
                  <button
                    type="button"
                    className="am-btn"
                    style={{ flex: 1 }}
                    onClick={copyInvite}
                  >
                    Copiar link
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="am-mini" style={{ marginBottom: 10 }}>
                  Crie um link e mande para quem você quer no grupo.
                </div>
                <button
                  type="button"
                  className="am-btn g"
                  style={{ width: "100%" }}
                  onClick={() =>
                    onPatch({ invite_enabled: true }, "Link de convite criado.")
                  }
                >
                  Criar link de convite
                </button>
              </>
            )}
          </div>
        </div>

        <div className="am-card">
          <div className="am-card-h">
            <h3>Preferências</h3>
          </div>
          <div className="am-row static">
            <div className="tx">
              <div className="t1">Moeda do grupo</div>
              <div className="t2">
                todas as despesas deste grupo usam a mesma moeda
              </div>
            </div>
            <span className="am-tag">{group.currency}</span>
          </div>
          <div className="am-row static">
            <div className="tx">
              <div className="t1">Simplificar dívidas</div>
              <div className="t2">
                {group.simplify_debts
                  ? "menos transferências entre todos"
                  : "cada um paga a quem pagou por ele"}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={group.simplify_debts}
              aria-label="Simplificar dívidas"
              className={`am-sw${group.simplify_debts ? " on" : ""}`}
              onClick={() => onPatch({ simplify_debts: !group.simplify_debts })}
            />
          </div>
          <div className="am-row" onClick={onEdit}>
            <div className="tx">
              <div className="t1">Editar grupo</div>
              <div className="t2">nome, tipo, cor e período</div>
            </div>
            <Chevron />
          </div>
          <div
            className={`am-row${owes ? " off" : ""}`}
            onClick={() => !owes && onLeave()}
          >
            <div className="tx">
              <div className="t1">Sair do grupo</div>
              <div className="t2">
                {owes
                  ? `você deve ${owedText} aqui: quite antes de sair`
                  : "só você sai; o grupo continua para os outros"}
              </div>
            </div>
            <Chevron />
          </div>
          <div className="am-row" onClick={onArchive}>
            <div className="tx">
              <div className="t1" style={{ color: "var(--teal)" }}>
                {group.archived ? "Reativar grupo" : "Arquivar grupo"}
              </div>
              <div className="t2">
                {group.archived
                  ? "volta para a lista de grupos ativos"
                  : "some da lista; continua consultável"}
              </div>
            </div>
            <Chevron />
          </div>
          <div
            className={`am-row${quite && isAdmin ? "" : " off"}`}
            onClick={() => quite && isAdmin && onDelete()}
          >
            <div className="tx">
              <div className="t1" style={{ color: "var(--brick)" }}>
                Excluir grupo
              </div>
              <div className="t2">
                apaga tudo para todos; só com saldos quites
              </div>
            </div>
            <Chevron />
          </div>
        </div>
      </div>
    </div>
  );
}
