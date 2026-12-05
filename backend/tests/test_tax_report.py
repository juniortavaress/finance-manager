import datetime as dt
from collections import namedtuple
from decimal import Decimal

from app.services.tax_report_service import RATES, _compensate, _walk, classify_asset

Tx = namedtuple("Tx", "type date quantity unit_price fee_amount")
Asset = namedtuple("Asset", "type code name")


def d(x):
    return Decimal(str(x))


def test_walk_average_cost_and_sale_profit():
    txs = [
        Tx("buy", dt.date(2024, 5, 1), d(100), d(10), d(0)),
        Tx("buy", dt.date(2025, 2, 1), d(100), d(20), d(0)),
        Tx("sell", dt.date(2025, 3, 1), d(50), d(30), d(0)),
    ]
    prev, curr, sales, _ = _walk(txs, 2025)
    assert prev == (d(100), d(1000))
    assert curr[0] == d(150) and curr[1] == d(2250)  # custo medio 15 -> 50 un. saem a 750
    assert sales[0]["profit"] == d(750)


def test_stock_sales_under_20k_are_exempt_and_losses_carry():
    months = [
        {"month": 1, "classes": {"acoes": {"sold": d(15000), "profit": d(2000)}}},
        {"month": 2, "classes": {"acoes": {"sold": d(30000), "profit": d(-1000)}}},
        {"month": 3, "classes": {"acoes": {"sold": d(30000), "profit": d(4000)}}},
    ]
    out = _compensate(months, RATES)
    assert out[0]["classes"][0]["exempt"] and out[0]["classes"][0]["tax"] == 0
    assert out[2]["classes"][0]["taxable"] == 3000.0  # 4000 - 1000 de prejuizo
    assert out[2]["classes"][0]["tax"] == 450.0  # 15%


def test_fii_taxed_without_exemption():
    months = [{"month": 1, "classes": {"fii": {"sold": d(1000), "profit": d(100)}}}]
    assert _compensate(months, RATES)[0]["classes"][0]["tax"] == 20.0


def test_classification():
    assert classify_asset(Asset("acoes", "PETR4", "x"), "BRL")[:2] == ("03", "01")
    assert classify_asset(Asset("fii", "MXRF11", "x"), "BRL")[:2] == ("07", "03")
    assert classify_asset(Asset("cripto", "BTC", "x"), "BRL")[:2] == ("08", "01")
    assert classify_asset(Asset("renda_fixa", None, "LCI Banco"), "BRL")[:2] == ("04", "03")
