"""Testes do motor de divisao do Amigos.

Parte 1 (sem banco): propriedades da divisao em centavos, com muitos casos aleatorios.
Parte 2 (com banco): saldos, dividas e simplificacao em grupos aleatorios. Roda no banco
apontado por DATABASE_URL dentro de uma transacao que NUNCA e' gravada (rollback no fim);
sem DATABASE_URL, essa parte e' pulada.
"""

import datetime as dt
import os
import random
import unittest
import uuid
from decimal import Decimal

from app.core.errors import ApiError
from app.services.friends.split_service import (
    CENT,
    split_by_percentage,
    split_equal,
    validate_value_split,
)

D = Decimal
SEED = 20261202


def cents(value) -> int:
    return int((D(value) * 100).to_integral_value())


class SplitPropertyTests(unittest.TestCase):
    """A soma das partes tem que bater com o total, sempre, ao centavo."""

    def test_equal_always_sums_to_total(self):
        rng = random.Random(SEED)
        for _ in range(3000):
            n = rng.randint(1, 12)
            total = D(rng.randint(1, 5_000_000)) / 100
            ids = [str(uuid.UUID(int=rng.getrandbits(128))) for _ in range(n)]
            shares = split_equal(total, ids)
            self.assertEqual(sum(shares.values()), total, (total, n))
            self.assertEqual(set(shares), set(ids))
            values = [cents(v) for v in shares.values()]
            # ninguem paga mais de 1 centavo alem de outro participante
            self.assertLessEqual(max(values) - min(values), 1, (total, n))
            self.assertTrue(all(v >= 0 for v in values))

    def test_equal_is_deterministic(self):
        ids = ["c", "a", "b"]
        self.assertEqual(split_equal(D("10.00"), ids), split_equal(D("10.00"), list(reversed(ids))))

    def test_equal_without_participants_fails(self):
        with self.assertRaises(ValueError):
            split_equal(D("10"), [])

    def test_equal_cent_smaller_than_people_leaves_zero_shares(self):
        # a rota rejeita isso (algum participante ficaria com 0); aqui so' garantimos a soma
        shares = split_equal(D("0.02"), ["a", "b", "c"])
        self.assertEqual(sum(shares.values()), D("0.02"))
        self.assertIn(D("0"), shares.values())

    def test_percentage_always_sums_to_total(self):
        rng = random.Random(SEED + 1)
        for _ in range(3000):
            n = rng.randint(1, 8)
            # percentuais com 2 casas que somam exatamente 100
            cuts = sorted(rng.randint(0, 10_000) for _ in range(n - 1))
            parts = [b - a for a, b in zip([0] + cuts, cuts + [10_000])]
            pcts = {f"u{i}": D(p) / 100 for i, p in enumerate(parts)}
            total = D(rng.randint(1, 5_000_000)) / 100
            shares = split_by_percentage(total, pcts)
            self.assertEqual(sum(shares.values()), total, (total, pcts))
            for uid, pct in pcts.items():
                exact = total * pct / 100
                # cada parte fica a menos de 1 centavo do valor exato
                self.assertLess(abs(shares[uid] - exact), D("0.0101"), (uid, total, pct))

    def test_percentage_rejects_wrong_sum(self):
        for bad in ({"a": D("50"), "b": D("49.99")}, {"a": D("60"), "b": D("40.01")}, {"a": D("0")}):
            with self.assertRaises(ValueError):
                split_by_percentage(D("10"), bad)

    def test_percentage_with_zero_percent_participant_gets_nothing(self):
        shares = split_by_percentage(D("90.00"), {"a": D("100"), "b": D("0")})
        self.assertEqual(shares["a"], D("90.00"))
        self.assertEqual(shares["b"], D("0"))

    def test_value_split_checks_exact_sum(self):
        rng = random.Random(SEED + 2)
        for _ in range(2000):
            n = rng.randint(1, 8)
            total_c = rng.randint(1, 5_000_000)
            cuts = sorted(rng.randint(0, total_c) for _ in range(n - 1))
            parts = [b - a for a, b in zip([0] + cuts, cuts + [total_c])]
            shares = {f"u{i}": D(p) / 100 for i, p in enumerate(parts)}
            validate_value_split(D(total_c) / 100, shares)
            shares["u0"] += CENT
            with self.assertRaises(ValueError):
                validate_value_split(D(total_c) / 100, shares)


