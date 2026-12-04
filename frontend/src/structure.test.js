// Valida as convencoes de pastas descritas no CLAUDE.md. Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const dirs = (d) => fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name));
const allDirs = (d) => dirs(d).flatMap((x) => [x, ...allDirs(x)]);
const rel = (p) => path.relative(SRC, p).split(path.sep).join('/');

test('pastas em kebab-case minusculo', () => {
  const bad = allDirs(SRC).filter((d) => !/^[a-z0-9]+(-[a-z0-9]+)*$|^__tests__$/.test(path.basename(d))).map(rel);
  assert.deepEqual(bad, [], `Renomeie para kebab-case: ${bad.join(', ')}`);
});

test('hooks e utils moram dentro de pages, nao na raiz de src', () => {
  const bad = ['hooks', 'utils'].filter((n) => fs.existsSync(path.join(SRC, n)));
  assert.deepEqual(bad, [], 'Mova para pages/<pagina>/ ou pages/shared/');
});

test('estilos ficam em styles/<origem>/, sem css solto na raiz', () => {
  const loose = fs.readdirSync(path.join(SRC, 'styles')).filter((f) => f.endsWith('.css'));
  assert.deepEqual(loose, [], `Mova para uma subpasta: ${loose.join(', ')}`);
});

test('nada usa <select> nativo fora de global/dropdown', () => {
  const walkFiles = (d) =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkFiles(path.join(d, e.name)) : [path.join(d, e.name)]));
  const bad = walkFiles(SRC)
    .filter((f) => f.endsWith('.jsx') && !f.includes(`${path.sep}global${path.sep}dropdown${path.sep}`))
    .filter((f) => /<select[\s>]/.test(fs.readFileSync(f, 'utf8')))
    .map(rel);
  assert.deepEqual(bad, [], `Use o Dropdown de global/dropdown: ${bad.join(', ')}`);
});
