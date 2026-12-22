#![no_std]
//! Holds a rental deposit until both sides agree on how to split it, or until
//! the third party both accepted decides what they could not agree on.

use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractimpl, symbol_short,
    token::TokenClient,
    vec, Address, BytesN, Env, IntoVal, Vec,
};

mod error;
mod events;
mod storage;
#[cfg(test)]
mod test;
mod types;
mod yield_vault;

pub use error::Error;
pub use types::{Agreement, Answer, Category, Claim, ExitInspection, Item, Status, Terms, Windows};

use storage::Config;
use yield_vault::YieldVaultClient;

/// Law 8.245/91, art. 38, paragraph 2: a cash deposit is at most three rents.
const MAX_RENTS: i128 = 3;
const MAX_ITEMS: u32 = 5;
const DAY: u64 = 86_400;
const MAX_WINDOW: u64 = 90 * DAY;
const MAX_LEASE: u64 = 3_650 * DAY;

#[contract]
pub struct Escrow;

#[contractimpl]
impl Escrow {
    pub fn __constructor(env: Env, token: Address, vault: Address, min_window: u64) {
        storage::set_config(
            &env,
            &Config {
                token,
                vault,
                min_window,
            },
        );
    }

    /// Landlord publishes the terms. Returns the agreement id.
    pub fn create(env: Env, terms: Terms) -> Result<u32, Error> {
        terms.landlord.require_auth();
        validate_terms(&env, &terms)?;

        let id = storage::take_next_id(&env);
        events::Created {
            id,
            landlord: terms.landlord.clone(),
            tenant: terms.tenant.clone(),
            resolver: terms.resolver.clone(),
            deposit: terms.deposit,
        }
        .publish(&env);
        let not_recorded = ExitInspection {
            hash: None,
            recorded_at: 0,
        };
        let agreement = Agreement {
            terms,
            status: Status::Created,
            activated_at: 0,
            entry_notes: None,
            landlord_wants_end: false,
            tenant_wants_end: false,
            deadline: 0,
            yield_amount: 0,
            items: Vec::new(&env),
            landlord_exit: not_recorded.clone(),
            tenant_exit: not_recorded,
            rationale: None,
            paid_to_tenant: 0,
            paid_to_landlord: 0,
        };
        storage::save(&env, id, &agreement);
        Ok(id)
    }

    /// Landlord withdraws the terms before the tenant deposits.
    pub fn cancel(env: Env, id: u32) -> Result<(), Error> {
        let mut agreement = load_in(&env, id, Status::Created)?;
        agreement.terms.landlord.require_auth();
        agreement.status = Status::Cancelled;
        storage::save(&env, id, &agreement);
        events::Cancelled { id }.publish(&env);
        Ok(())
    }

    /// Tenant signs the entry inspection and deposits, in one transaction.
    pub fn accept(
        env: Env,
        id: u32,
        entry_inspection: BytesN<32>,
        notes: Option<BytesN<32>>,
    ) -> Result<(), Error> {
        let mut agreement = load_in(&env, id, Status::Created)?;
        agreement.terms.tenant.require_auth();
        if entry_inspection != agreement.terms.entry_inspection {
            return Err(Error::InspectionMismatch);
        }
        require_optional_hash(&notes)?;

        agreement.status = Status::Active;
        agreement.activated_at = env.ledger().timestamp();
        agreement.entry_notes = notes.clone();
        storage::save(&env, id, &agreement);
        move_deposit_to_vault(&env, id, &agreement.terms);
        events::Activated {
            id,
            entry_notes: notes,
        }
        .publish(&env);
        Ok(())
    }

    /// Ends the lease: alone after `end_date`, or once both sides asked.
    pub fn request_end(env: Env, id: u32, caller: Address) -> Result<Status, Error> {
        caller.require_auth();
        let mut agreement = load_in(&env, id, Status::Active)?;
        let is_landlord = is_landlord(&agreement, &caller)?;
        let already_requested = if is_landlord {
            core::mem::replace(&mut agreement.landlord_wants_end, true)
        } else {
            core::mem::replace(&mut agreement.tenant_wants_end, true)
        };

        let now = env.ledger().timestamp();
        let both_agree = agreement.landlord_wants_end && agreement.tenant_wants_end;
        let can_end = both_agree || now >= agreement.terms.end_date;
        if already_requested && !can_end {
            return Err(Error::AlreadyRequested);
        }

        events::EndRequested { id, by: caller }.publish(&env);
        if can_end {
            let received = redeem_from_vault(&env, id);
            if received < agreement.terms.deposit {
                return Err(Error::VaultShortfall);
            }
            agreement.yield_amount = received - agreement.terms.deposit;
            agreement.status = Status::Closing;
            agreement.deadline = now + agreement.terms.windows.proposal;
            events::Closing {
                id,
                yield_amount: agreement.yield_amount,
                deadline: agreement.deadline,
            }
            .publish(&env);
        }
        storage::save(&env, id, &agreement);
        Ok(agreement.status)
    }

