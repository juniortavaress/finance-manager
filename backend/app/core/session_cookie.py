"""Cookie de sessao: o token de login vai num cookie httpOnly que o JavaScript da pagina
nao consegue ler (um script injetado nao leva a sessao embora).

O frontend chama a API pelo proprio dominio (a Vercel repassa /api para o Render), entao
o cookie e' do mesmo site e SameSite=Lax basta contra CSRF; por garantia, o que muda dados
com o cookie ainda exige o header X-Requested-With, que outro site nao consegue mandar.

Transicao: o header Authorization: Bearer continua aceito (apps abertos com a versao
antiga e os testes); o GET /auth/me com ele grava o cookie e a pessoa nao precisa logar.
"""

from flask import current_app, g, request

COOKIE_NAME = "atmos_session"
CSRF_HEADER = "X-Requested-With"
_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def remember_token(token):
    """Faz a resposta desta requisicao gravar o cookie com o token."""
    g.session_cookie = token
    return token


def forget_session():
    """Faz a resposta desta requisicao apagar o cookie (sair, excluir conta)."""
    g.session_cookie = ""


def read_token():
    """Devolve (token, veio_do_cookie). O header vence: e' o que o cliente mandou de proposito."""
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header.split(" ", 1)[1].strip(), False
    return request.cookies.get(COOKIE_NAME), True


def csrf_ok():
    """Com o cookie, so leitura passa sem o header proprio do app."""
    return request.method in _SAFE_METHODS or bool(request.headers.get(CSRF_HEADER))


def apply_session_cookie(response):
    """after_request: grava ou apaga o cookie se a rota pediu."""
    if "session_cookie" not in g:
        return response
    token = g.pop("session_cookie")
    # Local (http://localhost, modo debug) o cookie nao pode exigir https.
    secure = not current_app.debug
    if token:
        response.set_cookie(
            COOKIE_NAME,
            token,
            max_age=current_app.config["JWT_EXPIRES_MINUTES"] * 60,
            path="/api",
            httponly=True,
            secure=secure,
            samesite="Lax",
        )
    else:
        response.delete_cookie(COOKIE_NAME, path="/api", httponly=True, secure=secure, samesite="Lax")
    return response
