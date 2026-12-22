//! The escrow believes the money it receives, not what the vault says.
use super::*;

/// Accepts deposits, then pays `payout` while reporting a huge yield.
mod contract {
    use soroban_sdk::{
        contract, contractimpl, contracttype, symbol_short, token::TokenClient, Address, Env,
    };
    use vault::Redemption;

    #[contracttype]
    #[derive(Clone)]
    enum Key {
        Token,
    }

    #[contract]
    pub struct FaultyVault;

    #[contractimpl]
    impl FaultyVault {
        pub fn __constructor(env: Env, token: Address) {
            env.storage().instance().set(&Key::Token, &token);
        }

        pub fn set_payout(env: Env, amount: i128) {
            env.storage()
                .instance()
                .set(&symbol_short!("payout"), &amount);
        }

        pub fn deposit(env: Env, owner: Address, _key: u32, amount: i128) {
            token(&env).transfer(&owner, env.current_contract_address(), &amount);
        }

        pub fn redeem(env: Env, owner: Address, _key: u32) -> Redemption {
            let payout: i128 = env
                .storage()
                .instance()
                .get(&symbol_short!("payout"))
                .unwrap();
            if payout > 0 {
                token(&env).transfer(&env.current_contract_address(), &owner, &payout);
            }
            Redemption {
                principal: super::DEPOSIT,
                yield_amount: 1_000_000 * super::UNIT,
            }
        }
    }

    fn token(env: &Env) -> TokenClient<'_> {
        TokenClient::new(env, &env.storage().instance().get(&Key::Token).unwrap())
    }
}
use contract::{FaultyVault, FaultyVaultClient};

/// One agreement already closed, with its deposit in the escrow, and one
/// active, with its deposit in the vault.
fn two_agreements() -> (Setup, FaultyVaultClient<'static>, u32, u32) {
    let env = new_env();
    let token = env.register(TestToken, ());
    let vault = env.register(FaultyVault, (&token,));
    let faulty = FaultyVaultClient::new(&env, &vault);
    TestTokenClient::new(&env, &token).mint(&vault, &RESERVE);
    let s = setup_with_vault(env, &token, &vault);

    faulty.set_payout(&DEPOSIT);
    let other = s.closing();
    s.token.mint(&s.tenant, &DEPOSIT);
    let id = s.active();
    s.wait(LEASE);
    (s, faulty, id, other)
}

#[test]
fn shortfall_fails_without_changing_anything() {
    let (s, faulty, id, other) = two_agreements();
    let before = (s.escrow.get(&id), s.escrow.get(&other), s.balances());
    for payout in [0, DEPOSIT / 2, DEPOSIT - 1] {
        faulty.set_payout(&payout);
        let args = (id, &s.tenant).into_val(&s.env);
        s.sign(&s.tenant, "request_end", args);
        assert_eq!(
            error(s.escrow.try_request_end(&id, &s.tenant)),
            Error::VaultShortfall
        );
        let after = (s.escrow.get(&id), s.escrow.get(&other), s.balances());
        assert_eq!(after, before);
        assert_eq!(s.token.balance(&s.escrow.address), DEPOSIT);
        assert_eq!(s.token.balance(&s.vault.address), DEPOSIT + RESERVE);
    }

    // It works again as soon as the vault can pay.
    faulty.set_payout(&DEPOSIT);
    assert_eq!(s.request_end(id, &s.tenant), Status::Closing);
}

#[test]
fn yield_is_what_arrived_not_what_was_reported() {
    for earned in [0, 1, 25 * UNIT] {
        let (s, faulty, id, other) = two_agreements();
        assert_eq!(s.escrow.get(&other).yield_amount, 0);
        faulty.set_payout(&(DEPOSIT + earned));
        s.request_end(id, &s.tenant);
        assert_eq!(s.escrow.get(&id).yield_amount, earned);

        s.propose(id, &s.claims(&[]));
        assert_eq!(s.balances(), (DEPOSIT + earned, 0));
        s.propose(other, &s.claims(&[]));
        assert_eq!(s.balances(), (2 * DEPOSIT + earned, 0));
        assert_eq!(s.token.balance(&s.escrow.address), 0);
    }
}
