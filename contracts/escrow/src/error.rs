use soroban_sdk::contracterror;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotFound = 1,
    /// The agreement is not in the state this action needs.
    WrongStatus = 2,
    /// Landlord, tenant and third party must be three different addresses.
    RolesNotDistinct = 3,
    InvalidAmount = 4,
    /// Deposit is above three monthly rents.
    DepositAboveCap = 5,
    WindowTooShort = 6,
    EndDateInPast = 7,
    EmptyHash = 8,
    /// The tenant signed a different inspection than the one in the terms.
    InspectionMismatch = 9,
    /// Caller is neither the landlord nor the tenant.
    NotAParty = 10,
    TooManyItems = 11,
    ClaimsAboveDeposit = 12,
    /// One value per item is required.
    LengthMismatch = 13,
    /// Accepted or awarded value is outside the allowed range.
    OutOfRange = 14,
    /// The deadline has not passed yet.
    TooEarly = 15,
    /// This side already asked to end the lease.
    AlreadyRequested = 16,
    /// This side already recorded its exit inspection.
    InspectionAlreadyRecorded = 17,
    /// A window this long could lock the money for good.
    WindowTooLong = 18,
    EndDateTooFar = 19,
    /// The vault paid back less than the deposit it was given.
    VaultShortfall = 20,
}
