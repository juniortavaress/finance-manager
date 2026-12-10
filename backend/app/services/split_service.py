from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP

from app.extensions import db
from app.models import Category, Group, GroupMember, SharedExpense, Settlement

CENT = Decimal("0.01")

SHARED_EXPENSE_CATEGORY_NAME = "Despesas compartilhadas"


def _to_cents(value: Decimal) -> int:
    return int((value * 100).to_integral_value(rounding=ROUND_HALF_UP))


def split_equal(total: Decimal, participant_ids: list) -> dict:
    """Divide total em partes exatas em centavos, distribuindo o resto de forma
    determinística (ordenada por id) para que a soma sempre bata com o total."""
    n = len(participant_ids)
    if n == 0:
        raise ValueError("Selecione ao menos um participante")

    total_cents = _to_cents(total)
    base_cents, remainder = divmod(total_cents, n)
    ordered = sorted(participant_ids, key=str)
    return {uid: Decimal(base_cents + (1 if i < remainder else 0)) / 100 for i, uid in enumerate(ordered)}


def validate_value_split(total: Decimal, shares: dict) -> None:
    """Modo 'por valores': soma dos valores informados precisa bater exatamente com o total."""
    total_cents = _to_cents(total)
    sum_cents = sum(_to_cents(v) for v in shares.values())
    if sum_cents != total_cents:
        raise ValueError(
            f"A soma dos valores (R$ {sum_cents / 100:.2f}) nao bate com o total (R$ {total_cents / 100:.2f})"
        )


def split_by_percentage(total: Decimal, percentages: dict) -> dict:
    """Modo 'por percentual': percentuais devem somar exatamente 100%. Usa o metodo do
    maior resto para distribuir os centavos de arredondamento de forma justa."""
    pct_sum = sum(percentages.values())
    if pct_sum != Decimal("100"):
        raise ValueError(f"As porcentagens somam {pct_sum}%, mas devem somar exatamente 100%")

    total_cents = _to_cents(total)
    ordered = sorted(percentages.items(), key=lambda kv: (-kv[1], str(kv[0])))

    raw = [(uid, total_cents * pct / Decimal("100")) for uid, pct in ordered]
    floors = [(uid, int(r), r - int(r)) for uid, r in raw]
    assigned = sum(f for _, f, _ in floors)
    remainder = total_cents - assigned

    floors.sort(key=lambda x: (-x[2], str(x[0])))
    shares = {}
    for i, (uid, base, _frac) in enumerate(floors):
        shares[uid] = Decimal(base + (1 if i < remainder else 0)) / 100
    return shares


def rescale_shares(shares: dict, new_total: Decimal) -> dict:
    """Reparte `new_total` mantendo a proporcao de cada parte (metodo do maior resto, soma exata em centavos)."""
    old_cents = {uid: _to_cents(v) for uid, v in shares.items()}
    old_total = sum(old_cents.values())
    new_cents = _to_cents(new_total)
    if old_total <= 0:
        raise ValueError("Despesa sem partes para redistribuir")
    raw = {uid: Decimal(c) * new_cents / old_total for uid, c in old_cents.items()}
    floors = {uid: int(r) for uid, r in raw.items()}
    remainder = new_cents - sum(floors.values())
    for uid in sorted(raw, key=lambda u: (-(raw[u] - floors[u]), str(u)))[:remainder]:
        floors[uid] += 1
    return {uid: Decimal(c) / 100 for uid, c in floors.items()}


def load_group_activity(group_ids):
    """Despesas e acertos confirmados dos grupos, em lote: {group_id: [...]}."""
    expenses, settlements = defaultdict(list), defaultdict(list)
    if group_ids:
        for e in SharedExpense.query.filter(SharedExpense.group_id.in_(group_ids)).all():
            expenses[e.group_id].append(e)
        for s in Settlement.query.filter(Settlement.group_id.in_(group_ids), Settlement.status == "confirmed").all():
            settlements[s.group_id].append(s)
    return expenses, settlements


