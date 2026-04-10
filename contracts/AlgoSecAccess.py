"""
AlgoSecAccess — Algorand Smart Contract for Token-Gated Model Access

Tiers:
  0 = Explorer (free, no purchase needed)
  1 = Auditor  (5 ALGO)  — full scanner, 12 detectors
  2 = Developer (10 ALGO) — full scanner + auto-fix + API access

Methods:
  purchase(tier)          — Pay ALGO in atomic group, gain tier access
  check_access(addr,tier) — Read-only: returns 1 if user has tier
  set_price(tier,price)   — Admin: update price (in microALGO)
  withdraw(amount)        — Admin: withdraw collected ALGO
  revoke(addr,tier)       — Admin: revoke user access

State:
  Global: admin, price_1, price_2, total_revenue, total_users
  Local:  tier_1 (0|1), tier_2 (0|1), purchased_at
"""

from pyteal import *

# ──────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────
PRICE_EXPLORER_DEFAULT = Int(100_000)     # 0.1 ALGO in microALGO
PRICE_AUDITOR_DEFAULT = Int(500_000)      # 0.5 ALGO in microALGO
PRICE_DEVELOPER_DEFAULT = Int(1_000_000)  # 1 ALGO in microALGO


def approval_program():
    # ── Global state keys ──
    admin_key = Bytes("admin")
    price_0_key = Bytes("price_0")
    price_1_key = Bytes("price_1")
    price_2_key = Bytes("price_2")
    total_revenue_key = Bytes("total_revenue")
    total_users_key = Bytes("total_users")

    # ── Local state keys ──
    tier_0_key = Bytes("tier_0")
    tier_1_key = Bytes("tier_1")
    tier_2_key = Bytes("tier_2")
    purchased_at_key = Bytes("purchased_at")

    # ── Helpers ──
    is_admin = Txn.sender() == App.globalGet(admin_key)

    # ── On Creation ──
    on_create = Seq([
        App.globalPut(admin_key, Txn.sender()),
        App.globalPut(price_0_key, PRICE_EXPLORER_DEFAULT),
        App.globalPut(price_1_key, PRICE_AUDITOR_DEFAULT),
        App.globalPut(price_2_key, PRICE_DEVELOPER_DEFAULT),
        App.globalPut(total_revenue_key, Int(0)),
        App.globalPut(total_users_key, Int(0)),
        Approve(),
    ])

    # ── Opt-In ──
    on_optin = Seq([
        App.localPut(Txn.sender(), tier_0_key, Int(0)),
        App.localPut(Txn.sender(), tier_1_key, Int(0)),
        App.localPut(Txn.sender(), tier_2_key, Int(0)),
        App.localPut(Txn.sender(), purchased_at_key, Int(0)),
        Approve(),
    ])

    # ── Purchase ──
    # Expects atomic group: [0] = Payment txn, [1] = App call with args ["purchase", tier_bytes]
    tier_arg = Btoi(Txn.application_args[1])

    # Determine required price based on tier
    required_price = Cond(
        [tier_arg == Int(0), App.globalGet(price_0_key)],
        [tier_arg == Int(1), App.globalGet(price_1_key)],
        [tier_arg == Int(2), App.globalGet(price_2_key)],
    )

    # Validate the payment transaction in the group
    payment_txn_index = Txn.group_index() - Int(1)

    on_purchase = Seq([
        # Must be in a group of at least 2
        Assert(Global.group_size() >= Int(2)),
        # Verify the preceding txn is a payment
        Assert(Gtxn[payment_txn_index].type_enum() == TxnType.Payment),
        # Payment goes to this app's address
        Assert(Gtxn[payment_txn_index].receiver() == Global.current_application_address()),
        # Payment amount matches tier price
        Assert(Gtxn[payment_txn_index].amount() >= required_price),
        # No close-remainder-to (security)
        Assert(Gtxn[payment_txn_index].close_remainder_to() == Global.zero_address()),
        # No rekey (security)
        Assert(Gtxn[payment_txn_index].rekey_to() == Global.zero_address()),
        # Sender of payment matches sender of app call
        Assert(Gtxn[payment_txn_index].sender() == Txn.sender()),

        # Grant access
        Cond(
            [tier_arg == Int(0), App.localPut(Txn.sender(), tier_0_key, Int(1))],
            [tier_arg == Int(1), App.localPut(Txn.sender(), tier_1_key, Int(1))],
            [tier_arg == Int(2), App.localPut(Txn.sender(), tier_2_key, Int(1))],
        ),
        App.localPut(Txn.sender(), purchased_at_key, Global.latest_timestamp()),

        # Update global stats
        App.globalPut(total_revenue_key,
            App.globalGet(total_revenue_key) + Gtxn[payment_txn_index].amount()
        ),
        App.globalPut(total_users_key,
            App.globalGet(total_users_key) + Int(1)
        ),

        Approve(),
    ])

    # ── Check Access (read-only via app call) ──
    # Args: ["check_access", addr_bytes, tier_bytes]
    check_addr = Txn.application_args[1]
    check_tier = Btoi(Txn.application_args[2])

    check_key = Cond(
        [check_tier == Int(0), tier_0_key],
        [check_tier == Int(1), tier_1_key],
        [check_tier == Int(2), tier_2_key],
    )

    on_check_access = Seq([
        If(App.localGet(check_addr, check_key) == Int(1),
            Log(Bytes("1")),
            Log(Bytes("0")),
        ),
        Approve(),
    ])

    # ── Set Price (admin only) ──
    # Args: ["set_price", tier_bytes, price_bytes]
    set_tier = Btoi(Txn.application_args[1])
    set_price_val = Btoi(Txn.application_args[2])

    on_set_price = Seq([
        Assert(is_admin),
        Cond(
            [set_tier == Int(0), App.globalPut(price_0_key, set_price_val)],
            [set_tier == Int(1), App.globalPut(price_1_key, set_price_val)],
            [set_tier == Int(2), App.globalPut(price_2_key, set_price_val)],
        ),
        Approve(),
    ])

    # ── Withdraw (admin only) ──
    # Args: ["withdraw", amount_bytes]
    withdraw_amount = Btoi(Txn.application_args[1])

    on_withdraw = Seq([
        Assert(is_admin),
        Assert(withdraw_amount > Int(0)),
        InnerTxnBuilder.Begin(),
        InnerTxnBuilder.SetFields({
            TxnField.type_enum: TxnType.Payment,
            TxnField.receiver: Txn.sender(),
            TxnField.amount: withdraw_amount,
            TxnField.fee: Int(0),  # inner txn fee covered by outer
        }),
        InnerTxnBuilder.Submit(),
        Approve(),
    ])

    # ── Revoke Access (admin only) ──
    # Args: ["revoke", addr_bytes, tier_bytes]
    revoke_addr = Txn.application_args[1]
    revoke_tier = Btoi(Txn.application_args[2])

    on_revoke = Seq([
        Assert(is_admin),
        Cond(
            [revoke_tier == Int(0), App.localPut(revoke_addr, tier_0_key, Int(0))],
            [revoke_tier == Int(1), App.localPut(revoke_addr, tier_1_key, Int(0))],
            [revoke_tier == Int(2), App.localPut(revoke_addr, tier_2_key, Int(0))],
        ),
        Approve(),
    ])

    # ── Router ──
    method = Txn.application_args[0]

    on_noop = Cond(
        [method == Bytes("purchase"), on_purchase],
        [method == Bytes("check_access"), on_check_access],
        [method == Bytes("set_price"), on_set_price],
        [method == Bytes("withdraw"), on_withdraw],
        [method == Bytes("revoke"), on_revoke],
    )

    # ── Main program ──
    program = Cond(
        [Txn.application_id() == Int(0), on_create],
        [Txn.on_completion() == OnComplete.OptIn, on_optin],
        [Txn.on_completion() == OnComplete.NoOp, on_noop],
        [Txn.on_completion() == OnComplete.DeleteApplication, Seq([Assert(is_admin), Approve()])],
        [Txn.on_completion() == OnComplete.UpdateApplication, Seq([Assert(is_admin), Approve()])],
        [Txn.on_completion() == OnComplete.CloseOut, Approve()],
    )

    return program


