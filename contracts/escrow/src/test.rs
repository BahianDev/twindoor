//! Every privileged call here is signed for that exact function and arguments,
//! so a missing or misplaced `require_auth` makes a test fail.
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{
        storage::Persistent, Address as _, EnvTestConfig, Ledger, MockAuth, MockAuthInvoke,
    },
    Symbol, Val,
};
use test_token::{TestToken, TestTokenClient};
use vault::{Vault, VaultClient};

mod faulty_vault;
mod history;
mod wrong_stage;

const UNIT: i128 = 10_000_000;
const RENT: i128 = 1_500 * UNIT;
const DEPOSIT: i128 = 4_500 * UNIT;
const RESERVE: i128 = 1_000 * UNIT;
const START: u64 = 1_800_000_000;
const LEASE: u64 = 60;
const PROPOSAL: u64 = 10 * DAY;
const RESPONSE: u64 = 11 * DAY;
const DECISION: u64 = 15 * DAY;

type Answered<T, E> = Result<Result<T, E>, Result<Error, soroban_sdk::InvokeError>>;

fn error<T, E>(result: Answered<T, E>) -> Error {
    match result {
        Err(Ok(error)) => error,
        _ => panic!("expected a contract error"),
    }
}

struct Setup {
    env: Env,
    escrow: EscrowClient<'static>,
    vault: VaultClient<'static>,
    token: TestTokenClient<'static>,
    landlord: Address,
    tenant: Address,
    resolver: Address,
}

fn new_env() -> Env {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.ledger().set_timestamp(START);
    env
}

fn setup_with_reserve(reserve: i128) -> Setup {
    let env = new_env();
    let token = env.register(TestToken, ());
    let vault = env.register(Vault, (&token,));
    if reserve > 0 {
        TestTokenClient::new(&env, &token).mint(&vault, &reserve);
    }
    setup_with_vault(env, &token, &vault)
}

fn setup_with_vault(env: Env, token: &Address, vault: &Address) -> Setup {
    let token = TestTokenClient::new(&env, token);
    let vault = VaultClient::new(&env, vault);
    let escrow = EscrowClient::new(
        &env,
        &env.register(Escrow, (&token.address, &vault.address, 60_u64)),
    );
    let [landlord, tenant, resolver] = core::array::from_fn(|_| Address::generate(&env));
    token.mint(&tenant, &DEPOSIT);
    Setup {
        env,
        escrow,
        vault,
        token,
        landlord,
        tenant,
        resolver,
    }
}

fn setup() -> Setup {
    setup_with_reserve(RESERVE)
}

impl Setup {
    fn hash(&self, byte: u8) -> BytesN<32> {
        BytesN::from_array(&self.env, &[byte; 32])
    }

    fn terms(&self) -> Terms {
        Terms {
            landlord: self.landlord.clone(),
            tenant: self.tenant.clone(),
            resolver: self.resolver.clone(),
            monthly_rent: RENT,
            deposit: DEPOSIT,
            end_date: self.env.ledger().timestamp() + LEASE,
            windows: Windows {
                proposal: PROPOSAL,
                response: RESPONSE,
                decision: DECISION,
            },
            entry_inspection: self.hash(1),
        }
    }

    fn claims(&self, amounts: &[i128]) -> Vec<Claim> {
        let mut claims = Vec::new(&self.env);
        for amount in amounts {
            claims.push_back(Claim {
                category: Category::Painting,
                amount: *amount,
                evidence: self.hash(2),
            });
        }
        claims
    }

    fn answers(&self, amounts: &[i128]) -> Vec<Answer> {
        let mut answers = Vec::new(&self.env);
        for accepted in amounts {
            answers.push_back(Answer {
                accepted: *accepted,
                counter_evidence: None,
            });
        }
        answers
    }

    fn amounts(&self, amounts: &[i128]) -> Vec<i128> {
        Vec::from_slice(&self.env, amounts)
    }

    fn wait(&self, seconds: u64) {
        self.env
            .ledger()
            .with_mut(|ledger| ledger.timestamp += seconds);
    }

    /// Lets `who` make this one call and nothing else.
    fn sign(&self, who: &Address, fn_name: &str, args: Vec<Val>) {
        self.sign_with(who, fn_name, args, &[]);
    }

