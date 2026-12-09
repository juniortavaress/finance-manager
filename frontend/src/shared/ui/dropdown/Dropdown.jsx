// Lista suspensa própria que substitui o <select> nativo (aceita <option> e <optgroup>).
// Usado por: vários arquivos (22 no total)

import { Children, Fragment, isValidElement, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconChevronDown } from '../../components/icons/index';
import { useExclusivePopup } from '../popups/useExclusivePopup';

const MENU_MAX_HEIGHT = 240;

// Le <option>/<optgroup> (inclusive dentro de fragmentos e .map) e devolve uma lista plana.
function collect(children, out = []) {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) return collect(child.props.children, out);
    if (child.type === 'optgroup') {
      out.push({ kind: 'group', label: child.props.label });
      return collect(child.props.children, out);
    }
    if (child.type === 'option') {
      const { value, children: label, disabled } = child.props;
      const text = typeof label === 'string' ? label : Children.toArray(label).join('');
      out.push({ kind: 'option', value: String(value ?? text), label, disabled: !!disabled });
    }
  });
  return out;
}

/**
 * Lista suspensa com a identidade visual do app. Substitui o <select> nativo:
 * mesmos props (value, onChange, id, disabled, className) e mesmos filhos
 * (<option>, <optgroup>). O onChange recebe um objeto com `target.value`, entao
 * o codigo que ja lia `e.target.value` continua igual. O menu abre num portal
 * (nao e cortado por modais) e inverte para cima quando falta espaco embaixo.
 */
export default function Dropdown({ value, onChange, children, id, disabled = false, className = '', 'aria-label': ariaLabel }) {
  const items = useMemo(() => collect(children), [children]);
  const options = items.filter((i) => i.kind === 'option');
  const selected = options.find((o) => o.value === String(value ?? ''));

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [rect, setRect] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function openMenu() {
    if (disabled) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === String(value ?? ''))));
    setOpen(true);
  }

  function choose(opt) {
    if (opt.disabled) return;
    onChange?.({ target: { value: opt.value }, currentTarget: { value: opt.value } });
    close();
    triggerRef.current?.focus();
  }

  useExclusivePopup(open, close, 'nested');

  useLayoutEffect(() => {
    if (!open) return;
    function update() {
      if (triggerRef.current) setRect(triggerRef.current.getBoundingClientRect());
    }
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function closeIfOutside(e) {
      if (triggerRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      close();
    }
    document.addEventListener('mousedown', closeIfOutside, true);
    return () => document.removeEventListener('mousedown', closeIfOutside, true);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function handleKeyDown(e) {
    if (e.key === 'Escape' && open) {
      // So fecha a lista; sem isso o ESC fecharia o modal inteiro junto.
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') return close();
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (move) {
      e.preventDefault();
      if (!open) return openMenu();
      let next = active;
      do next = (next + move + options.length) % options.length;
      while (options[next]?.disabled && next !== active);
      setActive(next);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) openMenu();
      else if (options[active]) choose(options[active]);
    }
  }

  // No celular o menu de baixo ocupa o fim da tela: o dropdown nao pode passar por baixo dele.
  const bottomReserve = window.innerWidth <= 720 ? 84 : 0;
  const spaceBelow = rect ? window.innerHeight - rect.bottom - bottomReserve : 0;
  const openUp = rect && spaceBelow < Math.min(MENU_MAX_HEIGHT, items.length * 40) && rect.top > spaceBelow;
  const menuStyle = rect && {
    // Pelo menos a largura do campo; cresce para o texto caber sem quebrar. Campo na metade
    // direita da tela: o menu abre alinhado pela direita, para não sair da tela.
    ...(rect.left > window.innerWidth / 2
      ? { right: window.innerWidth - rect.right, maxWidth: rect.right - 8 }
      : { left: rect.left, maxWidth: window.innerWidth - rect.left - 8 }),
    minWidth: rect.width,
    ...(openUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
    maxHeight: Math.max(120, Math.min(MENU_MAX_HEIGHT, (openUp ? rect.top : spaceBelow) - 12)),
  };

  let optionIndex = -1;
  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        className={`dd-trigger${open ? ' open' : ''}${className ? ` ${className}` : ''}`}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={handleKeyDown}
      >
        <span className="dd-value">{selected ? selected.label : '\u00a0'}</span>
        <IconChevronDown aria-hidden="true" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div ref={menuRef} className="dd-menu" role="listbox" style={menuStyle}>
            {items.map((item, i) => {
              if (item.kind === 'group') {
                return (
                  <div key={`g${i}`} className="dd-group">
                    {item.label}
                  </div>
                );
              }
              optionIndex += 1;
              const idx = optionIndex;
              const isSelected = item.value === String(value ?? '');
              return (
                <div
                  key={`o${i}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={item.disabled || undefined}
                  data-active={idx === active}
                  className={`dd-option${isSelected ? ' selected' : ''}${idx === active ? ' active' : ''}${item.disabled ? ' disabled' : ''}`}
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => choose(item)}
                >
                  <span>{item.label}</span>
                  {isSelected && <span className="check">✓</span>}
                </div>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
