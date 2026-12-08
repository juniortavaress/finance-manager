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
EXEMPT_INCOME_LIMIT = Decimal("200000")  # isentos + exclusivos no ano
DARF_MIN = Decimal("10")  # DARF abaixo de R$ 10 soma no mes seguinte
IRPFM_FLOOR = Decimal("600000")  # Lei 15.270/2025: imposto minimo a partir do ano-base 2026
FOREIGN_RATE = Decimal("0.15")  # Lei 14.754/2023: aplicacoes no exterior, apurado na declaracao
EQUITY_LIMIT = Decimal("800000")  # bens e direitos em 31/12
STOCK_SALES_YEAR_LIMIT = Decimal("40000")  # vendas em bolsa no ano
STOCK_MONTHLY_EXEMPT = Decimal("20000")  # vendas de acoes no mes (isencao do lucro)
CRYPTO_MONTHLY_EXEMPT = Decimal("35000")  # vendas de cripto no mes (isencao do ganho)
CRYPTO_REPORT_MIN = Decimal("5000")  # cripto: declarar se custo >= R$ 5 mil por ativo
EDUCATION_LIMIT = {2025: Decimal("3561.50"), 2024: Decimal("3561.50"), 2023: Decimal("3561.50")}
DIVIDEND_WITHHOLD_MONTHLY = Decimal("50000")  # Lei 15.270/2025, a partir de 2026
STABLECOINS = {"USDT", "USDC", "DAI", "BUSD", "TUSD"}

RATES = {"acoes": Decimal("0.15"), "etf": Decimal("0.15"), "fii": Decimal("0.20"), "cripto": Decimal("0.15")}
# Prejuizo so' compensa dentro do mesmo "caixa": acoes e ETFs (operacoes comuns) juntos, FII a parte.
# Cripto e' ganho de capital: prejuizo nao compensa.
LOSS_POOL = {"acoes": "comum", "etf": "comum", "fii": "fii"}

