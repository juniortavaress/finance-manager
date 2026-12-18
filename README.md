# Atmos — Gestão Financeira

App pessoal: contas, cartões, parcelas, recorrentes, amigos (despesas divididas), investimentos e relatórios.

- **Frontend**: React + Vite → Vercel (root `frontend/`)
- **Backend**: Flask + SQLAlchemy + Alembic → Render
- **Banco**: Postgres local (`cofre`) / Supabase em produção
- Regras de organização do código: [CLAUDE.md](CLAUDE.md)

## Rodar local

```bash
# backend (http://localhost:5000/api)
cd backend
.venv\Scripts\activate
flask db upgrade
python wsgi.py

# frontend (http://localhost:5173)
cd frontend
npm run dev
```

Sem SMTP configurado, os e-mails (confirmar conta, esqueci a senha) não são enviados: o link aparece no log do backend.

## Comandos

| Onde | Comando | Para quê |
|---|---|---|
| backend | `python -m unittest discover -s tests` | testes (precisa de `DATABASE_URL` e `JWT_SECRET`) |
| backend | `flask db migrate -m "descricao"` | gera migration a partir dos models |
| backend | `flask db current` / `flask db upgrade` | ver / aplicar migrations |
| frontend | `npm test` | testes de estrutura (pastas, modais, headers) |
| frontend | `npm run lint` / `npm run build` | lint e build |
| frontend | `npm run headers` | atualiza o `Usado por:` no topo dos arquivos |

O CI (`.github/workflows/ci.yml`) roda tudo isso a cada push.

## Variáveis de ambiente

**`backend/.env`** (local)

| Variável | Valor |
|---|---|
| `DATABASE_URL` | `postgresql+psycopg://postgres:postgres@localhost:5432/cofre` |
| `QUOTES_DATABASE_URL` | banco de produção (Supabase), usado para rodar migrations lá |
| `JWT_SECRET` | string aleatória grande |
| `FLASK_DEBUG` | `1` |
| `CORS_ORIGINS` | `http://localhost:5173` |

**Render** (`finance-manager-api` → Environment)

| Variável | Valor |
|---|---|
| `DATABASE_URL` | Supabase com prefixo `postgresql+psycopg://` |
| `JWT_SECRET` | o de produção |
| `CORS_ORIGINS` | `https://atmos-finance-manager.vercel.app` |
| `APP_URL` | `https://atmos-finance-manager.vercel.app` (links dos e-mails) |
| `SMTP_HOST` / `SMTP_PORT` | `smtp-relay.brevo.com` / `2525` (o Render grátis bloqueia 25/465/587) |
| `SMTP_USER` / `SMTP_PASSWORD` | login e chave SMTP do Brevo |
| `EMAIL_FROM` | `Atmos <email verificado no Brevo>` |
| `SUPABASE_URL` / `SUPABASE_SERVICE_KEY` | storage das fotos de perfil |
| opcionais | `JWT_EXPIRES_MINUTES` (43200), `TRUSTED_PROXIES` (1) |

**Vercel**: `VITE_API_URL` = URL do backend + `/api`.

## Antes de subir para produção

1. Migration nova? Rodar no Supabase **antes** do deploy do backend:
   `DATABASE_URL=<QUOTES_DATABASE_URL> flask db current`, conferir, depois `flask db upgrade`.
2. Variável nova no backend? Criar no Render antes.
3. Render grátis: 750 h/mês somando todos os serviços. O ping (cron-job.org em `/api/health`) fica só das 7h às 23h, e só neste serviço.

## Backups

`backups/` (ignorada pelo git): cópias do banco de produção em JSON, uma por tabela (`prod-completo-AAAA-MM-DD.json`). Para testar com dados reais, restaurar num banco local separado (`cofre_prodcopy`).

## PWA

`frontend/public` tem `manifest.webmanifest`, `sw.js` e os ícones. O service worker guarda só o shell e os estáticos, nunca dados da API.
