// Cliente HTTP do app: chamadas à API (sessão por cookie) e download de arquivos.
// Usado por: api/resources.js

// A API e' chamada pelo proprio dominio do site: em producao a Vercel repassa /api para
// o backend (vercel.json); local, o Vite faz o mesmo (vite.config.js). Assim o cookie
// de sessao e' do mesmo site e nao ha CORS.
const API_URL = '/api';

// A sessao fica num cookie httpOnly que o servidor grava e o JavaScript nao le.
// Versoes antigas guardavam o token aqui: ele e' mandado uma vez no /auth/me, que o
// passa para o cookie, e depois apagado.
const LEGACY_TOKEN_KEY = 'cofre_token';

// Header que o servidor exige para mudar dados com o cookie (outro site nao consegue mandar).
const APP_HEADERS = { 'X-Requested-With': 'fetch' };

class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body, params, signal } = {}) {
  let url = `${API_URL}${path}`;
  if (params) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    if (query) url += `?${query}`;
  }

  // Arquivo (ex.: foto de perfil) vai cru, com o tipo dele; o resto vai como JSON.
  const isFile = body instanceof Blob;
  const headers = { ...APP_HEADERS, 'Content-Type': isFile ? body.type || 'application/octet-stream' : 'application/json' };
  const legacyToken = localStorage.getItem(LEGACY_TOKEN_KEY);
  if (legacyToken) headers.Authorization = `Bearer ${legacyToken}`;

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: isFile ? body : body !== undefined ? JSON.stringify(body) : undefined,
      signal,
      credentials: 'same-origin',
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Não foi possível conectar ao servidor. Verifique sua conexão.', 0);
  }

  // O /auth/me com o token antigo ja gravou o cookie (ou o token nao vale mais): pode apagar.
  if (legacyToken && (res.status === 401 || (res.ok && path === '/auth/me'))) {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    throw new ApiError(data?.error || 'Erro inesperado na requisicao', res.status, data?.code);
  }

  return data;
}

// Baixa um arquivo autenticado e salva com o nome que o servidor mandou.
export async function downloadFile(path, params) {
  let url = `${API_URL}${path}`;
  if (params) {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
    if (query) url += `?${query}`;
  }
  let res;
  try {
    res = await fetch(url, { headers: APP_HEADERS, credentials: 'same-origin' });
  } catch {
    throw new ApiError('Não foi possível conectar ao servidor. Verifique sua conexão.', 0);
  }
  if (!res.ok) {
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    throw new ApiError(data?.error || 'Não foi possível gerar o arquivo.', res.status);
  }
  const filename = /filename="?([^"]+)"?/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'meus-dados-financeiros.xlsx';
  const href = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}

export const api = {
  get: (path, params, signal) => request(path, { method: 'GET', params, signal }),
  post: (path, body, signal) => request(path, { method: 'POST', body, signal }),
  patch: (path, body, signal) => request(path, { method: 'PATCH', body, signal }),
  put: (path, body, signal) => request(path, { method: 'PUT', body, signal }),
  delete: (path, body, signal) => request(path, { method: 'DELETE', body, signal }),
};

export { ApiError };
