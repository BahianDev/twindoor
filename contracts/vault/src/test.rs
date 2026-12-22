use super::*;
use soroban_sdk::testutils::{storage::Persistent, Address as _, EnvTestConfig, Ledger};
use test_token::{TestToken, TestTokenClient};

const UNIT: i128 = 10_000_000;
const PRINCIPAL: i128 = 4_500 * UNIT;

struct Setup {
    env: Env,
    vault: VaultClient<'static>,
    token: TestTokenClient<'static>,
}

fn setup(reserve: i128) -> Setup {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.mock_all_auths();
    let token = TestTokenClient::new(&env, &env.register(TestToken, ()));
    let vault = VaultClient::new(&env, &env.register(Vault, (&token.address,)));
    if reserve > 0 {
        token.mint(&vault.address, &reserve);
    }
    Setup { env, vault, token }
}

impl Setup {
    fn owner(&self, amount: i128) -> Address {
        let owner = Address::generate(&self.env);
        self.token.mint(&owner, &amount);
        self.vault.deposit(&owner, &1, &amount);
        owner
    }

    fn wait(&self, seconds: u64) {
        self.env
            .ledger()
            .with_mut(|ledger| ledger.timestamp += seconds);
    }
}

#[test]
fn one_second_earns_one_day_and_stops_after_a_year() {
    let s = setup(1_000 * UNIT);
    let owner = s.owner(PRINCIPAL);
    assert_eq!(s.vault.value_of(&owner, &1), PRINCIPAL);

    s.wait(73); // a fifth of a year at 6% is 1.2%
    assert_eq!(s.vault.value_of(&owner, &1), PRINCIPAL + 54 * UNIT);
    s.wait(292);
    assert_eq!(s.vault.value_of(&owner, &1), PRINCIPAL + 270 * UNIT);
    s.wait(10_000);
    assert_eq!(
        s.vault.redeem(&owner, &1),
        Redemption {
            principal: PRINCIPAL,
            yield_amount: 270 * UNIT
        }
    );
    assert_eq!(s.token.balance(&owner), PRINCIPAL + 270 * UNIT);
    assert_eq!(s.vault.reserve(), 730 * UNIT);
}

#[test]
fn empty_reserve_still_returns_the_principal() {
    let s = setup(0);
    let owner = s.owner(PRINCIPAL);
    s.wait(365);
    assert_eq!(s.vault.redeem(&owner, &1).yield_amount, 0);
    assert_eq!(s.token.balance(&owner), PRINCIPAL);
}

#[test]
fn short_reserve_never_touches_other_deposits() {
    let s = setup(100 * UNIT);
    let (first, second) = (s.owner(PRINCIPAL), s.owner(PRINCIPAL));
    s.wait(365);
    assert_eq!(s.vault.redeem(&first, &1).yield_amount, 100 * UNIT);
    assert_eq!(s.vault.reserve(), 0);
    assert_eq!(s.vault.redeem(&second, &1).yield_amount, 0);
    assert_eq!(s.token.balance(&second), PRINCIPAL);
    assert_eq!(s.token.balance(&s.vault.address), 0);
}

#[test]
fn only_the_owner_moves_a_position() {
    let s = setup(0);
    let owner = s.owner(PRINCIPAL);
    s.env.set_auths(&[]);
    assert!(s.vault.try_redeem(&owner, &1).is_err());
    assert!(s.vault.try_deposit(&owner, &2, &1).is_err());
}

#[test]
fn rejects_bad_calls() {
    let s = setup(0);
    let owner = s.owner(PRINCIPAL);
    // With money to spare, only the open position can stop the deposit.
    s.token.mint(&owner, &PRINCIPAL);
    assert_eq!(
        s.vault.try_deposit(&owner, &1, &1),
        Err(Ok(Error::PositionExists.into()))
    );
    assert_eq!(
        s.vault.try_deposit(&owner, &2, &0),
        Err(Ok(Error::InvalidAmount.into()))
    );
    s.vault.redeem(&owner, &1);
    assert_eq!(
        s.vault.try_redeem(&owner, &1),
        Err(Ok(Error::PositionNotFound.into()))
    );
    assert_eq!(
        s.vault.try_keep_alive(&owner, &1),
        Err(Ok(Error::PositionNotFound.into()))
    );
}

#[test]
fn keep_alive_renews_the_position() {
    let s = setup(0);
    let owner = s.owner(PRINCIPAL);
    let key = DataKey::Position(owner.clone(), 1);
    let ttl = || {
        s.env.as_contract(&s.vault.address, || {
            s.env.storage().persistent().get_ttl(&key)
        })
    };
    assert!(ttl() >= RENEW_BELOW);
    s.env.set_auths(&[]);
    s.vault.keep_alive(&owner, &1);
    assert_eq!(ttl(), LIFETIME);
    s.env
        .ledger()
        .with_mut(|ledger| ledger.sequence_number += 100_000);
    assert_eq!(ttl(), LIFETIME - 100_000);
    s.vault.keep_alive(&owner, &1);
    assert_eq!(ttl(), LIFETIME);
}