def net_balances_from(expenses, settlements) -> dict:
    net = defaultdict(lambda: Decimal("0"))
    for exp in expenses:
        for payer_id, paid in exp.payer_amounts():
            net[payer_id] += paid
        for p in exp.participants:
            net[p.user_id] -= p.share_amount
    for s in settlements:
        net[s.payer_id] += s.amount
        net[s.receiver_id] -= s.amount
    return dict(net)


def _original_debts_from(expenses, settlements) -> list:
    pair_amounts = defaultdict(lambda: Decimal("0"))

    for exp in expenses:
        payers = exp.payer_amounts()
        if len(payers) == 1:
            for p in exp.participants:
                if p.user_id == payers[0][0]:
                    continue
                pair_amounts[(p.user_id, payers[0][0])] += p.share_amount
            continue
        # Varios pagadores: quem ficou no negativo (consumiu mais do que pagou)
        # deve aos que ficaram no positivo, na proporcao do que cada um adiantou a mais.
        expense_net = defaultdict(lambda: Decimal("0"))
        for payer_id, paid in payers:
            expense_net[payer_id] += paid
        for p in exp.participants:
            expense_net[p.user_id] -= p.share_amount
        creditors = {u: v for u, v in expense_net.items() if v > 0}
        credit_total = sum(creditors.values())
        for debtor, v in expense_net.items():
            if v >= 0 or not credit_total:
                continue
            for creditor, c in creditors.items():
                pair_amounts[(debtor, creditor)] += (-v * c / credit_total).quantize(CENT, rounding=ROUND_HALF_UP)

    for s in settlements:
        pair_amounts[(s.payer_id, s.receiver_id)] -= s.amount

    # Quando o mesmo par de pessoas deve nos dois sentidos (ex.: A deve 70 pra
    # B de uma despesa, B deve 46 pra A de outra), consolida num unico sentido
    # liquido -- nao ha terceira pessoa nesse par especifico pra quem a divida
    # dupla faria diferenca, entao mostrar os dois sentidos so duplica ruido.
    net_pairs = defaultdict(lambda: Decimal("0"))
    for (debtor_id, creditor_id), amount in pair_amounts.items():
        key = tuple(sorted((str(debtor_id), str(creditor_id))))
        sign = 1 if str(debtor_id) == key[0] else -1
        net_pairs[key] += sign * amount

    debts = []
    for (id_a, id_b), amount in net_pairs.items():
        if amount >= CENT:
            debts.append({"from_user_id": id_a, "to_user_id": id_b, "amount": float(amount)})
        elif amount <= -CENT:
            debts.append({"from_user_id": id_b, "to_user_id": id_a, "amount": float(-amount)})

    return debts


def _simplify_from(net) -> list:
    """Guloso: casa repetidamente o maior credor com o maior devedor. Heuristica padrao
    (mesma usada pelo Splitwise real); minimizar o numero exato de transacoes e
    NP-dificil em geral, nao vale a complexidade aqui."""
    creditors = sorted([(u, a) for u, a in net.items() if a >= CENT], key=lambda x: -x[1])
    debtors = sorted([(u, -a) for u, a in net.items() if a <= -CENT], key=lambda x: -x[1])

    transfers = []
    ci = di = 0
    while ci < len(creditors) and di < len(debtors):
        cred_id, cred_amt = creditors[ci]
        debt_id, debt_amt = debtors[di]
        amount = min(cred_amt, debt_amt)
        transfers.append({"from_user_id": str(debt_id), "to_user_id": str(cred_id), "amount": float(amount)})

        cred_amt -= amount
        debt_amt -= amount
        creditors[ci] = (cred_id, cred_amt)
        debtors[di] = (debt_id, debt_amt)

        if cred_amt < CENT:
            ci += 1
        if debt_amt < CENT:
            di += 1

    return transfers


