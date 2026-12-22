use soroban_sdk::{contracttype, Address, BytesN, Vec};

/// Lifecycle of an agreement. Money is only held between `Active` and `Settled`.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Status {
    /// Terms published by the landlord; no money held yet.
    Created = 0,
    /// Tenant accepted the entry inspection and deposited, in one transaction.
    Active = 1,
    /// Lease ended; waiting for the landlord to propose deductions.
    Closing = 2,
    /// Deductions proposed; waiting for the tenant to answer.
    Proposed = 3,
    /// Something is contested; waiting for the appointed third party.
    Disputed = 4,
    /// Everything has been paid out.
    Settled = 5,
    /// Cancelled by the landlord before any deposit.
    Cancelled = 6,
}

/// Closed list, so no free text ever reaches the ledger.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Category {
    Painting = 0,
    Cleaning = 1,
    Damage = 2,
    UnpaidRent = 3,
    Other = 4,
}

/// How long each side has to act, in seconds.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Windows {
    pub proposal: u64,
    pub response: u64,
    pub decision: u64,
}

/// Immutable once created. Amounts are in the token's smallest unit.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Terms {
    pub landlord: Address,
    pub tenant: Address,
    pub resolver: Address,
    pub monthly_rent: i128,
    pub deposit: i128,
    /// Unix timestamp from which either side may end the lease alone.
    pub end_date: u64,
    pub windows: Windows,
    /// Salted SHA-256 of the entry inspection manifest.
    pub entry_inspection: BytesN<32>,
}

/// A deduction as submitted by the landlord.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claim {
    pub category: Category,
    pub amount: i128,
    /// Salted SHA-256 of the evidence manifest. All zeroes is rejected.
    pub evidence: BytesN<32>,
}

/// The tenant's answer to one deduction.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Answer {
    /// Amount the tenant agrees to pay, from zero to the claimed amount.
    pub accepted: i128,
    /// Salted SHA-256 of the tenant's own evidence, if any.
    pub counter_evidence: Option<BytesN<32>>,
}

/// One side's record of the property at move-out. Written once, never changed.
/// (`Option<ExitInspection>` would be clearer, but the SDK cannot build a
/// `contracttype` with an optional struct when test utilities are on.)
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExitInspection {
    /// `None` until this side records it.
    pub hash: Option<BytesN<32>>,
    /// Unix timestamp; 0 until recorded.
    pub recorded_at: u64,
}

/// A deduction as it moves through answer and decision.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Item {
    pub category: Category,
    pub claimed: i128,
    pub evidence: BytesN<32>,
    /// What the tenant agreed to pay; 0 until answered.
    pub accepted: i128,
    /// Final amount for the landlord; equals `accepted` until decided.
    pub awarded: i128,
    pub counter_evidence: Option<BytesN<32>>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Agreement {
    pub terms: Terms,
    pub status: Status,
    pub activated_at: u64,
    /// Tenant's optional reservations about the entry inspection.
    pub entry_notes: Option<BytesN<32>>,
    pub landlord_wants_end: bool,
    pub tenant_wants_end: bool,
    /// When the pending action expires; 0 when nothing is pending.
    pub deadline: u64,
    /// Yield redeemed from the vault. Always belongs to the tenant.
    pub yield_amount: i128,
    pub items: Vec<Item>,
    pub landlord_exit: ExitInspection,
    pub tenant_exit: ExitInspection,
    /// Salted SHA-256 of the third party's written reasons.
    pub rationale: Option<BytesN<32>>,
    pub paid_to_tenant: i128,
    pub paid_to_landlord: i128,
}