    fn sign_with(&self, who: &Address, fn_name: &str, args: Vec<Val>, sub: &[MockAuthInvoke]) {
        self.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke {
                contract: &self.escrow.address,
                fn_name,
                args,
                sub_invokes: sub,
            },
        }]);
    }

    fn try_create(&self, terms: &Terms) -> Result<u32, Error> {
        self.sign(&terms.landlord, "create", (terms,).into_val(&self.env));
        match self.escrow.try_create(terms) {
            Ok(id) => Ok(id.unwrap()),
            other => Err(error(other)),
        }
    }

    fn sign_accept(&self, who: &Address, id: u32) {
        let transfer = MockAuthInvoke {
            contract: &self.token.address,
            fn_name: "transfer",
            args: (who, &self.escrow.address, DEPOSIT).into_val(&self.env),
            sub_invokes: &[],
        };
        let notes: Option<BytesN<32>> = None;
        let args = (id, self.hash(1), notes).into_val(&self.env);
        self.sign_with(who, "accept", args, &[transfer]);
    }

    fn request_end(&self, id: u32, who: &Address) -> Status {
        self.sign(who, "request_end", (id, who).into_val(&self.env));
        self.escrow.request_end(&id, who)
    }

    fn record_exit(&self, id: u32, who: &Address, hash: &BytesN<32>) -> Result<(), Error> {
        let args = (id, who, hash).into_val(&self.env);
        self.sign(who, "record_exit_inspection", args);
        match self.escrow.try_record_exit_inspection(&id, who, hash) {
            Ok(_) => Ok(()),
            other => Err(error(other)),
        }
    }

    fn propose(&self, id: u32, claims: &Vec<Claim>) -> Status {
        self.sign(&self.landlord, "propose", (id, claims).into_val(&self.env));
        self.escrow.propose(&id, claims)
    }

    fn respond(&self, id: u32, answers: &Vec<Answer>) -> Status {
        self.sign(&self.tenant, "respond", (id, answers).into_val(&self.env));
        self.escrow.respond(&id, answers)
    }

    fn decide(&self, id: u32, awarded: &Vec<i128>) {
        let args = (id, awarded, self.hash(9)).into_val(&self.env);
        self.sign(&self.resolver, "decide", args);
        self.escrow.decide(&id, awarded, &self.hash(9));
    }

    /// A stranger with no signature at all.
    fn timeout(&self, id: u32) -> Result<Status, Error> {
        self.env.set_auths(&[]);
        match self.escrow.try_execute_timeout(&id) {
            Ok(status) => Ok(status.unwrap()),
            other => Err(error(other)),
        }
    }

    fn active(&self) -> u32 {
        let id = self.try_create(&self.terms()).unwrap();
        self.sign_accept(&self.tenant, id);
        self.escrow.accept(&id, &self.hash(1), &None);
        id
    }

    fn closing(&self) -> u32 {
        let id = self.active();
        self.wait(LEASE);
        assert_eq!(self.request_end(id, &self.tenant), Status::Closing);
        id
    }

    fn proposed(&self, claims: &[i128]) -> u32 {
        let id = self.closing();
        assert_eq!(self.propose(id, &self.claims(claims)), Status::Proposed);
        id
    }

    fn disputed(&self, claims: &[i128], accepted: &[i128]) -> u32 {
        let id = self.proposed(claims);
        let status = self.respond(id, &self.answers(accepted));
        assert_eq!(status, Status::Disputed);
        id
    }

    fn balances(&self) -> (i128, i128) {
        (
            self.token.balance(&self.tenant),
            self.token.balance(&self.landlord),
        )
    }

    /// Everything redeemed was paid, nothing is left, and the yield is the tenant's.
    fn assert_settled(&self, id: u32, to_landlord: i128) {
        let agreement = self.escrow.get(&id);
        let earned = agreement.yield_amount;
        assert_eq!(agreement.status, Status::Settled);
        assert_eq!(agreement.deadline, 0);
        assert_eq!(agreement.paid_to_landlord, to_landlord);
        assert_eq!(agreement.paid_to_tenant, DEPOSIT - to_landlord + earned);
        assert_eq!(
            self.balances(),
            (DEPOSIT - to_landlord + earned, to_landlord)
        );
        assert_eq!(self.escrow.current_value(&id), 0);
        assert_eq!(self.token.balance(&self.escrow.address), 0);
        assert_eq!(
            self.token.balance(&self.vault.address),
            self.vault.reserve()
        );
        // Settled is final.
        assert_eq!(self.timeout(id), Err(Error::WrongStatus));
    }
}

