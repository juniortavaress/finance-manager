# Atmos — Gestão Financeira

App de finanças pessoal: **Flask + Postgres + React (Vite)**

## Rodar local

```bash
cd backend  && python wsgi.py        # API em http://localhost:5000 (le backend/.env)
cd frontend && npm run dev           # site em http://localhost:5173 (proxy /api para o backend)
```

Primeira vez: copie `backend/.env.example` para `backend/.env` e rode `flask db upgrade` em `backend/` para criar as tabelas no banco `cofre`.

Sem SMTP no `.env`, os e-mails (confirmar conta, esqueci a senha) não saem, o link aparece no terminal do backend.

## Testes

```bash
cd backend  && python -m pytest      # usa o banco cofre_test (criado e migrado sozinho)
cd frontend && npm test && npm run lint
```

## Variáveis de ambiente (`backend/.env`)

| Variável | Obrigatória | Função |
|---|---|---|
| `SECRET_KEY` | **sim** | Assina o login (cookie `atmos_session`). |
| `DATABASE_URL` | **sim** | URI do Postgres. Local: banco `cofre`; produção: Supabase. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET` | produção | Fotos de perfil no Supabase Storage. Vazio = fotos em `DATA_DIR/avatars`. |
| `DATA_DIR` | não (`backend/data`) | Arquivos locais. |
| `USE_PROD_DB` | não (`0`) | `1` roda local com o banco e as fotos de produção (os `PROD_*` do `.env`). |
| `TRUSTED_PROXIES` | não | Proxies na frente: produção = `2` (Vercel + Render); local = `0`. |
| `APP_URL`, `SMTP_*`, `EMAIL_FROM` | produção | Envio de e-mail (Brevo). No Render grátis use a porta `2525`. |
| `JWT_EXPIRES_MINUTES` | não (`43200`) | Quanto tempo o login dura. |

No Render as variáveis ficam sem o prefixo `PROD_`. A Vercel não tem variáveis, ela repassa `/api` para o Render (`frontend/vercel.json`).

## Banco e deploy

- O esquema muda só por migration (`flask db migrate -m "descricao"`, revisar, `flask db upgrade`).
- Migration nova roda no Supabase **antes** do deploy do backend: `USE_PROD_DB=1`, `flask db upgrade`, volta para `0`.
