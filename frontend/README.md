# UniBank Dapp Frontend

Modern Web3 banking dapp for interacting with the UniBank smart contract (Team 3: early withdrawal fee variant).

## Quick Start

```bash
npm install
npm run dev
```

Open http://localhost:5173, connect MetaMask, paste your contract address, and start banking!

## Features

✅ MetaMask wallet integration  
✅ Multi-role support (Owner/Admin/User)  
✅ Real-time deposit tracking with interest, early-fee and net-payout previews  
✅ Early withdrawal before maturity (fee withheld, no interest)  
✅ Admin control for the early withdrawal fee (0–10,000 BP)  
✅ Transaction management with toasts  
✅ Network-agnostic (works with any EVM chain)  
✅ Modern, responsive UI  

## Usage

1. **Connect Wallet** - Click the connect button
2. **Set Contract** - Paste your deployed UniBank address
3. **Interact** - Use Overview, Deposits, or Admin tabs based on your role
   - **Deposits**: shows the current rate, 5-minute lock period and early withdrawal fee for new deposits. Each deposit displays its snapshotted rate and fee, early/mature status, and current preview (interest, fee, net payout).
   - **Withdraw early**: available before maturity — returns no interest and deducts the fee stored with the deposit.
   - **Withdraw**: available from the 300th second — returns principal + interest, with no fee.
   - **Admin**: Owner and administrators can set the early withdrawal fee in addition to the interest rate.

## Key Concepts

- **Interest Rates**: Basis points per minute (100 BP = 1%)
- **Lock Period / Maturity**: 5 minutes (300 seconds); early withdrawals are allowed and charged a fee
- **Early Withdrawal Fee**: Owner or admin sets 0–10,000 BP (max 100%); snapshotted into each deposit when made; applies only to early withdrawals and is added to the contract reserves
- **Early vs Mature**:
  - Before the 300th second: no interest, payout = principal − (principal × feeBP / 10,000)
  - From the 300th second inclusive: payout = principal + interest (whole minutes at the stored rate), no fee
- **Reserves**: Owner must fund to pay interest; collected early withdrawal fees increase the reserves
- **Previews**: `previewWithdrawal` returns `(isEarly, interest, fee, netPayout)` for the current moment; `previewInterest` returns 0 while a deposit is early.

## Troubleshooting

- **"User is not authorized"** → Ask admin to whitelist you
- **"Bank is not active"** → Owner must activate the bank; deposits and withdrawals (including early ones) are blocked
- **"Fee must be between 0 and 10000 BP."** → Enter a fee from 0 to 10,000 basis points
- **"Deposit already withdrawn."** → Each deposit can be withdrawn only once
- **"Insufficient reserves to cover interest."** → Owner must add reserves; only mature withdrawals can fail this way because early withdrawals owe no interest
- **"I received less than I deposited"** → The deposit was withdrawn early; check the fee at deposit and the `EarlyWithdrawalFeeCharged` event
- **`previewInterest` returns 0** → The deposit is younger than 300 seconds; early withdrawals earn no interest

## Tech Stack

React + TypeScript + Vite + Ethers.js v6 + Tailwind CSS
