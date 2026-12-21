"""Organizacao do backend: nada solto na raiz de app/, routes/ ou services/ (tudo em subpasta de dominio)."""
from pathlib import Path

APP = Path(__file__).resolve().parent.parent / "app"
DOMAINS = {"auth", "accounts", "friends", "investments", "market", "reports"}
ALLOWED = DOMAINS | {"core"}  # core/: infraestrutura (health, e-mail, cache...)


def _entries(folder):
    return {p.name for p in folder.iterdir() if p.name != "__pycache__"}


def _subfolders(folder):
    return [p for p in folder.iterdir() if p.is_dir() and p.name != "__pycache__"]


def test_app_root_only_has_the_layers():
    assert _entries(APP) == {"__init__.py", "core", "models", "routes", "services"}


def test_routes_and_services_are_grouped_by_domain():
    for layer in ("routes", "services"):
        folder = APP / layer
        loose = sorted(p.name for p in folder.glob("*.py") if p.name != "__init__.py")
        assert loose == [], f"arquivo solto em app/{layer}/: mova para uma subpasta de dominio"
        unknown = sorted(p.name for p in _subfolders(folder) if p.name not in ALLOWED)
        assert unknown == [], f"pasta fora dos dominios em app/{layer}/ (ou acrescente em DOMAINS)"


def test_every_package_has_init():
    for layer in ("core", "models", "routes", "services"):
        for folder in [APP / layer, *_subfolders(APP / layer)]:
            assert (folder / "__init__.py").exists(), f"falta __init__.py em {folder.relative_to(APP)}"
