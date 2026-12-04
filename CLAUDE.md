# finance-manager

## Modais (regra obrigatoria)

- Todo modal vive em `frontend/src/global/modals/<dominio>/` (ex.: `accounts`, `recurring`, `installments`, `dividends`, `investments`, `transactions`, `friends`, `shared`). Crie a subpasta do dominio se ainda nao existir.
- Todo modal e montado com o `ModalBase` (`global/modals/base/ModalBase.jsx`): ele fornece overlay, cabecalho, "X", rodape, ESC e clique fora. Nunca monte `modal-overlay`/`modal-head` na mao nem importe o `ModalShell` fora da pasta `base`.
- Props do `ModalBase`: `open`, `onClose`, `title`, `size` (`sm|md|lg`), `headActions`, `onSubmit`, `scroll`, `footer`, `outside`.
- O teste `npm test` (em `frontend/`, `src/global/modals/__tests__/`) falha se existir um `*Modal` fora de `global/modals` ou um modal que nao use o `ModalBase`.
