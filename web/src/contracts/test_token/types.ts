import {Address} from '@stellar/stellar-sdk';

    /**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "InvalidAmount" },
  2 : { message: "InsufficientBalance" },
  3 : { message: "InsufficientAllowance" },
  4 : { message: "InvalidExpiration" }
}

/**
 * Event: Burn
 */
export interface BurnEvent {
  name: "Burn";
  data: {
    from: string;
    amount: bigint;
  };
}

/**
 * Event: Approve
 */
export interface ApproveEvent {
  name: "Approve";
  data: {
    from: string;
    spender: string;
    amount: bigint;
    live_until_ledger: number;
  };
}

/**
 * Event: Transfer
 */
export interface TransferEvent {
  name: "Transfer";
  data: {
    from: string;
    to: string;
    to_muxed_id?: bigint | null;
    amount?: bigint;
  };
}

/**
 * Event: MintWithAmountOnly
 */
export interface MintWithAmountOnlyEvent {
  name: "MintWithAmountOnly";
  data: {
    to: string;
    amount: bigint;
  };
}

/**
 * Event: TransferWithAmountOnly
 */
export interface TransferWithAmountOnlyEvent {
  name: "TransferWithAmountOnly";
  data: {
    from: string;
    to: string;
    amount: bigint;
  };
}
    export type ContractEvent = BurnEvent | ApproveEvent | TransferEvent | MintWithAmountOnlyEvent | TransferWithAmountOnlyEvent;
    