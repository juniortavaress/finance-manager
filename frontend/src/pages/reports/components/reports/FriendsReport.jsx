// Relatório "Amigos e grupos": saldo com cada amigo e em cada grupo, com o total a receber e a pagar.
// Usado por: pages/reports/ReportView.jsx

import { friendsApi, groupsApi } from '../../../../api/resources';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { fmt } from '../../../../shared/utils/format';
import { personBalances } from '../../../../shared/utils/friends/friendsUi';
import { DataTable, Kpis, Note, Section } from '../ReportParts';
import ReportShell from '../ReportShell';
import ReportState from '../ReportState';

const KIND = { viagem: 'Viagem', casa: 'Casa', casal: 'Casal', evento: 'Evento', outro: 'Outro' };

export default function FriendsReport({ report, controls, autoPrint, onAutoPrinted }) {
  const friends = useFetch(() => friendsApi.list(), []);
  const groups = useFetch(() => groupsApi.list(), []);
  const ready = !!friends.data && !!groups.data;

  const people = (friends.data?.friends || [])
    .map((f) => ({ ...f, list: personBalances(f) }))
    .filter((f) => f.list.length);
  const brl = people.flatMap((p) => p.list.filter((b) => b.currency === 'BRL').map((b) => b.amount));
  const toReceive = brl.filter((v) => v > 0).reduce((s, v) => s + v, 0);
  const toPay = brl.filter((v) => v < 0).reduce((s, v) => s - v, 0);
  const activeGroups = (groups.data?.groups || []).filter((g) => !g.archived);

  return (
    <ReportShell
      report={report}
      periodLabel={`Posição em ${new Date().toLocaleDateString('pt-BR')}`}
      controls={controls}
      ready={ready}
      autoPrint={autoPrint}
      onAutoPrinted={onAutoPrinted}
    >
      <ReportState
        loading={!ready && (friends.initialLoading || groups.initialLoading)}
        error={friends.error || groups.error}
        data={ready}
      >
        {ready && (
          <>
            <Kpis
              items={[
                { label: 'A receber', value: fmt(toReceive), note: 'em reais', color: '#0F5C5C' },
                { label: 'A pagar', value: fmt(toPay), note: 'em reais', color: '#A6432C' },
                { label: 'Saldo líquido', value: fmt(toReceive - toPay), color: '#C0912F' },
                {
                  label: 'Pessoas em aberto',
                  value: String(people.length),
                  note: `${activeGroups.length} grupos ativos`,
                  color: '#1C2B29',
                },
              ]}
            />

            <Section n={1} title="Saldo com cada pessoa" aside="positivo = te deve">
              <DataTable
                columns={[
                  { key: 'name', label: 'Pessoa', align: 'left', render: (p) => <b>{p.name}</b> },
                  {
                    key: 'origin',
                    label: 'Origem',
                    align: 'left',
                    render: (p) =>
                      (p.balance_breakdown || [])
                        .map((b) => `${b.group_name || 'Avulso'}: ${fmt(b.amount, b.currency)}`)
                        .join(' · ') || '—',
                  },
                  {
                    key: 'balance',
                    label: 'Saldo',
                    render: (p) => p.list.map((b) => fmt(b.amount, b.currency)).join(' + '),
                  },
                  {
                    key: 'state',
                    label: 'Situação',
                    render: (p) => (p.list.some((b) => b.amount > 0) ? 'te deve' : 'você deve'),
                  },
                ]}
                rows={people}
                empty="Tudo quite com seus amigos."
              />
            </Section>

            <Section n={2} title="Grupos">
              <DataTable
                columns={[
                  { key: 'name', label: 'Grupo', align: 'left', render: (g) => <b>{g.name}</b> },
                  { key: 'kind', label: 'Tipo', align: 'left', render: (g) => KIND[g.kind] || '—' },
                  { key: 'member_count', label: 'Pessoas' },
                  { key: 'total_spent', label: 'Total gasto', render: (g) => fmt(g.total_spent, g.currency) },
                  { key: 'my_balance', label: 'Seu saldo', render: (g) => fmt(g.my_balance, g.currency) },
                ]}
                rows={activeGroups}
                empty="Você não participa de nenhum grupo ativo."
              />
              <Note>
                Saldo positivo no grupo = você tem a receber; negativo = você deve. Os totais do topo somam só valores
                em reais.
              </Note>
            </Section>
          </>
        )}
      </ReportState>
    </ReportShell>
  );
}
