"""Relatorio de apoio ao Imposto de Renda (IRPF): monta, a partir do que o usuario
lancou no app, as fichas que ele precisa preencher (Bens e Direitos, Rendimentos
Isentos, Tributacao Exclusiva, Renda Variavel e possiveis deducoes).

E' um apoio de conferencia, NAO a declaracao: os codigos e limites seguem a
regra publicada para o ano-base, e cada codigo traz um nivel de confianca
("confirmado" ou "conferir") para o usuario validar no programa da Receita."""

import datetime as dt
import re
from collections import defaultdict
from decimal import Decimal

from sqlalchemy.orm import selectinload

from app.extensions import db
from app.models import Account, Asset, Category, InvestmentAccount, Transaction

ZERO = Decimal("0")

# Limites por ano-base (ano em que o dinheiro foi recebido). Valores publicados pela
# Receita; o usuario deve conferir o ano que escolher.
TAXABLE_INCOME_LIMIT = {2023: Decimal("30639.90"), 2024: Decimal("33888.00"), 2025: Decimal("35584.00")}
EQUITY_LIMIT = Decimal("800000")  # bens e direitos em 31/12
STOCK_SALES_YEAR_LIMIT = Decimal("40000")  # vendas em bolsa no ano
STOCK_MONTHLY_EXEMPT = Decimal("20000")  # vendas de acoes no mes (isencao do lucro)
CRYPTO_MONTHLY_EXEMPT = Decimal("35000")  # vendas de cripto no mes (isencao do ganho)
CRYPTO_REPORT_MIN = Decimal("5000")  # cripto: declarar se custo >= R$ 5 mil por ativo
EDUCATION_LIMIT = {2025: Decimal("3561.50"), 2024: Decimal("3561.50"), 2023: Decimal("3561.50")}
DIVIDEND_WITHHOLD_MONTHLY = Decimal("50000")  # Lei 15.270/2025, a partir de 2026
STABLECOINS = {"USDT", "USDC", "DAI", "BUSD", "TUSD"}

RATES = {"acoes": Decimal("0.15"), "etf": Decimal("0.15"), "fii": Decimal("0.20"), "cripto": Decimal("0.15")}

SOURCES = [
    {
        "label": "Receita Federal: Meu Imposto de Renda",
        "url": "https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda",
    },
    {"label": "Lei 15.270/2025: isenção até R$ 5 mil/mês e retenção sobre dividendos", "url": None},
    {"label": "Lei 15.329/2026: deduções por dependente e educação", "url": None},
]


def classify_asset(asset, currency):
    """(grupo, codigo, rotulo, confianca) de Bens e Direitos para um ativo."""
    code = (asset.code or "").upper()
    name = asset.name or ""
    if asset.type == "acoes":
        return "03", "01", "Ações (inclusive as listadas em bolsa)", "confirmado"
    if asset.type == "fii":
        return "07", "03", "Fundo de Investimento Imobiliário (FII)", "confirmado"
    if asset.type == "etf":
        return "07", "09", "ETF (fundo negociado em bolsa)", "conferir"
    if asset.type == "fundos":
        return "07", "—", "Fundo de investimento (o código depende do tipo do fundo)", "conferir"
    if asset.type == "cripto":
        if code == "BTC":
            return "08", "01", "Criptoativo: Bitcoin", "conferir"
        if code in STABLECOINS:
            return "08", "03", "Criptoativo: stablecoin", "conferir"
        return "08", "02", "Criptoativo: outras moedas digitais (altcoins)", "conferir"
    if asset.type == "renda_fixa":
        if re.search(r"\b(LCI|LCA|CRI|CRA)\b", name.upper()):
            return "04", "03", "Título de renda fixa isento (LCI, LCA, CRI, CRA)", "conferir"
        return "04", "02", "Títulos públicos e privados sujeitos à tributação (CDB, Tesouro, debêntures)", "conferir"
    return "99", "99", "Outros bens e direitos", "conferir"


def _end_of(year):
    return dt.date(year, 12, 31)


