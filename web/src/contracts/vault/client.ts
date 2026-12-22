import {Redemption} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Pays principal in full, plus whatever yield the reserve can cover.
   */
  redeem(args: { owner: string | Address; key: number }, options?: MethodOptions): Promise<AssembledTransaction<Redemption>>;
  /**
   * Opens the position `key` of `owner`. Each position takes one deposit.
   */
  deposit(args: { owner: string | Address; key: number; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Tokens available to pay yield, never including anyone's principal.
   */
  reserve(options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * What `redeem` would pay right now.
   */
  value_of(args: { owner: string | Address; key: number }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Anyone may renew the storage of a position for another 30 days.
   */
  keep_alive(args: { owner: string | Address; key: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAAAwAAAAAAAAANSW52YWxpZEFtb3VudAAAAAAAAAEAAAAAAAAADlBvc2l0aW9uRXhpc3RzAAAAAAACAAAAAAAAABBQb3NpdGlvbk5vdEZvdW5kAAAAAw==", "AAAAAQAAAAAAAAAAAAAAClJlZGVtcHRpb24AAAAAAAIAAAAAAAAACXByaW5jaXBhbAAAAAAAAAsAAAAAAAAADHlpZWxkX2Ftb3VudAAAAAs=", "AAAAAAAAAEJQYXlzIHByaW5jaXBhbCBpbiBmdWxsLCBwbHVzIHdoYXRldmVyIHlpZWxkIHRoZSByZXNlcnZlIGNhbiBjb3Zlci4AAAAAAAZyZWRlZW0AAAAAAAIAAAAAAAAABW93bmVyAAAAAAAAEwAAAAAAAAADa2V5AAAAAAQAAAABAAAH0AAAAApSZWRlbXB0aW9uAAA=", "AAAAAAAAAEVPcGVucyB0aGUgcG9zaXRpb24gYGtleWAgb2YgYG93bmVyYC4gRWFjaCBwb3NpdGlvbiB0YWtlcyBvbmUgZGVwb3NpdC4AAAAAAAAHZGVwb3NpdAAAAAADAAAAAAAAAAVvd25lcgAAAAAAABMAAAAAAAAAA2tleQAAAAAEAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAA", "AAAAAAAAAEJUb2tlbnMgYXZhaWxhYmxlIHRvIHBheSB5aWVsZCwgbmV2ZXIgaW5jbHVkaW5nIGFueW9uZSdzIHByaW5jaXBhbC4AAAAAAAdyZXNlcnZlAAAAAAAAAAABAAAACw==", "AAAAAAAAACJXaGF0IGByZWRlZW1gIHdvdWxkIHBheSByaWdodCBub3cuAAAAAAAIdmFsdWVfb2YAAAACAAAAAAAAAAVvd25lcgAAAAAAABMAAAAAAAAAA2tleQAAAAAEAAAAAQAAAAs=", "AAAAAAAAAD9BbnlvbmUgbWF5IHJlbmV3IHRoZSBzdG9yYWdlIG9mIGEgcG9zaXRpb24gZm9yIGFub3RoZXIgMzAgZGF5cy4AAAAACmtlZXBfYWxpdmUAAAAAAAIAAAAAAAAABW93bmVyAAAAAAAAEwAAAAAAAAADa2V5AAAAAAQAAAAA", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAEAAAAAAAAABXRva2VuAAAAAAAAEwAAAAA="]),
      options
    );
  }

   static deploy<T = Client>(args: { token: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    redeem : this.txFromJson<Redemption>,  deposit : this.txFromJson<void>,  reserve : this.txFromJson<bigint>,  value_of : this.txFromJson<bigint>,  keep_alive : this.txFromJson<void>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

}