/// 60 simulated days at 6% a year on the deposit.
const YIELD: i128 = DEPOSIT * 6 * 60 / 36_500;

// ---- Outcomes ----

#[test]
fn demo_script_pays_the_exact_amounts() {
    let s = setup();
    let id = s.active();
    assert_eq!(s.balances(), (0, 0));
    s.wait(LEASE / 2);
    assert!(s.escrow.current_value(&id) > DEPOSIT);

    // Both sides end it before the end date.
    assert_eq!(s.request_end(id, &s.landlord), Status::Active);
    assert_eq!(s.request_end(id, &s.tenant), Status::Closing);
    let earned = s.escrow.get(&id).yield_amount;
    assert_eq!(earned, DEPOSIT * 6 * 30 / 36_500);
    s.record_exit(id, &s.landlord, &s.hash(3)).unwrap();
    s.record_exit(id, &s.tenant, &s.hash(4)).unwrap();

    s.propose(id, &s.claims(&[1_200 * UNIT, 300 * UNIT]));
    assert_eq!(s.balances(), (3_000 * UNIT + earned, 0));

    let mut answers = s.answers(&[200 * UNIT, 300 * UNIT]);
    answers.set(
        0,
        Answer {
            accepted: 200 * UNIT,
            counter_evidence: Some(s.hash(5)),
        },
    );
    assert_eq!(s.respond(id, &answers), Status::Disputed);
    assert_eq!(s.balances().1, 500 * UNIT);
    assert_eq!(s.escrow.current_value(&id), 1_000 * UNIT);

    s.decide(id, &s.amounts(&[200 * UNIT, 300 * UNIT]));
    assert_eq!(s.balances(), (4_000 * UNIT + earned, 500 * UNIT));
    s.assert_settled(id, 500 * UNIT);

    let agreement = s.escrow.get(&id);
    assert_eq!(agreement.activated_at, START);
    assert_eq!(agreement.rationale, Some(s.hash(9)));
    assert_eq!(agreement.landlord_exit.hash, Some(s.hash(3)));
    assert_eq!(agreement.tenant_exit.hash, Some(s.hash(4)));
}

/// Claimed, accepted and awarded amounts of each item.
fn amounts_per_item(s: &Setup, id: u32) -> std::vec::Vec<(i128, i128, i128)> {
    let items = s.escrow.get(&id).items;
    items
        .iter()
        .map(|item| (item.claimed, item.accepted, item.awarded))
        .collect()
}

#[test]
fn each_item_keeps_its_own_record() {
    let s = setup();
    let id = s.closing();
    let mut claims = s.claims(&[100, 200]);
    let faucet = Claim {
        category: Category::Damage,
        amount: 200,
        evidence: s.hash(6),
    };
    claims.set(1, faucet);
    s.propose(id, &claims);
    assert_eq!(amounts_per_item(&s, id), [(100, 0, 0), (200, 0, 0)]);

    let mut answers = s.answers(&[20, 150]);
    let disagreement = Answer {
        accepted: 20,
        counter_evidence: Some(s.hash(5)),
    };
    answers.set(0, disagreement);
    s.respond(id, &answers);
    assert_eq!(amounts_per_item(&s, id), [(100, 20, 20), (200, 150, 150)]);

    s.decide(id, &s.amounts(&[90, 150]));
    assert_eq!(amounts_per_item(&s, id), [(100, 20, 90), (200, 150, 150)]);

    let items = s.escrow.get(&id).items;
    let (first, second) = (items.get(0).unwrap(), items.get(1).unwrap());
    assert_eq!(first.category, Category::Painting);
    assert_eq!(first.evidence, s.hash(2));
    assert_eq!(first.counter_evidence, Some(s.hash(5)));
    assert_eq!(second.category, Category::Damage);
    assert_eq!(second.evidence, s.hash(6));
    assert_eq!(second.counter_evidence, None);
}

