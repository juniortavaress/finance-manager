// Garante que todo modal do app vive em src/shared/ui/modals/<dominio>/ e usa a casca
// unica (ModalBase). Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const MODALS = path.join(SRC, 'shared', 'ui', 'modals');
const BASE_FILE = path.join(MODALS, 'ModalBase.jsx');

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? (e.name === '__tests__' ? [] : walk(p)) : [p];
  });
const rel = (p) => path.relative(SRC, p).replaceAll(path.sep, '/');
const sources = walk(SRC).filter((f) => /\.jsx?$/.test(f));
const inModals = (f) => f.startsWith(MODALS + path.sep);
const inBase = (f) => f === BASE_FILE;

test('nenhum componente *Modal fica fora de src/shared/ui/modals', () => {
  const stray = sources.filter((f) => /Modal\.jsx?$/.test(f) && !inModals(f)).map(rel);
  assert.deepEqual(stray, [], `Mova para src/shared/ui/modals/<dominio>/: ${stray.join(', ')}`);
});

test('cada modal fica dentro de uma subpasta de dominio', () => {
  const loose = sources.filter((f) => inModals(f) && !inBase(f) && path.dirname(f) === MODALS).map(rel);
  assert.deepEqual(loose, [], `Crie uma subpasta de dominio para: ${loose.join(', ')}`);
});

test('so o ModalBase conhece o markup da casca (overlay e cabecalho)', () => {
  const offenders = sources
    .filter((f) => !inBase(f))
    .filter((f) => {
      const text = fs.readFileSync(f, 'utf8');
      return /className=["'`]modal-overlay/.test(text) || /className=["'`]modal-head["'`]/.test(text);
    })
    .map(rel);
  assert.deepEqual(offenders, [], `Use o ModalBase em vez de montar a casca: ${offenders.join(', ')}`);
});

test('todo arquivo *Modal usa o ModalBase (direto ou via um wrapper de modal)', () => {
  const wrappers = sources.filter((f) => inModals(f) && !inBase(f) && /Form\.jsx$/.test(f));
  const wrapperNames = wrappers.map((f) => path.basename(f, '.jsx'));
  const offenders = sources
    .filter((f) => inModals(f) && !inBase(f) && /Modal\.jsx$/.test(f))
    .filter((f) => {
      const text = fs.readFileSync(f, 'utf8');
      return !/<ModalBase[\s>]/.test(text) && !wrapperNames.some((n) => text.includes(`<${n}`));
    })
    .map(rel);
  assert.deepEqual(offenders, [], `Estes modais nao usam o ModalBase: ${offenders.join(', ')}`);
});

test('os wrappers de modal tambem usam o ModalBase', () => {
  const bad = sources
    .filter((f) => inModals(f) && !inBase(f) && /Form\.jsx$/.test(f))
    .filter((f) => !/<ModalBase[\s>]/.test(fs.readFileSync(f, 'utf8')))
    .map(rel);
  assert.deepEqual(bad, []);
});
