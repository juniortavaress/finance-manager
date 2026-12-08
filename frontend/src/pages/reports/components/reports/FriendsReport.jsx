// Relatório "Amigos e grupos": fechamento de um grupo (quem paga quem, resumo por pessoa, despesas e acertos).
// Usado por: pages/reports/ReportView.jsx

import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { groupsApi } from '../../../../api/resources';
import { useAuth } from '../../../../shared/auth/AuthContext';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { fmt, fmtDateFull } from '../../../../shared/utils/format';
import Dropdown from '../../../../shared/ui/dropdown/Dropdown';
import { DataTable, Kpis, Note, Section, signClass } from '../ReportParts';
import ReportShell from '../ReportShell';
import ReportState from '../ReportState';

const KIND = { viagem: 'Viagem', casa: 'Casa', casal: 'Casal', evento: 'Evento', outro: 'Outro' };
const SETTLEMENT_STATUS = { confirmed: 'Confirmado', pending: 'Aguardando confirmação', contested: 'Contestado' };

/** Pagou, consumiu e acertos de cada membro, a partir das despesas e acertos do grupo. */
function memberSummary(group) {
  const rows = new Map(
    group.members.map((m) => [
      m.user_id,
      { id: m.user_id, name: m.user?.name || 'Pessoa', paid: 0, share: 0, sent: 0, received: 0, balance: m.balance },
    ]),
  );
  const row = (id, name) => {
    if (!rows.has(id)) rows.set(id, { id, name: name || 'Ex-membro', paid: 0, share: 0, sent: 0, received: 0, balance: 0 });
    return rows.get(id);
  };
  group.shared_expenses.forEach((e) => {
    (e.payers?.length ? e.payers : [{ user_id: e.paid_by_id, amount: e.total_amount }]).forEach((p) => {
      row(p.user_id, p.user_id === e.paid_by_id ? e.paid_by?.name : null).paid += p.amount;
    });
    e.participants.forEach((p) => {
      row(p.user_id, p.user?.name).share += p.share_amount;
    });
  });
  group.settlements
    .filter((s) => s.status === 'confirmed')
    .forEach((s) => {
      row(s.payer_id, s.payer?.name).sent += s.amount;
      row(s.receiver_id, s.receiver?.name).received += s.amount;
    });
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export default function FriendsReport({ report, autoPrint, onAutoPrinted }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const groups = useFetch(() => groupsApi.list(), []);
  const list = useMemo(
    () =>
      [...(groups.data?.groups || [])].sort(
        (a, b) => Number(a.archived) - Number(b.archived) || b.created_at.localeCompare(a.created_at),
      ),
    [groups.data],
  );
  const groupId = params.get('grupo') || list[0]?.id || null;
  const detail = useFetch((signal) => (groupId ? groupsApi.get(groupId, signal) : Promise.resolve(null)), [groupId]);
  const payments = useFetch((signal) => (groupId ? groupsApi.simplify(groupId, signal) : Promise.resolve(null)), [groupId]);

  const group = detail.data?.group;
  const names = useMemo(() => {
    const map = {};
    (group?.members || []).forEach((m) => (map[m.user_id] = m.user?.name || 'Pessoa'));
    return map;
  }, [group]);
  const who = (id) => (id === user?.id ? `${names[id] || 'Você'} (você)` : names[id] || 'Ex-membro');
  const cur = group?.currency || 'BRL';
  const people = group ? memberSummary(group) : [];
  const expenses = group ? [...group.shared_expenses].sort((a, b) => a.date.localeCompare(b.date)) : [];
  const settlements = group ? [...group.settlements].sort((a, b) => a.date.localeCompare(b.date)) : [];
  const total = expenses.reduce((s, e) => s + e.total_amount, 0);
  const transfers = payments.data?.transfers || [];
  const byCategory = Object.entries(
    expenses.reduce((acc, e) => ({ ...acc, [e.category || 'Outros']: (acc[e.category || 'Outros'] || 0) + e.total_amount }), {}),
  ).sort((a, b) => b[1] - a[1]);
  const dates = expenses.map((e) => e.date);
  const span = dates.length ? `${fmtDateFull(dates[0])} a ${fmtDateFull(dates[dates.length - 1])}` : null;

  const ready = !!group && !!payments.data;
  const noGroups = groups.data && !list.length;

  const controls = list.length > 0 && (
    <div className="rp-bar no-print">
      <span className="rp-lab">Grupo</span>
      <Dropdown
        value={groupId || ''}
        onChange={(e) => setParams((p) => ({ ...Object.fromEntries(p), grupo: e.target.value }), { replace: true })}
        aria-label="Grupo"
      >
        {list.map((g) => (
          <option key={g.id} value={g.id}>
            {`${g.icon || ''} ${g.name}${g.archived ? ' (arquivado)' : ''}`.trim()}
          </option>
        ))}
      </Dropdown>
    </div>
  );

  return (
    <ReportShell
      report={report}
      periodLabel={group ? `${group.name} · ${span || 'sem despesas'}` : 'Grupo'}
      controls={controls}
      ready={ready}
      refreshing={(detail.loading || payments.loading) && !!group}
      autoPrint={autoPrint}
      onAutoPrinted={onAutoPrinted}
    >
      {noGroups ? (
        <p className="rv-empty">Você não participa de nenhum grupo. Crie um em Amigos para ter o relatório.</p>
      ) : (
        <ReportState
          loading={groups.initialLoading || detail.initialLoading || payments.initialLoading}
          error={groups.error || detail.error || payments.error}
          data={ready}
        >
          {ready && (
            <>
              <Kpis
                items={[
                  { label: 'Total gasto', value: fmt(total, cur), note: `${expenses.length} despesas`, color: '#0F5C5C' },
                  {
                    label: 'Por pessoa',
                    value: fmt(people.length ? total / people.length : 0, cur),
                    note: `${people.length} pessoas · média`,
                    color: '#1C2B29',
                  },
                  {
                    label: 'Seu saldo',
                    value: fmt(group.members.find((m) => m.user_id === user?.id)?.balance || 0, cur),
                    note: 'positivo = a receber',
                    color: '#C0912F',
                  },
                  {
                    label: 'Pagamentos para acertar',
                    value: String(transfers.length),
                    note: transfers.length ? 'veja quem paga quem' : 'tudo acertado',
                    color: '#A6432C',
                  },
                ]}
              />

              <Section n={1} title="Quem paga quem" aside="para zerar o grupo">
                <DataTable
                  columns={[
                    { key: 'from', label: 'Quem paga', align: 'left', render: (t) => <b>{who(t.from_user_id)}</b> },
                    { key: 'to', label: 'Para quem', align: 'left', render: (t) => who(t.to_user_id) },
                    { key: 'amount', label: 'Valor', render: (t) => fmt(t.amount, cur) },
                  ]}
                  rows={transfers}
                  empty="Ninguém deve nada: o grupo está acertado."
                />
                <Note>Com o menor número de pagamentos possível, já descontando os acertos confirmados.</Note>
              </Section>

              <Section n={2} title="Resumo por pessoa">
                <DataTable
                  columns={[
                    { key: 'name', label: 'Pessoa', align: 'left', render: (p) => <b>{who(p.id)}</b> },
                    { key: 'paid', label: 'Pagou', render: (p) => fmt(p.paid, cur) },
                    { key: 'share', label: 'Consumiu', render: (p) => fmt(p.share, cur) },
                    { key: 'sent', label: 'Acertos pagos', render: (p) => fmt(p.sent, cur) },
                    { key: 'received', label: 'Acertos recebidos', render: (p) => fmt(p.received, cur) },
                    {
                      key: 'balance',
                      label: 'Saldo',
                      render: (p) => <span className={signClass(p.balance)}>{fmt(p.balance, cur)}</span>,
                    },
                  ]}
                  rows={people}
                  total={{
                    name: 'Total',
                    paid: fmt(people.reduce((s, p) => s + p.paid, 0), cur),
                    share: fmt(people.reduce((s, p) => s + p.share, 0), cur),
                  }}
                />
                <Note>Saldo = pagou − consumiu + acertos pagos − acertos recebidos. Positivo: tem a receber.</Note>
              </Section>

              {byCategory.length > 1 && (
                <Section n={3} title="Gastos por categoria">
                  <DataTable
                    columns={[
                      { key: 0, label: 'Categoria', align: 'left' },
                      { key: 1, label: 'Total', render: (c) => fmt(c[1], cur) },
                      { key: 'pct', label: '%', render: (c) => `${((c[1] / total) * 100).toFixed(1).replace('.', ',')}%` },
                    ]}
                    rows={byCategory}
                  />
                </Section>
              )}

              <Section n={byCategory.length > 1 ? 4 : 3} title="Todas as despesas" aside={`${expenses.length} no grupo`}>
                <DataTable
                  columns={[
                    { key: 'date', label: 'Data', align: 'left', render: (e) => fmtDateFull(e.date) },
                    { key: 'description', label: 'Descrição', align: 'left', render: (e) => <b>{e.description}</b> },
                    { key: 'category', label: 'Categoria', align: 'left', render: (e) => e.category || '—' },
                    {
                      key: 'payer',
                      label: 'Pagou',
                      align: 'left',
                      render: (e) =>
                        (e.payers?.length > 1 ? e.payers : [{ user_id: e.paid_by_id }])
                          .map((p) => (e.payers?.length > 1 ? `${names[p.user_id] || '?'} ${fmt(p.amount, cur)}` : names[p.user_id] || e.paid_by?.name))
                          .join(' · '),
                    },
                    {
                      key: 'split',
                      label: 'Divisão',
                      align: 'left',
                      render: (e) => e.participants.map((p) => `${names[p.user_id] || p.user?.name}: ${fmt(p.share_amount, cur)}`).join(' · '),
                    },
                    { key: 'total_amount', label: 'Valor', render: (e) => fmt(e.total_amount, cur) },
                  ]}
                  rows={expenses}
                  total={{ date: 'Total', total_amount: fmt(total, cur) }}
                  empty="Nenhuma despesa no grupo."
                />
              </Section>

              <Section n={byCategory.length > 1 ? 5 : 4} title="Acertos já feitos">
                <DataTable
                  columns={[
                    { key: 'date', label: 'Data', align: 'left', render: (s) => fmtDateFull(s.date) },
                    { key: 'payer', label: 'Quem pagou', align: 'left', render: (s) => who(s.payer_id) },
                    { key: 'receiver', label: 'Para quem', align: 'left', render: (s) => who(s.receiver_id) },
                    { key: 'status', label: 'Situação', align: 'left', render: (s) => SETTLEMENT_STATUS[s.status] || s.status },
                    { key: 'amount', label: 'Valor', render: (s) => fmt(s.amount, cur) },
                  ]}
                  rows={settlements}
                  empty="Nenhum acerto registrado ainda."
                />
                {KIND[group.kind] && <Note>{`Grupo do tipo ${KIND[group.kind].toLowerCase()}, em ${cur}.`}</Note>}
              </Section>
            </>
          )}
        </ReportState>
      )}
    </ReportShell>
  );
}