#[test]
fn no_deductions_returns_everything() {
    let s = setup();
    let id = s.closing();
    assert_eq!(s.propose(id, &s.claims(&[])), Status::Settled);
    assert_eq!(s.escrow.get(&id).yield_amount, YIELD);
    s.assert_settled(id, 0);
}

#[test]
fn full_acceptance_settles_without_the_third_party() {
    let s = setup();
    let id = s.proposed(&[1_200 * UNIT, 300 * UNIT]);
    let answers = s.answers(&[1_200 * UNIT, 300 * UNIT]);
    assert_eq!(s.respond(id, &answers), Status::Settled);
    s.assert_settled(id, 1_500 * UNIT);
}

#[test]
fn claiming_the_whole_deposit_never_touches_the_yield() {
    let s = setup();
    let id = s.proposed(&[DEPOSIT]);
    assert_eq!(s.balances(), (YIELD, 0));
    assert_eq!(s.respond(id, &s.answers(&[DEPOSIT])), Status::Settled);
    s.assert_settled(id, DEPOSIT);
}

#[test]
fn third_party_can_split_or_award_everything() {
    for awarded in [0, 1, 700 * UNIT, 1_200 * UNIT] {
        let s = setup();
        let id = s.disputed(&[1_200 * UNIT], &[0]);
        s.decide(id, &s.amounts(&[awarded]));
        s.assert_settled(id, awarded);
    }
}

#[test]
fn empty_reserve_still_returns_the_principal() {
    let s = setup_with_reserve(0);
    let id = s.disputed(&[1_000 * UNIT], &[400 * UNIT]);
    assert_eq!(s.escrow.get(&id).yield_amount, 0);
    s.decide(id, &s.amounts(&[600 * UNIT]));
    s.assert_settled(id, 600 * UNIT);
}

#[test]
fn agreements_do_not_share_money() {
    let s = setup();
    let first = s.active();
    s.token.mint(&s.tenant, &DEPOSIT);
    let second = s.active();
    s.wait(LEASE);
    s.request_end(first, &s.landlord);
    s.propose(first, &s.claims(&[]));
    assert_eq!(s.escrow.current_value(&first), 0);
    assert_eq!(s.escrow.current_value(&second), DEPOSIT + YIELD);
    assert_eq!(s.vault.reserve(), RESERVE - YIELD);
}

// ---- Silence ----

#[test]
fn silent_landlord_returns_everything() {
    let s = setup();
    let id = s.closing();
    s.wait(PROPOSAL - 1);
    assert_eq!(s.timeout(id), Err(Error::TooEarly));
    s.wait(1);
    assert_eq!(s.timeout(id), Ok(Status::Settled));
    assert!(s.escrow.get(&id).landlord_exit.hash.is_none());
    s.assert_settled(id, 0);
}

#[test]
fn silent_tenant_sends_every_item_to_the_third_party() {
    let s = setup();
    let id = s.proposed(&[1_200 * UNIT, 300 * UNIT]);
    s.wait(RESPONSE - 1);
    assert_eq!(s.timeout(id), Err(Error::TooEarly));
    s.wait(1);
    assert_eq!(s.timeout(id), Ok(Status::Disputed));
    assert_eq!(s.balances().1, 0);
    assert_eq!(s.escrow.current_value(&id), 1_500 * UNIT);
    assert!(s.escrow.get(&id).tenant_exit.hash.is_none());

    // The third party gets a full window of its own.
    s.wait(DECISION - 1);
    assert_eq!(s.timeout(id), Err(Error::TooEarly));
    s.decide(id, &s.amounts(&[0, 300 * UNIT]));
    s.assert_settled(id, 300 * UNIT);
}

#[test]
fn silent_third_party_returns_what_is_contested() {
    let s = setup();
    let id = s.disputed(&[1_200 * UNIT, 300 * UNIT], &[200 * UNIT, 300 * UNIT]);
    s.wait(DECISION - 1);
    assert_eq!(s.timeout(id), Err(Error::TooEarly));
    s.wait(1);
    assert_eq!(s.timeout(id), Ok(Status::Settled));
    s.assert_settled(id, 500 * UNIT);
}