def clear_state_program():
    return Approve()


if __name__ == "__main__":
    import os, json

    # Compile approval program
    approval_teal = compileTeal(
        approval_program(),
        mode=Mode.Application,
        version=10
    )

    # Compile clear state program
    clear_teal = compileTeal(
        clear_state_program(),
        mode=Mode.Application,
        version=10
    )

    # Write TEAL files
    os.makedirs("build", exist_ok=True)

    with open("build/approval.teal", "w") as f:
        f.write(approval_teal)

    with open("build/clear.teal", "w") as f:
        f.write(clear_teal)

    # Write contract info
    info = {
        "name": "AlgoSecAccess",
        "description": "Token-gated access control for AlgoSec scanner tiers",
        "global_schema": {"num_uints": 5, "num_bytes": 1},
        "local_schema": {"num_uints": 4, "num_bytes": 0},
        "tiers": {
            "0": {"name": "Explorer", "price_algo": 0, "access": "Basic scanner"},
            "1": {"name": "Auditor", "price_algo": 5, "access": "Full scanner (12 detectors)"},
            "2": {"name": "Developer", "price_algo": 10, "access": "Full scanner + auto-fix + API"},
        },
    }
    with open("build/contract_info.json", "w") as f:
        json.dump(info, f, indent=2)

    print("✓ Compiled approval.teal")
    print("✓ Compiled clear.teal")
    print("✓ Wrote contract_info.json")
    print(f"  Global schema: {info['global_schema']}")
    print(f"  Local schema:  {info['local_schema']}")
