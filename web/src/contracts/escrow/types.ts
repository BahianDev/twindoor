import {Address} from '@stellar/stellar-sdk';

    /**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "NotFound" },
  /**
   * The agreement is not in the state this action needs.
   */
  2 : { message: "WrongStatus" },
  /**
   * Landlord, tenant and third party must be three different addresses.
   */
  3 : { message: "RolesNotDistinct" },
  4 : { message: "InvalidAmount" },
  /**
   * Deposit is above three monthly rents.
   */
  5 : { message: "DepositAboveCap" },
  6 : { message: "WindowTooShort" },
  7 : { message: "EndDateInPast" },
  8 : { message: "EmptyHash" },
  /**
   * The tenant signed a different inspection than the one in the terms.
   */
  9 : { message: "InspectionMismatch" },
  /**
   * Caller is neither the landlord nor the tenant.
   */
  10 : { message: "NotAParty" },
  11 : { message: "TooManyItems" },
  12 : { message: "ClaimsAboveDeposit" },
  /**
   * One value per item is required.
   */
  13 : { message: "LengthMismatch" },
  /**
   * Accepted or awarded value is outside the allowed range.
   */
  14 : { message: "OutOfRange" },
  /**
   * The deadline has not passed yet.
   */
  15 : { message: "TooEarly" },
  /**
   * This side already asked to end the lease.
   */
  16 : { message: "AlreadyRequested" },
  /**
   * This side already recorded its exit inspection.
   */
  17 : { message: "InspectionAlreadyRecorded" },
  /**
   * A window this long could lock the money for good.
   */
  18 : { message: "WindowTooLong" },
  19 : { message: "EndDateTooFar" },
  /**
   * The vault paid back less than the deposit it was given.
   */
  20 : { message: "VaultShortfall" }
}

/**
 * A deduction as it moves through answer and decision.
 */
export interface Item {
  /**
   * What the tenant agreed to pay; 0 until answered.
   */
  accepted: bigint;
  /**
   * Final amount for the landlord; equals `accepted` until decided.
   */
  awarded: bigint;
  category: Category;
  claimed: bigint;
  counter_evidence: Uint8Array | null;
  evidence: Uint8Array;
}

/**
 * A deduction as submitted by the landlord.
 */
export interface Claim {
  amount: bigint;
  category: Category;
  /**
   * Salted SHA-256 of the evidence manifest. All zeroes is rejected.
   */
  evidence: Uint8Array;
}

/**
 * Immutable once created. Amounts are in the token's smallest unit.
 */
export interface Terms {
  deposit: bigint;
  /**
   * Unix timestamp from which either side may end the lease alone.
   */
  end_date: bigint;
  /**
   * Salted SHA-256 of the entry inspection manifest.
   */
  entry_inspection: Uint8Array;
  landlord: string;
  monthly_rent: bigint;
  resolver: string;
  tenant: string;
  windows: Windows;
}

/**
 * The tenant's answer to one deduction.
 */
export interface Answer {
  /**
   * Amount the tenant agrees to pay, from zero to the claimed amount.
   */
  accepted: bigint;
  /**
   * Salted SHA-256 of the tenant's own evidence, if any.
   */
  counter_evidence: Uint8Array | null;
}

/**
 * Lifecycle of an agreement. Money is only held between `Active` and `Settled`.
 */
export enum Status {
  /**
   * Terms published by the landlord; no money held yet.
   */
  Created = 0,
  /**
   * Tenant accepted the entry inspection and deposited, in one transaction.
   */
  Active = 1,
  /**
   * Lease ended; waiting for the landlord to propose deductions.
   */
  Closing = 2,
  /**
   * Deductions proposed; waiting for the tenant to answer.
   */
  Proposed = 3,
  /**
   * Something is contested; waiting for the appointed third party.
   */
  Disputed = 4,
  /**
   * Everything has been paid out.
   */
  Settled = 5,
  /**
   * Cancelled by the landlord before any deposit.
   */
  Cancelled = 6
}

/**
 * How long each side has to act, in seconds.
 */
export interface Windows {
  decision: bigint;
  proposal: bigint;
  response: bigint;
}

/**
 * Closed list, so no free text ever reaches the ledger.
 */
