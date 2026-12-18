"""Envio de e-mail do app (confirmar conta, redefinir senha).

Configurado por variaveis de ambiente, sem depender de um provedor especifico:
SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASSWORD e EMAIL_FROM. Serve para
Resend, Brevo, SES, Gmail etc. Sem SMTP_HOST e em desenvolvimento (FLASK_DEBUG=1),
o e-mail nao sai: o conteudo vai para o log, com o link pronto para abrir.
APP_URL e o endereco do frontend usado nos links (ex.: https://atmos.vercel.app).
"""

import html
import os
import smtplib
import ssl
from email.message import EmailMessage
from urllib.parse import urlencode

from flask import current_app

from app.core.errors import ApiError

APP_NAME = "Atmos"


def app_url(path, **params):
    base = (os.environ.get("APP_URL") or "http://localhost:5173").rstrip("/")
    query = urlencode({k: v for k, v in params.items() if v})
    return f"{base}{path}{'?' + query if query else ''}"


def _render(title, lines, button_label, link):
    """HTML simples com um botao; o texto puro vai junto para leitores que nao abrem HTML."""
    body = "".join(f'<p style="margin:0 0 14px">{html.escape(line)}</p>' for line in lines)
    html_part = f"""<!doctype html><html><body style="margin:0;background:#f4f2ee;font-family:Arial,sans-serif;color:#1d2b2a">
<div style="max-width:480px;margin:32px auto;background:#fff;border-radius:14px;padding:28px">
<div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#0f5c5c;font-weight:bold">{APP_NAME}</div>
<h1 style="font-size:20px;margin:10px 0 18px">{html.escape(title)}</h1>{body}
<a href="{html.escape(link)}" style="display:inline-block;background:#0f5c5c;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:bold">{html.escape(button_label)}</a>
<p style="margin:22px 0 0;font-size:12px;color:#6b7775">Se o botão não abrir, copie este link: {html.escape(link)}</p>
</div></body></html>"""
    text_part = "\n\n".join([title, *lines, f"{button_label}: {link}"])
    return html_part, text_part


def send_email(to, subject, title, lines, button_label, link):
    html_part, text_part = _render(title, lines, button_label, link)
    host = os.environ.get("SMTP_HOST")
    if not host:
        if os.environ.get("FLASK_DEBUG") == "1" or current_app.testing:
            current_app.logger.warning("E-mail (nao enviado, sem SMTP) para %s: %s -> %s", to, subject, link)
            return
        raise ApiError("Envio de e-mail não configurado no servidor", 503)

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = os.environ.get("EMAIL_FROM") or f"{APP_NAME} <no-reply@localhost>"
    msg["To"] = to
    msg.set_content(text_part)
    msg.add_alternative(html_part, subtype="html")

    port = int(os.environ.get("SMTP_PORT", "587"))
    try:
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=15, context=ssl.create_default_context())
        else:
            server = smtplib.SMTP(host, port, timeout=15)
            server.starttls(context=ssl.create_default_context())
        with server:
            user = os.environ.get("SMTP_USER")
            if user:
                server.login(user, os.environ.get("SMTP_PASSWORD", ""))
            server.send_message(msg)
    except (smtplib.SMTPException, OSError):
        current_app.logger.exception("Falha ao enviar e-mail para %s", to)
        raise ApiError("Não foi possível enviar o e-mail agora. Tente de novo em instantes.", 502)