#[test]
fn everyone_silent_returns_everything() {
    let s = setup();
    let id = s.proposed(&[DEPOSIT]);
    s.wait(RESPONSE);
    s.timeout(id).unwrap();
    s.wait(DECISION);
    s.timeout(id).unwrap();
    s.assert_settled(id, 0);
}

#[test]
fn silence_after_exit_inspections_has_the_same_outcome() {
    let s = setup();
    let id = s.closing();
    s.record_exit(id, &s.landlord, &s.hash(3)).unwrap();
    s.record_exit(id, &s.tenant, &s.hash(4)).unwrap();
    s.wait(PROPOSAL);
    assert_eq!(s.timeout(id), Ok(Status::Settled));
    s.assert_settled(id, 0);
}

#[test]
fn late_action_counts_until_someone_executes_the_timeout() {
    let s = setup();
    let id = s.closing();
    s.wait(PROPOSAL + DAY);
    assert_eq!(s.propose(id, &s.claims(&[500 * UNIT])), Status::Proposed);
    s.wait(RESPONSE + DAY);
    assert_eq!(s.respond(id, &s.answers(&[0])), Status::Disputed);
    s.wait(DECISION + DAY);
    s.decide(id, &s.amounts(&[500 * UNIT]));
    s.assert_settled(id, 500 * UNIT);
}

#[test]
fn no_timeout_without_a_pending_action() {
    let s = setup();
    assert_eq!(s.timeout(99), Err(Error::NotFound));
    let id = s.try_create(&s.terms()).unwrap();
    s.wait(1_000 * DAY);
    assert_eq!(s.timeout(id), Err(Error::WrongStatus));
    let id = s.active();
    s.wait(1_000 * DAY);
    assert_eq!(s.timeout(id), Err(Error::WrongStatus));
}

// ---- Terms ----

#[test]
fn rejects_invalid_terms() {
    type Change = fn(&Setup, &mut Terms);
    let cases: [(Error, Change); 15] = [
        (Error::RolesNotDistinct, |s, t| {
            t.tenant = s.landlord.clone()
        }),
        (Error::RolesNotDistinct, |s, t| {
            t.resolver = s.landlord.clone()
        }),
        (Error::RolesNotDistinct, |s, t| {
            t.resolver = s.tenant.clone()
        }),
        (Error::DepositAboveCap, |_, t| t.deposit = RENT * 3 + 1),
        (Error::InvalidAmount, |_, t| t.deposit = 0),
        (Error::InvalidAmount, |_, t| t.deposit = -1),
        (Error::InvalidAmount, |_, t| t.monthly_rent = 0),
        (Error::WindowTooShort, |_, t| t.windows.proposal = 59),
        (Error::WindowTooShort, |_, t| t.windows.response = 59),
        (Error::WindowTooShort, |_, t| t.windows.decision = 59),
        (Error::WindowTooLong, |_, t| {
            t.windows.decision = MAX_WINDOW + 1
        }),
        (Error::WindowTooLong, |_, t| t.windows.proposal = u64::MAX),
        (Error::EndDateInPast, |_, t| t.end_date = START),
        (Error::EndDateTooFar, |_, t| t.end_date = u64::MAX),
        (Error::EmptyHash, |s, t| t.entry_inspection = s.hash(0)),
    ];
    let s = setup();
    for (expected, change) in cases {
        let mut terms = s.terms();
        change(&s, &mut terms);
        assert_eq!(s.try_create(&terms), Err(expected));
    }
    // The limits themselves are allowed, and failed attempts used no id.
    let mut terms = s.terms();
    terms.deposit = RENT * 3;
    terms.windows.proposal = 60;
    terms.windows.decision = MAX_WINDOW;
    terms.end_date = START + MAX_LEASE;
    assert_eq!(s.try_create(&terms), Ok(1));
    assert_eq!(s.escrow.min_window(), 60);
}

