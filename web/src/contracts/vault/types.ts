

    /**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "InvalidAmount" },
  2 : { message: "PositionExists" },
  3 : { message: "PositionNotFound" }
}

/**
 * Struct: Redemption
 */
export interface Redemption {
  principal: bigint;
  yield_amount: bigint;
}
    
    