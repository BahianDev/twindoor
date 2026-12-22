#![no_std]
//! SIMULATED yield source: 6% a year, simple interest, one real second counts
//! as one day. Yield is paid from a pre-funded reserve, not earned anywhere.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, token::TokenClient,
    Address, Env,
};

#[cfg(test)]
mod test;

const RATE_PERCENT: i128 = 6;
const DAYS_PER_YEAR: i128 = 365;
/// Yield stops growing after this many simulated days.
const MAX_DAYS: u64 = 365;
const DAY_IN_LEDGERS: u32 = 17_280;
/// Entries are renewed for this long. An expired entry is archived, not lost:
/// anyone can restore it.
const LIFETIME: u32 = 30 * DAY_IN_LEDGERS;
/// Below the network's minimum, so a short agreement pays no extra rent.
const RENEW_BELOW: u32 = 3 * DAY_IN_LEDGERS;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    PositionExists = 2,
    PositionNotFound = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Redemption {
    pub principal: i128,
    pub yield_amount: i128,
}

#[contracttype]
#[derive(Clone)]
struct Position {
    principal: i128,
    since: u64,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Token,
    TotalPrincipal,
    Position(Address, u32),
}

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
        set_total_principal(&env, 0);
    }

    /// Opens the position `key` of `owner`. Each position takes one deposit.
    pub fn deposit(env: Env, owner: Address, key: u32, amount: i128) {
        owner.require_auth();
        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        let position_key = DataKey::Position(owner.clone(), key);
        if env.storage().persistent().has(&position_key) {
            panic_with_error!(&env, Error::PositionExists);
        }
        env.storage().persistent().set(
            &position_key,
            &Position {
                principal: amount,
                since: env.ledger().timestamp(),
            },
        );
        extend_ttl(&env, &position_key, RENEW_BELOW);
        set_total_principal(&env, total_principal(&env) + amount);
        token(&env).transfer(&owner, env.current_contract_address(), &amount);
    }

    /// Pays principal in full, plus whatever yield the reserve can cover.
    pub fn redeem(env: Env, owner: Address, key: u32) -> Redemption {
        owner.require_auth();
        let position_key = DataKey::Position(owner.clone(), key);
        let position = load(&env, &position_key);
        let principal = position.principal;
        let yield_amount = payable_yield(&env, &position);

        env.storage().persistent().remove(&position_key);
        set_total_principal(&env, total_principal(&env) - principal);
        token(&env).transfer(
            &env.current_contract_address(),
            &owner,
            &(principal + yield_amount),
        );
        Redemption {
            principal,
            yield_amount,
        }
    }

    /// What `redeem` would pay right now.
    pub fn value_of(env: Env, owner: Address, key: u32) -> i128 {
        let position = load(&env, &DataKey::Position(owner, key));
        position.principal + payable_yield(&env, &position)
    }

    /// Tokens available to pay yield, never including anyone's principal.
    pub fn reserve(env: Env) -> i128 {
        token(&env).balance(&env.current_contract_address()) - total_principal(&env)
    }

    /// Anyone may renew the storage of a position for another 30 days.
    pub fn keep_alive(env: Env, owner: Address, key: u32) {
        let position_key = DataKey::Position(owner, key);
        load(&env, &position_key);
        extend_ttl(&env, &position_key, LIFETIME);
    }
}

fn token(env: &Env) -> TokenClient<'_> {
    let address: Address = env.storage().instance().get(&DataKey::Token).unwrap();
    TokenClient::new(env, &address)
}

fn load(env: &Env, key: &DataKey) -> Position {
    match env.storage().persistent().get(key) {
        Some(position) => position,
        None => panic_with_error!(env, Error::PositionNotFound),
    }
}

fn payable_yield(env: &Env, position: &Position) -> i128 {
    let elapsed = env.ledger().timestamp().saturating_sub(position.since);
    let days = i128::from(elapsed.min(MAX_DAYS));
    let earned = position.principal * RATE_PERCENT * days / (100 * DAYS_PER_YEAR);
    earned.min(Vault::reserve(env.clone()))
}

fn total_principal(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&DataKey::TotalPrincipal)
        .unwrap()
}

fn set_total_principal(env: &Env, amount: i128) {
    env.storage()
        .instance()
        .set(&DataKey::TotalPrincipal, &amount);
}

fn extend_ttl(env: &Env, key: &DataKey, threshold: u32) {
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, LIFETIME);
}