#[test]
fn landlord_cancels_only_before_the_deposit() {
    let s = setup();
    let id = s.try_create(&s.terms()).unwrap();
    s.sign(&s.landlord, "cancel", (id,).into_val(&s.env));
    s.escrow.cancel(&id);
    assert_eq!(s.escrow.get(&id).status, Status::Cancelled);
    s.sign_accept(&s.tenant, id);
    assert_eq!(
        error(s.escrow.try_accept(&id, &s.hash(1), &None)),
        Error::WrongStatus
    );

    let id = s.active();
    s.sign(&s.landlord, "cancel", (id,).into_val(&s.env));
    assert_eq!(error(s.escrow.try_cancel(&id)), Error::WrongStatus);
}

#[test]
fn tenant_must_sign_the_inspection_in_the_terms() {
    let s = setup();
    let id = s.try_create(&s.terms()).unwrap();
    s.env.mock_all_auths();
    assert_eq!(
        error(s.escrow.try_accept(&id, &s.hash(7), &None)),
        Error::InspectionMismatch
    );
    assert_eq!(
        error(s.escrow.try_accept(&id, &s.hash(1), &Some(s.hash(0)))),
        Error::EmptyHash
    );
    s.escrow.accept(&id, &s.hash(1), &Some(s.hash(8)));
    assert_eq!(s.escrow.get(&id).entry_notes, Some(s.hash(8)));
}

// ---- Ending the lease ----

#[test]
fn ending_early_takes_both_sides() {
    let s = setup();
    let id = s.active();
    assert_eq!(s.request_end(id, &s.tenant), Status::Active);
    s.sign(&s.tenant, "request_end", (id, &s.tenant).into_val(&s.env));
    assert_eq!(
        error(s.escrow.try_request_end(&id, &s.tenant)),
        Error::AlreadyRequested
    );
    // Once the end date arrives, the same side can end it alone.
    s.wait(LEASE);
    assert_eq!(s.request_end(id, &s.tenant), Status::Closing);
}

#[test]
fn outsiders_cannot_end_the_lease() {
    let s = setup();
    let id = s.active();
    s.wait(LEASE);
    let args = (id, &s.resolver).into_val(&s.env);
    s.sign(&s.resolver, "request_end", args);
    assert_eq!(
        error(s.escrow.try_request_end(&id, &s.resolver)),
        Error::NotAParty
    );
}

// ---- Exit inspections ----

#[test]
fn exit_inspection_is_written_once() {
    let s = setup();
    let id = s.closing();
    s.wait(5);
    s.record_exit(id, &s.tenant, &s.hash(4)).unwrap();
    assert_eq!(
        s.record_exit(id, &s.tenant, &s.hash(5)),
        Err(Error::InspectionAlreadyRecorded)
    );
    assert_eq!(
        s.escrow.get(&id).tenant_exit,
        ExitInspection {
            hash: Some(s.hash(4)),
            recorded_at: START + LEASE + 5
        }
    );
}

#[test]
fn exit_inspection_only_in_its_phase() {
    let s = setup();
    let id = s.active();
    for who in [&s.landlord, &s.tenant] {
        assert_eq!(s.record_exit(id, who, &s.hash(3)), Err(Error::WrongStatus));
    }
    s.wait(LEASE);
    s.request_end(id, &s.landlord);
    s.propose(id, &s.claims(&[UNIT]));
    // The landlord's chance ended with the proposal; the tenant's did not.
    assert_eq!(
        s.record_exit(id, &s.landlord, &s.hash(3)),
        Err(Error::WrongStatus)
    );
    let late = s.record_exit(id, &s.tenant, &s.hash(4));
    assert_eq!(late, Ok(()));
    s.respond(id, &s.answers(&[0]));
    assert_eq!(
        s.record_exit(id, &s.tenant, &s.hash(4)),
        Err(Error::WrongStatus)
    );
}

#[test]
fn exit_inspection_rejects_outsiders_and_empty_hashes() {
    let s = setup();
    let id = s.closing();
    assert_eq!(
        s.record_exit(id, &s.resolver, &s.hash(3)),
        Err(Error::NotAParty)
    );
    assert_eq!(
        s.record_exit(id, &s.landlord, &s.hash(0)),
        Err(Error::EmptyHash)
    );
}