    /// Each side may record its own exit inspection, once. The landlord until
    /// proposing, the tenant until answering. Skipping it blocks nothing.
    pub fn record_exit_inspection(
        env: Env,
        id: u32,
        caller: Address,
        hash: BytesN<32>,
    ) -> Result<(), Error> {
        caller.require_auth();
        let mut agreement = storage::load(&env, id)?;
        let is_landlord = is_landlord(&agreement, &caller)?;
        let in_phase = match agreement.status {
            Status::Closing => true,
            Status::Proposed => !is_landlord,
            _ => false,
        };
        if !in_phase {
            return Err(Error::WrongStatus);
        }
        require_hash(&hash)?;

        let record = if is_landlord {
            &mut agreement.landlord_exit
        } else {
            &mut agreement.tenant_exit
        };
        if record.hash.is_some() {
            return Err(Error::InspectionAlreadyRecorded);
        }
        *record = ExitInspection {
            hash: Some(hash.clone()),
            recorded_at: env.ledger().timestamp(),
        };
        storage::save(&env, id, &agreement);
        events::ExitInspectionRecorded {
            id,
            by: caller,
            hash,
        }
        .publish(&env);
        Ok(())
    }

    /// Landlord itemises deductions. An empty list returns everything. What is
    /// not claimed goes back to the tenant right away, with all the yield.
    pub fn propose(env: Env, id: u32, claims: Vec<Claim>) -> Result<Status, Error> {
        let mut agreement = load_in(&env, id, Status::Closing)?;
        agreement.terms.landlord.require_auth();
        let claimed = validate_claims(&claims, agreement.terms.deposit)?;

        for claim in claims.iter() {
            agreement.items.push_back(Item {
                category: claim.category,
                claimed: claim.amount,
                evidence: claim.evidence,
                accepted: 0,
                awarded: 0,
                counter_evidence: None,
            });
        }
        let returned = agreement.terms.deposit - claimed + agreement.yield_amount;
        pay_tenant(&env, &mut agreement, returned);
        if claimed == 0 {
            settle(&env, id, &mut agreement);
        } else {
            agreement.status = Status::Proposed;
            agreement.deadline = env.ledger().timestamp() + agreement.terms.windows.response;
            events::Proposed {
                id,
                claimed,
                deadline: agreement.deadline,
            }
            .publish(&env);
        }
        storage::save(&env, id, &agreement);
        Ok(agreement.status)
    }

    /// Tenant answers once, with the amount accepted for each item. The
    /// landlord receives it right away; only the rest stays held.
    pub fn respond(env: Env, id: u32, answers: Vec<Answer>) -> Result<Status, Error> {
        let mut agreement = load_in(&env, id, Status::Proposed)?;
        agreement.terms.tenant.require_auth();
        if answers.len() != agreement.items.len() {
            return Err(Error::LengthMismatch);
        }

        let mut items = Vec::new(&env);
        let mut accepted = 0;
        for (mut item, answer) in agreement.items.iter().zip(answers.iter()) {
            if answer.accepted < 0 || answer.accepted > item.claimed {
                return Err(Error::OutOfRange);
            }
            require_optional_hash(&answer.counter_evidence)?;
            accepted += answer.accepted;
            item.accepted = answer.accepted;
            item.awarded = answer.accepted;
            item.counter_evidence = answer.counter_evidence;
            items.push_back(item);
        }
        agreement.items = items;

        events::Responded { id, accepted }.publish(&env);
        pay_landlord(&env, &mut agreement, accepted);
        if contested(&agreement) == 0 {
            settle(&env, id, &mut agreement);
        } else {
            open_dispute(&env, id, &mut agreement);
        }
        storage::save(&env, id, &agreement);
        Ok(agreement.status)
    }