def _debt_pairs_from(group, expenses, settlements) -> list:
    if group is not None and group.simplify_debts:
        return _simplify_from(net_balances_from(expenses, settlements))
    return _original_debts_from(expenses, settlements)


def _pair_balance_from(debts, user_a_id, user_b_id) -> Decimal:
    total = Decimal("0")
    for d in debts:
        if d["from_user_id"] == str(user_b_id) and d["to_user_id"] == str(user_a_id):
            total += Decimal(str(d["amount"]))
        elif d["from_user_id"] == str(user_a_id) and d["to_user_id"] == str(user_b_id):
            total -= Decimal(str(d["amount"]))
    return total


def compute_group_net_balances(group_id) -> dict:
    """Positivo = a receber. Negativo = deve. Soma sempre exatamente 0."""
    expenses, settlements = load_group_activity([group_id])
    return net_balances_from(expenses[group_id], settlements[group_id])


def compute_group_original_debts(group_id) -> list:
    """Dividas originais (nao simplificadas): para cada despesa, cada participante
    que nao pagou deve sua fatia diretamente para quem pagou aquela despesa
    especifica. Valores do mesmo par (devedor, credor) somam entre despesas
    diferentes, mas nunca cancelam contra o saldo de outro par -- ao contrario do
    saldo liquido, aqui alguem pode dever de um lado e ter a receber de outro ao
    mesmo tempo (ex: deve pro Junior E tem a receber da Maria, os dois aparecem).
    Acertos (settlements) abatem diretamente o par (payer, receiver) que pagaram."""
    expenses, settlements = load_group_activity([group_id])
    return _original_debts_from(expenses[group_id], settlements[group_id])


def simplify_group_debts(group_id) -> list:
    return _simplify_from(compute_group_net_balances(group_id))


def compute_group_debt_pairs(group_id) -> list:
    """Lista de pares (quem deve pra quem) do grupo, respeitando a preferencia
    salva no proprio grupo: dividas originais por padrao, ou simplificadas se
    `Group.simplify_debts` estiver ativado -- ponto unico usado tanto pela tela
    do grupo quanto pelo calculo de saldo por amigo, para os dois nunca divergirem."""
    expenses, settlements = load_group_activity([group_id])
    return _debt_pairs_from(db.session.get(Group, group_id), expenses[group_id], settlements[group_id])


def compute_group_pair_balance(group_id, user_a_id, user_b_id) -> Decimal:
    """Quanto user_a tem a receber de user_b dentro de um grupo especifico (negativo
    = user_a deve), a partir dos pares de divida do grupo -- nunca do saldo liquido
    do grupo inteiro, que e o mesmo numero pra qualquer amigo em comum."""
    return _pair_balance_from(compute_group_debt_pairs(group_id), user_a_id, user_b_id)


def compute_friend_pair_balance(user_a_id, user_b_id) -> Decimal:
    """Retorna quanto user_a tem a receber de user_b (negativo = user_a deve)."""
    low, high = sorted([user_a_id, user_b_id], key=str)
    expenses = SharedExpense.query.filter_by(group_id=None, friend_user_low_id=low, friend_user_high_id=high).all()
    settlements = Settlement.query.filter_by(
        group_id=None, friend_user_low_id=low, friend_user_high_id=high, status="confirmed"
    ).all()
    return net_balances_from(expenses, settlements).get(user_a_id, Decimal("0"))


def shared_groups_by_friend(user_id) -> dict:
    """{amigo_id: [Group]} dos grupos que o usuario divide com cada pessoa, numa query."""
    mine = db.session.query(GroupMember.group_id).filter(GroupMember.user_id == user_id)
    rows = (
        db.session.query(GroupMember.user_id, Group)
        .join(Group, Group.id == GroupMember.group_id)
        .filter(GroupMember.group_id.in_(mine), GroupMember.user_id != user_id)
        .all()
    )
    out = defaultdict(list)
    for other_id, group in rows:
        out[other_id].append(group)
    return out


