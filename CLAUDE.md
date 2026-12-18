# finance-manager

## Estrutura do backend (`backend/app`)

```
core/      infraestrutura: extensions (db), errors, auth_decorator, rate_limit, validation
models/    tabelas SQLAlchemy (todas exportadas em models/__init__.py; importe de `app.models`)
routes/    blueprints, em subpasta por dominio
services/  regra de negocio, em subpasta por dominio (+ core/: e-mail, cache de calculos)
```

Dominios (iguais em `routes/` e `services/`): `auth` (login, cadastro, e-mail, senha, admin), `accounts` (contas, bancos, cartoes, categorias, transacoes, parcelas, recorrentes, exportacao), `friends` (amigos, grupos, despesas divididas, acertos), `investments` (ativos, operacoes, carteira, dividendos, renda fixa), `market` (cotacoes, indices, cambio), `reports` (relatorios, IR, dashboard). Nada de `.py` solto na raiz de `app/`, `routes/` ou `services/`; dominio novo entra em `DOMAINS` de `tests/test_structure.py`. Rota fina: a regra de negocio vai para o service do dominio.

## Estrutura do frontend (`frontend/src`)

```
app/      App.jsx, main.jsx, pwa.js (entrada, rotas, providers)
pages/    so telas (com rota); cada uma com components/ hooks/ utils/ proprios
shared/   tudo que e reutilizavel: ui/, components/, hooks/, utils/, auth/
api/      client e resources (fronteira com o backend)
styles/   css por origem
```

Regra de dependencia: **`pages` importam de `shared`; `shared` nunca importa de `pages`** (o `npm test` valida). Raiz de `src` so tem essas 5 pastas; nao crie `state/`, `context/`, `hooks/`, `utils/` ou `components/` soltas.

- **Pastas sempre em kebab-case minusculo.** Componentes e modais em PascalCase (`DividendModal.jsx`); hooks `useX.js`; utils em camelCase.
- **`pages/` so tem paginas** (telas com rota em `app/App.jsx`), com nomes que espelham o menu lateral: `dashboard`, `reports`, `accounts-and-banks` (Contas & Bancos), `recurring-transactions` (Recorrentes), `installment-purchases` (Parcelas), `friends` (Amigos), `investments/{portfolio,movements,dividends}` (Carteira, Movimentações, Dividendos), `settings`, `auth/{login,register,accept-invite}`. Nada de nome generico (nada de `invite`, `installments`); se nao ha rota, nao e pagina (vira `components/` da pagina dona).
- Cada pagina tem `components/`, `hooks/` e `utils/` proprios. Se so uma pagina usa, fica dentro dela. Se mais de uma (ou um modal/componente compartilhado) usa, vai para `shared/`.
- **`shared/ui/`**: o que tem visual proprio e e do app inteiro: `modals` (ModalBase), `dropdown`, `tooltip`, `toast`.
- **`shared/components/`** so o generico, em subpastas pelo papel: `layout`, `feedback`, `forms`, `lists`, `banks`, `charts`, `quick-actions`, `icons`.
- **`shared/auth/`**: AuthContext (sessao do usuario). Contexto do app vai em `shared/<nome>/`; valor simples (ex.: moeda padrao) fica junto do util que o usa (`shared/utils/currency.js`).
- **`shared/utils/`** e **`shared/hooks/`**: usados por varias paginas. Utils de um dominio usado por varias telas/modais ficam em subpasta (`utils/friends/`).

## Modais (regra obrigatoria)

- Todo modal vive em `frontend/src/shared/ui/modals/<dominio>/` (ex.: `accounts`, `recurring`, `installments`, `dividends`, `investments`, `transactions`, `friends`, `shared`). Crie a subpasta do dominio se nao existir. Pecas que so o modal usa (ex.: `AssetSearch`, graficos do detalhe de ativo) ficam na pasta dele.
- Todo modal e montado com o `ModalBase` (`shared/ui/modals/ModalBase.jsx`, ja com overlay/ESC/scroll embutidos). Nunca monte `modal-overlay`/`modal-head` na mao.
- Props do `ModalBase`: `open`, `onClose`, `title`, `size` (`sm|md|lg`), `headActions`, `onSubmit`, `scroll`, `footer`, `outside`.

## Dropdown, tooltip, toast, icones

- Nunca use `<select>` nativo: use `Dropdown` (`shared/ui/dropdown`, aceita `<option>`/`<optgroup>`) ou `Select` (campo com rotulo).
- Dica ao passar o mouse: escreva `title="..."` (o `TooltipProvider` troca pela bolha do app) ou use `InfoTooltip`.
- Toast via `useToast` (`shared/ui/toast`).
- Icones so Lucide, via `shared/components/icons/index.jsx` (`IconNome`). Nao desenhe SVG na mao.
- **Lista ou card vazio sempre com icone em cima da mensagem**: use `EmptyState` (`shared/components/feedback/EmptyState.jsx`) com `icon`, `title` e `subtitle` (ex.: "Nenhuma movimentação encontrada" / "Troque o período, o tipo ou a busca."). Nunca deixe so o texto solto (`<div className="empty-state">...`).

## Ações da tela e seletor de mês

- **Botões de ação de uma tela ficam no "+" flutuante, não no topo direito.** A tela registra as suas com `usePageActions([{ key, label, icon, onSelect }])` (`shared/components/quick-actions/PageActions.jsx`) e o `QuickAddTransaction` as mostra. Não crie botão "+ novo ..." no topo da página.
- **Seletor de mês único:** `shared/components/period/MonthSelector.jsx` (setas + calendário, prop `max` para bloquear o futuro). Qualquer tela com escolha de mês usa ele; não faça setas de mês na mão.

## Navegação (desktop e celular)

O menu é definido uma vez em `shared/components/layout/navigation.js` (seções e itens). No desktop vira a barra lateral (`Sidebar`); no celular, o menu de baixo (`MobileNav`): uma aba por seção, seção com um item vai direto, com vários abre um popup, e a seção atual fica em destaque. Item novo de menu entra só em `navigation.js`. Configurações, "Baixar app" e "Sair" ficam no menu do perfil: clique no cartão do usuário no desktop, aba "Perfil" no celular.

## Estilos

`styles/<origem>/arquivo.css` (`global`, `modals`, `shared`, `accounts-and-banks`, `friends`, `investments`, `settings`, `auth`, ...; mesmo nome da pagina dona). Nunca deixe `.css` solto na raiz de `styles/`. Importe o novo css em `app/main.jsx`.

## Cabecalho dos arquivos

Todo arquivo de `src` que e importado por outro comeca com 1-2 linhas dizendo **o que ele e** (ex.: "Modal para criar ou editar uma transacao.") e um bloco `Usado por:` (lista os arquivos que o importam; com mais de 10, so a contagem). Para arquivo novo: escreva a descricao no topo (`// Descricao` e `// Usado por:`; em css `/* ... */`) e rode `npm run headers` em `frontend/` para preencher/atualizar o `Usado por`. Rode de novo sempre que mudar imports ou mover arquivos; o `npm test` falha se estiver desatualizado.

## Testes

`npm test` (em `frontend/`) valida: modais so em `shared/ui/modals` e com `ModalBase`, pastas kebab-case, raiz de `src`, `shared` sem importar `pages`, sem `<select>` nativo, sem css solto.
