// Rota /contas/:bankId: redireciona para a página de Contas já com o banco selecionado.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { Navigate, useParams, useSearchParams } from 'react-router-dom';

// Endereco antigo de um banco (/contas/:id): leva para a pagina de contas filtrada por ele.
export default function BankRedirect() {
  const { bankId } = useParams();
  const [searchParams] = useSearchParams();
  const params = new URLSearchParams({ banco: bankId });
  if (searchParams.get('tab')) params.set('tab', searchParams.get('tab'));
  return <Navigate to={`/contas?${params}`} replace />;
}
