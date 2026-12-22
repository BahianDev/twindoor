use soroban_sdk::{contractevent, Address, BytesN};

use crate::Status;

#[contractevent]
pub struct Created {
    #[topic]
    pub id: u32,
    pub landlord: Address,
    pub tenant: Address,
    pub resolver: Address,
    pub deposit: i128,
}

#[contractevent]
pub struct Cancelled {
    #[topic]
    pub id: u32,
}

#[contractevent]
pub struct Activated {
    #[topic]
    pub id: u32,
    pub entry_notes: Option<BytesN<32>>,
}

#[contractevent]
pub struct EndRequested {
    #[topic]
    pub id: u32,
    pub by: Address,
}

#[contractevent]
pub struct Closing {
    #[topic]
    pub id: u32,
    pub yield_amount: i128,
    pub deadline: u64,
}

#[contractevent]
pub struct ExitInspectionRecorded {
    #[topic]
    pub id: u32,
    pub by: Address,
    pub hash: BytesN<32>,
}

#[contractevent]
pub struct Proposed {
    #[topic]
    pub id: u32,
    pub claimed: i128,
    pub deadline: u64,
}

#[contractevent]
pub struct Responded {
    #[topic]
    pub id: u32,
    pub accepted: i128,
}

#[contractevent]
pub struct Disputed {
    #[topic]
    pub id: u32,
    pub contested: i128,
    pub deadline: u64,
}

#[contractevent]
pub struct Decided {
    #[topic]
    pub id: u32,
    pub awarded: i128,
    pub rationale: BytesN<32>,
}

/// A deadline was missed while the agreement was in `missed`.
#[contractevent]
pub struct TimedOut {
    #[topic]
    pub id: u32,
    pub missed: Status,
}

#[contractevent]
pub struct Settled {
    #[topic]
    pub id: u32,
    pub paid_to_tenant: i128,
    pub paid_to_landlord: i128,
}
