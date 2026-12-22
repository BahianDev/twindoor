use super::*;
use soroban_sdk::{
    testutils::{
        storage::{Persistent as _, Temporary as _},
        Address as _, EnvTestConfig, Events as _, Ledger, MockAuth, MockAuthInvoke,
        MuxedAddress as _,
    },
    Event as _, IntoVal,
};

fn setup() -> (Env, TestTokenClient<'static>, Address, Address) {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.ledger().set_sequence_number(1_000);
    let client = TestTokenClient::new(&env, &env.register(TestToken, ()));
    let (a, b) = (Address::generate(&env), Address::generate(&env));
    (env, client, a, b)
}

#[test]
fn describes_itself() {
    let (env, token, _, _) = setup();
    assert_eq!(token.symbol(), String::from_str(&env, "tBRL"));
    assert_eq!(token.decimals(), 7);
}

#[test]
fn mint_is_open_but_capped() {
    let (_, token, a, _) = setup();
    token.mint(&a, &MINT_CAP);
    assert_eq!(token.balance(&a), MINT_CAP);
    for amount in [0, -1, MINT_CAP + 1] {
        assert_eq!(
            token.try_mint(&a, &amount),
            Err(Ok(Error::InvalidAmount.into()))
        );
    }
}

#[test]
fn transfer_needs_the_sender() {
    let (env, token, a, b) = setup();
    token.mint(&a, &100);
    assert!(token.try_transfer(&a, &b, &60).is_err());

    env.mock_auths(&[MockAuth {
        address: &a,
        invoke: &MockAuthInvoke {
            contract: &token.address,
            fn_name: "transfer",
            args: (&a, &b, 60_i128).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    token.transfer(&a, &b, &60);
    assert_eq!((token.balance(&a), token.balance(&b)), (40, 60));
}

#[test]
fn transfer_rejects_bad_amounts_and_accepts_muxed_addresses() {
    let (env, token, a, b) = setup();
    env.mock_all_auths();
    token.mint(&a, &100);
    assert_eq!(
        token.try_transfer(&a, &b, &101),
        Err(Ok(Error::InsufficientBalance.into()))
    );
    assert_eq!(
        token.try_transfer(&a, &b, &-1),
        Err(Ok(Error::InvalidAmount.into()))
    );
    token.transfer(&a, &a, &100);
    assert_eq!(token.balance(&a), 100);

    let muxed = MuxedAddress::new(&b, 7);
    token.transfer(&a, &muxed, &10);
    assert_eq!(token.balance(&b), 10);
}

#[test]
fn allowance_is_spent_and_expires() {
    let (env, token, a, b) = setup();
    env.mock_all_auths();
    token.mint(&a, &100);
    let until = env.ledger().sequence() + 100;
    token.approve(&a, &b, &50, &until);
    let expires_in = env.as_contract(&token.address, || {
        let key = AllowanceKey {
            from: a.clone(),
            spender: b.clone(),
        };
        let key = DataKey::Allowance(key);
        env.storage().temporary().get_ttl(&key)
    });
    assert_eq!(expires_in, 100);
    token.transfer_from(&b, &a, &b, &20);
    token.burn_from(&b, &a, &10);
    assert_eq!(token.allowance(&a, &b), 20);
    assert_eq!((token.balance(&a), token.balance(&b)), (70, 20));
    assert_eq!(
        token.try_transfer_from(&b, &a, &b, &21),
        Err(Ok(Error::InsufficientAllowance.into()))
    );

    env.ledger().set_sequence_number(until);
    assert_eq!(token.allowance(&a, &b), 20);
    env.ledger().set_sequence_number(until + 1);
    assert_eq!(token.allowance(&a, &b), 0);
    assert_eq!(
        token.try_approve(&a, &b, &1, &until),
        Err(Ok(Error::InvalidExpiration.into()))
    );
}

#[test]
fn burn_reduces_balance() {
    let (env, token, a, _) = setup();
    env.mock_all_auths();
    token.mint(&a, &100);
    token.burn(&a, &30);
    assert_eq!(token.balance(&a), 70);
}

#[test]
fn an_allowance_can_be_spent_to_the_last_unit() {
    let (env, token, a, b) = setup();
    env.mock_all_auths();
    token.mint(&a, &100);
    let now = env.ledger().sequence();
    token.approve(&a, &b, &50, &now);
    token.transfer_from(&b, &a, &b, &50);
    assert_eq!(token.allowance(&a, &b), 0);

    // Revoking works with any expiration, even a past one.
    token.approve(&a, &b, &50, &now);
    env.ledger().set_sequence_number(now + 1);
    token.approve(&a, &b, &0, &0);
    assert_eq!(token.allowance(&a, &b), 0);
}

#[test]
fn moving_someone_elses_money_needs_a_signature() {
    let (env, token, a, b) = setup();
    token.mint(&a, &100);
    let until = env.ledger().sequence() + 100;
    env.mock_all_auths();
    token.approve(&a, &b, &50, &until);

    // Signatures of the wrong side do not help.
    for (signer, fn_name, args) in [
        (&b, "approve", (&a, &b, 90_i128, until).into_val(&env)),
        (&b, "burn", (&a, 10_i128).into_val(&env)),
        (&a, "transfer_from", (&b, &a, &b, 10_i128).into_val(&env)),
        (&a, "burn_from", (&b, &a, 10_i128).into_val(&env)),
    ] {
        env.mock_auths(&[MockAuth {
            address: signer,
            invoke: &MockAuthInvoke {
                contract: &token.address,
                fn_name,
                args,
                sub_invokes: &[],
            },
        }]);
        let moved = match fn_name {
            "approve" => token.try_approve(&a, &b, &90, &until).is_ok(),
            "burn" => token.try_burn(&a, &10).is_ok(),
            "transfer_from" => token.try_transfer_from(&b, &a, &b, &10).is_ok(),
            _ => token.try_burn_from(&b, &a, &10).is_ok(),
        };
        assert!(!moved, "{fn_name}");
    }
    assert_eq!((token.balance(&a), token.balance(&b)), (100, 0));
    assert_eq!(token.allowance(&a, &b), 50);
}

#[test]
fn negative_amounts_are_rejected_everywhere() {
    let (env, token, a, b) = setup();
    env.mock_all_auths();
    token.mint(&a, &100);
    let until = env.ledger().sequence() + 100;
    token.approve(&a, &b, &50, &until);
    let invalid = Err(Ok(Error::InvalidAmount.into()));
    assert_eq!(token.try_approve(&a, &b, &-1, &until), invalid);
    assert_eq!(token.try_burn(&a, &-1), invalid);
    assert_eq!(token.try_transfer_from(&b, &a, &b, &-1), invalid);
    assert_eq!(token.try_burn_from(&b, &a, &-1), invalid);
    assert_eq!(token.allowance(&a, &b), 50);
}

#[test]
fn balances_are_renewed_close_to_expiry() {
    let (env, token, a, _) = setup();
    token.mint(&a, &100);
    env.as_contract(&token.address, || {
        let key = DataKey::Balance(a.clone());
        assert_eq!(env.storage().persistent().get_ttl(&key), LIFETIME);
    });
}

#[test]
fn every_movement_is_published() {
    let (env, token, a, b) = setup();
    env.mock_all_auths();
    let until = env.ledger().sequence() + 100;
    let last = || {
        let events = env.events().all();
        assert_eq!(events.events().len(), 1);
        events.events()[0].clone()
    };
    let (from, to, spender) = (a.clone(), b.clone(), b.clone());

    token.mint(&a, &100);
    let mint = MintWithAmountOnly {
        to: a.clone(),
        amount: 100,
    };
    assert_eq!(last(), mint.to_xdr(&env, &token.address));

    token.approve(&a, &b, &50, &until);
    let approve = Approve {
        from: a.clone(),
        spender,
        amount: 50,
        live_until_ledger: until,
    };
    assert_eq!(last(), approve.to_xdr(&env, &token.address));

    let transfer = TransferWithAmountOnly {
        from,
        to,
        amount: 10,
    };
    token.transfer(&a, &b, &10);
    assert_eq!(last(), transfer.to_xdr(&env, &token.address));
    token.transfer_from(&b, &a, &b, &10);
    assert_eq!(last(), transfer.to_xdr(&env, &token.address));

    let burn = Burn {
        from: a.clone(),
        amount: 10,
    };
    token.burn(&a, &10);
    assert_eq!(last(), burn.to_xdr(&env, &token.address));
    token.burn_from(&b, &a, &10);
    assert_eq!(last(), burn.to_xdr(&env, &token.address));
}