SOURCES = [
    {
        "label": "Receita Federal: Meu Imposto de Renda",
        "url": "https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda",
    },
    {
        "label": "Receita Federal: Perguntas e Respostas IRPF",
        "url": "https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/perguntas-e-respostas/dirpf",
    },
    {
        "label": "Lei 14.754/2023: aplicações no exterior (15% na declaração)",
        "url": "https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2023/Lei/L14754.htm",
    },
    {"label": "Lei 15.270/2025: isenção até R$ 5 mil/mês, retenção sobre dividendos e imposto mínimo", "url": None},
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
    do ano, as vendas ate o fim do ano com lucro apurado, o que foi comprado no ano e se
    houve venda de quantidade maior que a posicao (historico incompleto)."""
    prev_end, end = _end_of(year - 1), _end_of(year)
    qty = ZERO
    cost = ZERO
    avg = ZERO
    snap_prev = (ZERO, ZERO)
    sales = []
    bought_in_year = ZERO
    oversold = False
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
            if tx.quantity > qty + Decimal("0.00000001"):
                oversold = oversold or tx.date.year == year
            sold_cost = min(tx.quantity, max(qty, ZERO)) * avg
            cost -= sold_cost
            qty -= tx.quantity
            if qty <= 0:
                qty, cost = ZERO, ZERO
            sales.append({"date": tx.date, "proceeds": proceeds, "cost": sold_cost, "profit": proceeds - sold_cost})
        if tx.date <= prev_end:
            snap_prev = (qty, cost)
    snap_curr = (qty, cost)
    return snap_prev, snap_curr, sales, bought_in_year, oversold


def _apurar(months_by_key, year):
    """Apuracao mensal de renda variavel no Brasil, do primeiro mes com venda ate dez/`year`,
    carregando prejuizo entre anos (nao prescreve) e o DARF abaixo de R$ 10 para o mes seguinte.

    months_by_key: {(ano, mes): {classe: {"sold", "profit"}}}. Devolve as linhas do ano
    escolhido, os totais isentos (codigos 20 e 05), o prejuizo a compensar no inicio e no
    fim do ano e o DARF de cada mes."""
    carry = defaultdict(lambda: ZERO)
    carry_start = {}
    pending_darf = ZERO
    rows, darfs = [], []
    exempt_stocks = exempt_crypto = ZERO
    for key in sorted(months_by_key):
        y, m = key
        if y > year:
            break
        if y == year and not carry_start:
            carry_start = {"comum": carry["comum"], "fii": carry["fii"]}
        classes = months_by_key[key]
        stock_sales = classes.get("acoes", {}).get("sold", ZERO)
        stocks_exempt = stock_sales <= STOCK_MONTHLY_EXEMPT
        crypto_sales = classes.get("cripto", {}).get("sold", ZERO)
        pool_result = defaultdict(lambda: ZERO)
        out = []
        for cls in ("acoes", "etf", "fii", "cripto"):
            if cls not in classes:
                continue
            sold, profit = classes[cls]["sold"], classes[cls]["profit"]
            row = {"class": cls, "sold": sold, "profit": profit, "exempt": False, "note": ""}
            if cls == "acoes" and stocks_exempt and profit > 0:
                row["exempt"], row["note"] = True, "Vendas de ações até R$ 20 mil no mês: lucro isento (código 20)"
                if y == year:
                    exempt_stocks += profit
            elif cls == "cripto":
                if crypto_sales <= CRYPTO_MONTHLY_EXEMPT:
                    row["exempt"] = profit > 0
                    row["note"] = "Vendas até R$ 35 mil no mês: ganho isento (código 05)"
                    if y == year and profit > 0:
                        exempt_crypto += profit
                elif profit <= 0:
                    row["note"] = "Prejuízo em cripto não é compensável"
            else:
                pool_result[LOSS_POOL[cls]] += profit
            out.append(row)

        taxes = {}
        for pool, result in pool_result.items():
            rate = RATES["fii"] if pool == "fii" else RATES["acoes"]
            if result > 0:
                use = min(carry[pool], result)
                carry[pool] -= use
                taxable = result - use
            else:
                carry[pool] += -result
                taxable, use = ZERO, ZERO
            taxes[pool] = {"result": result, "used_loss": use, "taxable": taxable, "tax": (taxable * rate).quantize(Decimal("0.01"))}
        crypto_tax = ZERO
        if "cripto" in classes and crypto_sales > CRYPTO_MONTHLY_EXEMPT and classes["cripto"]["profit"] > 0:
            crypto_tax = (classes["cripto"]["profit"] * RATES["cripto"]).quantize(Decimal("0.01"))

        bolsa_tax = sum((t["tax"] for t in taxes.values()), ZERO) + pending_darf
        if bolsa_tax >= DARF_MIN:
            darf_6015, pending_darf = bolsa_tax, ZERO
        else:
            darf_6015, pending_darf = ZERO, bolsa_tax

        if y != year:
            continue
        for r in out:
            pool = LOSS_POOL.get(r["class"])
            r["pool"] = pool
        rows.append(
            {
                "month": m,
                "classes": [
                    {
                        "class": r["class"],
                        "sold": float(r["sold"].quantize(Decimal("0.01"))),
                        "profit": float(r["profit"].quantize(Decimal("0.01"))),
                        "exempt": r["exempt"],
                        "note": r["note"],
                    }
                    for r in out
                ],
                "pools": [
                    {
                        "pool": pool,
                        "result": float(t["result"].quantize(Decimal("0.01"))),
                        "used_loss": float(t["used_loss"].quantize(Decimal("0.01"))),
                        "taxable": float(t["taxable"].quantize(Decimal("0.01"))),
                        "rate_pct": float((RATES["fii"] if pool == "fii" else RATES["acoes"]) * 100),
                        "tax": float(t["tax"]),
                        "loss_after": float(carry[pool].quantize(Decimal("0.01"))),
                    }
                    for pool, t in taxes.items()
                ],
                "crypto_tax": float(crypto_tax),
                "darf_6015": float(darf_6015),
                "darf_carried": float(pending_darf),
            }
        )
        if darf_6015 > 0 or crypto_tax > 0:
            due = _last_business_day(m % 12 + 1 if m < 12 else 1, y if m < 12 else y + 1)
            if darf_6015 > 0:
                darfs.append({"month": m, "code": "6015", "label": "Renda variável (ações, ETFs, FIIs)", "amount": float(darf_6015), "due": due.isoformat()})
            if crypto_tax > 0:
                darfs.append({"month": m, "code": "4600", "label": "Ganho de capital em criptoativos (apurar no GCAP)", "amount": float(crypto_tax), "due": due.isoformat()})
    if not carry_start:
        carry_start = {"comum": carry["comum"], "fii": carry["fii"]}
    return {
        "rows": rows,
        "darfs": darfs,
        "exempt_stocks": exempt_stocks,
        "exempt_crypto": exempt_crypto,
        "loss_start": {k: float(v.quantize(Decimal("0.01"))) for k, v in carry_start.items()},
        "loss_end": {"comum": float(carry["comum"].quantize(Decimal("0.01"))), "fii": float(carry["fii"].quantize(Decimal("0.01")))},
        "darf_pending": float(pending_darf),
    }


def _last_business_day(month, year):
    d = dt.date(year + (month // 12), month % 12 + 1, 1) - dt.timedelta(days=1)
    while d.weekday() >= 5:
        d -= dt.timedelta(days=1)
    return d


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
    months_by_key = defaultdict(lambda: defaultdict(lambda: {"sold": ZERO, "profit": ZERO}))
    dividends = []
    div_month = defaultdict(lambda: ZERO)  # (asset_id, mes) -> total
    total_sales_bolsa = ZERO
    crypto_alerts = []
    foreign = []
    checks = []

    for asset in assets:
        ia = ia_by_id[asset.investment_account_id]
        account = accounts.get(ia.account_id)
        currency = account.currency if account else "BRL"
        is_foreign = currency != "BRL"
        txs = effective_transactions(asset, splits, merges, cutoffs)
        (q_prev, c_prev), (q_end, c_end), all_sales, bought, oversold = _walk(txs, year)
        sales = [x for x in all_sales if x["date"].year == year]
        grupo, codigo, rotulo, conf = classify_asset(asset, currency)
        label = asset.code or asset.name

        # Vendas de todos os anos entram na apuracao (prejuizo carregado), mesmo de ativo ja zerado.
        if not is_foreign:
            for x in all_sales:
                cls = asset.type if asset.type in ("acoes", "fii", "etf", "cripto") else None
                if cls is None:
                    continue
                bucket = months_by_key[(x["date"].year, x["date"].month)][cls]
                bucket["sold"] += x["proceeds"]
                bucket["profit"] += x["profit"]
                if cls != "cripto" and x["date"].year == year:
                    total_sales_bolsa += x["proceeds"]

        year_divs = [d for d in asset.dividends if d.date.year == year]
        if q_prev <= 0 and q_end <= 0 and not sales and not year_divs and not bought:
            continue

        sold_cost_year = sum((x["cost"] for x in sales), ZERO)
        diff = (c_prev + bought - sold_cost_year) - c_end
        if abs(diff) > Decimal("0.05"):
            checks.append(
                {"ok": False, "area": "Bens e Direitos", "text": f"{label}: custo de 31/12 não fecha com compras e vendas do ano (diferença de R$ {_br(diff)})."}
            )
        if oversold:
            checks.append(
                {"ok": False, "area": "Renda variável", "text": f"{label}: há venda maior que a posição no app. Falta lançar compra (ou bonificação/desdobramento) anterior."}
            )

        projected = None
        if asset.type == "renda_fixa" and q_end > 0:
            if asset.fixed_income_type == "pre_fixado":
                projected = projected_value("pre", asset, end)
            elif asset.fixed_income_type == "pos_fixado":
                projected = projected_value("pos", asset, end)

        unit = "cotas" if asset.type in ("fii", "etf", "fundos") else "un."
        symbol = "R$" if currency == "BRL" else currency
        if asset.type == "renda_fixa":
            discr = f"{asset.name}, valor aplicado {symbol} {_br(c_end)}"
        else:
            discr = f"{_fmt_qty(q_end)} {unit} de {label}"
            if asset.code and asset.name and asset.name != asset.code:
                discr += f" ({asset.name})"
            discr += f", custo médio {symbol} {_br(c_end / q_end) if q_end > 0 else '0,00'}"
        if ia.broker_name:
            discr += f", custodiado em {ia.broker_name}"
        if is_foreign:
            discr += f". Custo total {symbol} {_br(c_end)}"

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
            "foreign": is_foreign,
            "bought_year": float(bought.quantize(Decimal("0.01"))),
            "sold_cost_year": float(sold_cost_year.quantize(Decimal("0.01"))),
        }
        bens.append(item)
        if asset.type == "cripto" and q_end > 0 and CRYPTO_REPORT_MIN > c_end >= 0 and currency == "BRL":
            crypto_alerts.append(f"{label}: custo de R$ {_br(c_end)} está abaixo de R$ 5 mil; a declaração do ativo é opcional.")

        if is_foreign:
            gain = sum((x["profit"] for x in sales), ZERO)
            div_total = sum((d.amount for d in year_divs), ZERO)
            if gain or div_total or q_end > 0 or q_prev > 0:
                foreign.append(
                    {
                        "asset": label,
                        "name": asset.name,
                        "currency": currency,
                        "broker": ia.broker_name,
                        "cost_prev": float(c_prev.quantize(Decimal("0.01"))),
                        "cost_end": float(c_end.quantize(Decimal("0.01"))),
                        "gain": float(gain.quantize(Decimal("0.01"))),
                        "dividends": float(div_total),
                        "grupo": grupo,
                        "codigo": codigo,
                    }
                )
            continue

        for d in year_divs:
            dividends.append((asset, ia, d))
            div_month[(asset.id, d.date.month)] += d.amount
            if _qty_on(txs, d.date) <= 0 and d.kind != "bonificacao":
                checks.append(
                    {"ok": False, "area": "Rendimentos", "text": f"{label}: provento em {d.date.strftime('%d/%m/%Y')} sem posição no app nessa data. Confira a data ou a compra."}
                )

    # Proventos agrupados por ficha
    ficha = {}
    for asset, ia, d in dividends:
        kind = d.kind
        if asset.type == "fii" and kind not in ("bonificacao", "jcp"):
            key = ("isento", "26", "Rendimentos de FII (cotas negociadas em bolsa)", "conferir")
        elif kind == "dividendo":
            key = ("isento", "09", "Lucros e dividendos recebidos", "confirmado")
        elif kind == "jcp":
            key = ("exclusiva", "10", "Juros sobre capital próprio (valor líquido)", "confirmado")
        elif kind == "cupom":
            key = ("exclusiva", "06", "Rendimentos de aplicações financeiras (cupom)", "conferir")
        elif kind == "bonificacao":
            key = ("isento", "18", "Bonificação em ações", "conferir")
        elif kind == "rendimento" and asset.type == "etf":
            key = ("exclusiva", "06", "Rendimentos de ETF de renda fixa (IR retido)", "conferir")
        else:
            key = ("outro", "99", "Outros proventos (confira a natureza no informe)", "conferir")
        row = ficha.setdefault(
            (key, asset.id),
            {"sheet": key[0], "codigo": key[1], "label": key[2], "confidence": key[3],
             "asset": asset.code or asset.name, "name": asset.name, "broker": ia.broker_name, "total": ZERO},
        )
        row["total"] += d.amount

    apur = _apurar(months_by_key, year)
    if apur["exempt_stocks"] > 0:
        ficha[(("isento", "20", "Ganhos líquidos em ações vendidas até R$ 20 mil no mês", "confirmado"), "acoes")] = {
            "sheet": "isento", "codigo": "20", "label": "Ganhos líquidos em ações vendidas até R$ 20 mil no mês",
            "confidence": "confirmado", "asset": "Vendas de ações (soma do ano)", "name": None, "broker": None,
            "total": apur["exempt_stocks"].quantize(Decimal("0.01")),
        }
    if apur["exempt_crypto"] > 0:
        ficha[(("isento", "05", "Ganho em bens de pequeno valor (cripto até R$ 35 mil no mês)", "conferir"), "cripto")] = {
            "sheet": "isento", "codigo": "05", "label": "Ganho em bens de pequeno valor (cripto até R$ 35 mil no mês)",
            "confidence": "conferir", "asset": "Vendas de cripto (soma do ano)", "name": None, "broker": None,
            "total": apur["exempt_crypto"].quantize(Decimal("0.01")),
        }
    income_items = sorted(
        ({**v, "total": float(v["total"])} for v in ficha.values()), key=lambda r: (r["sheet"], r["codigo"], r["asset"])
    )
    variable_tax_total = sum((Decimal(str(d["amount"])) for d in apur["darfs"]), ZERO)
    taxable_gains = any(p["taxable"] > 0 for r in apur["rows"] for p in r["pools"])

    # Contas correntes em 31/12
    bank_rows = []
    for acc in accounts.values():
        if acc.type != "checking":
            continue
        bal = _balance_as_of(acc, end)
        bank_rows.append(
            {
                "name": acc.name,
                "currency": acc.currency,
                "balance": float(bal),
                "bank_id": str(acc.bank_id),
                "required": bal > Decimal("140") or (acc.currency != "BRL" and bal > 0),
            }
        )
        if bal < 0:
            checks.append({"ok": False, "area": "Contas", "text": f"{acc.name}: saldo negativo em 31/12 (R$ {_br(bal)}). Confira lançamentos faltando."})

    equity = sum((Decimal(str(b["cost_end"])) for b in bens if not b["foreign"]), ZERO) + sum(
        (Decimal(str(r["balance"])) for r in bank_rows if r["currency"] == "BRL" and r["balance"] > 0), ZERO
    )

    received = _category_totals(user.id, year, "income")
    income_total = sum(received.values(), ZERO)
    limit = TAXABLE_INCOME_LIMIT.get(year)
    exempt_total = sum((Decimal(str(i["total"])) for i in income_items if i["sheet"] in ("isento", "exclusiva")), ZERO)

    obligation = [
        {
            "key": "renda",
            "label": (
                f"Rendimentos tributáveis acima de R$ {_br(limit)}"
                if limit
                else "Rendimentos tributáveis acima do limite do ano (a Receita publica em março)"
            ),
            "hit": None,
            "detail": f"Entradas lançadas no app: R$ {_br(income_total)}. O app não sabe quais são tributáveis (salário, aluguel…).",
        },
        {
            "key": "isentos",
            "label": "Rendimentos isentos, não tributáveis ou tributados na fonte acima de R$ 200 mil",
            "hit": exempt_total > EXEMPT_INCOME_LIMIT,
            "detail": f"Proventos e ganhos isentos no app: R$ {_br(exempt_total)}",
        },
        {
            "key": "patrimonio",
            "label": "Bens e direitos em 31/12 acima de R$ 800 mil",
            "hit": equity > EQUITY_LIMIT,
            "detail": f"Soma do que está no app (no Brasil): R$ {_br(equity)}",
        },
        {
            "key": "bolsa",
            "label": "Vendas em bolsa acima de R$ 40 mil no ano, ou ganho sujeito a imposto",
            "hit": total_sales_bolsa > STOCK_SALES_YEAR_LIMIT or taxable_gains,
            "detail": f"Vendas de ações, FIIs e ETFs no ano: R$ {_br(total_sales_bolsa)}",
        },
        {
            "key": "exterior",
            "label": "Aplicações financeiras ou lucros e dividendos no exterior",
            "hit": bool(foreign),
            "detail": f"{len(foreign)} ativo(s) no exterior no app" if foreign else "Nenhum ativo no exterior no app",
        },
    ]

    # Verificacoes finais (o que a simulacao do preenchimento confere)
    if not any(not c["ok"] and c["area"] == "Bens e Direitos" for c in checks):
        checks.append({"ok": True, "area": "Bens e Direitos", "text": "Custo de 31/12 de cada ativo fecha com o ano anterior + compras − custo das vendas."})
    if not any(not c["ok"] and c["area"] == "Renda variável" for c in checks):
        checks.append({"ok": True, "area": "Renda variável", "text": "Nenhuma venda acima da posição: o custo médio de todas as vendas é conhecido."})
    if not any(not c["ok"] and c["area"] == "Rendimentos" for c in checks):
        checks.append({"ok": True, "area": "Rendimentos", "text": "Todos os proventos caíram em datas com posição no ativo."})
    darf_sum = sum((Decimal(str(d["amount"])) for d in apur["darfs"]), ZERO)
    checks.append(
        {"ok": darf_sum == variable_tax_total, "area": "Renda variável", "text": f"Soma dos DARFs do ano: R$ {_br(darf_sum)}."}
    )
    if apur["darf_pending"] > 0:
        checks.append(
            {"ok": False, "area": "Renda variável", "text": f"R$ {_br(apur['darf_pending'])} de imposto abaixo de R$ 10 ficou para janeiro do ano seguinte."}
        )
    unsure = [b for b in bens if b["confidence"] != "confirmado" and not b["foreign"] and (b["qty_end"] > 0 or b["qty_prev"] > 0)]
    checks.append(
        {
            "ok": not unsure,
            "area": "Códigos",
            "text": (
                f"{len(unsure)} item(ns) com código a conferir no programa (renda fixa, fundos, ETFs, cripto)."
                if unsure
                else "Todos os códigos de Bens e Direitos são de enquadramento direto."
            ),
        }
    )

    warnings = [
        "Este relatório apoia a conferência: confirme valores e códigos no programa do IRPF e no informe de rendimentos de cada instituição.",
        "Renda fixa: declare o saldo e os rendimentos conforme o informe do banco/corretora, que é o documento oficial.",
        "Day trade e ativos negociados fora do app não entram nas contas. Prejuízos de anos anteriores só contam se estiverem no app (compras e vendas daqueles anos).",
    ]
    if year >= 2026:
        big = [k for k, v in div_month.items() if v > DIVIDEND_WITHHOLD_MONTHLY]
        if big:
            warnings.append(
                "Há mês com mais de R$ 50 mil de proventos de uma mesma fonte: houve retenção de 10% (Lei 15.270/2025), que entra como imposto pago."
            )
        if income_total + exempt_total > IRPFM_FLOOR:
            warnings.append(
                "A soma das entradas e proventos passa de R$ 600 mil no ano: pode haver imposto mínimo (IRPFM, Lei 15.270/2025) a apurar na declaração."
            )
    if foreign:
        warnings.append(
            "Ativos no exterior (Lei 14.754/2023): ganhos realizados e proventos do ano pagam 15% na própria declaração, compensando perdas do mesmo ano e o imposto já retido lá fora. Converta cada valor para reais pela cotação do dia do recebimento ou da venda."
        )
    warnings.extend(crypto_alerts)

    filing = _filling_steps(year, bens, bank_rows, income_items, apur, foreign)

    return {
        "year": year,
        "filing_year": year + 1,
        "obligation": obligation,
        "assets": sorted(bens, key=lambda b: (b["grupo"], b["codigo"], b["name"])),
        "bank_accounts": bank_rows,
        "income_items": income_items,
        "variable": apur["rows"],
        "darfs": apur["darfs"],
        "loss_start": apur["loss_start"],
        "loss_end": apur["loss_end"],
        "variable_tax_total": float(variable_tax_total),
        "foreign": foreign,
        "received_by_category": [{"name": n, "total": float(v)} for n, v in sorted(received.items(), key=lambda kv: -kv[1])],
        "received_total": float(income_total),
        "deductions": _deductions(user.id, year),
        "equity_total": float(equity),
        "checks": sorted(checks, key=lambda c: (c["ok"], c["area"])),
        "filing": filing,
        "warnings": warnings,
        "sources": SOURCES,
    }


def _qty_on(txs, date):
    qty = ZERO
    for tx in txs:
        if tx.date > date:
            break
        qty += tx.quantity if tx.type == "buy" else -tx.quantity
    return qty


def _filling_steps(year, bens, banks, income_items, apur, foreign):
    """Roteiro do preenchimento, na ordem das fichas do programa, com o valor de cada campo."""
    steps = []
    for b in bens:
        if b["foreign"] or (b["qty_end"] <= 0 and b["qty_prev"] <= 0):
            continue
        steps.append(
            {
                "sheet": "Bens e Direitos",
                "where": f"Grupo {b['grupo']} · código {b['codigo']}",
                "fields": [
                    ["Localização", "105 – Brasil"],
                    ["Discriminação", b["discrimination"]],
                    [f"Situação em 31/12/{year - 1}", f"R$ {_br(b['cost_prev'])}"],
                    [f"Situação em 31/12/{year}", f"R$ {_br(b['cost_end'])}"],
                ],
                "note": "Informe também o CNPJ do emissor (está no informe da corretora)." if b["type"] in ("acoes", "fii", "etf", "fundos") else None,
            }
        )
    for a in banks:
        if not a["required"]:
            continue
        steps.append(
            {
                "sheet": "Bens e Direitos",
                "where": "Grupo 06 · código 01",
                "fields": [["Discriminação", f"Saldo em conta {a['name']}"], [f"Situação em 31/12/{year}", f"R$ {_br(a['balance'])}"]],
                "note": "Informe banco, agência e conta. O saldo de 31/12 do ano anterior vem da declaração passada.",
            }
        )
    for i in income_items:
        if i["sheet"] == "outro":
            continue
        sheet = "Rendimentos Isentos e Não Tributáveis" if i["sheet"] == "isento" else "Rendimentos Sujeitos à Tributação Exclusiva/Definitiva"
        steps.append(
            {
                "sheet": sheet,
                "where": f"Código {i['codigo']}",
                "fields": [["Fonte pagadora", i["asset"] + (f" ({i['name']})" if i.get("name") and i["name"] != i["asset"] else "")], ["Valor", f"R$ {_br(i['total'])}"]],
                "note": "CNPJ da fonte pagadora no informe da corretora." if i["codigo"] in ("09", "10", "26") else None,
            }
        )
    for r in apur["rows"]:
        for p in r["pools"]:
            steps.append(
                {
                    "sheet": "Renda Variável – Operações Comuns/Day-Trade" if p["pool"] == "comum" else "Renda Variável – Fundos Imobiliários",
                    "where": f"Mês {r['month']:02d}",
                    "fields": [
                        ["Resultado líquido do mês (mercado à vista)", f"R$ {_br(p['result'])}"],
                        ["Imposto pago (DARF)", f"R$ {_br(p['tax'])}"],
                    ],
                    "note": None,
                }
            )
    if apur["loss_end"]["comum"] or apur["loss_end"]["fii"]:
        steps.append(
            {
                "sheet": "Renda Variável",
                "where": "Prejuízo a compensar (dezembro)",
                "fields": [["Operações comuns", f"R$ {_br(apur['loss_end']['comum'])}"], ["Fundos imobiliários", f"R$ {_br(apur['loss_end']['fii'])}"]],
                "note": "O programa leva esse saldo para o ano seguinte; confira se bate.",
            }
        )
    for f in foreign:
        steps.append(
            {
                "sheet": "Bens e Direitos (exterior)",
                "where": f"Grupo {f['grupo']} · código {f['codigo']} · país do ativo",
                "fields": [
                    ["Ativo", f["asset"]],
                    [f"Situação em 31/12/{year - 1}", f"{f['currency']} {_br(f['cost_prev'])} convertido em reais"],
                    [f"Situação em 31/12/{year}", f"{f['currency']} {_br(f['cost_end'])} convertido em reais"],
                    ["Lucro ou prejuízo no ano", f"{f['currency']} {_br(f['gain'])} convertido em reais"],
                    ["Proventos no ano", f"{f['currency']} {_br(f['dividends'])} convertido em reais"],
                ],
                "note": "Use o custo em reais da época da compra; o programa calcula os 15% e abate o imposto retido no exterior.",
            }
        )
    return steps


def _fmt_qty(q):
    q = Decimal(q)
    return f"{q:f}".rstrip("0").rstrip(".").replace(".", ",") if q % 1 else f"{int(q)}"


def _br(value):
    return f"{Decimal(value):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