class ResolveSharesTests(unittest.TestCase):
    """Validacao da rota: o que e' aceito/recusado antes de gravar uma despesa."""

    def resolve(self, total, mode, participants):
        from app.routes.friends.shared_expenses import _resolve_shares

        return _resolve_shares(D(str(total)), mode, participants)

    def test_equal_between_three(self):
        shares = self.resolve("100.00", "equal", [{"user_id": u} for u in "abc"])
        self.assertEqual(sum(shares.values()), D("100.00"))

    def test_equal_too_small_for_everyone_is_rejected(self):
        with self.assertRaises(ApiError):
            self.resolve("0.02", "equal", [{"user_id": u} for u in "abc"])

    def test_duplicate_participant_is_rejected(self):
        with self.assertRaises(ApiError):
            self.resolve("10", "equal", [{"user_id": "a"}, {"user_id": "a"}])

    def test_empty_participants_is_rejected(self):
        with self.assertRaises(ApiError):
            self.resolve("10", "equal", [])

    def test_value_mode_zero_share_is_dropped_but_sum_still_checked(self):
        shares = self.resolve("10.00", "value", [{"user_id": "a", "value": "10.00"}, {"user_id": "b", "value": "0"}])
        self.assertEqual(shares, {"a": D("10.00")})
        with self.assertRaises(ApiError):
            self.resolve("10.00", "value", [{"user_id": "a", "value": "9.99"}, {"user_id": "b", "value": "0"}])

    def test_value_mode_with_sub_cent_values_is_rejected_or_exact(self):
        # 3.335 + 3.335 + 3.33 = 10.00 em teoria; o arredondamento nao pode "fechar" uma conta que nao fecha
        parts = [{"user_id": "a", "value": "3.335"}, {"user_id": "b", "value": "3.335"}, {"user_id": "c", "value": "3.33"}]
        try:
            shares = self.resolve("10.00", "value", parts)
        except ApiError:
            return
        self.assertEqual(sum(shares.values()), D("10.00"))

    def test_percentage_mode(self):
        shares = self.resolve(
            "100.00", "percentage", [{"user_id": "a", "percentage": "33.33"}, {"user_id": "b", "percentage": "66.67"}]
        )
        self.assertEqual(sum(shares.values()), D("100.00"))
        with self.assertRaises(ApiError):
            self.resolve("100.00", "percentage", [{"user_id": "a", "percentage": "33.33"}, {"user_id": "b", "percentage": "66.66"}])

    def test_invalid_mode(self):
        with self.assertRaises(ApiError):
            self.resolve("10", "shares", [{"user_id": "a"}])


DATABASE_URL = os.environ.get("DATABASE_URL")


