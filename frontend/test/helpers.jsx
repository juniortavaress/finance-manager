import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import Providers from '../src/app/Providers';
import { clearFetchCache } from '../src/shared/hooks/useFetch';

export const USER = { id: 'u1', name: 'Ana Teste', email: 'ana@example.com', currency_default: 'BRL', avatar_url: null, is_admin: false };

/**
 * Fake backend: routes is {"GET banks": data | (path, body) => data}. Paths come without /api/ and
 * without the trailing slash; a key with "?..." matches the full query, without it any query.
 * `user: null` means nobody is logged in (GET auth/me answers 401). Records every call.
 */
export function mockApi(routes = {}, { user = USER } = {}) {
  const calls = [];
  const table = {
    'GET auth/me': user ? { user } : new Response(JSON.stringify({ error: 'nao autenticado' }), { status: 401 }),
    'POST investments/refresh-market-data': {},
    ...routes,
  };
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const method = opts.method || 'GET';
    const [rawPath, query] = String(url).replace(/^\/api\//, '').split('?');
    const path = rawPath.replace(/\/$/, '');
    const body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body;
    calls.push({ method, path, query: query || '', body });
    const handler = table[`${method} ${path}?${query}`] ?? table[`${method} ${path}`];
    if (handler === undefined) return new Response(JSON.stringify({ error: 'nope' }), { status: 404 });
    const data = await (typeof handler === 'function' ? handler(path, body) : handler);
    if (data instanceof Response) return data.clone();
    return data === null ? new Response(null, { status: 204 }) : new Response(JSON.stringify(data), { status: 200 });
  });
  return calls;
}

/** Renders a page with the app's providers and router; other routes show a placeholder text. */
export function renderApp(ui, { path = '/tela', route = '*', state } = {}) {
  clearFetchCache();
  return render(
    <MemoryRouter initialEntries={[state ? { pathname: path, state } : path]}>
      <Providers>
        <Routes>
          <Route path={route} element={ui} />
          {route !== '/' && <Route path="/" element={<p>página inicial</p>} />}
          {route !== '/login' && <Route path="/login" element={<p>página de login</p>} />}
        </Routes>
      </Providers>
    </MemoryRouter>,
  );
}
