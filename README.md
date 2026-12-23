# Twindoor

**The rental deposit neither side holds alone.**

**Try it: <https://bahiandev.github.io/twindoor/>** (Stellar testnet, no wallet needed)

![Twindoor home page: a rental deposit neither side holds alone](docs/landing.png)

When someone rents a home directly from its owner in Brazil, they usually hand over up to three months' rent and hope to get it back. The landlord holds the money, inspects the home alone and decides what to deduct.

Twindoor keeps that deposit in a Stellar smart contract. There is no deduction without the tenant's agreement, or without the decision of a third party both of them accepted beforehand. Only the contested amount waits. If someone goes silent, a deadline settles where the money goes.

It is for tenants and individual owners who rent without an agency, starting with Brazil.

## How to run

You need Node.js 22.12 or newer. No wallet, key, Rust or environment variable is required: the app talks to contracts already deployed on testnet and opens throwaway test accounts in your browser.

```sh
npm start
```

Open the address it prints and choose **Try a sample lease**. Setup takes about 10 seconds, and each step offers to continue as the next person. Short on time? **Skip to a move-out dispute** pays the deposit and ends the lease for you, on testnet, in about 25 seconds.

### What the sample shows

1. Ana, the landlord, has published an agreement for Apartment 4B: rent of R$ 1,500, deposit of R$ 4,500.
2. Bruno, the tenant, checks the move-in photos and pays, in one transaction. Simulated earnings start.
3. Both end the lease. Ana returns everything, or requests deductions with photos.
4. Whatever Ana does not request goes back to Bruno immediately, with all the earnings.
5. Bruno accepts all, part or none of each deduction. What he accepts is paid to Ana at once.
6. Carla, the third party both accepted, decides only the amount still contested.

<img src="docs/answer.png" alt="Bruno answers a deduction, with the move-in and move-out photos side by side" width="300">

### Your own lease, on separate devices

**Start a lease** opens an empty form. One browser can hold all three people, or each can use their own device:

1. The landlord sends the tenant and the third party an invitation link.
2. Each of them opens it and sends back a reply link with their test account.
3. The landlord publishes the agreement and sends its link with a photo file. The app recalculates the hash of every photo and note, and refuses a file that does not match the ledger. The tenant cannot pay before seeing the move-in photos.

Between devices, use the hosted version: browsers only allow hashing on pages served over HTTPS or from localhost. `npm --prefix web run build` produces a static site in `web/dist` that any static host can serve.

## On testnet

