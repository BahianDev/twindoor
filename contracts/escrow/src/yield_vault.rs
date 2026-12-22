//! What the escrow needs from a yield source. Any contract with this interface
//! can replace the simulated vault.
use soroban_sdk::{contractclient, Address, Env, Val};

#[allow(dead_code)]
#[contractclient(name = "YieldVaultClient")]
pub trait YieldVault {
    /// Pulls `amount` from `owner` into the position `key`.
    fn deposit(env: Env, owner: Address, key: u32, amount: i128);

    /// Closes the position and transfers the money to `owner` before returning.
    ///
    /// Must transfer at least the amount deposited: with less, ending the lease
    /// fails with `Error::VaultShortfall` and can be retried once the vault is
    /// able to pay. Anything above the deposit counts as yield. The escrow
    /// measures the transfer itself and ignores the returned value.
    fn redeem(env: Env, owner: Address, key: u32) -> Val;

    /// What `redeem` would transfer now. Only used for display.
    fn value_of(env: Env, owner: Address, key: u32) -> i128;

    /// Renews the storage of the position.
    fn keep_alive(env: Env, owner: Address, key: u32);
}
