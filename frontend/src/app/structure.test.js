// Valida as convencoes de pastas descritas no CLAUDE.md. Rodar com: npm test
import { test } from 'node:test';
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

test('todo arquivo importado tem cabecalho (descricao + "Usado por") atualizado', () => {
  const script = path.resolve(SRC, '..', 'scripts', 'update-file-headers.mjs');
  try {
    execFileSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
  } catch (e) {
    assert.fail(`Cabecalho faltando ou desatualizado. Escreva a descricao no topo e rode "npm run headers":\n${e.stdout}`);
  }
});
