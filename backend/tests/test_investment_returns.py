import datetime as dt
import unittest
from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

from app.services.investments.portfolio_service import units_realized
from app.services.market import economic_index_service

D = Decimal


def tx(kind, date, quantity, price, fee=0, tx_id=None):
    return SimpleNamespace(
        id=tx_id or f"{kind}-{date.isoformat()}",
        type=kind,
        date=date,
        quantity=D(str(quantity)),
        unit_price=D(str(price)),
        fee_amount=D(str(fee)),
        fixed_income_rate_pct=None,
    )


def asset_with(*txs):
    return SimpleNamespace(id="ativo", asset_transactions=list(txs))


class UnitsRealizedTest(unittest.TestCase):
    def test_sale_uses_average_cost(self):
        # 10 a 20 + 10 a 30 = custo medio 25; vende 5 a 40 com 2 de taxa.
        asset = asset_with(
            tx("buy", dt.date(2026, 1, 5), 10, 20),
            tx("buy", dt.date(2026, 2, 5), 10, 30),
            tx("sell", dt.date(2026, 3, 5), 5, 40, fee=2, tx_id="venda"),
        )
        realized = units_realized(asset, {}, {}, {})
        self.assertEqual(realized["venda"]["principal"], 125.0)
        self.assertEqual(realized["venda"]["gross_profit"], 75.0)
        self.assertEqual(realized["venda"]["net_profit"], 73.0)
        self.assertFalse(realized["venda"]["full"])

    def test_buy_and_sell_on_the_same_day_counts_the_buy_first(self):
        asset = asset_with(
            tx("sell", dt.date(2026, 4, 1), 10, 12, tx_id="venda"),
            tx("buy", dt.date(2026, 4, 1), 10, 10),
        )
        realized = units_realized(asset, {}, {}, {})
        self.assertEqual(realized["venda"]["gross_profit"], 20.0)
        self.assertTrue(realized["venda"]["full"])

    def test_loss_is_negative(self):
        asset = asset_with(
            tx("buy", dt.date(2026, 1, 1), 4, 50),
            tx("sell", dt.date(2026, 5, 1), 4, 40, tx_id="venda"),
        )
        self.assertEqual(units_realized(asset, {}, {}, {})["venda"]["gross_profit"], -40.0)


class MonthlyCdiTest(unittest.TestCase):
    def test_compounds_the_daily_rates_of_each_month(self):
        rates = {dt.date(2026, 1, 2): D("0.05"), dt.date(2026, 1, 3): D("0.05")}

        def fake_rates(indexer, start, end):
            return {d: r for d, r in rates.items() if start < d <= end}

        with mock.patch.object(economic_index_service, "get_daily_rates", side_effect=fake_rates):
            result = economic_index_service.monthly_returns_pct(
                "CDI", [dt.date(2026, 1, 1), dt.date(2026, 2, 1)], dt.date(2026, 2, 10)
            )
        self.assertAlmostEqual(result[0], (1.0005 * 1.0005 - 1) * 100, places=9)
        # Mes sem taxa no cache nao vira rendimento zero.
        self.assertIsNone(result[1])


if __name__ == "__main__":
    unittest.main()