def compute_friend_balances(user_id, friend_ids) -> dict:
    """Saldo do usuario com cada amigo, em lote: {amigo_id: saldo}. O saldo soma as
    despesas avulsas + o saldo par-a-par (dividas originais ou simplificadas, conforme
    o grupo; nunca o saldo liquido do grupo inteiro) de cada grupo em comum, com o
    detalhamento por origem para a UI mostrar 'R$50 no total, sendo R$30 avulso e
    R$20 no grupo Viagem'. Cada grupo e calculado uma vez, por mais amigos que tenha."""
    friend_ids = set(friend_ids)
    if not friend_ids:
        return {}

    # Avulsas: tudo que o usuario divide fora de grupo, separado por amigo.
    pair_filter = db.or_(SharedExpense.friend_user_low_id == user_id, SharedExpense.friend_user_high_id == user_id)
    standalone_exp = defaultdict(list)
    for e in SharedExpense.query.filter(SharedExpense.group_id.is_(None), pair_filter).all():
        other = e.friend_user_high_id if e.friend_user_low_id == user_id else e.friend_user_low_id
        if other in friend_ids:
            standalone_exp[other].append(e)
    standalone_set = defaultdict(list)
    settle_filter = db.or_(Settlement.friend_user_low_id == user_id, Settlement.friend_user_high_id == user_id)
    for s in Settlement.query.filter(Settlement.group_id.is_(None), Settlement.status == "confirmed", settle_filter).all():
        other = s.friend_user_high_id if s.friend_user_low_id == user_id else s.friend_user_low_id
        if other in friend_ids:
            standalone_set[other].append(s)

    groups_by_friend = {fid: groups for fid, groups in shared_groups_by_friend(user_id).items() if fid in friend_ids}
    group_ids = {grp.id for groups in groups_by_friend.values() for grp in groups}
    expenses, settlements = load_group_activity(list(group_ids))
    debts_by_group = {}

    result = {}
    for fid in friend_ids:
        breakdown = []
        by_currency = defaultdict(lambda: Decimal("0"))

        standalone = net_balances_from(standalone_exp[fid], standalone_set[fid]).get(user_id, Decimal("0"))
        if standalone != 0:
            breakdown.append({"group_id": None, "group_name": None, "amount": float(standalone), "currency": "BRL"})
            by_currency["BRL"] += standalone

        for group in groups_by_friend.get(fid, []):
            if group.id not in debts_by_group:
                debts_by_group[group.id] = _debt_pairs_from(group, expenses[group.id], settlements[group.id])
            amount = _pair_balance_from(debts_by_group[group.id], user_id, fid)
            if amount != 0:
                breakdown.append(
                    {"group_id": str(group.id), "group_name": group.name, "amount": float(amount), "currency": group.currency}
                )
            by_currency[group.currency] += amount

        # `total` e' sempre em reais: grupos em outra moeda nao se somam a ele e
        # aparecem em `balances` (um saldo por moeda).
        result[fid] = {
            "total": float(by_currency.get("BRL", Decimal("0"))),
            "breakdown": breakdown,
            "balances": {c: float(v) for c, v in by_currency.items() if v != 0},
        }
    return result


def compute_friend_total_balance(user_a_id, user_b_id) -> dict:
    """Saldo total entre dois amigos (ver `compute_friend_balances`)."""
    return compute_friend_balances(user_a_id, [user_b_id])[user_b_id]


def get_or_create_shared_expense_category(user_id):
    category = Category.query.filter_by(user_id=user_id, name=SHARED_EXPENSE_CATEGORY_NAME, archived=True).first()
    if category is None:
        category = Category(
            user_id=user_id,
            name=SHARED_EXPENSE_CATEGORY_NAME,
            icon="\U0001F465",
            color_hex="#8B9A97",
            kind="expense",
            archived=True,
        )
        db.session.add(category)
        db.session.flush()
    return category


