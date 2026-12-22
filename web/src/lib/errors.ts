export const CONTRACT_ERROR_CODES = [
  'NotFound',
  'WrongStatus',
  'RolesNotDistinct',
  'InvalidAmount',
  'DepositAboveCap',
  'WindowTooShort',
  'EndDateInPast',
  'EmptyHash',
  'InspectionMismatch',
  'NotAParty',
  'TooManyItems',
  'ClaimsAboveDeposit',
  'LengthMismatch',
  'OutOfRange',
  'TooEarly',
  'AlreadyRequested',
  'InspectionAlreadyRecorded',
  'WindowTooLong',
  'EndDateTooFar',
  'VaultShortfall',
] as const

export type ErrorCode =
  | (typeof CONTRACT_ERROR_CODES)[number]
  | 'lowBalance'
  | 'packageTooBig'
  | 'packageInvalid'
  | 'notExecuted'
  | 'notDeployed'
  | 'contractsMissing'
  | 'friendbot'
  | 'network'
  | 'stillPending'
  | 'accountMissing'
  | 'storage'
  | 'unknown'

export class AppError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, cause?: unknown) {
    super(code, { cause })
    this.code = code
  }
}

export function isContractError(name: string): name is (typeof CONTRACT_ERROR_CODES)[number] {
  return (CONTRACT_ERROR_CODES as readonly string[]).includes(name)
}

/**
 * Turns what the SDK, the network or the browser throws into one of our codes.
 * Contract errors are read in contractFailure.ts, where their origin is known.
 */
export function toAppError(cause: unknown): AppError {
  if (cause instanceof AppError) return cause
  const name = cause instanceof Error ? cause.name : ''
  const message =
    cause && typeof cause === 'object' && 'message' in cause ? String(cause.message) : String(cause)

  if (cause instanceof DOMException) return new AppError('storage', cause)
  if (/account not found/i.test(message)) return new AppError('accountMissing', cause)
  if (/MissingValue|contract.*not found|could not obtain contract/i.test(message)) {
    return new AppError('contractsMissing', cause)
  }
  if (/still pending|not found on the network|waited/i.test(message)) {
    return new AppError('stillPending', cause)
  }
  if (cause instanceof TypeError || /network|fetch|timeout|status code|HTTP/i.test(name + message)) {
    return new AppError('network', cause)
  }
  return new AppError('unknown', cause)
}
