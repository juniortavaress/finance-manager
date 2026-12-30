# finance-manager

O padrão geral está em `D:\Projetos Pessoais\CLAUDE.md`. Aqui fica só o que é deste projeto.

## Regras do frontend

- **Ações da tela vão no "+" flutuante**, nunca num botão "+ novo..." no topo. A tela registra as suas com `usePageActions([{ key, label, icon, onSelect }])` (`shared/components/quick-actions/PageActions.jsx`).
- **Escolha de mês:** sempre o `MonthSelector` (`shared/components/period/`). Prop `max` bloqueia o futuro.
- **Mês ou ano:** tela com visão anual usa o `PeriodSelector` (mesma pasta), que já inclui o `MonthSelector`. No ano, "Sobrou" desconta o investido; no mês, não.
- **Menu:** item novo entra só em `shared/components/layout/navigation.js` (vira a barra lateral no desktop e o menu de baixo no celular). Configurações, "Baixar app" e "Sair" ficam no menu do perfil.
- **Campo com rótulo:** `Select` (`shared/ui/dropdown/Select.jsx`), com `label` e lista em `options`. Sem rótulo, `Dropdown`.
- **Dica fixa** (ícone de "i"): `InfoTooltip` (`shared/ui/tooltip/`). Dica ao passar o mouse continua sendo `title`.
- **Valor simples do app** (ex.: moeda padrão) fica no util que o usa (`shared/utils/currency.js`), não num contexto.
