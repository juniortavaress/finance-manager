// Mantem o cabecalho de cada arquivo de src que e' importado por outro:
//   descricao curta (ate 2 linhas) + "Usado por" (ate 10 arquivos; acima disso, so a contagem).
// A descricao e' escrita a mao e preservada; o "Usado por" e' recalculado dos imports reais.
// Uso (em frontend/):  node scripts/update-file-headers.mjs [--check]
// Arquivo novo: escreva `// descricao` (1 a 2 linhas) + `// Usado por:` no topo, ou passe um mapa
// {caminho: descricao} em --descriptions=arquivo.json, e rode de novo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const MAX_LISTED = 10;
const CHECK = process.argv.includes('--check');
const descArg = process.argv.find((a) => a.startsWith('--descriptions='));
const DESCRIPTIONS = descArg ? JSON.parse(fs.readFileSync(descArg.split('=')[1], 'utf8')) : {};

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const rel = (p) => path.relative(SRC, p).split(path.sep).join('/');
const files = walk(SRC).map(rel);
const isTest = (f) => /\.test\.js$/.test(f);
const exts = ['', '.js', '.jsx', '.css', '/index.js', '/index.jsx'];
const resolve = (from, spec) => {
  const base = path.posix.join(path.posix.dirname(from), spec);
  return exts.map((e) => base + e).find((c) => files.includes(c)) ?? null;
};

export function importedBy() {
  const used = {};
  for (const f of files.filter((f) => /\.(jsx?|css)$/.test(f) && !isTest(f))) {
    const text = fs.readFileSync(path.join(SRC, f), 'utf8');
    for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]*)['"]/g)) {
      const target = resolve(f, m[1]);
      if (target && target !== f) (used[target] ??= new Set()).add(f);
    }
  }
  return used;
}

function usedByLines(set) {
  const list = [...set].sort();
  if (list.length > MAX_LISTED) return [`Usado por: vários arquivos (${list.length} no total)`];
  if (list.length === 1) return [`Usado por: ${list[0]}`];
  return ['Usado por:', ...list.map((f) => `  - ${f}`)];
}

// Separa o cabecalho existente (se houver) do resto do arquivo.
function splitHeader(text, isCss) {
  const re = isCss ? /^\/\*\n((?: \*[^\n]*\n)+?) \*\/\n\n?/ : /^((?:\/\/[^\n]*\n)+)\n?/;
  const m = text.match(re);
  if (!m) return { desc: null, body: text };
  const lines = m[1].split('\n').filter(Boolean).map((l) => (isCss ? l.replace(/^ \* ?/, '') : l.replace(/^\/\/ ?/, '')));
  const at = lines.findIndex((l) => l.startsWith('Usado por'));
  if (at === -1) return { desc: null, body: text };
  return { desc: lines.slice(0, at), body: text.slice(m[0].length) };
}

function render(desc, usedLines, isCss) {
  const lines = [...desc, ...usedLines];
  return isCss ? `/*\n${lines.map((l) => ` * ${l}`.trimEnd()).join('\n')}\n */\n\n` : `${lines.map((l) => `// ${l}`.trimEnd()).join('\n')}\n\n`;
}

const used = importedBy();
const missing = [];
const stale = [];
for (const [file, importers] of Object.entries(used)) {
  if (!/\.(jsx?|css)$/.test(file)) continue;
  const full = path.join(SRC, file);
  const raw = fs.readFileSync(full, 'utf8');
  const CRLF = String.fromCharCode(13, 10);
  const LF = String.fromCharCode(10);
  const eol = raw.includes(CRLF) ? CRLF : LF;
  const text = raw.split(CRLF).join(LF);
  const isCss = file.endsWith('.css');
  const { desc: existing, body } = splitHeader(text, isCss);
  const desc = existing ?? (DESCRIPTIONS[file] ? DESCRIPTIONS[file].split('\n') : null);
  if (!desc) {
    missing.push(file);
    continue;
  }
  const next = render(desc, usedByLines(importers), isCss) + body;
  const mixed = eol === CRLF && raw.split(CRLF).join('').includes(LF);
  if (next !== text || mixed) {
    stale.push(file);
    if (!CHECK) fs.writeFileSync(full, next.split(LF).join(eol));
  }
}

if (missing.length) console.log(`Sem descricao (escreva 1-2 linhas no topo do arquivo):\n  ${missing.join('\n  ')}`);
if (CHECK && stale.length) console.log(`Cabecalho desatualizado (rode npm run headers):\n  ${stale.join('\n  ')}`);
if (!CHECK) console.log(`Atualizados: ${stale.length}`);
process.exit(missing.length || (CHECK && stale.length) ? 1 : 0);
