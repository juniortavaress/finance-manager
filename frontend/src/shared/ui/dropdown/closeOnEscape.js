// Faz o ESC fechar só a lista aberta, sem fechar o modal por trás.
// Usado por:
//   - pages/accounts-and-banks/components/bank-detail/FilterBar.jsx
//   - pages/dashboard/components/PeriodButton.jsx
//   - shared/components/banks/BankStrip.jsx
//   - shared/components/period/MonthSelector.jsx
//   - shared/components/period/PeriodSelector.jsx
//   - shared/ui/dropdown/Select.jsx
//   - shared/ui/modals/dividends/AssetSearch.jsx

// Com uma lista suspensa aberta, o ESC fecha so' a lista: sem o stopPropagation
// o evento chegaria ao ModalBase e fecharia o modal inteiro junto.
export function closeOnEscape(open, close) {
  return (e) => {
    if (open && e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
}