// ---- Claims, answers and decisions ----

#[test]
fn rejects_invalid_claims() {
    let s = setup();
    let id = s.closing();
    let mut without_evidence = s.claims(&[UNIT, UNIT]);
    without_evidence.set(
        1,
        Claim {
            category: Category::Damage,
            amount: UNIT,
            evidence: s.hash(0),
        },
    );
    let cases = [
        (s.claims(&[DEPOSIT, 1]), Error::ClaimsAboveDeposit),
        (s.claims(&[i128::MAX, 1]), Error::ClaimsAboveDeposit),
        (s.claims(&[0]), Error::InvalidAmount),
        (s.claims(&[UNIT, -1]), Error::InvalidAmount),
        (s.claims(&[1; 6]), Error::TooManyItems),
        (without_evidence, Error::EmptyHash),
    ];
    for (claims, expected) in cases {
        s.sign(&s.landlord, "propose", (id, &claims).into_val(&s.env));
        assert_eq!(error(s.escrow.try_propose(&id, &claims)), expected);
    }
    assert_eq!(s.propose(id, &s.claims(&[1; 5])), Status::Proposed);
}

#[test]
fn rejects_invalid_answers() {
    let s = setup();
    let id = s.proposed(&[100, 200]);
    let mut empty_hash = s.answers(&[0, 0]);
    empty_hash.set(
        0,
        Answer {
            accepted: 0,
            counter_evidence: Some(s.hash(0)),
        },
    );
    let cases = [
        (s.answers(&[0]), Error::LengthMismatch),
        (s.answers(&[0, 0, 0]), Error::LengthMismatch),
        (s.answers(&[101, 0]), Error::OutOfRange),
        (s.answers(&[0, -1]), Error::OutOfRange),
        (empty_hash, Error::EmptyHash),
    ];
    for (answers, expected) in cases {
        s.sign(&s.tenant, "respond", (id, &answers).into_val(&s.env));
        assert_eq!(error(s.escrow.try_respond(&id, &answers)), expected);
    }
}

#[test]
fn tenant_answers_only_once() {
    let s = setup();
    let id = s.disputed(&[100, 200], &[50, 0]);
    let again = s.answers(&[0, 0]);
    s.sign(&s.tenant, "respond", (id, &again).into_val(&s.env));
    assert_eq!(error(s.escrow.try_respond(&id, &again)), Error::WrongStatus);
}

#[test]
fn rejects_invalid_decisions() {
    let s = setup();
    let id = s.disputed(&[100, 200], &[50, 200]);
    let cases = [
        (s.amounts(&[49, 200]), s.hash(9), Error::OutOfRange),
        (s.amounts(&[101, 200]), s.hash(9), Error::OutOfRange),
        (s.amounts(&[50, 199]), s.hash(9), Error::OutOfRange),
        (s.amounts(&[50]), s.hash(9), Error::LengthMismatch),
        (s.amounts(&[50, 200]), s.hash(0), Error::EmptyHash),
    ];
    for (awarded, rationale, expected) in cases {
        let args = (id, &awarded, &rationale).into_val(&s.env);
        s.sign(&s.resolver, "decide", args);
        let result = s.escrow.try_decide(&id, &awarded, &rationale);
        assert_eq!(error(result), expected);
    }
}

// ---- Authorization ----

/// Runs `call` signed by everyone except `owner`, then unsigned.
fn assert_only(s: &Setup, owner: &Address, fn_name: &str, args: Vec<Val>, call: impl Fn() -> bool) {
    let stranger = Address::generate(&s.env);
    for who in [&s.landlord, &s.tenant, &s.resolver, &stranger] {
        if who != owner {
            s.sign(who, fn_name, args.clone());
            assert!(!call(), "{fn_name} worked without its owner's signature");
        }
    }
    s.env.set_auths(&[]);
    assert!(!call(), "{fn_name} worked unsigned");
}

