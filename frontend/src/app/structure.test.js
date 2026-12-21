// Valida as convencoes de pastas, modais e cabecalhos descritas no CLAUDE.md.

import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs = (d) => fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name));
const allDirs = (d) => dirs(d).flatMap((x) => [x, ...allDirs(x)]);
const rel = (p) => path.relative(SRC, p).split(path.sep).join('/');

test('pastas em kebab-case minusculo', () => {
  const bad = allDirs(SRC).filter((d) => !/^[a-z0-9]+(-[a-z0-9]+)*$|^__tests__$/.test(path.basename(d))).map(rel);
  assert.deepEqual(bad, [], `Renomeie para kebab-case: ${bad.join(', ')}`);
});

test('raiz de src so tem app, pages, shared, api e styles', () => {
  const bad = dirs(SRC).map((d) => path.basename(d)).filter((n) => !['app', 'pages', 'shared', 'api', 'styles'].includes(n));
  assert.deepEqual(bad, [], `Mova para shared/ (reutilizavel) ou pages/<pagina>/ (so de uma tela): ${bad.join(', ')}`);
});

test('shared nunca importa de pages (so pages dependem de shared)', () => {
  const walkFiles = (d) =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(path.join(d, e.name)) : [path.join(d, e.name)]));
  const bad = walkFiles(path.join(SRC, 'shared'))
    .filter((f) => /\.jsx?$/.test(f))
    .filter((f) => {
      const text = fs.readFileSync(f, 'utf8');
      return [...text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].some((m) => rel(path.resolve(path.dirname(f), m[1])).startsWith('pages/'));
    })
    .map(rel);
  assert.deepEqual(bad, [], `shared nao pode depender de pages: ${bad.join(', ')}`);
});

test('estilos ficam em styles/<origem>/, sem css solto na raiz', () => {
  const loose = fs.readdirSync(path.join(SRC, 'styles')).filter((f) => f.endsWith('.css'));
  assert.deepEqual(loose, [], `Mova para uma subpasta: ${loose.join(', ')}`);
});

test('nada usa <select> nativo fora de global/dropdown', () => {
  const walkFiles = (d) =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(path.join(d, e.name)) : [path.join(d, e.name)]));
  const bad = walkFiles(SRC)
    .filter((f) => f.endsWith('.jsx') && !f.includes(`${path.sep}ui${path.sep}dropdown${path.sep}`))
    .filter((f) => /<select[\s>]/.test(fs.readFileSync(f, 'utf8')))
    .map(rel);
  assert.deepEqual(bad, [], `Use o Dropdown de global/dropdown: ${bad.join(', ')}`);
});

test('testes so em src/app: um por pasta grande (pages, shared, structure)', () => {
  const walkFiles = (d) =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(path.join(d, e.name)) : [path.join(d, e.name)]));
  const allowed = ['app/pages.test.jsx', 'app/shared.test.jsx', 'app/structure.test.js'];
  const bad = walkFiles(SRC).map(rel).filter((f) => /\.test\.jsx?$/.test(f) && !allowed.includes(f));
  assert.deepEqual(bad, [], `Junte em app/pages.test.jsx (telas) ou app/shared.test.jsx (shared): ${bad.join(', ')}`);
});
test('todo arquivo importado tem cabecalho (descricao + "Usado por") atualizado', () => {
  const script = path.resolve(SRC, '..', 'scripts', 'update-file-headers.mjs');
  try {
    execFileSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
  } catch (e) {
    assert.fail(`Cabecalho faltando ou desatualizado. Escreva a descricao no topo e rode "npm run headers":\n${e.stdout}`);
  }
});

describe('modais', () => {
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
});
