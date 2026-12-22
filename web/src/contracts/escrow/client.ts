import {Agreement, Error, Terms, Claim, Status, Answer, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  get(args: { id: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<Agreement, Error>>>;
  /**
   * Tenant signs the entry inspection and deposits, in one transaction.
   */
  accept(args: { id: number; entry_inspection: Uint8Array; notes: Uint8Array | null }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Landlord withdraws the terms before the tenant deposits.
   */
  cancel(args: { id: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Landlord publishes the terms. Returns the agreement id.
   */
  create(args: { terms: Terms }, options?: MethodOptions): Promise<AssembledTransaction<Result<number, Error>>>;
  /**
   * Third party sets the final amount for each item, between accepted and claimed.
   */
  decide(args: { id: number; awarded: Array<bigint>; rationale: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Landlord itemises deductions. An empty list returns everything. What is
   * not claimed goes back to the tenant right away, with all the yield.
   */
  propose(args: { id: number; claims: Array<Claim> }, options?: MethodOptions): Promise<AssembledTransaction<Result<Status, Error>>>;
  /**
   * Tenant answers once, with the amount accepted for each item. The
   * landlord receives it right away; only the rest stays held.
   */
  respond(args: { id: number; answers: Array<Answer> }, options?: MethodOptions): Promise<AssembledTransaction<Result<Status, Error>>>;
  /**
   * Anyone may renew the storage of a long lease for another 30 days.
   */
  keep_alive(args: { id: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Shortest window accepted by `create`, in seconds.
   */
  min_window(options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Ends the lease: alone after `end_date`, or once both sides asked.
   */
  request_end(args: { id: number; caller: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<Status, Error>>>;
  /**
   * What the agreement holds now: principal plus yield accrued so far while
   * active, and whatever has not been paid out after that.
   */
  current_value(args: { id: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * Anyone may apply the outcome of a missed deadline. Until someone does,
   * the late side can still act.
   */
  execute_timeout(args: { id: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<Status, Error>>>;
  /**
   * Each side may record its own exit inspection, once. The landlord until
   * proposing, the tenant until answering. Skipping it blocks nothing.
   */
  record_exit_inspection(args: { id: number; caller: string | Address; hash: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAAAAAAADZ2V0AAAAAAEAAAAAAAAAAmlkAAAAAAAEAAAAAQAAA+kAAAfQAAAACUFncmVlbWVudAAAAAAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAENUZW5hbnQgc2lnbnMgdGhlIGVudHJ5IGluc3BlY3Rpb24gYW5kIGRlcG9zaXRzLCBpbiBvbmUgdHJhbnNhY3Rpb24uAAAAAAZhY2NlcHQAAAAAAAMAAAAAAAAAAmlkAAAAAAAEAAAAAAAAABBlbnRyeV9pbnNwZWN0aW9uAAAD7gAAACAAAAAAAAAABW5vdGVzAAAAAAAD6AAAA+4AAAAgAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAADhMYW5kbG9yZCB3aXRoZHJhd3MgdGhlIHRlcm1zIGJlZm9yZSB0aGUgdGVuYW50IGRlcG9zaXRzLgAAAAZjYW5jZWwAAAAAAAEAAAAAAAAAAmlkAAAAAAAEAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAADdMYW5kbG9yZCBwdWJsaXNoZXMgdGhlIHRlcm1zLiBSZXR1cm5zIHRoZSBhZ3JlZW1lbnQgaWQuAAAAAAZjcmVhdGUAAAAAAAEAAAAAAAAABXRlcm1zAAAAAAAH0AAAAAVUZXJtcwAAAAAAAAEAAAPpAAAABAAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAE5UaGlyZCBwYXJ0eSBzZXRzIHRoZSBmaW5hbCBhbW91bnQgZm9yIGVhY2ggaXRlbSwgYmV0d2VlbiBhY2NlcHRlZCBhbmQgY2xhaW1lZC4AAAAAAAZkZWNpZGUAAAAAAAMAAAAAAAAAAmlkAAAAAAAEAAAAAAAAAAdhd2FyZGVkAAAAA+oAAAALAAAAAAAAAAlyYXRpb25hbGUAAAAAAAPuAAAAIAAAAAEAAAPpAAAAAgAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAItMYW5kbG9yZCBpdGVtaXNlcyBkZWR1Y3Rpb25zLiBBbiBlbXB0eSBsaXN0IHJldHVybnMgZXZlcnl0aGluZy4gV2hhdCBpcwpub3QgY2xhaW1lZCBnb2VzIGJhY2sgdG8gdGhlIHRlbmFudCByaWdodCBhd2F5LCB3aXRoIGFsbCB0aGUgeWllbGQuAAAAAAdwcm9wb3NlAAAAAAIAAAAAAAAAAmlkAAAAAAAEAAAAAAAAAAZjbGFpbXMAAAAAA+oAAAfQAAAABUNsYWltAAAAAAAAAQAAA+kAAAfQAAAABlN0YXR1cwAAAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAHtUZW5hbnQgYW5zd2VycyBvbmNlLCB3aXRoIHRoZSBhbW91bnQgYWNjZXB0ZWQgZm9yIGVhY2ggaXRlbS4gVGhlCmxhbmRsb3JkIHJlY2VpdmVzIGl0IHJpZ2h0IGF3YXk7IG9ubHkgdGhlIHJlc3Qgc3RheXMgaGVsZC4AAAAAB3Jlc3BvbmQAAAAAAgAAAAAAAAACaWQAAAAAAAQAAAAAAAAAB2Fuc3dlcnMAAAAD6gAAB9AAAAAGQW5zd2VyAAAAAAABAAAD6QAAB9AAAAAGU3RhdHVzAAAAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAEFBbnlvbmUgbWF5IHJlbmV3IHRoZSBzdG9yYWdlIG9mIGEgbG9uZyBsZWFzZSBmb3IgYW5vdGhlciAzMCBkYXlzLgAAAAAAAAprZWVwX2FsaXZlAAAAAAABAAAAAAAAAAJpZAAAAAAABAAAAAEAAAPpAAAAAgAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAADFTaG9ydGVzdCB3aW5kb3cgYWNjZXB0ZWQgYnkgYGNyZWF0ZWAsIGluIHNlY29uZHMuAAAAAAAACm1pbl93aW5kb3cAAAAAAAAAAAABAAAABg==", "AAAAAAAAAEFFbmRzIHRoZSBsZWFzZTogYWxvbmUgYWZ0ZXIgYGVuZF9kYXRlYCwgb3Igb25jZSBib3RoIHNpZGVzIGFza2VkLgAAAAAAAAtyZXF1ZXN0X2VuZAAAAAACAAAAAAAAAAJpZAAAAAAABAAAAAAAAAAGY2FsbGVyAAAAAAATAAAAAQAAA+kAAAfQAAAABlN0YXR1cwAAAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAMAAAAAAAAABXRva2VuAAAAAAAAEwAAAAAAAAAFdmF1bHQAAAAAAAATAAAAAAAAAAptaW5fd2luZG93AAAAAAAGAAAAAA==", "AAAAAAAAAH5XaGF0IHRoZSBhZ3JlZW1lbnQgaG9sZHMgbm93OiBwcmluY2lwYWwgcGx1cyB5aWVsZCBhY2NydWVkIHNvIGZhciB3aGlsZQphY3RpdmUsIGFuZCB3aGF0ZXZlciBoYXMgbm90IGJlZW4gcGFpZCBvdXQgYWZ0ZXIgdGhhdC4AAAAAAA1jdXJyZW50X3ZhbHVlAAAAAAAAAQAAAAAAAAACaWQAAAAAAAQAAAABAAAD6QAAAAsAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAGNBbnlvbmUgbWF5IGFwcGx5IHRoZSBvdXRjb21lIG9mIGEgbWlzc2VkIGRlYWRsaW5lLiBVbnRpbCBzb21lb25lIGRvZXMsCnRoZSBsYXRlIHNpZGUgY2FuIHN0aWxsIGFjdC4AAAAAD2V4ZWN1dGVfdGltZW91dAAAAAABAAAAAAAAAAJpZAAAAAAABAAAAAEAAAPpAAAH0AAAAAZTdGF0dXMAAAAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAIlFYWNoIHNpZGUgbWF5IHJlY29yZCBpdHMgb3duIGV4aXQgaW5zcGVjdGlvbiwgb25jZS4gVGhlIGxhbmRsb3JkIHVudGlsCnByb3Bvc2luZywgdGhlIHRlbmFudCB1bnRpbCBhbnN3ZXJpbmcuIFNraXBwaW5nIGl0IGJsb2NrcyBub3RoaW5nLgAAAAAAABZyZWNvcmRfZXhpdF9pbnNwZWN0aW9uAAAAAAADAAAAAAAAAAJpZAAAAAAABAAAAAAAAAAGY2FsbGVyAAAAAAATAAAAAAAAAARoYXNoAAAD7gAAACAAAAABAAAD6QAAAAIAAAfQAAAABUVycm9yAAAA", "AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAAFAAAAAAAAAAITm90Rm91bmQAAAABAAAANFRoZSBhZ3JlZW1lbnQgaXMgbm90IGluIHRoZSBzdGF0ZSB0aGlzIGFjdGlvbiBuZWVkcy4AAAALV3JvbmdTdGF0dXMAAAAAAgAAAENMYW5kbG9yZCwgdGVuYW50IGFuZCB0aGlyZCBwYXJ0eSBtdXN0IGJlIHRocmVlIGRpZmZlcmVudCBhZGRyZXNzZXMuAAAAABBSb2xlc05vdERpc3RpbmN0AAAAAwAAAAAAAAANSW52YWxpZEFtb3VudAAAAAAAAAQAAAAlRGVwb3NpdCBpcyBhYm92ZSB0aHJlZSBtb250aGx5IHJlbnRzLgAAAAAAAA9EZXBvc2l0QWJvdmVDYXAAAAAABQAAAAAAAAAOV2luZG93VG9vU2hvcnQAAAAAAAYAAAAAAAAADUVuZERhdGVJblBhc3QAAAAAAAAHAAAAAAAAAAlFbXB0eUhhc2gAAAAAAAAIAAAAQ1RoZSB0ZW5hbnQgc2lnbmVkIGEgZGlmZmVyZW50IGluc3BlY3Rpb24gdGhhbiB0aGUgb25lIGluIHRoZSB0ZXJtcy4AAAAAEkluc3BlY3Rpb25NaXNtYXRjaAAAAAAACQAAAC5DYWxsZXIgaXMgbmVpdGhlciB0aGUgbGFuZGxvcmQgbm9yIHRoZSB0ZW5hbnQuAAAAAAAJTm90QVBhcnR5AAAAAAAACgAAAAAAAAAMVG9vTWFueUl0ZW1zAAAACwAAAAAAAAASQ2xhaW1zQWJvdmVEZXBvc2l0AAAAAAAMAAAAH09uZSB2YWx1ZSBwZXIgaXRlbSBpcyByZXF1aXJlZC4AAAAADkxlbmd0aE1pc21hdGNoAAAAAAANAAAAN0FjY2VwdGVkIG9yIGF3YXJkZWQgdmFsdWUgaXMgb3V0c2lkZSB0aGUgYWxsb3dlZCByYW5nZS4AAAAACk91dE9mUmFuZ2UAAAAAAA4AAAAgVGhlIGRlYWRsaW5lIGhhcyBub3QgcGFzc2VkIHlldC4AAAAIVG9vRWFybHkAAAAPAAAAKVRoaXMgc2lkZSBhbHJlYWR5IGFza2VkIHRvIGVuZCB0aGUgbGVhc2UuAAAAAAAAEEFscmVhZHlSZXF1ZXN0ZWQAAAAQAAAAL1RoaXMgc2lkZSBhbHJlYWR5IHJlY29yZGVkIGl0cyBleGl0IGluc3BlY3Rpb24uAAAAABlJbnNwZWN0aW9uQWxyZWFkeVJlY29yZGVkAAAAAAAAEQAAADFBIHdpbmRvdyB0aGlzIGxvbmcgY291bGQgbG9jayB0aGUgbW9uZXkgZm9yIGdvb2QuAAAAAAAADVdpbmRvd1Rvb0xvbmcAAAAAAAASAAAAAAAAAA1FbmREYXRlVG9vRmFyAAAAAAAAEwAAADdUaGUgdmF1bHQgcGFpZCBiYWNrIGxlc3MgdGhhbiB0aGUgZGVwb3NpdCBpdCB3YXMgZ2l2ZW4uAAAAAA5WYXVsdFNob3J0ZmFsbAAAAAAAFA==", "AAAAAQAAADRBIGRlZHVjdGlvbiBhcyBpdCBtb3ZlcyB0aHJvdWdoIGFuc3dlciBhbmQgZGVjaXNpb24uAAAAAAAAAARJdGVtAAAABgAAADBXaGF0IHRoZSB0ZW5hbnQgYWdyZWVkIHRvIHBheTsgMCB1bnRpbCBhbnN3ZXJlZC4AAAAIYWNjZXB0ZWQAAAALAAAAP0ZpbmFsIGFtb3VudCBmb3IgdGhlIGxhbmRsb3JkOyBlcXVhbHMgYGFjY2VwdGVkYCB1bnRpbCBkZWNpZGVkLgAAAAAHYXdhcmRlZAAAAAALAAAAAAAAAAhjYXRlZ29yeQAAB9AAAAAIQ2F0ZWdvcnkAAAAAAAAAB2NsYWltZWQAAAAACwAAAAAAAAAQY291bnRlcl9ldmlkZW5jZQAAA+gAAAPuAAAAIAAAAAAAAAAIZXZpZGVuY2UAAAPuAAAAIA==", "AAAAAQAAAClBIGRlZHVjdGlvbiBhcyBzdWJtaXR0ZWQgYnkgdGhlIGxhbmRsb3JkLgAAAAAAAAAAAAAFQ2xhaW0AAAAAAAADAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAACGNhdGVnb3J5AAAH0AAAAAhDYXRlZ29yeQAAAEBTYWx0ZWQgU0hBLTI1NiBvZiB0aGUgZXZpZGVuY2UgbWFuaWZlc3QuIEFsbCB6ZXJvZXMgaXMgcmVqZWN0ZWQuAAAACGV2aWRlbmNlAAAD7gAAACA=", "AAAAAQAAAEFJbW11dGFibGUgb25jZSBjcmVhdGVkLiBBbW91bnRzIGFyZSBpbiB0aGUgdG9rZW4ncyBzbWFsbGVzdCB1bml0LgAAAAAAAAAAAAAFVGVybXMAAAAAAAAIAAAAAAAAAAdkZXBvc2l0AAAAAAsAAAA+VW5peCB0aW1lc3RhbXAgZnJvbSB3aGljaCBlaXRoZXIgc2lkZSBtYXkgZW5kIHRoZSBsZWFzZSBhbG9uZS4AAAAAAAhlbmRfZGF0ZQAAAAYAAAAwU2FsdGVkIFNIQS0yNTYgb2YgdGhlIGVudHJ5IGluc3BlY3Rpb24gbWFuaWZlc3QuAAAAEGVudHJ5X2luc3BlY3Rpb24AAAPuAAAAIAAAAAAAAAAIbGFuZGxvcmQAAAATAAAAAAAAAAxtb250aGx5X3JlbnQAAAALAAAAAAAAAAhyZXNvbHZlcgAAABMAAAAAAAAABnRlbmFudAAAAAAAEwAAAAAAAAAHd2luZG93cwAAAAfQAAAAB1dpbmRvd3MA", "AAAAAQAAACVUaGUgdGVuYW50J3MgYW5zd2VyIHRvIG9uZSBkZWR1Y3Rpb24uAAAAAAAAAAAAAAZBbnN3ZXIAAAAAAAIAAABBQW1vdW50IHRoZSB0ZW5hbnQgYWdyZWVzIHRvIHBheSwgZnJvbSB6ZXJvIHRvIHRoZSBjbGFpbWVkIGFtb3VudC4AAAAAAAAIYWNjZXB0ZWQAAAALAAAANFNhbHRlZCBTSEEtMjU2IG9mIHRoZSB0ZW5hbnQncyBvd24gZXZpZGVuY2UsIGlmIGFueS4AAAAQY291bnRlcl9ldmlkZW5jZQAAA+gAAAPuAAAAIA==", "AAAAAwAAAE1MaWZlY3ljbGUgb2YgYW4gYWdyZWVtZW50LiBNb25leSBpcyBvbmx5IGhlbGQgYmV0d2VlbiBgQWN0aXZlYCBhbmQgYFNldHRsZWRgLgAAAAAAAAAAAAAGU3RhdHVzAAAAAAAHAAAAM1Rlcm1zIHB1Ymxpc2hlZCBieSB0aGUgbGFuZGxvcmQ7IG5vIG1vbmV5IGhlbGQgeWV0LgAAAAAHQ3JlYXRlZAAAAAAAAAAAR1RlbmFudCBhY2NlcHRlZCB0aGUgZW50cnkgaW5zcGVjdGlvbiBhbmQgZGVwb3NpdGVkLCBpbiBvbmUgdHJhbnNhY3Rpb24uAAAAAAZBY3RpdmUAAAAAAAEAAAA8TGVhc2UgZW5kZWQ7IHdhaXRpbmcgZm9yIHRoZSBsYW5kbG9yZCB0byBwcm9wb3NlIGRlZHVjdGlvbnMuAAAAB0Nsb3NpbmcAAAAAAgAAADZEZWR1Y3Rpb25zIHByb3Bvc2VkOyB3YWl0aW5nIGZvciB0aGUgdGVuYW50IHRvIGFuc3dlci4AAAAAAAhQcm9wb3NlZAAAAAMAAAA+U29tZXRoaW5nIGlzIGNvbnRlc3RlZDsgd2FpdGluZyBmb3IgdGhlIGFwcG9pbnRlZCB0aGlyZCBwYXJ0eS4AAAAAAAhEaXNwdXRlZAAAAAQAAAAdRXZlcnl0aGluZyBoYXMgYmVlbiBwYWlkIG91dC4AAAAAAAAHU2V0dGxlZAAAAAAFAAAALUNhbmNlbGxlZCBieSB0aGUgbGFuZGxvcmQgYmVmb3JlIGFueSBkZXBvc2l0LgAAAAAAAAlDYW5jZWxsZWQAAAAAAAAG", "AAAAAQAAACpIb3cgbG9uZyBlYWNoIHNpZGUgaGFzIHRvIGFjdCwgaW4gc2Vjb25kcy4AAAAAAAAAAAAHV2luZG93cwAAAAADAAAAAAAAAAhkZWNpc2lvbgAAAAYAAAAAAAAACHByb3Bvc2FsAAAABgAAAAAAAAAIcmVzcG9uc2UAAAAG", "AAAAAwAAADVDbG9zZWQgbGlzdCwgc28gbm8gZnJlZSB0ZXh0IGV2ZXIgcmVhY2hlcyB0aGUgbGVkZ2VyLgAAAAAAAAAAAAAIQ2F0ZWdvcnkAAAAFAAAAAAAAAAhQYWludGluZwAAAAAAAAAAAAAACENsZWFuaW5nAAAAAQAAAAAAAAAGRGFtYWdlAAAAAAACAAAAAAAAAApVbnBhaWRSZW50AAAAAAADAAAAAAAAAAVPdGhlcgAAAAAAAAQ=", "AAAAAQAAAAAAAAAAAAAACUFncmVlbWVudAAAAAAAAA4AAAAAAAAADGFjdGl2YXRlZF9hdAAAAAYAAAA7V2hlbiB0aGUgcGVuZGluZyBhY3Rpb24gZXhwaXJlczsgMCB3aGVuIG5vdGhpbmcgaXMgcGVuZGluZy4AAAAACGRlYWRsaW5lAAAABgAAADpUZW5hbnQncyBvcHRpb25hbCByZXNlcnZhdGlvbnMgYWJvdXQgdGhlIGVudHJ5IGluc3BlY3Rpb24uAAAAAAALZW50cnlfbm90ZXMAAAAD6AAAA+4AAAAgAAAAAAAAAAVpdGVtcwAAAAAAA+oAAAfQAAAABEl0ZW0AAAAAAAAADWxhbmRsb3JkX2V4aXQAAAAAAAfQAAAADkV4aXRJbnNwZWN0aW9uAAAAAAAAAAAAEmxhbmRsb3JkX3dhbnRzX2VuZAAAAAAAAQAAAAAAAAAQcGFpZF90b19sYW5kbG9yZAAAAAsAAAAAAAAADnBhaWRfdG9fdGVuYW50AAAAAAALAAAANFNhbHRlZCBTSEEtMjU2IG9mIHRoZSB0aGlyZCBwYXJ0eSdzIHdyaXR0ZW4gcmVhc29ucy4AAAAJcmF0aW9uYWxlAAAAAAAD6AAAA+4AAAAgAAAAAAAAAAZzdGF0dXMAAAAAB9AAAAAGU3RhdHVzAAAAAAAAAAAAC3RlbmFudF9leGl0AAAAB9AAAAAORXhpdEluc3BlY3Rpb24AAAAAAAAAAAAQdGVuYW50X3dhbnRzX2VuZAAAAAEAAAAAAAAABXRlcm1zAAAAAAAH0AAAAAVUZXJtcwAAAAAAADxZaWVsZCByZWRlZW1lZCBmcm9tIHRoZSB2YXVsdC4gQWx3YXlzIGJlbG9uZ3MgdG8gdGhlIHRlbmFudC4AAAAMeWllbGRfYW1vdW50AAAACw==", "AAAAAQAAANZPbmUgc2lkZSdzIHJlY29yZCBvZiB0aGUgcHJvcGVydHkgYXQgbW92ZS1vdXQuIFdyaXR0ZW4gb25jZSwgbmV2ZXIgY2hhbmdlZC4KKGBPcHRpb248RXhpdEluc3BlY3Rpb24+YCB3b3VsZCBiZSBjbGVhcmVyLCBidXQgdGhlIFNESyBjYW5ub3QgYnVpbGQgYQpgY29udHJhY3R0eXBlYCB3aXRoIGFuIG9wdGlvbmFsIHN0cnVjdCB3aGVuIHRlc3QgdXRpbGl0aWVzIGFyZSBvbi4pAAAAAAAAAAAADkV4aXRJbnNwZWN0aW9uAAAAAAACAAAAImBOb25lYCB1bnRpbCB0aGlzIHNpZGUgcmVjb3JkcyBpdC4AAAAAAARoYXNoAAAD6AAAA+4AAAAgAAAAIVVuaXggdGltZXN0YW1wOyAwIHVudGlsIHJlY29yZGVkLgAAAAAAAAtyZWNvcmRlZF9hdAAAAAAG", "AAAABQAAAAAAAAAAAAAAB0Nsb3NpbmcAAAAAAQAAAAdjbG9zaW5nAAAAAAMAAAAAAAAAAmlkAAAAAAAEAAAAAQAAAAAAAAAMeWllbGRfYW1vdW50AAAACwAAAAAAAAAAAAAACGRlYWRsaW5lAAAABgAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAAB0NyZWF0ZWQAAAAAAQAAAAdjcmVhdGVkAAAAAAUAAAAAAAAAAmlkAAAAAAAEAAAAAQAAAAAAAAAIbGFuZGxvcmQAAAATAAAAAAAAAAAAAAAGdGVuYW50AAAAAAATAAAAAAAAAAAAAAAIcmVzb2x2ZXIAAAATAAAAAAAAAAAAAAAHZGVwb3NpdAAAAAALAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAAB0RlY2lkZWQAAAAAAQAAAAdkZWNpZGVkAAAAAAMAAAAAAAAAAmlkAAAAAAAEAAAAAQAAAAAAAAAHYXdhcmRlZAAAAAALAAAAAAAAAAAAAAAJcmF0aW9uYWxlAAAAAAAD7gAAACAAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAAB1NldHRsZWQAAAAAAQAAAAdzZXR0bGVkAAAAAAMAAAAAAAAAAmlkAAAAAAAEAAAAAQAAAAAAAAAOcGFpZF90b190ZW5hbnQAAAAAAAsAAAAAAAAAAAAAABBwYWlkX3RvX2xhbmRsb3JkAAAACwAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAACERpc3B1dGVkAAAAAQAAAAhkaXNwdXRlZAAAAAMAAAAAAAAAAmlkAAAAAAAEAAAAAQAAAAAAAAAJY29udGVzdGVkAAAAAAAACwAAAAAAAAAAAAAACGRlYWRsaW5lAAAABgAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAACFByb3Bvc2VkAAAAAQAAAAhwcm9wb3NlZAAAAAMAAAAAAAAAAmlkAAAAAAAEAAAAAQAAAAAAAAAHY2xhaW1lZAAAAAALAAAAAAAAAAAAAAAIZGVhZGxpbmUAAAAGAAAAAAAAAAI=", "AAAABQAAADpBIGRlYWRsaW5lIHdhcyBtaXNzZWQgd2hpbGUgdGhlIGFncmVlbWVudCB3YXMgaW4gYG1pc3NlZGAuAAAAAAAAAAAACFRpbWVkT3V0AAAAAQAAAAl0aW1lZF9vdXQAAAAAAAACAAAAAAAAAAJpZAAAAAAABAAAAAEAAAAAAAAABm1pc3NlZAAAAAAH0AAAAAZTdGF0dXMAAAAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAACUFjdGl2YXRlZAAAAAAAAAEAAAAJYWN0aXZhdGVkAAAAAAAAAgAAAAAAAAACaWQAAAAAAAQAAAABAAAAAAAAAAtlbnRyeV9ub3RlcwAAAAPoAAAD7gAAACAAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAACUNhbmNlbGxlZAAAAAAAAAEAAAAJY2FuY2VsbGVkAAAAAAAAAQAAAAAAAAACaWQAAAAAAAQAAAABAAAAAg==", "AAAABQAAAAAAAAAAAAAACVJlc3BvbmRlZAAAAAAAAAEAAAAJcmVzcG9uZGVkAAAAAAAAAgAAAAAAAAACaWQAAAAAAAQAAAABAAAAAAAAAAhhY2NlcHRlZAAAAAsAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAADEVuZFJlcXVlc3RlZAAAAAEAAAANZW5kX3JlcXVlc3RlZAAAAAAAAAIAAAAAAAAAAmlkAAAAAAAEAAAAAQAAAAAAAAACYnkAAAAAABMAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAAFkV4aXRJbnNwZWN0aW9uUmVjb3JkZWQAAAAAAAEAAAAYZXhpdF9pbnNwZWN0aW9uX3JlY29yZGVkAAAAAwAAAAAAAAACaWQAAAAAAAQAAAABAAAAAAAAAAJieQAAAAAAEwAAAAAAAAAAAAAABGhhc2gAAAPuAAAAIAAAAAAAAAAC"]),
      options
    );
  }

   static deploy<T = Client>(args: { token: string | Address; vault: string | Address; min_window: bigint }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    get : this.txFromJson<Result<Agreement, Error>>,  accept : this.txFromJson<Result<null, Error>>,  cancel : this.txFromJson<Result<null, Error>>,  create : this.txFromJson<Result<number, Error>>,  decide : this.txFromJson<Result<null, Error>>,  propose : this.txFromJson<Result<Status, Error>>,  respond : this.txFromJson<Result<Status, Error>>,  keep_alive : this.txFromJson<Result<null, Error>>,  min_window : this.txFromJson<bigint>,  request_end : this.txFromJson<Result<Status, Error>>,  current_value : this.txFromJson<Result<bigint, Error>>,  execute_timeout : this.txFromJson<Result<Status, Error>>,  record_exit_inspection : this.txFromJson<Result<null, Error>>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "Closing" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  closingEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("Closing", topicValues);
  }
  /**
   * Build a topics filter row for the "Created" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  createdEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("Created", topicValues);
  }
  /**
   * Build a topics filter row for the "Decided" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  decidedEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("Decided", topicValues);
  }
  /**
   * Build a topics filter row for the "Settled" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  settledEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("Settled", topicValues);
  }
  /**
   * Build a topics filter row for the "Disputed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  disputedEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("Disputed", topicValues);
  }
  /**
   * Build a topics filter row for the "Proposed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  proposedEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("Proposed", topicValues);
  }
  /**
   * Build a topics filter row for the "TimedOut" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  timedOutEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("TimedOut", topicValues);
  }
  /**
   * Build a topics filter row for the "Activated" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  activatedEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("Activated", topicValues);
  }
  /**
   * Build a topics filter row for the "Cancelled" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  cancelledEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("Cancelled", topicValues);
  }
  /**
   * Build a topics filter row for the "Responded" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  respondedEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("Responded", topicValues);
  }
  /**
   * Build a topics filter row for the "EndRequested" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  endRequestedEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("EndRequested", topicValues);
  }
  /**
   * Build a topics filter row for the "ExitInspectionRecorded" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  exitInspectionRecordedEventFilter(topicValues?: { id?: number }): string[] {
    return this.spec.eventTopicFilter("ExitInspectionRecorded", topicValues);
  }
}