#[test]
fn each_action_needs_its_own_signature() {
    let s = setup();
    let env = &s.env;
    let terms = s.terms();
    assert_only(&s, &s.landlord, "create", (&terms,).into_val(env), || {
        s.escrow.try_create(&terms).is_ok()
    });

    let id = s.try_create(&terms).unwrap();
    assert_only(&s, &s.landlord, "cancel", (id,).into_val(env), || {
        s.escrow.try_cancel(&id).is_ok()
    });
    for who in [&s.landlord, &s.resolver] {
        s.sign_accept(who, id);
        assert!(s.escrow.try_accept(&id, &s.hash(1), &None).is_err());
    }
    s.sign_accept(&s.tenant, id);
    s.escrow.accept(&id, &s.hash(1), &None);

    s.wait(LEASE);
    for party in [&s.landlord, &s.tenant] {
        let args = (id, party).into_val(env);
        assert_only(&s, party, "request_end", args, || {
            s.escrow.try_request_end(&id, party).is_ok()
        });
    }
    s.request_end(id, &s.tenant);

    let hash = s.hash(3);
    for party in [&s.landlord, &s.tenant] {
        let args = (id, party, &hash).into_val(env);
        assert_only(&s, party, "record_exit_inspection", args, || {
            s.escrow
                .try_record_exit_inspection(&id, party, &hash)
                .is_ok()
        });
    }

    let claims = s.claims(&[100]);
    let args = (id, &claims).into_val(env);
    assert_only(&s, &s.landlord, "propose", args, || {
        s.escrow.try_propose(&id, &claims).is_ok()
    });
    s.propose(id, &claims);

    let answers = s.answers(&[0]);
    let args = (id, &answers).into_val(env);
    assert_only(&s, &s.tenant, "respond", args, || {
        s.escrow.try_respond(&id, &answers).is_ok()
    });
    s.respond(id, &answers);

    let awarded = s.amounts(&[100]);
    let args = (id, &awarded, &hash).into_val(env);
    assert_only(&s, &s.resolver, "decide", args, || {
        s.escrow.try_decide(&id, &awarded, &hash).is_ok()
    });
    s.decide(id, &awarded);
    s.assert_settled(id, 100);
}

// ---- Storage lifetime ----

impl Setup {
    fn ttl(&self, id: u32) -> u32 {
        self.env.as_contract(&self.escrow.address, || {
            let key = storage::DataKey::Agreement(id);
            self.env.storage().persistent().get_ttl(&key)
        })
    }

    /// Lifetime of the money's record inside the vault.
    fn position_ttl(&self, id: u32) -> u32 {
        let position = Symbol::new(&self.env, "Position");
        let key: Val = (position, &self.escrow.address, id).into_val(&self.env);
        self.env.as_contract(&self.vault.address, || {
            self.env.storage().persistent().get_ttl(&key)
        })
    }

    /// Ledgers close every five seconds.
    fn pass_days(&self, days: u32) {
        self.env.ledger().with_mut(|ledger| {
            ledger.sequence_number += days * 17_280;
            ledger.timestamp += u64::from(days) * DAY;
        });
    }
}

#[test]
fn using_an_agreement_close_to_expiry_renews_it() {
    let s = setup();
    let id = s.active();
    s.escrow.keep_alive(&id);
    s.pass_days(28);
    assert_eq!(s.ttl(id), 2 * 17_280);
    s.request_end(id, &s.tenant);
    assert_eq!(s.ttl(id), 30 * 17_280);
}

#[test]
fn keep_alive_carries_a_long_lease() {
    let s = setup();
    let mut terms = s.terms();
    terms.end_date = START + 750 * DAY;
    let id = s.try_create(&terms).unwrap();
    s.sign_accept(&s.tenant, id);
    s.escrow.accept(&id, &s.hash(1), &None);

    // Two years, renewed every 25 days by a stranger.
    s.env.set_auths(&[]);
    s.escrow.keep_alive(&id);
    for _ in 0..30 {
        s.pass_days(25);
        s.escrow.keep_alive(&id);
        assert_eq!(s.ttl(id), 30 * 17_280);
        assert_eq!(s.position_ttl(id), 30 * 17_280);
    }
    s.request_end(id, &s.tenant);
    s.propose(id, &s.claims(&[]));
    assert_eq!(s.escrow.get(&id).yield_amount, DEPOSIT * 6 / 100);
    s.assert_settled(id, 0);
}
