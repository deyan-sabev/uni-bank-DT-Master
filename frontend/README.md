# UniBank Dapp Frontend — Team 3: Early Withdrawal Fee

Modern Web3 banking dapp for interacting with the UniBank smart contract with the
**Team 3** extension (**Екип 3 · Такса при предсрочно теглене**).

The active React UI lives in `src/main.tsx`, `src/session.tsx`, `src/customer.tsx`,
`src/admin.tsx`, and `src/bank.ts`; it is served by Vite with the contract metadata
generated in `.local/8545/public/unibank.json`.

## Quick Start

From the repository root (recommended — starts a local Hardhat node, deploys and
seeds the Team 3 contract, then starts the frontend):

```bash
npm install
npm run dev
```

Open http://localhost:5173 and connect MetaMask to the local Hardhat network
(`127.0.0.1:8545`, chain ID `1337`).

Frontend-only commands:

```bash
npm run build   # type-check and build the dapp
npm run test:ui # component tests
npm run test:e2e # Hardhat + Playwright flows
```

The local seed sets the bank active, rate `100 BP`, reserves `50 ETH`, the early
withdrawal fee to `500 BP` (5%), and creates an owner, administrator, two customers
and a guest account.

## Team 3 Changes Implemented in the DApp

The UI was updated to match the Team 3 `contracts/UniBank.sol`:

- **5-minute maturity (`DEPOSIT_LOCK_MINUTES = 5`)**: dashboards, deposit rows,
  details and the new-deposit form read the 300-second term from the contract and
  show an **Early** countdown before maturity instead of blocking withdrawals.
  The session clock is anchored to the latest block timestamp and ticks every
  second locally, so the countdown and **Early/Matured** status stay live without
  RPC calls. Early withdrawals remain fixed (no interest) for the first 5 minutes;
  after maturity, interest and payout previews grow at whole-minute boundaries,
  with a live countdown to the next interest update shown in the status badge and
  deposit details.
  Chain state is checked sparingly (every 5 seconds) and only fully reloaded when
  a block contains a transaction, a time jump, a local transaction or the tab
  regains visibility — empty interval blocks do not trigger contract reads.
- **Early withdrawal fee management (`earlyWithdrawalFeeBP`, `MAX_EARLY_WITHDRAWAL_FEE_BP`)**:
  - owners and administrators get an **Early withdrawal fee** tab in Administration,
  - input is validated in the UI against the contract cap (0–10,000 BP; 10,000 BP = 100%),
  - changes call `setEarlyWithdrawalFeeBP` and emit/display `EarlyWithdrawalFeeChanged`,
  - the current fee is shown on the dashboard and in the admin overview.
- **Per-deposit fee snapshot (`earlyWithdrawalFeeBPAtDeposit`)**: `getDeposit` is
  decoded with all six return values; each deposit keeps and displays its own
  snapshotted fee even after the administrator changes the current fee.
- **Early vs mature withdrawal previews**:
  - every open deposit calls `previewWithdrawal(user, index)` and displays
    `(isEarly, interest, fee, netPayout)`,
  - early withdrawals show **no interest**, the stored fee and a **net payout**
    (`principal − fee`) and a **Withdraw early** button with a confirmation warning,
  - from the 300th second inclusive the UI switches to **Matured** and pays
    `principal + interest` with no fee.
- **Reserve rules**:
  - only matured withdrawals are blocked by insufficient reserves for interest,
  - early withdrawals are allowed even with zero/low reserves and never consume them,
  - fees withheld on early withdrawals are added to `totalReserves`; the UI reads
    the updated reserves,
  - “Available to withdraw” uses each deposit's actual net preview payout and does not
    double-count shared reserves.
- **New deposit review**: shows the current early withdrawal fee and estimated early
  payout, captures both rate and fee terms, and blocks submission if either term
  changes while the review step is open.
