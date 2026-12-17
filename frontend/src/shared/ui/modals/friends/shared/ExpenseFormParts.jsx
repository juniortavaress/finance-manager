// Campos do formulário de despesa dividida: com quem (pessoa ou grupo) e conta onde lançar o que você pagou.
// Usado por: shared/ui/modals/friends/shared/SharedExpenseModal.jsx

import Dropdown from '../../../dropdown/Dropdown';
import { Toggle } from './ExpenseSplitParts';

/** "Com quem": amigo fixo (avulsa ou grupos em comum) ou escolha livre entre amigos e grupos. */
export function ScopePicker({ fixedFriend, friendUserId, friendRef, commonGroups, scope, pickScope, friends, groups }) {
  return (
    <div className="field">
      <label>Com quem</label>
      {fixedFriend ? (
        <div className="am-opts">
          {[{ type: 'friend', id: friendUserId, label: `Avulsa com ${(friendRef?.name || '').split(' ')[0]}`, sub: 'só vocês dois, fora de qualquer grupo' }]
            .concat(commonGroups.map((g) => ({ type: 'group', id: g.id, label: g.name, sub: `grupo em comum · ${g.member_count || (g.members || []).length} pessoas` })))
            .map((o) => (
              <button type="button" key={`${o.type}${o.id}`} className={`am-opt${scope?.type === o.type && scope.id === o.id ? ' on' : ''}`} onClick={() => pickScope({ type: o.type, id: o.id })}>
                <span className="rd" />
                <span className="tx">{o.label}<small>{o.sub}</small></span>
              </button>
            ))}
        </div>
      ) : (
        <Dropdown
          value={scope ? `${scope.type}:${scope.id}` : ''}
          onChange={(e) => {
            const type = e.target.value.split(':')[0];
            if (type) pickScope({ type, id: e.target.value.slice(type.length + 1) });
          }}
        >
          <option value="">Escolha uma pessoa ou um grupo...</option>
          {friends.length > 0 && (
            <optgroup label="Pessoas (despesa avulsa)">
              {friends.map((f) => (
                <option key={f.id} value={`friend:${f.id}`}>{f.name}</option>
              ))}
            </optgroup>
          )}
          {groups.filter((g) => !g.archived).length > 0 && (
            <optgroup label="Grupos">
              {groups.filter((g) => !g.archived).map((g) => (
                <option key={g.id} value={`group:${g.id}`}>{g.name}</option>
              ))}
            </optgroup>
          )}
        </Dropdown>
      )}
    </div>
  );
}

/** "Registrar na minha conta": conta de saída e categoria do lançamento de quem pagou. */
export function PayerAccountFields({ link, setLink, myPaid, money, accountId, setAccountId, checkingAccounts, creditCardAccounts, payerCategoryId, setPayerCategoryId, expenseCategories }) {
  return (
      <>
        <Toggle
          title="Registrar na minha conta"
          sub={link ? `${money(myPaid)} que você adiantou entram como gasto na conta escolhida` : 'Não cria lançamento nas suas contas'}
          on={link}
          onChange={setLink}
        />
        {link && (
          <div className="field">
            <label>Conta de saída</label>
            <Dropdown value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {checkingAccounts.length > 0 && (
                <optgroup label="Contas correntes">
                  {checkingAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </optgroup>
              )}
              {creditCardAccounts.length > 0 && (
                <optgroup label="Cartões de crédito">
                  {creditCardAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </optgroup>
              )}
            </Dropdown>
          </div>
        )}
        {link && expenseCategories.length > 0 && (
          <div className="field">
            <label>Categoria na sua conta</label>
            <Dropdown value={payerCategoryId} onChange={(e) => setPayerCategoryId(e.target.value)}>
              <option value="">Despesas compartilhadas</option>
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
              ))}
            </Dropdown>
          </div>
        )}
      </>
  );
}
