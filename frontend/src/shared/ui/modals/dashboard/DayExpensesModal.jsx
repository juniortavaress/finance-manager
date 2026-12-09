// Modal com as despesas de um dia (aberto pelo calendário de gastos do Novo dashboard).
// Usado por: pages/new-dashboard/NewDashboard.jsx

import { transactionsApi } from '../../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { fmt } from '../../../utils/format';
import ModalBase from '../ModalBase';
import Skeleton from '../../../components/feedback/Skeleton';
import EmptyState from '../../../components/feedback/EmptyState';
import { IconCalendar } from '../../../components/icons/index';

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "Quarta, 9 de dezembro" */
function longDayLabel(isoDate) {
  const d = new Date(`${isoDate}T00:00:00`);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
}

const PAYMENT_LABELS = { credit: 'cartão', debit: 'débito', pix: 'pix', other: 'outro' };

function Row({ tx, categoryById }) {
  const category = categoryById(tx.category_id) || tx.category;
  const meta = [category?.name, tx.account?.name, PAYMENT_LABELS[tx.payment_method]].filter(Boolean).join(' · ');
  return (
    <div className="tx-row">
      <div className="tx-left">
        <div className="tx-icon" style={{ background: 'var(--bg)' }}>{category?.icon || '📁'}</div>
        <div>
          <div className="tx-desc">
            {tx.description}
            {tx.installment_number ? ` · parcela ${tx.installment_number}` : ''}
          </div>
          <div className="tx-meta">{meta}</div>
        </div>
      </div>
      <div className="tx-val num neg">{fmt(-tx.amount, tx.account?.currency)}</div>
    </div>
  );
}

export default function DayExpensesModal({ open, onClose, date, categoryById = () => undefined }) {
  const { data, initialLoading } = useFetch(
    (signal) =>
      transactionsApi.list(
        {
          date_from: date,
          date_to: date,
          type: 'expense',
          is_invoice_payment: false,
          is_transfer: false,
          status: 'confirmed',
          page_size: 200,
        },
        signal
      ),
    [date]
  );
  const txs = data?.transactions || [];
  // Mesma separacao do calendario: o dia a dia e' o que nao veio de recorrente nem de parcela.
  const variable = txs.filter((t) => !t.recurring_transaction_id && !t.installment_plan_id);
  const fixed = txs.filter((t) => t.recurring_transaction_id || t.installment_plan_id);
  const variableTotal = variable.reduce((sum, t) => sum + t.amount, 0);

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title={date ? longDayLabel(date) : ''}
      size="lg"
      scroll
      footer={
        !initialLoading && txs.length > 0 ? (
          <div className="tx-total-row">
            <span className="tx-total-label">Dia a dia</span>
            <span className="num tx-total-value">{fmt(variableTotal)}</span>
          </div>
        ) : null
      }
    >
      {initialLoading &&
        [0, 1, 2].map((i) => (
          <div className="tx-row" key={i}>
            <div className="tx-left">
              <Skeleton width={34} height={34} radius={8} />
              <div>
                <Skeleton width={140} height={13} style={{ marginBottom: 6 }} />
                <Skeleton width={90} height={11} />
              </div>
            </div>
            <Skeleton width={70} height={14} />
          </div>
        ))}
      {!initialLoading && txs.length === 0 && (
        <EmptyState icon={IconCalendar} title="Nenhum gasto neste dia" subtitle="Nada saiu da sua conta nem do cartão." />
      )}
      {!initialLoading && variable.length > 0 && (
        <>
          <div className="nd-modal-group">Dia a dia</div>
          {variable.map((t) => (
            <Row key={t.id} tx={t} categoryById={categoryById} />
          ))}
        </>
      )}
      {!initialLoading && fixed.length > 0 && (
        <>
          <div className="nd-modal-group">Recorrentes e parcelas (ficam fora do calendário)</div>
          {fixed.map((t) => (
            <Row key={t.id} tx={t} categoryById={categoryById} />
          ))}
        </>
      )}
    </ModalBase>
  );
}
