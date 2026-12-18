import datetime as dt
import unittest
from collections import namedtuple
from decimal import Decimal

from app.services.reports.tax_report_service import _apurar, _walk, classify_asset

Tx = namedtuple("Tx", "type date quantity unit_price fee_amount")
Asset = namedtuple("Asset", "type code name")


def d(x):
    return Decimal(str(x))


def pool_of(row, pool):
    return next(p for p in row["pools"] if p["pool"] == pool)


class WalkTests(unittest.TestCase):
    def test_average_cost_and_sale_profit(self):
        txs = [
            Tx("buy", dt.date(2024, 5, 1), d(100), d(10), d(0)),
            Tx("buy", dt.date(2025, 2, 1), d(100), d(20), d(0)),
            Tx("sell", dt.date(2025, 3, 1), d(50), d(30), d(0)),
        ]
        prev, curr, sales, _bought, oversold = _walk(txs, 2025)
        self.assertEqual(prev, (d(100), d(1000)))
        self.assertEqual(curr, (d(150), d(2250)))  # custo medio 15 -> 50 un. saem a 750
        self.assertEqual(sales[0]["profit"], d(750))
        self.assertFalse(oversold)


class ApuracaoTests(unittest.TestCase):
    def test_stock_sales_under_20k_are_exempt_and_losses_carry(self):
        months = {
            (2025, 1): {"acoes": {"sold": d(15000), "profit": d(2000)}},
            (2025, 2): {"acoes": {"sold": d(30000), "profit": d(-1000)}},
            (2025, 3): {"acoes": {"sold": d(30000), "profit": d(4000)}},
        }
        rows = _apurar(months, 2025)["rows"]
        self.assertTrue(rows[0]["classes"][0]["exempt"])
        self.assertEqual(rows[0]["pools"], [])
        march = pool_of(rows[2], "comum")
        self.assertEqual(march["taxable"], 3000.0)  # 4000 - 1000 de prejuizo
        self.assertEqual(march["tax"], 450.0)  # 15%

    def test_fii_taxed_without_exemption(self):
        rows = _apurar({(2025, 1): {"fii": {"sold": d(1000), "profit": d(100)}}}, 2025)["rows"]
        self.assertEqual(pool_of(rows[0], "fii")["tax"], 20.0)

    def test_loss_carries_across_years(self):
        out = _apurar(
            {
                (2024, 6): {"acoes": {"sold": d(30000), "profit": d(-500)}},
                (2025, 1): {"acoes": {"sold": d(30000), "profit": d(800)}},
            },
            2025,
        )
        self.assertEqual(out["loss_start"]["comum"], 500.0)
        self.assertEqual(pool_of(out["rows"][0], "comum")["taxable"], 300.0)


class ClassificationTests(unittest.TestCase):
    def test_codes(self):
        self.assertEqual(classify_asset(Asset("acoes", "PETR4", "x"), "BRL")[:2], ("03", "01"))
        self.assertEqual(classify_asset(Asset("fii", "MXRF11", "x"), "BRL")[:2], ("07", "03"))
        self.assertEqual(classify_asset(Asset("cripto", "BTC", "x"), "BRL")[:2], ("08", "01"))
        self.assertEqual(classify_asset(Asset("renda_fixa", None, "LCI Banco"), "BRL")[:2], ("04", "03"))