    /// Third party sets the final amount for each item, between accepted and claimed.
    pub fn decide(
        env: Env,
        id: u32,
        awarded: Vec<i128>,
        rationale: BytesN<32>,
    ) -> Result<(), Error> {
        let mut agreement = load_in(&env, id, Status::Disputed)?;
        agreement.terms.resolver.require_auth();
        require_hash(&rationale)?;
        if awarded.len() != agreement.items.len() {
            return Err(Error::LengthMismatch);
        }

        let held = contested(&agreement);
        let mut items = Vec::new(&env);
        let mut to_landlord = 0;
        for (mut item, amount) in agreement.items.iter().zip(awarded.iter()) {
            if amount < item.accepted || amount > item.claimed {
                return Err(Error::OutOfRange);
            }
            to_landlord += amount - item.accepted;
            item.awarded = amount;
            items.push_back(item);
        }
        agreement.items = items;
        agreement.rationale = Some(rationale.clone());

        events::Decided {
            id,
            awarded: to_landlord,
            rationale,
        }
        .publish(&env);
        pay_landlord(&env, &mut agreement, to_landlord);
        pay_tenant(&env, &mut agreement, held - to_landlord);
        settle(&env, id, &mut agreement);
        storage::save(&env, id, &agreement);
        Ok(())
    }

    /// Anyone may apply the outcome of a missed deadline. Until someone does,
    /// the late side can still act.
    pub fn execute_timeout(env: Env, id: u32) -> Result<Status, Error> {
        let mut agreement = storage::load(&env, id)?;
        let missed = agreement.status;
        if !matches!(
            missed,
            Status::Closing | Status::Proposed | Status::Disputed
        ) {
            return Err(Error::WrongStatus);
        }
        if env.ledger().timestamp() < agreement.deadline {
            return Err(Error::TooEarly);
        }

        events::TimedOut { id, missed }.publish(&env);
        match missed {
            // Silence is not consent: every item goes to the third party.
            Status::Proposed => open_dispute(&env, id, &mut agreement),
            // Whoever claims must act: what is still held returns to the tenant.
            _ => {
                let held = held(&agreement);
                pay_tenant(&env, &mut agreement, held);
                settle(&env, id, &mut agreement);
            }
        }
        storage::save(&env, id, &agreement);
        Ok(agreement.status)
    }

    /// Anyone may renew the storage of a long lease for another 30 days.
    pub fn keep_alive(env: Env, id: u32) -> Result<(), Error> {
        let agreement = storage::load(&env, id)?;
        storage::renew(&env, id);
        if agreement.status == Status::Active {
            YieldVaultClient::new(&env, &storage::config(&env).vault)
                .keep_alive(&env.current_contract_address(), &id);
        }
        Ok(())
    }

    pub fn get(env: Env, id: u32) -> Result<Agreement, Error> {
        storage::load(&env, id)
    }

    /// What the agreement holds now: principal plus yield accrued so far while
    /// active, and whatever has not been paid out after that.
    pub fn current_value(env: Env, id: u32) -> Result<i128, Error> {
        let agreement = storage::load(&env, id)?;
        Ok(match agreement.status {
            Status::Created | Status::Cancelled => 0,
            Status::Active => YieldVaultClient::new(&env, &storage::config(&env).vault)
                .value_of(&env.current_contract_address(), &id),
            _ => held(&agreement),
        })
    }

    /// Shortest window accepted by `create`, in seconds.
    pub fn min_window(env: Env) -> u64 {
        storage::config(&env).min_window
    }
}

fn validate_terms(env: &Env, terms: &Terms) -> Result<(), Error> {
    if terms.landlord == terms.tenant
        || terms.landlord == terms.resolver
        || terms.tenant == terms.resolver
    {
        return Err(Error::RolesNotDistinct);
    }
    if terms.monthly_rent <= 0 || terms.deposit <= 0 {
        return Err(Error::InvalidAmount);
    }
    if terms.deposit > terms.monthly_rent.saturating_mul(MAX_RENTS) {
        return Err(Error::DepositAboveCap);
    }
    let min_window = storage::config(env).min_window;
    let windows = &terms.windows;
    for window in [windows.proposal, windows.response, windows.decision] {
        if window < min_window {
            return Err(Error::WindowTooShort);
        }
        if window > MAX_WINDOW {
            return Err(Error::WindowTooLong);
        }
    }
    let now = env.ledger().timestamp();
    if terms.end_date <= now {
        return Err(Error::EndDateInPast);
    }
    if terms.end_date - now > MAX_LEASE {
        return Err(Error::EndDateTooFar);
    }
    require_hash(&terms.entry_inspection)
}

