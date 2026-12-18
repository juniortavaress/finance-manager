"""Foto de perfil guardada no bucket publico `avatars` do Supabase Storage.

O navegador ja manda a foto cortada e pequena; aqui so' conferimos o formato,
enviamos com a chave secreta (SUPABASE_SERVICE_KEY) e devolvemos o link publico.
Cada envio usa um nome novo, entao o navegador nunca mostra a foto antiga do cache.
Em desenvolvimento os arquivos ficam em `dev/`, para um banco local (copia da
producao) nunca apagar a foto de alguem de verdade.
"""

import os
import re
import secrets
import urllib.error
import urllib.request

from app.core.errors import ApiError

BUCKET = "avatars"
MAX_BYTES = 1024 * 1024

_EXTENSIONS = {"image/webp": "webp", "image/jpeg": "jpg", "image/png": "png"}


def _detect_type(data):
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    return None


def _project_url():
    explicit = os.environ.get("SUPABASE_URL")
    if explicit:
        return explicit.rstrip("/")
    # O usuario do pooler do Supabase e' "postgres.<id do projeto>".
    for name in ("DATABASE_URL", "QUOTES_DATABASE_URL"):
        match = re.search(r"://postgres\.([a-z0-9]+):", os.environ.get(name, ""))
        if match:
            return f"https://{match.group(1)}.supabase.co"
    return None


def _config():
    url, key = _project_url(), os.environ.get("SUPABASE_SERVICE_KEY")
    if not url or not key:
        raise ApiError("Envio de foto não configurado no servidor", 503)
    return url, key


def _prefix():
    return "dev/" if os.environ.get("FLASK_DEBUG") == "1" else ""


def _call(method, url, key, data=None, content_type=None):
    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    if content_type:
        headers["Content-Type"] = content_type
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.status
    except (urllib.error.URLError, TimeoutError):
        raise ApiError("Não foi possível salvar a foto agora. Tente de novo.", 502)


def upload_avatar(user_id, data):
    """Envia a foto e devolve o link publico dela."""
    if not data:
        raise ApiError("Escolha uma imagem", 400)
    if len(data) > MAX_BYTES:
        raise ApiError("A foto deve ter no máximo 1 MB", 400)
    content_type = _detect_type(data)
    if not content_type:
        raise ApiError("Use uma imagem JPG, PNG ou WebP", 400)

    url, key = _config()
    path = f"{_prefix()}{user_id}/{secrets.token_hex(8)}.{_EXTENSIONS[content_type]}"
    _call("POST", f"{url}/storage/v1/object/{BUCKET}/{path}", key, data, content_type)
    return f"{url}/storage/v1/object/public/{BUCKET}/{path}"


def delete_avatar(user_id, avatar_url):
    """Apaga do bucket uma foto enviada por este usuario. Falha aqui nao bloqueia a troca."""
    url = _project_url()
    key = os.environ.get("SUPABASE_SERVICE_KEY")
    if not url or not key or not avatar_url:
        return
    base = f"{url}/storage/v1/object/public/{BUCKET}/"
    own = f"{base}{_prefix()}{user_id}/"
    if not avatar_url.startswith(own):
        return
    path = avatar_url[len(base):]
    try:
        _call("DELETE", f"{url}/storage/v1/object/{BUCKET}/{path}", key)
    except ApiError:
        pass