def _walk(txs, year):
    """Percorre as operacoes (custo medio) e devolve posicao em 31/12 do ano anterior e
    do ano, e as vendas do ano com lucro apurado."""
    prev_end, end = _end_of(year - 1), _end_of(year)
    qty = ZERO
    cost = ZERO
    avg = ZERO
    snap_prev = (ZERO, ZERO)
    sales = []
    bought_in_year = ZERO
    for tx in txs:
        if tx.date > end:
            break
        if tx.type == "buy":
            cost += tx.quantity * tx.unit_price + tx.fee_amount
            qty += tx.quantity
            avg = cost / qty if qty > 0 else ZERO
            if tx.date.year == year:
                bought_in_year += tx.quantity * tx.unit_price + tx.fee_amount
        else:
            proceeds = tx.quantity * tx.unit_price - tx.fee_amount
            sold_cost = tx.quantity * avg
            cost -= sold_cost
            qty -= tx.quantity
            if tx.date.year == year:
                sales.append(
                    {"date": tx.date, "proceeds": proceeds, "cost": sold_cost, "profit": proceeds - sold_cost}
                )
        if tx.date <= prev_end:
            snap_prev = (qty, cost)
    snap_curr = (qty, cost)
    return snap_prev, snap_curr, sales, bought_in_year


def _compensate(months, rate_by_class):
    """Aplica, mes a mes, a isencao e a compensacao de prejuizos (dentro do ano)."""
    carry = defaultdict(lambda: ZERO)
    out = []
    for m in months:
        row = {"month": m["month"], "classes": []}
        for cls, data in m["classes"].items():
            sold, profit = data["sold"], data["profit"]
            exempt = False
            taxable = ZERO
            note = ""
            if cls == "acoes" and sold <= STOCK_MONTHLY_EXEMPT:
                exempt = profit > 0
                note = "Vendas até R$ 20 mil no mês: lucro isento"
                if profit < 0:
                    carry[cls] += -profit
            elif cls == "cripto" and sold <= CRYPTO_MONTHLY_EXEMPT:
                exempt = profit > 0
                note = "Vendas até R$ 35 mil no mês: ganho isento"
                if profit < 0:
                    carry[cls] += -profit
            else:
                if profit > 0:
                    use = min(carry[cls], profit)
                    carry[cls] -= use
                    taxable = profit - use
                    if use > 0:
                        note = "Prejuízo anterior compensado"
                else:
                    carry[cls] += -profit
            tax = (taxable * rate_by_class[cls]).quantize(Decimal("0.01"))
            row["classes"].append(
                {
                    "class": cls,
                    "sold": float(sold),
                    "profit": float(profit),
                    "exempt": exempt,
                    "taxable": float(taxable),
                    "rate_pct": float(rate_by_class[cls] * 100),
                    "tax": float(tax),
                    "loss_carry": float(carry[cls]),
                    "note": note,
                }
            )
        out.append(row)
    return out


