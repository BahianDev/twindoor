# Working on this repository

Twindoor is a rental deposit escrow on Stellar testnet. Read [README.md](README.md) for what it does and what is simulated.

## Run

```sh
npm start
```

Node.js 22.12+ is enough to run the app against the deployed contracts.

## Contracts

Requires Rust 1.91+, `rustup target add wasm32v1-none` and Stellar CLI 30+.

```sh
stellar contract build
cargo test
cargo clippy --all-targets
cargo fmt --check
```

Use `stellar contract build`, not `cargo build --target wasm32v1-none`: the SDK rejects the latter.

After changing a contract's public interface, rebuild and run `./scripts/generate-bindings.sh`. Never edit the generated clients in `web/src/contracts/` by hand.

## Testnet

```sh
stellar keys generate my-key --network testnet --fund
npm --prefix web install
SOURCE=my-key ./scripts/deploy-testnet.sh
```

This deploys the three contracts, funds the yield reserve, regenerates the clients and updates `web/src/contracts/testnet.json`. It costs several thousand test XLM, which one Friendbot account covers.

- `scripts/demo-cycle.sh` runs a full lease with a dispute and prints the transaction hashes.
- `scripts/extend-testnet.sh` keeps the deployed contracts from being archived. Without it they last about 7 days.

## Rules that must not break

- Deductions reach the principal only. All yield goes to the tenant.
- In every outcome, payouts add up to principal plus redeemed yield, and nothing stays in the contract for that agreement.
- Every state that holds money has a deadline anyone can execute, except `Active`, which either side can end after the end date.
- No personal data or free text reaches the ledger. Only salted hashes do.
- Amounts are `i128` with 7 decimals. Use `bigint` in TypeScript, never floating point.
- The appointed third party is never called a mediator, arbitrator or judge in the interface.
- The interface is in English and says who holds the money, what happens next and what happens if nobody acts.
- Do not reword the legal notice, and never present the test network or the simulated yield as real.

## Look

- Two painted doors: blue is always the tenant, coral always the landlord, yellow the money held for both. Do not use these colours for anything else, buttons included.
- Labels and pattern repeat what colour says. Text on coral and yellow is dark, never white.
- Movement shows where money goes or that a step has arrived. It stops for people who ask for reduced motion.