- **Transactions and receipts**:
  - parse and render `EarlyWithdrawalFeeCharged` and `EarlyWithdrawalFeeChanged`,
  - customer history includes early-fee charges and can filter them,
  - withdrawal receipts show principal, interest, early fee (BP and ETH) and the net
    payout; mature receipts show principal + interest and no fee.
- **Friendly administrative actions**: the Administration tabs use plain labels
  without Solidity signatures. **Authorize user** and **Remove user** live in the same
  tab (remove below), as do **Add administrator** and **Revoke administrator**.
  Other tabs include **Overview** (bank status, rate, early fee, reserves and role
  counts), **Interest rate**, **Early withdrawal fee**, **Reserves** and **Activity**.
  Customer actions use **New deposit**, **Review deposit**, **Withdraw early** and
  **Withdraw**, with the standard **Confirm in MetaMask** button.
- **Contract view functions**: the client calls `getEthBalance()`, `getReserves()`,
  `totalReserves()`, `owner()`, `active()`, `admins(address)`,
  `authorizedUsers(address)`, `getUserDepositsCount(address)`, `getDeposit()` and
  `previewWithdrawal()`. Raw getter names and values are shown on the
  wallet/connection page; the deposit details interest comes from
  `previewWithdrawal()` without a duplicate preview call.
- **Tests and local workflow**:
  - component tests cover early status, fee validation, stale fee review, details and
    early payout,
  - Playwright flows cover the 5-minute maturity, early withdrawal, admin fee changes
    and receipts,
  - local seeding sets the early fee to `500 BP`.

## Features

- MetaMask wallet integration with local Hardhat workflow
- Multi-role support (Owner / Admin / Authorized user)
- Dashboard with live balance, rate, fee and lock-period terms; admin overview with reserves
- Real-time deposit tracking with interest, early-fee and net-payout previews
- Early withdrawal before maturity (fee withheld, no interest, fee added to reserves)
- Mature withdrawal from the 300th second (principal + interest, no fee)
- Admin control for the early withdrawal fee (0–10,000 BP)
- Transaction history, detailed receipts and event parsing
- Transaction management with fee estimation and error feedback
- Responsive UI for desktop and mobile

## Key Concepts

- **Interest Rates**: basis points per minute (`100 BP = 1%`); snapshotted per deposit.
- **Maturity / Lock Period**: `5 minutes` (`300 seconds`); the boundary is inclusive.
- **Early Withdrawal Fee**: owner/admin sets `0–10,000 BP`; snapshotted per deposit;
  applies only to early withdrawals and is added to contract reserves.
- **Early payout**: `principal − (principal × feeBP / 10,000)`, no interest.
- **Mature payout**: `principal + (principal × rateBP / 10,000) × whole minutes`, no fee.
- **Previews**: `previewWithdrawal` returns `(isEarly, interest, fee, netPayout)`.
- **Reserves**: owner funds reserves for mature interest; collected early fees increase
  reserves; early withdrawals do not require reserves.

## Troubleshooting

- **"User is not authorized"** → Ask an admin to whitelist the wallet. Owners and
  administrators need explicit authorization to deposit or withdraw.
- **"Bank is not active"** → Owner must activate the bank; deposits and withdrawals
  (including early ones) are blocked while inactive.
- **"Fee must be between 0 and 10000 BP."** → Enter a fee from `0` to `10,000` BP.
- **"Deposit already withdrawn."** → Each deposit can be withdrawn only once.
- **"Insufficient reserves to cover interest."** → Owner must add reserves; only mature
  withdrawals can fail this way because early withdrawals owe no interest.
- **"I received less than I deposited"** → The deposit was withdrawn early; check the
  fee snapshot and the `EarlyWithdrawalFeeCharged` event in the receipt.

## Tech Stack

React + TypeScript + Vite + Ethers.js v6 + React Router + Tailwind CSS + Vitest +
Playwright + Hardhat