@unittest.skipUnless(DATABASE_URL, "DATABASE_URL nao definido: testes com banco pulados")
class GroupBalanceTests(unittest.TestCase):
    """Cenarios aleatorios de grupo, sempre revertidos no fim."""

    @classmethod
    def setUpClass(cls):
        from app import create_app

        cls.app = create_app()

    def setUp(self):
        from app.core.extensions import db

        self.ctx = self.app.app_context()
        self.ctx.push()
        self.db = db
        self.rng = random.Random(SEED + 3)
        self.run_tag = uuid.uuid4().hex[:8]

    def tearDown(self):
        self.db.session.rollback()
        self.db.session.remove()
        self.ctx.pop()

    # ---- montagem ----
    def make_users(self, n):
        from app.models import User

        users = []
        for i in range(n):
            self.user_seq = getattr(self, "user_seq", 0) + 1
            u = User(name=f"T{i}", email=f"split-test-{self.run_tag}-{self.user_seq}@example.invalid", password_hash="x")
            self.db.session.add(u)
            users.append(u)
        self.db.session.flush()
        return users

    def make_group(self, users, simplify=False):
        from app.models import Group, GroupMember

        group = Group(name="grupo de teste", created_by=users[0].id, simplify_debts=simplify)
        self.db.session.add(group)
        self.db.session.flush()
        for u in users:
            self.db.session.add(GroupMember(group_id=group.id, user_id=u.id))
        self.db.session.flush()
        return group

    def add_expense(self, group, payer, participants, total, mode="equal", shares=None, friend_pair=None):
        from app.models import ExpenseParticipant, SharedExpense

        if shares is None:
            shares = split_equal(total, [p.id for p in participants])
        kwargs = {"group_id": group.id} if group else {
            "friend_user_low_id": friend_pair[0], "friend_user_high_id": friend_pair[1]
        }
        exp = SharedExpense(
            description="despesa de teste",
            total_amount=total,
            date=dt.date(2026, 12, 1),
            paid_by_id=payer.id,
            split_mode=mode,
            created_by=payer.id,
            **kwargs,
        )
        self.db.session.add(exp)
        self.db.session.flush()
        for uid, amount in shares.items():
            if amount > 0:
                self.db.session.add(ExpenseParticipant(shared_expense_id=exp.id, user_id=uid, share_amount=amount))
        self.db.session.flush()
        self.db.session.refresh(exp)
        return exp

    def add_settlement(self, group, payer, receiver, amount, friend_pair=None):
        from app.models import Settlement

        kwargs = {"group_id": group.id} if group else {
            "friend_user_low_id": friend_pair[0], "friend_user_high_id": friend_pair[1]
        }
        s = Settlement(payer_id=payer.id, receiver_id=receiver.id, amount=amount, date=dt.date(2026, 12, 2), **kwargs)
        self.db.session.add(s)
        self.db.session.flush()
        return s

    def random_group(self, simplify=False, n_users=None, n_expenses=None):
        n_users = n_users or self.rng.randint(2, 6)
        users = self.make_users(n_users)
        group = self.make_group(users, simplify=simplify)
        for _ in range(n_expenses or self.rng.randint(1, 12)):
            payer = self.rng.choice(users)
            k = self.rng.randint(1, n_users)
            participants = self.rng.sample(users, k)
            total = D(self.rng.randint(100, 2_000_000)) / 100
            mode = self.rng.choice(["equal", "value", "percentage"])
            if mode == "equal" or k == 1:
                shares = split_equal(total, [p.id for p in participants])
            elif mode == "percentage":
                cuts = sorted(self.rng.randint(0, 10_000) for _ in range(k - 1))
                parts = [b - a for a, b in zip([0] + cuts, cuts + [10_000])]
                shares = split_by_percentage(total, {p.id: D(x) / 100 for p, x in zip(participants, parts)})
            else:
                tc = cents(total)
                cuts = sorted(self.rng.randint(0, tc) for _ in range(k - 1))
                parts = [b - a for a, b in zip([0] + cuts, cuts + [tc])]
                shares = {p.id: D(x) / 100 for p, x in zip(participants, parts)}
            self.add_expense(group, payer, participants, total, mode, shares)
        return users, group

    # ---- invariantes ----
    def test_net_balances_always_sum_to_zero(self):
        from app.services.friends.split_service import compute_group_net_balances

        for _ in range(60):
            users, group = self.random_group()
            net = compute_group_net_balances(group.id)
            self.assertEqual(sum(net.values()), D("0"))

    def test_simplified_transfers_settle_everyone(self):
        from app.services.friends.split_service import compute_group_net_balances, simplify_group_debts

        for _ in range(60):
            users, group = self.random_group()
            net = compute_group_net_balances(group.id)
            transfers = simplify_group_debts(group.id)
            by_id = {str(u.id): u for u in users}
            # no maximo (n-1) transferencias
            self.assertLessEqual(len(transfers), max(len(users) - 1, 0))
            applied = {u.id: D("0") for u in users}
            for t in transfers:
                amount = D(str(t["amount"]))
                self.assertGreater(amount, D("0"))
                applied[by_id[t["from_user_id"]].id] += amount  # quem paga melhora o saldo
                applied[by_id[t["to_user_id"]].id] -= amount
            for u in users:
                residual = net.get(u.id, D("0")) + applied[u.id]
                self.assertLess(abs(residual), CENT, (u.name, residual))

    def test_paying_simplified_transfers_zeroes_the_group(self):
        from app.models import User
        from app.services.friends.split_service import compute_group_net_balances, simplify_group_debts

        for _ in range(40):
            users, group = self.random_group()
            by_id = {str(u.id): u for u in users}
            for t in simplify_group_debts(group.id):
                self.add_settlement(group, by_id[t["from_user_id"]], by_id[t["to_user_id"]], D(str(t["amount"])))
            net = compute_group_net_balances(group.id)
            self.assertTrue(all(abs(v) < CENT for v in net.values()), net)
            self.assertEqual(simplify_group_debts(group.id), [])

    def test_original_debts_match_net_balance_per_person(self):
        from app.services.friends.split_service import compute_group_net_balances, compute_group_original_debts

        for _ in range(60):
            users, group = self.random_group()
            net = compute_group_net_balances(group.id)
            debts = compute_group_original_debts(group.id)
            from_pairs = {str(u.id): D("0") for u in users}
            for d in debts:
                amount = D(str(d["amount"]))
                self.assertGreaterEqual(amount, CENT)
                self.assertNotEqual(d["from_user_id"], d["to_user_id"])
                from_pairs[d["from_user_id"]] -= amount
                from_pairs[d["to_user_id"]] += amount
            for u in users:
                self.assertLess(abs(from_pairs[str(u.id)] - net.get(u.id, D("0"))), CENT, u.name)

    def test_pair_balance_is_antisymmetric_in_both_modes(self):
        from app.services.friends.split_service import compute_group_pair_balance

        for simplify in (False, True):
            for _ in range(25):
                users, group = self.random_group(simplify=simplify)
                for a in users:
                    for b in users:
                        if a.id == b.id:
                            continue
                        ab = compute_group_pair_balance(group.id, a.id, b.id)
                        ba = compute_group_pair_balance(group.id, b.id, a.id)
                        self.assertEqual(ab, -ba)

    def test_pair_balance_per_person_adds_up_in_simplified_mode(self):
        """Com simplificacao ligada, somar o saldo par-a-par de uma pessoa contra todas as outras
        tem que dar o saldo liquido dela no grupo."""
        from app.services.friends.split_service import compute_group_net_balances, compute_group_pair_balance

        for _ in range(40):
            users, group = self.random_group(simplify=True)
            net = compute_group_net_balances(group.id)
            for a in users:
                total = sum((compute_group_pair_balance(group.id, a.id, b.id) for b in users if b.id != a.id), D("0"))
                self.assertLess(abs(total - net.get(a.id, D("0"))), CENT, a.name)

    def test_settlement_reduces_the_right_pair(self):
        from app.services.friends.split_service import compute_group_pair_balance

        a, b, c = self.make_users(3)
        group = self.make_group([a, b, c])
        self.add_expense(group, a, [a, b, c], D("90.00"))  # b e c devem 30 a a
        self.assertEqual(compute_group_pair_balance(group.id, a.id, b.id), D("30.00"))
        self.add_settlement(group, b, a, D("10.00"))
        self.assertEqual(compute_group_pair_balance(group.id, a.id, b.id), D("20.00"))
        self.assertEqual(compute_group_pair_balance(group.id, a.id, c.id), D("30.00"))  # c nao mudou

    def test_overpaying_flips_the_direction(self):
        from app.services.friends.split_service import compute_group_pair_balance

        a, b = self.make_users(2)
        group = self.make_group([a, b])
        self.add_expense(group, a, [a, b], D("50.00"))  # b deve 25
        self.add_settlement(group, b, a, D("30.00"))  # pagou 5 a mais
        self.assertEqual(compute_group_pair_balance(group.id, a.id, b.id), D("-5.00"))

    def test_payer_not_in_participants_is_owed_the_whole_amount(self):
        from app.services.friends.split_service import compute_group_net_balances

        a, b, c = self.make_users(3)
        group = self.make_group([a, b, c])
        self.add_expense(group, a, [b, c], D("10.01"))  # a adiantou e nao consumiu
        net = compute_group_net_balances(group.id)
        self.assertEqual(net[a.id], D("10.01"))
        self.assertEqual(net[b.id] + net[c.id], D("-10.01"))

    # ---- amigos avulsos ----
    def test_friend_pair_balance_is_antisymmetric_and_settles(self):
        from app.services.friends.split_service import compute_friend_pair_balance

        a, b = self.make_users(2)
        low, high = sorted([a.id, b.id], key=str)
        for _ in range(30):
            payer = self.rng.choice([a, b])
            total = D(self.rng.randint(100, 100_000)) / 100
            self.add_expense(None, payer, [a, b], total, friend_pair=(low, high))
        ab = compute_friend_pair_balance(a.id, b.id)
        self.assertEqual(ab, -compute_friend_pair_balance(b.id, a.id))
        if ab > 0:  # b deve a a
            self.add_settlement(None, b, a, ab, friend_pair=(low, high))
        elif ab < 0:
            self.add_settlement(None, a, b, -ab, friend_pair=(low, high))
        self.assertEqual(compute_friend_pair_balance(a.id, b.id), D("0"))

    def test_friend_total_balance_adds_standalone_and_group(self):
        from app.services.friends.split_service import compute_friend_total_balance

        a, b = self.make_users(2)
        group = self.make_group([a, b])
        low, high = sorted([a.id, b.id], key=str)
        self.add_expense(None, a, [a, b], D("40.00"), friend_pair=(low, high))  # b deve 20 avulso
        self.add_expense(group, b, [a, b], D("30.00"))  # a deve 15 no grupo
        result = compute_friend_total_balance(a.id, b.id)
        self.assertEqual(D(str(result["total"])), D("5.00"))
        self.assertEqual(len(result["breakdown"]), 2)
        self.assertEqual(sum(D(str(x["amount"])) for x in result["breakdown"]), D("5.00"))
        mirror = compute_friend_total_balance(b.id, a.id)
        self.assertEqual(D(str(mirror["total"])), D("-5.00"))


if __name__ == "__main__":
    unittest.main()
