"""Organizacao do backend: nada solto na raiz de app/, routes/ ou services/ (tudo em subpasta de dominio)."""

import unittest
from pathlib import Path

APP = Path(__file__).resolve().parent.parent / "app"
DOMAINS = {"auth", "accounts", "friends", "investments", "market", "reports"}


def _entries(folder):
    return {p.name for p in folder.iterdir() if p.name != "__pycache__"}


class StructureTests(unittest.TestCase):
    def test_app_root_only_has_the_layers(self):
        self.assertEqual(_entries(APP), {"__init__.py", "core", "models", "routes", "services"})

    def test_routes_and_services_are_grouped_by_domain(self):
        for layer, allowed in (("routes", DOMAINS), ("services", DOMAINS | {"core"})):
            folder = APP / layer
            loose = sorted(p.name for p in folder.glob("*.py") if p.name != "__init__.py")
            self.assertEqual(loose, [], f"arquivo solto em app/{layer}/: mova para uma subpasta de dominio")
            unknown = sorted(p.name for p in folder.iterdir() if p.is_dir() and p.name != "__pycache__" and p.name not in allowed)
            self.assertEqual(unknown, [], f"pasta fora dos dominios em app/{layer}/ (ou acrescente em DOMAINS)")

    def test_every_package_has_init(self):
        for layer in ("core", "routes", "services"):
            for folder in [APP / layer, *(p for p in (APP / layer).iterdir() if p.is_dir() and p.name != "__pycache__")]:
                self.assertTrue((folder / "__init__.py").exists(), f"falta __init__.py em {folder.relative_to(APP)}")


if __name__ == "__main__":
    unittest.main()