def _balance_as_of(account, as_of):
    if account.opening_balance_date > as_of:
        return ZERO
    rows = (
        db.session.query(Transaction.type, db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .filter(
            Transaction.account_id == account.id,
            Transaction.payment_method != "credit",
            Transaction.status == "confirmed",
            Transaction.date <= as_of,
            Transaction.date >= account.opening_balance_date,
        )
        .group_by(Transaction.type)
        .all()
    )
    totals = {t: v for t, v in rows}
    return account.opening_balance + totals.get("income", ZERO) - totals.get("expense", ZERO)


def _category_totals(user_id, year, kind):
    rows = (
        db.session.query(Category.name, db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .join(Category, Category.id == Transaction.category_id)
        .filter(
            Transaction.user_id == user_id,
            Transaction.type == kind,
            Transaction.status == "confirmed",
            Transaction.is_transfer.is_(False),
            Transaction.is_invoice_payment.is_(False),
            Transaction.date >= dt.date(year, 1, 1),
            Transaction.date <= _end_of(year),
        )
        .group_by(Category.name)
        .all()
    )
    return {name: v for name, v in rows}


HEALTH_RE = re.compile(r"sa[úu]de|m[ée]dic|dent|farm[áa]c|hospital|consulta|exame|terap|psic", re.I)
EDU_RE = re.compile(r"educa|escola|faculdade|curso|mensalidade|universi", re.I)


def _deductions(user_id, year):
    spend = _category_totals(user_id, year, "expense")
    health = {n: v for n, v in spend.items() if HEALTH_RE.search(n)}
    edu = {n: v for n, v in spend.items() if EDU_RE.search(n)}
    limit = EDUCATION_LIMIT.get(year)
    edu_total = sum(edu.values(), ZERO)
    return {
        "health": {
            "total": float(sum(health.values(), ZERO)),
            "items": [{"name": n, "total": float(v)} for n, v in sorted(health.items(), key=lambda kv: -kv[1])],
        },
        "education": {
            "total": float(edu_total),
            "limit": float(limit) if limit else None,
            "deductible": float(min(edu_total, limit)) if limit else float(edu_total),
            "items": [{"name": n, "total": float(v)} for n, v in sorted(edu.items(), key=lambda kv: -kv[1])],
        },
    }


def build_tax_report(user, year, resolve_events, effective_transactions, projected_value):
    """`resolve_events`, `effective_transactions` e `projected_value` vem de
    routes/investments (injetados para nao criar import circular)."""
    inv_accounts = (
        InvestmentAccount.query.join(Account, Account.id == InvestmentAccount.account_id)
        .filter(Account.user_id == user.id)
        .all()
    )
    ia_ids = [ia.id for ia in inv_accounts]
    accounts = {a.id: a for a in Account.query.filter(Account.user_id == user.id).all()}
    ia_by_id = {ia.id: ia for ia in inv_accounts}
    assets = (
        Asset.query.filter(Asset.investment_account_id.in_(ia_ids))
        .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
        .all()
        if ia_ids
        else []
    )
    splits, merges, cutoffs = resolve_events(assets)
    end = _end_of(year)

    bens = []
    month_classes = {m: defaultdict(lambda: {"sold": ZERO, "profit": ZERO}) for m in range(1, 13)}
    dividends = []
    div_month = defaultdict(lambda: ZERO)  # (asset_id, mes) -> total
    total_sales_bolsa = ZERO
    crypto_alerts = []

    for asset in assets:
        ia = ia_by_id[asset.investment_account_id]
        account = accounts.get(ia.account_id)
        currency = account.currency if account else "BRL"
        txs = effective_transactions(asset, splits, merges, cutoffs)
        (q_prev, c_prev), (q_end, c_end), sales, bought = _walk(txs, year)
        grupo, codigo, rotulo, conf = classify_asset(asset, currency)

        year_divs = [d for d in asset.dividends if d.date.year == year]
        if q_prev <= 0 and q_end <= 0 and not sales and not year_divs and not bought:
            continue

        for s in sales:
            cls = asset.type if asset.type in ("acoes", "fii", "etf", "cripto") else None
            if cls is None:
                continue
            bucket = month_classes[s["date"].month][cls]
            bucket["sold"] += s["proceeds"]
            bucket["profit"] += s["profit"]
            if cls != "cripto":
                total_sales_bolsa += s["proceeds"]

        projected = None
        if asset.type == "renda_fixa" and q_end > 0:
            if asset.fixed_income_type == "pre_fixado":
                projected = projected_value("pre", asset, end)
            elif asset.fixed_income_type == "pos_fixado":
                projected = projected_value("pos", asset, end)

        label = asset.code or asset.name
        discr = f"{_fmt_qty(q_end)} {'cotas' if asset.type in ('fii', 'etf', 'fundos') else 'un.'} de {label}"
        if asset.code and asset.name and asset.name != asset.code:
            discr += f" ({asset.name})"
        symbol = "R$" if currency == "BRL" else currency
        discr += f", custo médio {symbol} {_br(c_end / q_end) if q_end > 0 else '0,00'}"
        if ia.broker_name:
            discr += f", custodiadas em {ia.broker_name}"

        item = {
            "asset_id": str(asset.id),
            "name": asset.name,
            "code": asset.code,
            "type": asset.type,
            "broker": ia.broker_name,
            "currency": currency,
            "grupo": grupo,
            "codigo": codigo,
            "label": rotulo,
            "confidence": conf,
            "qty_prev": float(q_prev),
            "cost_prev": float(c_prev.quantize(Decimal("0.01"))),
            "qty_end": float(q_end),
            "cost_end": float(c_end.quantize(Decimal("0.01"))) if q_end > 0 else 0.0,
            "projected_end": float(projected) if projected is not None else None,
            "discrimination": discr,
            "foreign": currency != "BRL",
        }
        bens.append(item)
        if asset.type == "cripto" and q_end > 0 and CRYPTO_REPORT_MIN > c_end >= 0 and currency == "BRL":
            crypto_alerts.append(f"{label}: custo de R$ {_br(c_end)} está abaixo de R$ 5 mil; a declaração do ativo é opcional.")

        for d in year_divs:
            dividends.append((asset, ia, d))
            div_month[(asset.id, d.date.month)] += d.amount

    # Proventos agrupados por ficha
    ficha = {}
    for asset, ia, d in dividends:
        kind = d.kind
        if kind == "dividendo":
            key = ("isento", "09", "Lucros e dividendos recebidos", "confirmado")
        elif kind == "rendimento" and asset.type == "fii":
            key = ("isento", "26", "Rendimentos de FII (cotas negociadas em bolsa)", "conferir")
        elif kind == "jcp":
            key = ("exclusiva", "10", "Juros sobre capital próprio (valor líquido)", "confirmado")
        elif kind == "cupom":
            key = ("exclusiva", "06", "Rendimentos de aplicações financeiras (cupom)", "conferir")
        elif kind == "bonificacao":
            key = ("isento", "18", "Bonificação em ações", "conferir")
        else:
            key = ("outro", "99", "Outros proventos (confira a natureza no informe)", "conferir")
        row = ficha.setdefault(
            (key, asset.id),
            {"sheet": key[0], "codigo": key[1], "label": key[2], "confidence": key[3],
             "asset": asset.code or asset.name, "name": asset.name, "total": ZERO},
        )
        row["total"] += d.amount
    income_items = sorted(
        ({**v, "total": float(v["total"])} for v in ficha.values()), key=lambda r: (r["sheet"], r["codigo"], r["asset"])
    )

    months = [{"month": m, "classes": {c: v for c, v in month_classes[m].items()}} for m in range(1, 13)]
    months = [m for m in months if m["classes"]]
    variable = _compensate(months, RATES)
    variable_tax_total = sum(Decimal(str(c["tax"])) for m in variable for c in m["classes"])

    # Contas correntes em 31/12
    bank_rows = []
    for acc in accounts.values():
        if acc.type != "checking":
            continue
        bal = _balance_as_of(acc, end)
        bank_rows.append({"name": acc.name, "currency": acc.currency, "balance": float(bal), "bank_id": str(acc.bank_id)})

    equity = sum((Decimal(str(b["cost_end"])) for b in bens if not b["foreign"]), ZERO) + sum(
        (Decimal(str(r["balance"])) for r in bank_rows if r["currency"] == "BRL"), ZERO
    )

    received = _category_totals(user.id, year, "income")
    income_total = sum(received.values(), ZERO)
    limit = TAXABLE_INCOME_LIMIT.get(year)

    obligation = [
        {
            "key": "patrimonio",
            "label": "Bens e direitos em 31/12 acima de R$ 800 mil",
            "hit": equity > EQUITY_LIMIT,
            "detail": f"Soma do que está no app: R$ {_br(equity)}",
        },
        {
            "key": "bolsa",
            "label": "Vendas em bolsa acima de R$ 40 mil no ano, ou ganho sujeito a imposto",
            "hit": total_sales_bolsa > STOCK_SALES_YEAR_LIMIT or variable_tax_total > 0,
            "detail": f"Vendas de ações, FIIs e ETFs no ano: R$ {_br(total_sales_bolsa)}",
        },
        {
            "key": "renda",
            "label": (
                f"Rendimentos tributáveis acima de R$ {_br(limit)}"
                if limit
                else "Rendimentos tributáveis acima do limite do ano"
            ),
            "hit": None,
            "detail": f"Entradas lançadas no app: R$ {_br(income_total)}. O app não sabe quais são tributáveis (salário, aluguel…).",
        },
    ]

    warnings = [
        "Este relatório apoia a conferência: confirme valores e códigos no programa do IRPF e no informe de rendimentos de cada instituição.",
        "Renda fixa: declare o saldo e os rendimentos conforme o informe do banco/corretora, que é o documento oficial.",
        "Day trade, prejuízos de anos anteriores e ativos negociados fora do app não entram nas contas.",
    ]
    if year >= 2026:
        big = [k for k, v in div_month.items() if v > DIVIDEND_WITHHOLD_MONTHLY]
        if big:
            warnings.append(
                "Há mês com mais de R$ 50 mil de proventos de uma mesma fonte: pode ter havido retenção de 10% (Lei 15.270/2025)."
            )
    if any(b["foreign"] for b in bens):
        warnings.append(
            "Há ativos em conta no exterior: eles pedem a ficha própria (e a DCBE do Banco Central se passarem de US$ 1 milhão); os valores aparecem na moeda original."
        )
    warnings.extend(crypto_alerts)

    return {
        "year": year,
        "filing_year": year + 1,
        "obligation": obligation,
        "assets": sorted(bens, key=lambda b: (b["grupo"], b["codigo"], b["name"])),
        "bank_accounts": bank_rows,
        "income_items": income_items,
        "variable": variable,
        "variable_tax_total": float(variable_tax_total),
        "received_by_category": [{"name": n, "total": float(v)} for n, v in sorted(received.items(), key=lambda kv: -kv[1])],
        "received_total": float(income_total),
        "deductions": _deductions(user.id, year),
        "equity_total": float(equity),
        "warnings": warnings,
        "sources": SOURCES,
    }


def _fmt_qty(q):
    q = Decimal(q)
    return f"{q:f}".rstrip("0").rstrip(".").replace(".", ",") if q % 1 else f"{int(q)}"


def _br(value):
    return f"{Decimal(value):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
