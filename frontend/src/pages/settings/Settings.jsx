// Página Configurações (/configuracoes): seções de perfil, preferências, categorias, bancos, segurança e dados.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../shared/auth/AuthContext';
import { useToast } from '../../shared/ui/toast/ToastContext';
import { IconCamera, IconGear } from '../../shared/components/icons/index';
import UserAvatar from '../../shared/components/layout/UserAvatar';
import AvatarCropModal from '../../shared/ui/modals/settings/AvatarCropModal';
import { visibleSettingsSections } from '../../shared/components/layout/settingsSections';
import BanksSection from './components/BanksSection';
import CategoriesSection from './components/CategoriesSection';
import DataSection from './components/DataSection';
import PreferencesSection from './components/PreferencesSection';
import SecuritySection from './components/SecuritySection';
import { CURRENCY_OPTIONS } from '../../shared/utils/currency';
import { useFormError } from '../../shared/hooks/useFormError';
import Dropdown from '../../shared/ui/dropdown/Dropdown';

function ProfileSection({ user }) {
  const { updateUser, updateAvatar } = useAuth();
  const fileRef = useRef(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cropFile, setCropFile] = useState(null);
  const { showSuccess, showError } = useToast();
  const [name, setName] = useState(user?.name || '');
  const [currencyDefault, setCurrencyDefault] = useState(user?.currency_default || 'BRL');
  const [, setError] = useFormError();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(user?.name || '');
    setCurrencyDefault(user?.currency_default || 'BRL');
  }, [user]);

  const dirty = name.trim() !== (user?.name || '') || currencyDefault !== (user?.currency_default || 'BRL');

  function discard() {
    setName(user?.name || '');
    setCurrencyDefault(user?.currency_default || 'BRL');
    setError('');
  }

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('Informe seu nome.');
    setSaving(true);
    try {
      await updateUser({ name: name.trim(), currency_default: currencyDefault });
      showSuccess('Perfil atualizado com sucesso.');
    } catch (err) {
      const message = err.message || 'Não foi possível atualizar o perfil.';
      setError(message);
      showError(message);
    } finally {
      setSaving(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    try {
      await updateAvatar(null);
      showSuccess('Foto removida.');
    } catch (err) {
      showError(err.message || 'Não foi possível remover a foto.');
    } finally {
      setPhotoBusy(false);
    }
  }

  // O erro do envio aparece dentro do modal (ele continua aberto para tentar de novo).
  async function savePhoto(image) {
    await updateAvatar(image);
    setCropFile(null);
    showSuccess('Foto atualizada.');
  }

  function handlePickPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return showError('Escolha um arquivo de imagem.');
    setCropFile(file);
  }

  return (
    <>
      <div className="set-section-head">
        <div>
          <h2>Perfil</h2>
          <p>Seus dados de acesso e preferências da conta.</p>
        </div>
      </div>

      <div className="set-card set-profile">
        <button
          type="button"
          className={`set-avatar-btn${photoBusy ? ' busy' : ''}`}
          aria-label={user?.avatar_url ? 'Trocar foto' : 'Adicionar foto'}
          disabled={photoBusy}
          onClick={() => fileRef.current?.click()}
        >
          <UserAvatar className="set-avatar" name={name || user?.name} url={user?.avatar_url} />
          <span className="set-avatar-cam">
            <IconCamera />
          </span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={handlePickPhoto} />
        <AvatarCropModal file={cropFile} onClose={() => setCropFile(null)} onConfirm={savePhoto} />
        <div className="set-profile-info">
          <div className="set-profile-name">{name || user?.name}</div>
          <div className="set-profile-email">{user?.email}</div>
          <div className="set-avatar-actions">
            <button type="button" className="set-avatar-link" disabled={photoBusy} onClick={() => fileRef.current?.click()}>
              {photoBusy ? 'Salvando...' : user?.avatar_url ? 'Trocar foto' : 'Adicionar foto'}
            </button>
            {user?.avatar_url && !photoBusy && (
              <button type="button" className="set-avatar-link danger" onClick={removePhoto}>
                Remover
              </button>
            )}
          </div>
        </div>
      </div>

      <form className="set-card set-form" onSubmit={handleSave}>

        <div className="set-field">
          <div className="set-field-label">
            <label htmlFor="set-name">Nome</label>
            <span>Como você aparece para amigos e grupos.</span>
          </div>
          <input id="set-name" type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="set-field">
          <div className="set-field-label">
            <label htmlFor="set-email">E-mail</label>
            <span>Usado para entrar. Não pode ser alterado.</span>
          </div>
          <input id="set-email" type="text" value={user?.email || ''} disabled />
        </div>

        <div className="set-field">
          <div className="set-field-label">
            <label htmlFor="set-currency">Moeda padrão</label>
            <span>
              Troca só o símbolo de exibição, sem converter valores. Contas com moeda própria mantêm a delas.
            </span>
          </div>
          <Dropdown id="set-currency" value={currencyDefault} onChange={(e) => setCurrencyDefault(e.target.value)}>
            {CURRENCY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </Dropdown>
        </div>

        {dirty && (
          <div className="set-savebar">
            <span>Você tem alterações não salvas.</span>
            <div>
              <button type="button" className="set-btn" onClick={discard} disabled={saving}>
                Descartar
              </button>
              <button type="submit" className="set-btn set-btn-primary" disabled={saving}>
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </div>
        )}
      </form>
    </>
  );
}

export default function Settings() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const sections = visibleSettingsSections(user);

  const requested = searchParams.get('secao');
  const active = sections.some((s) => s.key === requested) ? requested : sections[0].key;

  return (
    <div className="screen active">
      <div className="acct-topbar set-topbar">
        <div className="bank-title">
          <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
            <IconGear />
          </div>
          <div>
            <h1>Configurações</h1>
            <p className="page-sub">Deixe o Atmos do seu jeito.</p>
          </div>
        </div>
      </div>

      <div className="set-layout">
        <nav className="set-nav set-nav-desktop" aria-label="Seções de configurações">
          {sections.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              className={`set-nav-item${active === key ? ' active' : ''}`}
              onClick={(e) => {
                e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
                setSearchParams({ secao: key }, { replace: true });
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>

        <div className="set-content">
          {active === 'perfil' && <ProfileSection user={user} />}
          {active === 'bancos' && <BanksSection />}
          {active === 'categorias' && <CategoriesSection />}
          {active === 'preferencias' && <PreferencesSection />}
          {active === 'dados' && <DataSection />}
          {active === 'seguranca' && <SecuritySection />}
        </div>
      </div>
    </div>
  );
}
