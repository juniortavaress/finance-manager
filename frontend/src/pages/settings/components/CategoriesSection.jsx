// Seção Categorias das Configurações: criar, editar e excluir categorias.
// Usado por: pages/settings/Settings.jsx

import { useMemo, useState } from 'react';
import { dashboardApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { useCategories } from '../../../shared/hooks/resources/useCategories';
import { expenseCategories as filterExpense, incomeCategories as filterIncome } from '../../../shared/utils/categories';
import { fmt } from '../../../shared/utils/format';
import { IconGrid, IconPencil } from '../../../shared/components/icons/index';
import { usePageActions } from '../../../shared/components/quick-actions/PageActions';
import CategoryConfigModal from '../../../shared/ui/modals/settings/CategoryConfigModal';
import Skeleton from '../../../shared/components/feedback/Skeleton';

function CategoryGrid({ title, items, totalsById, totalsLoading, onEdit }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <h3 style={{ marginBottom: 12 }}>{title}</h3>
      <div className="cat-grid">
        {items.map((c) => (
          <div className="cat-tile" key={c.id} style={{ position: 'relative' }}>
            <div className="ico" style={{ background: `${c.color_hex}22` }}>
              {c.icon}
            </div>
            <div className="cat-tile-info">
              <div className="name">{c.name}</div>
              <div className="amt num">
                {totalsLoading ? (
                  <Skeleton width={60} height={14} />
                ) : (
                  <>
                    <span className="amt-value">{fmt(totalsById[c.id] || 0)}</span>{' '}
                    <span className="amt-period">este mês</span>
                  </>
                )}
              </div>
            </div>
            <button
              className="cat-edit-btn"
              aria-label="Editar categoria"
              onClick={() => onEdit(c)}
              style={{
                position: 'absolute',
                top: 10,
                right: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 26,
                height: 26,
                borderRadius: 7,
                border: 'none',
                background: 'transparent',
                color: 'var(--ink-faint)',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'var(--bg)';
                e.currentTarget.style.color = 'var(--teal)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
                e.currentTarget.style.color = 'var(--ink-faint)';
              }}
            >
              <IconPencil style={{ width: 13, height: 13 }} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CategoriesSection() {
  const { categories, reload: reloadCategories } = useCategories();
  const expenseCategories = useMemo(() => filterExpense(categories), [categories]);
  const incomeCategories = useMemo(() => filterIncome(categories), [categories]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [newCategoryKind, setNewCategoryKind] = useState('expense');

  const now = new Date();
  const { data: catData, loading: catLoading } = useFetch(
    () => dashboardApi.spendingByCategory(now.getFullYear(), now.getMonth() + 1),
    []
  );

  const totalsById = useMemo(() => {
    const map = {};
    (catData?.categories || []).forEach((c) => {
      map[c.id] = c.total;
    });
    return map;
  }, [catData]);

  usePageActions([{ key: 'new-category', label: 'Nova categoria', icon: IconGrid, onSelect: openNewCategory }]);

  function openNewCategory() {
    setEditingCategory(null);
    setNewCategoryKind('expense');
    setModalOpen(true);
  }

  function openEditCategory(category) {
    setEditingCategory(category);
    setModalOpen(true);
  }

  return (
    <>
      <div className="set-section-head">
        <div>
          <h2>Categorias</h2>
          <p>Organize suas receitas e despesas. O valor mostrado é o total do mês atual.</p>
        </div>
      </div>

      <CategoryGrid
        title="Despesas"
        items={expenseCategories}
        totalsById={totalsById}
        totalsLoading={catLoading}
        onEdit={openEditCategory}
      />

      <CategoryGrid
        title="Receitas"
        items={incomeCategories}
        totalsById={totalsById}
        totalsLoading={catLoading}
        onEdit={openEditCategory}
      />

      <CategoryConfigModal
        open={modalOpen}
        category={editingCategory}
        categories={categories}
        defaultKind={newCategoryKind}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          setModalOpen(false);
          reloadCategories();
        }}
      />
    </>
  );
}