export enum Category {
  /**
   * Enum Case: Painting
   */
  Painting = 0,
  /**
   * Enum Case: Cleaning
   */
  Cleaning = 1,
  /**
   * Enum Case: Damage
   */
  Damage = 2,
  /**
   * Enum Case: UnpaidRent
   */
  UnpaidRent = 3,
  /**
   * Enum Case: Other
   */
  Other = 4
}

/**
 * Struct: Agreement
 */
export interface Agreement {
  activated_at: bigint;
  /**
   * When the pending action expires; 0 when nothing is pending.
   */
  deadline: bigint;
  /**
   * Tenant's optional reservations about the entry inspection.
   */
  entry_notes: Uint8Array | null;
  items: Array<Item>;
  landlord_exit: ExitInspection;
  landlord_wants_end: boolean;
  paid_to_landlord: bigint;
  paid_to_tenant: bigint;
  /**
   * Salted SHA-256 of the third party's written reasons.
   */
  rationale: Uint8Array | null;
  status: Status;
  tenant_exit: ExitInspection;
  tenant_wants_end: boolean;
  terms: Terms;
  /**
   * Yield redeemed from the vault. Always belongs to the tenant.
   */
  yield_amount: bigint;
}

/**
 * One side's record of the property at move-out. Written once, never changed.
 * (`Option<ExitInspection>` would be clearer, but the SDK cannot build a
 * `contracttype` with an optional struct when test utilities are on.)
 */
export interface ExitInspection {
  /**
   * `None` until this side records it.
   */
  hash: Uint8Array | null;
  /**
   * Unix timestamp; 0 until recorded.
   */
  recorded_at: bigint;
}

/**
 * Event: Closing
 */
export interface ClosingEvent {
  name: "Closing";
  data: {
    id: number;
    yield_amount?: bigint;
    deadline?: bigint;
  };
}

/**
 * Event: Created
 */
export interface CreatedEvent {
  name: "Created";
  data: {
    id: number;
    landlord?: string;
    tenant?: string;
    resolver?: string;
    deposit?: bigint;
  };
}

/**
 * Event: Decided
 */
export interface DecidedEvent {
  name: "Decided";
  data: {
    id: number;
    awarded?: bigint;
    rationale?: Uint8Array;
  };
}

/**
 * Event: Settled
 */
export interface SettledEvent {
  name: "Settled";
  data: {
    id: number;
    paid_to_tenant?: bigint;
    paid_to_landlord?: bigint;
  };
}

/**
 * Event: Disputed
 */
export interface DisputedEvent {
  name: "Disputed";
  data: {
    id: number;
    contested?: bigint;
    deadline?: bigint;
  };
}

/**
 * Event: Proposed
 */
export interface ProposedEvent {
  name: "Proposed";
  data: {
    id: number;
    claimed?: bigint;
    deadline?: bigint;
  };
}

/**
 * A deadline was missed while the agreement was in `missed`.
 */
export interface TimedOutEvent {
  name: "TimedOut";
  data: {
    id: number;
    missed?: Status;
  };
}

/**
 * Event: Activated
 */
export interface ActivatedEvent {
  name: "Activated";
  data: {
    id: number;
    entry_notes?: Uint8Array | null;
  };
}

/**
 * Event: Cancelled
 */
export interface CancelledEvent {
  name: "Cancelled";
  data: {
    id: number;
  };
}

/**
 * Event: Responded
 */
export interface RespondedEvent {
  name: "Responded";
  data: {
    id: number;
    accepted?: bigint;
  };
}

/**
 * Event: EndRequested
 */
export interface EndRequestedEvent {
  name: "EndRequested";
  data: {
    id: number;
    by?: string;
  };
}

/**
 * Event: ExitInspectionRecorded
 */
export interface ExitInspectionRecordedEvent {
  name: "ExitInspectionRecorded";
  data: {
    id: number;
    by?: string;
    hash?: Uint8Array;
  };
}
    export type ContractEvent = ClosingEvent | CreatedEvent | DecidedEvent | SettledEvent | DisputedEvent | ProposedEvent | TimedOutEvent | ActivatedEvent | CancelledEvent | RespondedEvent | EndRequestedEvent | ExitInspectionRecordedEvent;
    