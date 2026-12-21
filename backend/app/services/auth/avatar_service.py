"""Foto de perfil: no bucket publico `avatars` do Supabase Storage (producao) ou no disco (local).

O navegador ja manda a foto cortada e pequena; aqui so' conferimos o formato,
guardamos e devolvemos o link dela. Cada envio usa um nome novo, entao o
navegador nunca mostra a foto antiga do cache.

Com SUPABASE_SERVICE_KEY (so' nas env vars do Render) a foto vai para o bucket SUPABASE_BUCKET.
Sem ela, com FLASK_DEBUG=1, vai para `DATA_DIR/avatars/<usuario>/` e e' servida
pela propria API: o ambiente local nunca toca no Storage de producao.
"""

import os
import re
import secrets
import urllib.error
import urllib.request

from flask import current_app

from app.core.errors import ApiError

BUCKET = os.environ.get("SUPABASE_BUCKET") or "avatars"
MAX_BYTES = 1024 * 1024
LOCAL_URL = "/api/auth/avatars"

_EXTENSIONS = {"image/webp": "webp", "image/jpeg": "jpg", "image/png": "png"}
_SAFE_NAME = re.compile(r"^[A-Za-z0-9-]+$|^[0-9a-f]{16}\.(webp|jpg|png)$")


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
    match = re.search(r"://postgres\.([a-z0-9]+):", os.environ.get("DATABASE_URL", ""))
    return f"https://{match.group(1)}.supabase.co" if match else None


def _supabase():
    """(url, chave) do Supabase, ou None quando a foto fica no disco local."""
    url, key = _project_url(), os.environ.get("SUPABASE_SERVICE_KEY")
    if url and key:
        return url, key
    if os.environ.get("FLASK_DEBUG") == "1":
        return None
    raise ApiError("Envio de foto não configurado no servidor", 503)


def local_dir():
    return os.path.join(current_app.config["DATA_DIR"], "avatars")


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
    """Guarda a foto e devolve o link dela."""
    if not data:
        raise ApiError("Escolha uma imagem", 400)
    if len(data) > MAX_BYTES:
        raise ApiError("A foto deve ter no máximo 1 MB", 400)
    content_type = _detect_type(data)
    if not content_type:
        raise ApiError("Use uma imagem JPG, PNG ou WebP", 400)

    name = f"{secrets.token_hex(8)}.{_EXTENSIONS[content_type]}"
    supabase = _supabase()
    if supabase is None:
        folder = os.path.join(local_dir(), str(user_id))
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, name), "wb") as fh:
            fh.write(data)
        return f"{LOCAL_URL}/{user_id}/{name}"
    url, key = supabase
    path = f"{user_id}/{name}"
    _call("POST", f"{url}/storage/v1/object/{BUCKET}/{path}", key, data, content_type)
    return f"{url}/storage/v1/object/public/{BUCKET}/{path}"


def local_file(user_id, name):
    """Caminho no disco de uma foto local, ou None se o nome nao e' valido ou o arquivo nao existe."""
    if not (_SAFE_NAME.match(str(user_id)) and _SAFE_NAME.match(name)):
        return None
    path = os.path.join(local_dir(), str(user_id), name)
    return path if os.path.isfile(path) else None


def delete_avatar(user_id, avatar_url):
    """Apaga uma foto enviada por este usuario. Falha aqui nao bloqueia a troca."""
    if not avatar_url:
        return
    own_local = f"{LOCAL_URL}/{user_id}/"
    if avatar_url.startswith(own_local):
        path = local_file(user_id, avatar_url[len(own_local):])
        if path:
            os.remove(path)
        return
    url, key = _project_url(), os.environ.get("SUPABASE_SERVICE_KEY")
    if not url or not key:
        return
    base = f"{url}/storage/v1/object/public/{BUCKET}/"
    if not avatar_url.startswith(f"{base}{user_id}/"):
        return
    try:
        _call("DELETE", f"{url}/storage/v1/object/{BUCKET}/{avatar_url[len(base):]}", key)
    except ApiError:
        pass