/// Returns the total claimed.
fn validate_claims(claims: &Vec<Claim>, deposit: i128) -> Result<i128, Error> {
    if claims.len() > MAX_ITEMS {
        return Err(Error::TooManyItems);
    }
    let mut total: i128 = 0;
    for claim in claims.iter() {
        if claim.amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        require_hash(&claim.evidence)?;
        total = total.saturating_add(claim.amount);
    }
    if total > deposit {
        return Err(Error::ClaimsAboveDeposit);
    }
    Ok(total)
}

fn require_hash(hash: &BytesN<32>) -> Result<(), Error> {
    if hash.to_array() == [0; 32] {
        return Err(Error::EmptyHash);
    }
    Ok(())
}

fn require_optional_hash(hash: &Option<BytesN<32>>) -> Result<(), Error> {
    hash.as_ref().map_or(Ok(()), require_hash)
}

fn load_in(env: &Env, id: u32, expected: Status) -> Result<Agreement, Error> {
    let agreement = storage::load(env, id)?;
    if agreement.status != expected {
        return Err(Error::WrongStatus);
    }
    Ok(agreement)
}

/// True for the landlord, false for the tenant, an error for anyone else.
fn is_landlord(agreement: &Agreement, caller: &Address) -> Result<bool, Error> {
    if *caller == agreement.terms.landlord {
        Ok(true)
    } else if *caller == agreement.terms.tenant {
        Ok(false)
    } else {
        Err(Error::NotAParty)
    }
}

fn move_deposit_to_vault(env: &Env, id: u32, terms: &Terms) {
    let config = storage::config(env);
    let escrow = env.current_contract_address();
    TokenClient::new(env, &config.token).transfer(&terms.tenant, &escrow, &terms.deposit);

    // The vault pulls the tokens, so the escrow allows exactly that transfer.
    env.authorize_as_current_contract(vec![
        env,
        InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: config.token,
                fn_name: symbol_short!("transfer"),
                args: (escrow.clone(), config.vault.clone(), terms.deposit).into_val(env),
            },
            sub_invocations: vec![env],
        }),
    ]);
    YieldVaultClient::new(env, &config.vault).deposit(&escrow, &id, &terms.deposit);
}

/// Returns what actually arrived. Every agreement shares one token balance, so
/// believing a wrong figure from the vault would spend someone else's deposit.
fn redeem_from_vault(env: &Env, id: u32) -> i128 {
    let config = storage::config(env);
    let escrow = env.current_contract_address();
    let token = TokenClient::new(env, &config.token);
    let before = token.balance(&escrow);
    YieldVaultClient::new(env, &config.vault).redeem(&escrow, &id);
    token.balance(&escrow) - before
}

/// Money still in the escrow once the lease has ended.
fn held(agreement: &Agreement) -> i128 {
    agreement.terms.deposit + agreement.yield_amount
        - agreement.paid_to_tenant
        - agreement.paid_to_landlord
}

fn contested(agreement: &Agreement) -> i128 {
    agreement
        .items
        .iter()
        .map(|item| item.claimed - item.accepted)
        .sum()
}

fn open_dispute(env: &Env, id: u32, agreement: &mut Agreement) {
    agreement.status = Status::Disputed;
    agreement.deadline = env.ledger().timestamp() + agreement.terms.windows.decision;
    events::Disputed {
        id,
        contested: contested(agreement),
        deadline: agreement.deadline,
    }
    .publish(env);
}

fn settle(env: &Env, id: u32, agreement: &mut Agreement) {
    agreement.status = Status::Settled;
    agreement.deadline = 0;
    events::Settled {
        id,
        paid_to_tenant: agreement.paid_to_tenant,
        paid_to_landlord: agreement.paid_to_landlord,
    }
    .publish(env);
}

fn pay_tenant(env: &Env, agreement: &mut Agreement, amount: i128) {
    agreement.paid_to_tenant += amount;
    pay(env, &agreement.terms.tenant, amount);
}

fn pay_landlord(env: &Env, agreement: &mut Agreement, amount: i128) {
    agreement.paid_to_landlord += amount;
    pay(env, &agreement.terms.landlord, amount);
}

fn pay(env: &Env, to: &Address, amount: i128) {
    if amount > 0 {
        TokenClient::new(env, &storage::config(env).token).transfer(
            &env.current_contract_address(),
            to,
            &amount,
        );
    }
}
