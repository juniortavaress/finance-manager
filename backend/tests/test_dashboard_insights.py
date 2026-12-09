import datetime as dt
import unittest
from decimal import Decimal

from app.services import dashboard_insights_service as svc

D = Decimal


def expense(day, amount, *, checking=True, variable=True, category="mercado", month=12):
    return svc.Movement(
        date=dt.date(2026, month, day),
        type="expense",
        amount=D(amount),
        category_id=category,
        counts_in_checking=checking,
        is_variable=variable,
    )


def income(day, amount, month=12):
    return svc.Movement(date=dt.date(2026, month, day), type="income", amount=D(amount), counts_in_checking=True)


class MonthTests(unittest.TestCase):
    def test_elapsed_days(self):
        self.assertEqual(svc.elapsed_days(2026, 12, dt.date(2026, 12, 9)), 9)
        self.assertEqual(svc.elapsed_days(2026, 11, dt.date(2026, 12, 9)), 30)
        self.assertEqual(svc.elapsed_days(2027, 1, dt.date(2026, 12, 9)), 0)

    def test_shift_month_crosses_year(self):
        self.assertEqual(svc.shift_month(2026, 1, -1), (2025, 12))
        self.assertEqual(svc.shift_month(2026, 12, 1), (2027, 1))
        self.assertEqual(svc.shift_month(2026, 12, -11), (2026, 1))


class SpentTests(unittest.TestCase):
    def test_spent_counts_checking_by_date_and_invoices_by_closing(self):
        movements = [
            expense(2, "100"),
            expense(3, "50", checking=False),  # compra no cartao: entra pela fatura
            income(5, "1000"),
        ]
        invoices = [svc.InvoiceTotal(dt.date(2026, 12, 4), D("300")), svc.InvoiceTotal(dt.date(2026, 12, 20), D("80"))]
        by_day = svc.spent_by_day(movements, invoices, dt.date(2026, 12, 1), dt.date(2026, 12, 9))
        self.assertEqual(by_day, {dt.date(2026, 12, 2): D("100"), dt.date(2026, 12, 4): D("300")})
        self.assertEqual(svc.cumulative(by_day, dt.date(2026, 12, 1), 5), [D("0"), D("100"), D("100"), D("400"), D("400")])

    def test_income_only_checking(self):
        self.assertEqual(svc.income_total([income(5, "1000"), expense(5, "10")], dt.date(2026, 12, 1), dt.date(2026, 12, 31)), D("1000"))


class PaceTests(unittest.TestCase):
    def test_pace_uses_only_variable_spending(self):
        movements = [expense(1, "90"), expense(2, "1500", variable=False), expense(3, "60", checking=False)]
        by_day = svc.variable_by_day(movements, dt.date(2026, 12, 1), dt.date(2026, 12, 3))
        self.assertEqual(svc.daily_pace(by_day, 3), D("50"))
        self.assertEqual(svc.daily_pace({}, 0), D("0"))

    def test_calendar_counts_every_expense_by_date(self):
        movements = [expense(1, "90"), expense(1, "1500", variable=False), expense(3, "60", checking=False), income(3, "10")]
        by_day = svc.expenses_by_day(movements, dt.date(2026, 12, 1), dt.date(2026, 12, 3))
        self.assertEqual(by_day, {dt.date(2026, 12, 1): D("1590"), dt.date(2026, 12, 3): D("60")})

    def test_forecast_leftover(self):
        # entrou 9850, saiu 4912, programado 1040, 22 dias a 84/dia
        self.assertEqual(svc.forecast_leftover(D("9850"), D("4912"), D("1040"), D("84"), 22), D("2050"))

    def test_pct_change(self):
        self.assertAlmostEqual(svc.pct_change(D("150"), D("100")), 50.0)
        self.assertIsNone(svc.pct_change(D("10"), D("0")))


class CategoryTests(unittest.TestCase):
    def test_average_of_previous_three_months(self):
        movements = [
            expense(10, "300", month=9),
            expense(10, "600", month=10),
            expense(10, "300", month=11),
            expense(10, "999", month=12),  # o proprio mes nao entra na media
            expense(10, "90", category="lazer", month=11),
        ]
        avgs = svc.category_averages(movements, 2026, 12)
        self.assertEqual(avgs["mercado"], D("400"))
        self.assertEqual(avgs["lazer"], D("30"))
        totals = svc.category_totals(movements, dt.date(2026, 12, 1), dt.date(2026, 12, 31))
        self.assertEqual(totals, {"mercado": D("999")})


class OccurrenceTests(unittest.TestCase):
    def test_only_future_dates_in_the_month(self):
        dates = svc.occurrences_between(dt.date(2026, 1, 20), "monthly", None, dt.date(2026, 12, 9), dt.date(2026, 12, 31))
        self.assertEqual(dates, [dt.date(2026, 12, 20)])

    def test_weekly_and_end_date(self):
        dates = svc.occurrences_between(
            dt.date(2026, 12, 1), "weekly", dt.date(2026, 12, 20), dt.date(2026, 12, 9), dt.date(2026, 12, 31)
        )
        self.assertEqual(dates, [dt.date(2026, 12, 15)])
        self.assertEqual(svc.occurrences_between(dt.date(2026, 12, 1), "daily", None, dt.date(2026, 12, 1), dt.date(2026, 12, 31)), [])


if __name__ == "__main__":
    unittest.main()
