import type { ErrorCode } from './lib/errors'
import type { Role } from './lib/turn'

export const TAGLINE = 'The rental deposit neither side holds alone.'

/** Goes next to every amount of earnings, which would look impossible without it. */
export const FAST_CLOCK = 'simulated, 1 second counts as 1 day'

/** Do not reword. */
export const LEGAL_NOTICE =
  "Demo on the Stellar test network. tBRL is a test token with no value, and the yield is simulated. Brazilian Law 8.245/91 (art. 38, § 2) requires cash rental deposits to be held in a savings account (caderneta de poupança). This app is not such an account, and we do not claim it meets that requirement. The appointed third party's decision only sets how the smart contract splits the funds: it is not a court ruling or arbitration, and it does not stop anyone from going to court. This is not legal advice."

export const ROLE_NAMES: Record<Role, string> = {
  landlord: 'Landlord',
  tenant: 'Tenant',
  resolver: 'Third party',
}

/** In the order of the contract's own codes. */
export const CATEGORIES = ['Painting', 'Cleaning', 'Damage', 'Unpaid rent', 'Other']

export const NEEDS = {
  money: 'Enter an amount, such as 1,500.',
  positive: 'Enter an amount above zero.',
  evidence: 'Add a photo or write a note.',
  tooBig: 'These files are too large to send together. Keep them under 25 MB.',
  tooMany: 'At most 30 photos fit here. Remove some of them.',
}

export const ERRORS: Record<ErrorCode, string> = {
  NotFound: 'This agreement does not exist. Check the link you received.',
  WrongStatus:
    'The agreement has already moved to another step. This page now shows where it stands.',
  RolesNotDistinct: 'The landlord, the tenant and the third party must use different accounts.',
  InvalidAmount: 'One of the amounts is not valid. Use amounts above zero.',
  DepositAboveCap: 'The deposit cannot be more than 3 months of rent.',
  WindowTooShort: 'One of the deadlines is shorter than the agreement allows.',
  EndDateInPast: 'The end date has passed. Choose a date in the future.',
  EmptyHash: 'Photos or notes are missing. Add one of them.',
  InspectionMismatch: 'The move-in photos differ from the ones in the terms. Reload the page.',
  NotAParty: 'This account is not part of this agreement, or cannot do this.',
  TooManyItems: 'You can request at most 5 deductions.',
  ClaimsAboveDeposit: 'The deductions add up to more than the deposit.',
  LengthMismatch: 'One of the deductions has no amount. Fill in all of them.',
  OutOfRange: 'One of the amounts is outside what is still open for that deduction.',
  TooEarly: 'The time to reply has not ended yet. Wait for the countdown.',
  AlreadyRequested: 'You already asked to end the lease. The other side has not yet.',
  InspectionAlreadyRecorded: 'You already added move-out photos, and they cannot be replaced.',
  WindowTooLong: 'One of the deadlines is longer than 90 days, the most the agreement allows.',
  EndDateTooFar: 'The lease is longer than 10 years. Choose a closer date.',
  VaultShortfall:
    'The full deposit cannot be paid out right now, so the lease was not ended. Nothing changed. Try again later.',
  lowBalance: 'Your account does not have enough test money for the deposit.',
  notExecuted: 'The network refused this twice. Nothing changed in the agreement. Try again.',
  notDeployed: 'Twindoor is not available on the test network yet.',
  contractsMissing:
    'The test network was reset, so earlier agreements are gone. Twindoor needs to be set up on it again.',
  friendbot:
    'The service that opens test accounts did not answer after 3 attempts. Wait a minute and try again.',
  packageTooBig: 'These photos are over the 40 MB limit for one file. Use fewer or smaller photos.',
  packageInvalid: 'This is not a Twindoor photo file, or it was damaged. Nothing was added.',
  network: 'Could not reach the network. Check your connection and try again.',
  stillPending: 'The network is slow to confirm. Wait a few seconds before you try again.',
  accountMissing: 'This account is not open on the test network. Open it again from the home page.',
  storage: 'The browser refused to save the files. Leave private browsing or free up some space.',
  unknown: 'Something went wrong and nothing was confirmed. Try again.',
}
