// Campo de valor com símbolo da moeda usado nos formulários de dividendo.
// Usado por:
//   - shared/ui/modals/dividends/DividendModal.jsx
//   - shared/ui/modals/dividends/DividendScheduleModal.jsx

import CurrencyInput from '../../../components/forms/CurrencyInput';

/** Campo de valor, com um seletor opcional alinhado ao rotulo. */
export function ValueField({ label, symbol, value, onChange, toggle, hint }) {
  return (
    <div className={`ui-field dv-value${toggle ? ' with-toggle' : ''}`}>
      <div className="dv-value-label">
        <span>{label}</span>
        {toggle}
      </div>
      <div className="ui-control">
        <span className="num ui-hint">{symbol}</span>
        <CurrencyInput className="num" aria-label={label} placeholder="0,00" value={value} onChange={onChange} />
      </div>
      {hint && <span className="ui-hint">{hint}</span>}
    </div>
  );
}
