use soroban_sdk::{contracttype, Address, Env};

use crate::{Agreement, Error};

const DAY_IN_LEDGERS: u32 = 17_280;
/// Entries are renewed for this long. An expired entry is archived, not lost:
/// anyone can restore it.
const LIFETIME: u32 = 30 * DAY_IN_LEDGERS;
/// Below the network's minimum, so a short agreement pays no extra rent.
const RENEW_BELOW: u32 = 3 * DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub token: Address,
    pub vault: Address,
    pub min_window: u64,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    NextId,
    Agreement(u32),
}

pub fn set_config(env: &Env, config: &Config) {
    env.storage().instance().set(&DataKey::Config, config);
}

pub fn config(env: &Env) -> Config {
    env.storage().instance().get(&DataKey::Config).unwrap()
}

/// Ids start at 1.
pub fn take_next_id(env: &Env) -> u32 {
    let id = env.storage().instance().get(&DataKey::NextId).unwrap_or(1);
    env.storage().instance().set(&DataKey::NextId, &(id + 1));
    id
}

pub fn load(env: &Env, id: u32) -> Result<Agreement, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Agreement(id))
        .ok_or(Error::NotFound)
}

pub fn save(env: &Env, id: u32, agreement: &Agreement) {
    env.storage()
        .persistent()
        .set(&DataKey::Agreement(id), agreement);
    extend_ttl(env, id, RENEW_BELOW);
}

/// Renews the agreement to its full lifetime.
pub fn renew(env: &Env, id: u32) {
    extend_ttl(env, id, LIFETIME);
}

/// Only touches this agreement. Extending the contract's code here would make
/// one user pay for everybody, so that is left to `stellar contract extend`.
fn extend_ttl(env: &Env, id: u32, threshold: u32) {
    env.storage()
        .persistent()
        .extend_ttl(&DataKey::Agreement(id), threshold, LIFETIME);
}