| Contract | ID |
|---|---|
| Escrow | [`CC2JR3XMOW2GB3DUPNQOKLYNB5OENBSYANFJMNKLCMIWOVVYP3MFORSQ`](https://stellar.expert/explorer/testnet/contract/CC2JR3XMOW2GB3DUPNQOKLYNB5OENBSYANFJMNKLCMIWOVVYP3MFORSQ) |
| Vault (simulated yield) | [`CCTHOXNSRTA6KX4BOTTFZEUZ6AVTRLLCPM5MQZZAFAVVK3ZM2425XU62`](https://stellar.expert/explorer/testnet/contract/CCTHOXNSRTA6KX4BOTTFZEUZ6AVTRLLCPM5MQZZAFAVVK3ZM2425XU62) |
| tBRL test token | [`CADGVDGOKBXQTBLU73HM4LFYACHBLKC5DSB5PPYASJURHBV4S6DOG2YP`](https://stellar.expert/explorer/testnet/contract/CADGVDGOKBXQTBLU73HM4LFYACHBLKC5DSB5PPYASJURHBV4S6DOG2YP) |

A full cycle with a dispute (agreement 1), run by `scripts/demo-cycle.sh`:

| Step | Transaction |
|---|---|
| Tenant receives test tBRL | [`c2397ac4424c…`](https://stellar.expert/explorer/testnet/tx/c2397ac4424ce0d77e26f3452011f920dac9be2e0acb0263528ef64626fec72d) |
| Landlord creates the agreement | [`b2ecf95cd241…`](https://stellar.expert/explorer/testnet/tx/b2ecf95cd2411c013bc4ade267479f12bcb4dde2fa8d730d654ee40320fa448e) |
| Tenant signs the inspection and deposits | [`57362144d524…`](https://stellar.expert/explorer/testnet/tx/57362144d52410a5991db1b1795ee1f0888c71a19d45c4a3cf7926a436018c02) |
| Landlord asks to end | [`5d6a2494479b…`](https://stellar.expert/explorer/testnet/tx/5d6a2494479b16f4eb10882e6097814f4cee91112ae96de053079771bfbc9917) |
| Tenant agrees; the deposit leaves the vault | [`335d7f9685dd…`](https://stellar.expert/explorer/testnet/tx/335d7f9685ddb4f5aae796dc139621116be62b6106d2be95873e9ac97c4c083d) |
| Landlord records the exit inspection | [`aa0fcffe87d5…`](https://stellar.expert/explorer/testnet/tx/aa0fcffe87d5ba62673daa4b2f18a1a1376158bbe0d08353504ce8bcb1e150a2) |
| Tenant records the exit inspection | [`481d941abea4…`](https://stellar.expert/explorer/testnet/tx/481d941abea49a49117b483d143d76e59acac32deeaf5f43f5fd0cd120803e2e) |
| Landlord claims R$ 1,500; the rest returns with the yield | [`731b8000ad04…`](https://stellar.expert/explorer/testnet/tx/731b8000ad044ae91de09482ad8d800e094459adb379a61aeb8ca426a11ccd3e) |
| Tenant accepts R$ 500, contests R$ 1,000 | [`e5db1247b90c…`](https://stellar.expert/explorer/testnet/tx/e5db1247b90c2b481c8626a537392c959c04da37592fcac93a7c5da1eec5db48) |
| Third party decides; the last R$ 1,000 returns | [`eeb2b433d146…`](https://stellar.expert/explorer/testnet/tx/eeb2b433d14644990e37f606f3560059eff30e66c229e11bd6f72c56b2898a50) |

The tenant received R$ 4,007.39 (R$ 4,000 plus R$ 7.39 of simulated yield) and the landlord R$ 500.

Testnet archives idle contracts and is reset from time to time. If the app reports that the contracts are unavailable, `./scripts/deploy-testnet.sh` publishes new ones and points the app at them (see [AGENTS.md](AGENTS.md)).

## Rules the contract enforces

- **Deposit cap:** never above three monthly rents.
- **Yield belongs to the tenant:** deductions only reach the principal.
- **Itemised claims:** at most five, each with a category, an amount and an evidence hash. A claim without evidence is rejected.
- **Only the contested amount waits:** everything else is paid as soon as it is undisputed.
- **The third party has narrow powers:** they choose a value between what the tenant accepted and what the landlord claimed. They cannot touch the yield or pay anyone else.
- **Silence never locks the money:** once a deadline passes, anyone can apply the outcome below.

| Who goes silent | Default window | Outcome |
|---|---|---|
| Landlord proposes nothing | 10 days | Everything returns to the tenant |
| Tenant does not answer | 10 days | Every item goes to the third party; silence is not consent |
| Third party does not decide | 15 days | The contested amount returns to the tenant |

The sample lease uses windows of 3 minutes. Windows are stored in each agreement and shown before anyone signs.

## Privacy

Only addresses, amounts, dates, a closed list of categories and salted SHA-256 hashes reach the ledger. Names, documents, property addresses, photos and free text never do. Names and photos stay in your browser unless you send them, and you can check that one still matches its recorded hash. A matching hash proves that the content of a file has not changed, not that what it shows is true. File names are not covered by the hash.

## Architecture

```text
web/                    React app; signs with the test accounts
  src/contracts/        TypeScript clients generated from the WASM, plus testnet addresses
contracts/escrow/       agreements, claims, deadlines and payouts
contracts/vault/        simulated yield, behind a small replaceable interface
contracts/test-token/   tBRL, a SEP-41 test token with an open faucet
scripts/                build, deploy, bindings and an end-to-end testnet cycle
```

There is no backend and no database. The escrow only knows the vault through `deposit`, `redeem`, `value_of` and `keep_alive`, so a real yield source can replace it. The escrow measures what it receives instead of trusting the vault's answer. If a vault returned less than the deposit, ending the lease would fail with `VaultShortfall`, without changing anything, until the vault could pay in full. A yield source that can lose principal is therefore not a safe replacement.

### Long leases and storage lifetime

Agreements use persistent storage. Any action on an agreement that is close to expiring renews it for 30 days, and anyone can call `keep_alive` on a lease that sits untouched for months. If an entry is archived anyway, it is not lost: it can be restored, and the agreement continues from where it was.

The code of the contracts expires separately. Extending it is the operator's job, with `scripts/extend-testnet.sh`, so that one user does not pay for everybody. A production version would need this to run on a schedule.

## Development

Contracts need Rust 1.91 or newer, the `wasm32v1-none` target and Stellar CLI 30 or newer. See [AGENTS.md](AGENTS.md) for the commands.

## What is simulated or unfinished

- **Yield is simulated.** The vault pays a fixed 6% a year from a pre-funded reserve. If the reserve runs out, the principal is still returned in full.
- **The clock is accelerated.** One real second counts as one day of yield, up to 365 days per deposit.
- **tBRL has no value.** It stands in for a Brazilian real stablecoin; anyone can mint it. We have not confirmed one ready for production on Stellar.
- **Test accounts instead of wallets.** The throwaway test keys are kept in `localStorage`, and there is no wallet connection.
- **Large photos are recorded as smaller copies.** Above 500 KB, a photo is reduced to 1600 pixels on its long side in the browser, which also drops its location and date metadata. The recorded hash is of that copy, not of the original.
- **Evidence moves by hand.** Files stay in the browser that added them until someone sends the photo file, through whatever channel they choose. The sample photos are drawings, and its people are fictional.
- **The history lists only transactions sent from that browser.** The explorer link shows all of them.
- **The third party is one person** suggested by the landlord and accepted by the tenant. They cannot be replaced, and collusion is a real risk.
- **Leases cannot be extended.** After the end date either side can start the closing.
- **The contracts have not been audited.**
- **No Pix, KYC or rent payments.**

## Legal notice

Demo on the Stellar test network. tBRL is a test token with no value, and the yield is simulated. Brazilian Law 8.245/91 (art. 38, § 2) requires cash rental deposits to be held in a savings account (caderneta de poupança). This app is not such an account, and we do not claim it meets that requirement. The appointed third party's decision only sets how the smart contract splits the funds: it is not a court ruling or arbitration, and it does not stop anyone from going to court. This is not legal advice.

## Related work

We are not the first to put rental deposits on Stellar:

- **RentSafe** proposes a rental deposit escrow on Soroban.
- **LeaseFlow** combines streaming rent with a deposit.
- **Trustless Work** offers general-purpose escrow with a dispute resolver.

Twindoor focuses on what happens at move-out in Brazil: a cap of three rents, yield reserved for the tenant, answers item by item, immediate release of undisputed money, and a defined outcome for every kind of silence. The closing flow is inspired by the United Kingdom's tenancy deposit schemes.

## License

[MIT](LICENSE)
