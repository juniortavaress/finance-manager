// Seção Preferências das Configurações: moeda, tema e chave PIX.
// Usado por: pages/settings/Settings.jsx

import { useState, useSyncExternalStore } from 'react';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useToast } from '../../../shared/ui/toast/ToastContext';
import { getThemePref, setThemePref } from '../../../shared/utils/theme';
import { setValuesHidden, subscribePrivacy, valuesHidden } from '../../../shared/utils/privacy';
import Dropdown from '../../../shared/ui/dropdown/Dropdown';

const THEMES = [
  { key: 'claro', label: 'Claro', preview: '' },
  { key: 'escuro', label: 'Escuro', preview: 'dark' },
  { key: 'auto', label: 'Automático', preview: 'auto' },
];

const PIX_TYPES = [
  ['cpf', 'CPF'],
  ['phone', 'Telefone'],
  ['email', 'E-mail'],
  ['random', 'Chave aleatória'],
];

function PixCard() {
  const { user, updateUser } = useAuth();
  const { showSuccess, showError } = useToast();
  const [type, setType] = useState(user?.pix_key_type || 'phone');
  const [key, setKey] = useState(user?.pix_key || '');
  const [saving, setSaving] = useState(false);
  const dirty = key.trim() !== (user?.pix_key || '') || (key.trim() && type !== user?.pix_key_type);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateUser({ pix_key: key.trim(), pix_key_type: type });
      showSuccess(key.trim() ? 'Chave Pix salva.' : 'Chave Pix removida.');
    } catch (err) {
      showError(err.message || 'Não foi possível salvar a chave Pix.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="set-card set-form" onSubmit={handleSave}>
      <div className="set-field">
        <div className="set-field-label">
          <label htmlFor="pix-type">Tipo da chave</label>
          <span>Vai na mensagem de cobrança aos seus amigos.</span>
        </div>
        <Dropdown id="pix-type" value={type} onChange={(e) => setType(e.target.value)}>
          {PIX_TYPES.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Dropdown>
      </div>
      <div className="set-field">
        <div className="set-field-label">
          <label htmlFor="pix-key">Chave Pix</label>
          <span>Deixe vazio para não incluir nas cobranças.</span>
        </div>
        <input id="pix-key" type="text" maxLength={120} value={key} onChange={(e) => setKey(e.target.value)} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '4px 0 16px' }}>
        <button type="submit" className="set-btn set-btn-primary" disabled={!dirty || saving}>
          {saving ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </form>
  );
}

export default function PreferencesSection() {
  const [theme, setTheme] = useState(getThemePref);
  const hidden = useSyncExternalStore(subscribePrivacy, valuesHidden);

  function chooseTheme(key) {
    setTheme(key);
    setThemePref(key);
  }

  return (
    <>
      <div className="set-section-head">
        <div>
          <h2>Preferências</h2>
          <p>Ajuste como o Atmos aparece e se comporta para você.</p>
        </div>
      </div>

      <h3 className="set-subtitle">Aparência</h3>
      <div className="set-card">
        <div className="set-choices">
          {THEMES.map(({ key, label, preview }) => (
            <button
              key={key}
              type="button"
              className={`set-choice${theme === key ? ' active' : ''}`}
              onClick={() => chooseTheme(key)}
            >
              <span className={`set-choice-preview ${preview}`}>
                <i />
                <b />
              </span>
              {label}
            </button>
          ))}
        </div>
      </div>

      <h3 className="set-subtitle">Amigos</h3>
      <PixCard />

      <h3 className="set-subtitle">Privacidade</h3>
      <div className="set-card">
        <div className="set-row">
          <div>
            <div className="set-row-title">Ocultar valores</div>
            <div className="set-row-sub">Troca os valores em dinheiro por •••• em todas as telas. Útil em público.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={hidden}
            className={`set-switch${hidden ? ' on' : ''}`}
            onClick={() => setValuesHidden(!hidden)}
          >
            <span />
          </button>
        </div>
      </div>
    </>
  );
}
