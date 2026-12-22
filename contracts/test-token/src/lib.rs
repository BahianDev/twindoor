#![no_std]
//! tBRL: a worthless SEP-41 token standing in for a Brazilian real stablecoin.
//! Anyone can mint it, so it must never be used outside a test network.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, token::TokenInterface,
    Address, Env, MuxedAddress, String,
};
use soroban_token_sdk::events::{
    Approve, Burn, MintWithAmountOnly, Transfer, TransferWithAmountOnly,
};

#[cfg(test)]
mod test;

const DECIMALS: u32 = 7;
/// 100,000 tBRL per call.
pub const MINT_CAP: i128 = 100_000 * 10_i128.pow(DECIMALS);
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
    InsufficientBalance = 2,
    InsufficientAllowance = 3,
    InvalidExpiration = 4,
}

#[contracttype]
#[derive(Clone)]
pub struct AllowanceKey {
    pub from: Address,
    pub spender: Address,
}

#[contracttype]
#[derive(Clone)]
pub struct Allowance {
    pub amount: i128,
    pub live_until_ledger: u32,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Balance(Address),
    Allowance(AllowanceKey),
}

#[contract]
pub struct TestToken;

#[contractimpl]
impl TestToken {
    /// Open faucet, capped per call.
    pub fn mint(env: Env, to: Address, amount: i128) {
        if amount <= 0 || amount > MINT_CAP {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        credit(&env, &to, amount);
        MintWithAmountOnly { to, amount }.publish(&env);
    }
}

#[contractimpl]
impl TokenInterface for TestToken {
    fn allowance(env: Env, from: Address, spender: Address) -> i128 {
        read_allowance(&env, &AllowanceKey { from, spender }).amount
    }

    fn approve(env: Env, from: Address, spender: Address, amount: i128, live_until_ledger: u32) {
        from.require_auth();
        require_non_negative(&env, amount);
        let current = env.ledger().sequence();
        if amount > 0 && live_until_ledger < current {
            panic_with_error!(&env, Error::InvalidExpiration);
        }
        let key = DataKey::Allowance(AllowanceKey {
            from: from.clone(),
            spender: spender.clone(),
        });
        env.storage().temporary().set(
            &key,
            &Allowance {
                amount,
                live_until_ledger,
            },
        );
        if amount > 0 {
            let ttl = live_until_ledger - current;
            env.storage().temporary().extend_ttl(&key, ttl, ttl);
        }
        Approve {
            from,
            spender,
            amount,
            live_until_ledger,
        }
        .publish(&env);
    }

    fn balance(env: Env, id: Address) -> i128 {
        read_balance(&env, &DataKey::Balance(id))
    }

    fn transfer(env: Env, from: Address, to: MuxedAddress, amount: i128) {
        from.require_auth();
        let recipient = to.address();
        move_balance(&env, &from, &recipient, amount);
        match to.id() {
            Some(id) => Transfer {
                from,
                to: recipient,
                to_muxed_id: Some(id),
                amount,
            }
            .publish(&env),
            None => TransferWithAmountOnly {
                from,
                to: recipient,
                amount,
            }
            .publish(&env),
        }
    }

    fn transfer_from(env: Env, spender: Address, from: Address, to: Address, amount: i128) {
        spender.require_auth();
        require_non_negative(&env, amount);
        spend_allowance(&env, &from, &spender, amount);
        move_balance(&env, &from, &to, amount);
        TransferWithAmountOnly { from, to, amount }.publish(&env);
    }

    fn burn(env: Env, from: Address, amount: i128) {
        from.require_auth();
        debit(&env, &from, amount);
        Burn { from, amount }.publish(&env);
    }

    fn burn_from(env: Env, spender: Address, from: Address, amount: i128) {
        spender.require_auth();
        require_non_negative(&env, amount);
        spend_allowance(&env, &from, &spender, amount);
        debit(&env, &from, amount);
        Burn { from, amount }.publish(&env);
    }

    fn decimals(_env: Env) -> u32 {
        DECIMALS
    }

    fn name(env: Env) -> String {
        String::from_str(&env, "Test Brazilian Real")
    }

    fn symbol(env: Env) -> String {
        String::from_str(&env, "tBRL")
    }
}

fn require_non_negative(env: &Env, amount: i128) {
    if amount < 0 {
        panic_with_error!(env, Error::InvalidAmount);
    }
}

fn read_balance(env: &Env, key: &DataKey) -> i128 {
    env.storage().persistent().get(key).unwrap_or(0)
}

fn write_balance(env: &Env, key: &DataKey, amount: i128) {
    let storage = env.storage().persistent();
    storage.set(key, &amount);
    storage.extend_ttl(key, RENEW_BELOW, LIFETIME);
}

fn credit(env: &Env, to: &Address, amount: i128) {
    let key = DataKey::Balance(to.clone());
    write_balance(env, &key, read_balance(env, &key) + amount);
}

fn debit(env: &Env, from: &Address, amount: i128) {
    require_non_negative(env, amount);
    let key = DataKey::Balance(from.clone());
    let balance = read_balance(env, &key);
    if balance < amount {
        panic_with_error!(env, Error::InsufficientBalance);
    }
    write_balance(env, &key, balance - amount);
}

fn move_balance(env: &Env, from: &Address, to: &Address, amount: i128) {
    debit(env, from, amount);
    credit(env, to, amount);
}

fn read_allowance(env: &Env, key: &AllowanceKey) -> Allowance {
    let none = Allowance {
        amount: 0,
        live_until_ledger: 0,
    };
    let stored: Option<Allowance> = env
        .storage()
        .temporary()
        .get(&DataKey::Allowance(key.clone()));
    match stored {
        Some(allowance) if allowance.live_until_ledger >= env.ledger().sequence() => allowance,
        _ => none,
    }
}

fn spend_allowance(env: &Env, from: &Address, spender: &Address, amount: i128) {
    let key = AllowanceKey {
        from: from.clone(),
        spender: spender.clone(),
    };
    let mut allowance = read_allowance(env, &key);
    if allowance.amount < amount {
        panic_with_error!(env, Error::InsufficientAllowance);
    }
    if amount > 0 {
        allowance.amount -= amount;
        env.storage()
            .temporary()
            .set(&DataKey::Allowance(key), &allowance);
    }
}
