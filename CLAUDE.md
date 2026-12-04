# finance-manager

## Modais (regra obrigatoria)

- Todo modal vive em `frontend/src/global/modals/<dominio>/` (ex.: `accounts`, `recurring`, `installments`, `dividends`, `investments`, `transactions`, `friends`, `shared`). Crie a subpasta do dominio se ainda nao existir.
- Todo modal e montado com o `ModalBase` (`global/modals/ModalBase.jsx`, ja com overlay/ESC/scroll embutidos): ele fornece overlay, cabecalho, "X", rodape, ESC e clique fora. Nunca monte `modal-overlay`/`modal-head` na mao.
- Props do `ModalBase`: `open`, `onClose`, `title`, `size` (`sm|md|lg`), `headActions`, `onSubmit`, `scroll`, `footer`, `outside`.
- O teste `npm test` (em `frontend/`, `src/global/modals/__tests__/`) falha se existir um `*Modal` fora de `global/modals` ou um modal que nao use o `ModalBase`.

## Estrutura do frontend (`frontend/src`)

- **Pastas sempre em kebab-case minusculo** (`recurring-transactions`, `bank-detail`). Componentes e modais em PascalCase (`DividendModal.jsx`); hooks `useX.js`; utils em camelCase.
- **`pages/` so tem paginas** (telas com rota em `App.jsx`) e nomes que espelham o menu lateral, para qualquer pessoa saber de qual tela se fala: `dashboard`, `reports`, `accounts-and-banks` (Contas & Bancos), `recurring-transactions` (Recorrentes), `installment-purchases` (Parcelas), `friends` (Amigos), `investments/{overview,portfolio,trades,dividends,quotes}`, `settings`, `auth/{login,register,accept-invite}`. Nada de nome generico ou so em ingles tecnico (nada de `invite`, `installments`); se nao ha rota, nao e pagina (vira `components/` da pagina dona).
- Cada pagina tem `components/`, `hooks/` e `utils/` proprios. Hook ou util usado so por uma pagina fica dentro dela; usado por varias paginas do mesmo grupo (ex.: investments) fica em `<grupo>/shared/`.
- **`pages/shared/`** (`hooks/`, `utils/`): o que e usado por mais de uma pagina (ou por `components/`). Nao existem mais `src/hooks` nem `src/utils`.
- **Modais**: `global/modals/<dominio>/`, sempre com o `ModalBase` (ver acima).
- **Estilos**: `styles/<origem>/arquivo.css` (`global`, `modals`, `shared`, `accounts-and-banks`, `friends`, `investments`, `settings`, `auth`; use o mesmo nome da pagina dona). Nunca deixe um `.css` solto na raiz de `styles/`; o nome da pasta diz de onde o estilo vem. Importe o novo css em `main.jsx`.
- **`components/`** so tem o que e generico (usado por varias paginas ou pelo layout), em subpastas pelo papel: `layout`, `feedback`, `forms`, `lists`, `banks`, `charts`, `quick-actions`, `icons`. Componente de uma pagina so fica em `pages/<pagina>/components/`. Antes de criar em `components/`, confira quem vai usar.
- **`global/`** centraliza o que e do app inteiro: `auth` (AuthContext, sessao do usuario), `modals` (ModalBase), `dropdown` (`Dropdown` substitui `<select>`, `Select` e o campo com rotulo), `tooltip`, `toast`. Nunca use `<select>` nativo; e para dica ao passar o mouse use o Tooltip de `global/tooltip` em vez do atributo `title`.
- **Icones**: so Lucide, via `components/icons/index.jsx` (`IconNome`). Nao desenhe SVG na mao.
- `npm test` (em `frontend/`) valida essas regras.
- Estado global: nao crie pastas `state/` ou `context/`. Contexto do app vai em `global/<nome>/`; valor simples (ex.: moeda padrao) fica junto do util que o usa (`pages/shared/utils/currency.js`).
