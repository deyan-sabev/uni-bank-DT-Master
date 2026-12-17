# UniBank Smart Contract — Team 3: Early Withdrawal Fee

A simple educational banking smart contract for learning about deposits, withdrawals, interest rates, role-based access control, and reserve management.

> **Team 3 extension.** This version of the README contains the original text of the base project, extended with the
> **early withdrawal fee** variant from the assignment (DT-Zadanie-2026.pdf, *Team 3*). Everything that is new or
> changed compared to the base contract is marked **(Team 3)**. Contract file: `UniBank.sol` (Solidity 0.8.26).

## Team 3 members
- Mesru Fikret
- Nerdzhan Imam
- Deyan Sabev

## Team 3 at a Glance

| Rule | Base contract | Team 3 |
|------|---------------|--------|
| Maturity period | 2 minutes (120 s) | **5 minutes (300 s)** |
| Withdrawal before maturity | Rejected ("Your deposit has not reached maturity.") | **Allowed**: no interest, a fee is withheld |
| Fee | – | Set by owner/admin, **0–10 000 BP**, snapshotted per deposit |
| Fee destination | – | **Added to `totalReserves`** (stays in the contract) |
| Withdrawal from the 300th second (inclusive) | Principal + interest | Principal + usual interest, **no fee** |
| `previewInterest` before maturity | Interest so far | **Returns 0** |

Formulas (all amounts in wei, integer division rounds down):

```
Early  (block.timestamp <  depositTime + 300 s):  fee = principal × feeBP / 10 000
                                                  payout = principal − fee,  interest = 0
Mature (block.timestamp >= depositTime + 300 s):  interest = (principal × rateBP / 10 000) × wholeMinutes
                                                  payout = principal + interest,  fee = 0
```

## Key Concepts

### Interest Rate System
- Interest rates are set **per minute** in **basis points** (100 BP = 1%)
- Each deposit captures a **snapshot** of the current interest rate
- Changing the interest rate only affects **NEW** deposits
- Example: 100 BP = 1% per minute
- **(Team 3)** Interest is only paid for mature withdrawals (from the 300th second). Interest keeps accruing after
  maturity, for every whole minute until the withdrawal.

### Early Withdrawal Fee (Team 3)
- The owner or an administrator sets the fee with `setEarlyWithdrawalFeeBP(uint256)`. Allowed range: **0 to 10 000 BP**
  (10 000 BP = 100%). Higher values are rejected with `"Fee must be between 0 and 10000 BP."`
- Each deposit captures a **snapshot** of the current fee, exactly like the interest rate. Changing the fee only affects
  **NEW** deposits.
- Before the 300th second the user may withdraw, but receives **no interest** and the fee
  `principal × feeBP / 10 000` is withheld. The withheld fee is added to `totalReserves`.
- From the 300th second **inclusive** the user receives the principal and the usual interest, with **no fee**.
- The fee is rounded **down** (integer math). Example: 999 wei at 1 BP → fee 0.

### Reserve Management
- The owner must add reserves to cover interest payments
- Reserves are tracked separately from user deposits
- Withdrawals will fail if reserves are insufficient
- **(Team 3)** The reserve check applies to the **interest** of mature withdrawals. Early withdrawals owe no interest, so
  they never fail because of low reserves.
- **(Team 3)** Collected early withdrawal fees are added to the reserves and can later pay the interest of other users.
- **(Team 3)** Accounting invariant: `contract balance = totalReserves + principal of all open (not withdrawn) deposits`.

### Role-Based Access Control
- **Owner** manages the bank and administrators. Customer access requires separate authorization.
- **Administrator**: Can manage users and change interest rates
- **Authorized User**: Can deposit and withdraw (must be whitelisted)
- **(Team 3)** The owner and administrators can also change the early withdrawal fee.

| Role | Who | Functions |
|------|-----|-----------|
| Owner | Deployer account | `setBankStatus`, `addReserves`, `addAdmin`, `revokeAdmin` + all admin functions |
| Administrator | Added by the owner | `setInterestRatePerMinuteBP`, `setEarlyWithdrawalFeeBP` **(Team 3)**, `addAuthorizedUser`, `removeAuthorizedUser` |
| Authorized user | Whitelisted by owner/admin | `deposit`, `withdrawDeposit` |

### Deposit Lock Period
- All deposits have a **5-minute (300 s) maturity period** **(Team 3; the base contract uses 2 minutes)**
- Users can withdraw before maturity **(Team 3)**, but they pay the early withdrawal fee and earn no interest
- The boundary is inclusive: at exactly the 300th second the deposit is already mature

## Testing Guide for Remix VM (Prague)

### Accounts and Roles

Use separate accounts in Remix for the different roles:

| Remix account | Role |
|---------------|------|
| Account 1 | Owner (deploys the contract) |
| Account 2 | Administrator |
| Account 3 | Authorized user (main tester) |
| Account 4 | Not whitelisted user (for refusal tests) |

> **Remember:** the *Value* field in Remix stays set after a payable call. Set **Value back to 0** before calling a
> non-payable function (for example `withdrawDeposit`), otherwise the transaction is rejected.

### Step 1: Deploy the Contract

1. Open [Remix IDE](https://app.remix.live/)
2. Create a new file `UniBank.sol` and paste the contract code
3. Set compiler to **0.8.26**
4. Select environment: **Remix VM (Prague)**
5. Deploy the contract
6. Note the deployed contract address

### Step 2: Initial Setup (As Owner)

The deployer account is automatically the owner.

#### 2.1 Activate the Bank
```solidity
setBankStatus(true)
```

#### 2.2 Set Initial Interest Rate
Set to 100 BP (1% per minute):
```solidity
setInterestRatePerMinuteBP(100)
```

#### 2.3 Add Reserves
Add sufficient ETH to cover interest payments:
```solidity
addReserves() // Send 10 ETH
```
Check reserves:
```solidity
getReserves() // Should return 10000000000000000000 (10 ETH in wei)
```

#### 2.4 Create an Administrator
Switch to a different account in Remix, copy its address, then switch back to owner:
```solidity
addAdmin(0x...) // Paste admin address
```
Verify:
```solidity
admins(0x...) // Should return true
```

#### 2.5 Whitelist Users
Add the owner and admin as authorized users:
```solidity
addAuthorizedUser(0x...) // Owner address
addAuthorizedUser(0x...) // Admin address
addAuthorizedUser(0x...) // Another test user
```

#### 2.6 Set the Early Withdrawal Fee (Team 3)
Set the fee to 500 BP (5%). The owner or the admin can do this:
```solidity
setEarlyWithdrawalFeeBP(500)
```
Check event `EarlyWithdrawalFeeChanged` — old fee should be 0, new fee 500. Verify:
```solidity
earlyWithdrawalFeeBP() // Should return 500
```

### Step 3: Test Deposits (As Authorized User)

Switch to an authorized user account:

#### 3.1 Make First Deposit
```solidity
deposit() // Send 1 ETH
```
Check event `DepositMade` - note the `depositIndex` (should be 0) and `rateBP` (should be 100)

#### 3.2 View Deposit Details
```solidity
getUserDepositsCount(0x...) // Your address, should return 1
getDeposit(0x..., 0) // Your address and depositIndex 0
```
**(Team 3)** `getDeposit` now returns six values. Expected for deposit 0:

| Field | Value |
|-------|-------|
| `amount` | 1000000000000000000 |
| `interestRateBPAtDeposit` | 100 |
| `maturityPeriodMinutes` | 5 |
| `withdrawn` | false |
| `earlyWithdrawalFeeBPAtDeposit` | 500 |

### Step 4: Test Admin Functions

Switch to the admin account:

#### 4.1 Change Interest Rate
```solidity
setInterestRatePerMinuteBP(200) // Change to 2% per minute
```
Check event `InterestRateChanged` - old rate should be 100, new rate 200

#### 4.2 Change the Early Withdrawal Fee (Team 3)
```solidity
setEarlyWithdrawalFeeBP(1000) // Change to 10%
```
Check event `EarlyWithdrawalFeeChanged` - old fee should be 500, new fee 1000. Deposit 0 keeps its own fee (500 BP).

#### 4.3 Whitelist a New User
```solidity
addAuthorizedUser(0x...) // New user address
```

#### 4.4 Remove a User
```solidity
removeAuthorizedUser(0x...) // Some user address
```

### Step 5: Test Multiple Deposits with Different Rates and Fees

Switch to an authorized user:

#### 5.1 Make Second Deposit (at new rate and fee)
```solidity
deposit() // Send 1 ETH
```
This deposit should capture the NEW rate (200 BP = 2% per minute) **and the NEW fee (1000 BP = 10%) (Team 3)**

Verify:
```solidity
getDeposit(0x..., 1) // depositIndex 1, should show interestRateBPAtDeposit = 200 and earlyWithdrawalFeeBPAtDeposit = 1000
```

### Step 6: Test Interest and Withdrawal Preview

While waiting for maturity, preview the interest:
```solidity
previewInterest(0x..., 0) // Your address, depositIndex 0
previewInterest(0x..., 1) // Your address, depositIndex 1
```

**(Team 3)** Both calls return **0** while the deposits are younger than 5 minutes, because an early withdrawal earns no
interest. Use `previewWithdrawal` to see what a withdrawal would pay right now:
```solidity
previewWithdrawal(0x..., 0) // isEarly = true, interest = 0, fee = 50000000000000000 (0.05 ETH), netPayout = 950000000000000000 (0.95 ETH)
previewWithdrawal(0x..., 1) // isEarly = true, interest = 0, fee = 100000000000000000 (0.1 ETH), netPayout = 900000000000000000 (0.9 ETH)
```

After the maturity (Step 8) the second deposit accrues interest at double the rate of the first one would have!

### Step 7: Test Early Withdrawal (Team 3)

Do this **before 5 minutes have passed since deposit 0** (the deposit is still early). Switch to the deposit owner and make
sure *Value* is 0:

#### 7.1 Withdraw Deposit 0 Early (successful case)
```solidity
withdrawDeposit(0) // depositIndex 0
```
Check the events:
- `WithdrawalMade`: `principal` = 1 ETH, `interest` = **0**
- `EarlyWithdrawalFeeCharged`: `feeBP` = 500, `fee` = 0.05 ETH, `netPayout` = **0.95 ETH**

Verify:
```solidity
getReserves() // 10.05 ETH: the 0.05 ETH fee was added to the reserves
getDeposit(0x..., 0) // withdrawn = true
```

#### 7.2 Try to Withdraw Again (expected refusal)
```solidity
withdrawDeposit(0)
```
Expected: the transaction reverts with **"Deposit already withdrawn."** No ETH is paid.

### Step 8: Wait for Maturity

**IMPORTANT**: In Remix VM, you need to wait **5 minutes** (300 seconds, counted from the moment of the deposit) OR manipulate time.

To test immediately, you can:
1. Wait 5 minutes in real time
2. Use Remix's time manipulation (if available)
3. For educational purposes, temporarily change `DEPOSIT_LOCK_MINUTES` to `0` in the contract. **Note (Team 3):** with `0`
   every deposit is mature immediately, so you can no longer test the early withdrawal path. Use this only to check the
   mature path and restore `5` afterwards.

### Step 9: Test Withdrawals After Maturity

After 5 minutes have passed since deposit 1:

#### 9.1 Withdraw Second Deposit (at new rate, mature)
```solidity
withdrawDeposit(1) // depositIndex 1
```
Check event `WithdrawalMade`:
- `principal` should be your deposit amount
- `interest` should be calculated at **2%** per minute for the **whole minutes** elapsed: 5 minutes → 0.1 ETH
- You receive `principal + interest` = **1.1 ETH**. **No fee is charged** and no `EarlyWithdrawalFeeCharged` event is emitted.

Verify reserves decreased by the interest only:
```solidity
getReserves() // 10.05 − 0.1 = 9.95 ETH
```

> **(Team 3)** If you had kept deposit 0 (rate 100 BP, fee 500 BP) until maturity instead of withdrawing it early in Step 7,
> it would have paid 1 ETH + 5 × 0.01 ETH = **1.05 ETH** at the 300th second, i.e. interest at **1% per minute**, which is half
> of the interest of deposit 1 (2% per minute).

### Step 10: Test Insufficient Reserves Scenario

To test the reserve protection:

1. Make a large deposit (e.g., 50 ETH)
2. Wait for some time to accrue significant interest (at 200 BP the interest is 1 ETH per minute, so about 10 minutes
   exceed the remaining reserves)
3. Try to withdraw when reserves are insufficient

Expected: Transaction should revert with "Insufficient reserves to cover interest."

**(Team 3)** The revert is atomic: the deposit stays open (`withdrawn = false`), reserves and balances are unchanged.
The same deposit can be withdrawn **early** (before its 300th second) without any reserve problem, because early
withdrawals owe no interest.

### Step 11: Test Admin Rights Revocation

Switch to owner account:

#### 11.1 Revoke Admin Rights
```solidity
revokeAdmin(0x...) // Admin address
```

#### 11.2 Verify Admin Can No Longer Perform Actions

Switch to the former admin account and try:
```solidity
setInterestRatePerMinuteBP(300) // Should fail
setEarlyWithdrawalFeeBP(300) // Should fail (Team 3)
addAuthorizedUser(0x...) // Should fail
```

All should revert with "Only owner or admin can execute this."

### Step 12: Test Access Control and Limits

#### 12.1 Test Unauthorized User Deposit
Switch to an account that was NOT whitelisted:
```solidity
deposit() // Should fail with "User is not authorized."
```

#### 12.2 Test Bank Deactivation
Switch to owner:
```solidity
setBankStatus(false)
```

Now try to deposit as an authorized user:
```solidity
deposit() // Should fail with "Bank is not active."
```
**(Team 3)** `withdrawDeposit(...)` also fails with "Bank is not active." for early withdrawals. Re-activate with
`setBankStatus(true)` afterwards.

#### 12.3 Test the Fee Limit (Team 3)
As owner or admin:
```solidity
setEarlyWithdrawalFeeBP(10001) // Should fail with "Fee must be between 0 and 10000 BP."
setEarlyWithdrawalFeeBP(10000) // Allowed (100%): an early withdrawal then returns 0 ETH
setEarlyWithdrawalFeeBP(0)     // Allowed: an early withdrawal returns the full principal
```

## Key Transactions for the Demonstration (Team 3)

Besides the preparation, these three transactions show the new behaviour. Use a fresh deployment, set the rate to
**100 BP** and the fee to **500 BP**, add reserves, whitelist a user and let that user make **two deposits of 1 ETH**
(indexes 0 and 1).

| # | Transaction | Expected result |
|---|-------------|-----------------|
| 1 | `withdrawDeposit(0)` **before** 300 s | **Success.** User receives **0.95 ETH** (1 ETH − 5% fee). `WithdrawalMade.interest` = 0, `EarlyWithdrawalFeeCharged.fee` = 0.05 ETH. Reserves **+0.05 ETH**. |
| 2 | `withdrawDeposit(1)` **at or after** 300 s (5 whole minutes) | **Success.** User receives **1.05 ETH** (1 ETH + 5 × 0.01 ETH). No fee, no `EarlyWithdrawalFeeCharged` event. Reserves **−0.05 ETH**. |
| 3 | `setEarlyWithdrawalFeeBP(10001)` (or `withdrawDeposit(0)` a second time) | **Expected refusal.** Reverts with `"Fee must be between 0 and 10000 BP."` (or `"Deposit already withdrawn."`). Nothing changes. |

Remix runs in real time, so you cannot hit the exact 299th/300th second by hand. The exact boundary (0.95 ETH at 299 s,
1.05 ETH at 300 s) is verified by the automated Hardhat test *"Should pay 0.95 ETH at the 299th second and 1.05 ETH at the
300th (assignment check)"*, see `TESTING_GUIDE-Group3.md`. Compare the amounts with the events and the change of
`getReserves()`; when checking the wallet balance, add the gas cost of the transaction.

## Interest Calculation Example

### Example 1: 1 ETH at 1% per minute for 5 minutes

- Principal: 1 ETH = 1,000,000,000,000,000,000 wei
- Rate: 100 BP = 1%
- Time: 5 minutes
- Interest per minute: 1 ETH × 100 / 10,000 = 0.01 ETH
- Total interest: 0.01 ETH × 5 = 0.05 ETH
- **Total payout: 1.05 ETH**

### Example 2: 1 ETH at 2% per minute for 5 minutes

- Principal: 1 ETH
- Rate: 200 BP = 2%
- Time: 5 minutes
- Interest per minute: 1 ETH × 200 / 10,000 = 0.02 ETH
- Total interest: 0.02 ETH × 5 = 0.1 ETH
- **Total payout: 1.1 ETH**

> **(Team 3)** Both examples are mature withdrawals: 5 minutes is exactly the maturity period.

### Example 3: Interest keeps accruing after maturity (Team 3)

- 1 ETH at 100 BP, withdrawal after 7 minutes 59 seconds → 7 whole minutes → interest 0.07 ETH → **payout 1.07 ETH**
- The same deposit at 8 minutes 0 seconds → 8 whole minutes → interest 0.08 ETH → **payout 1.08 ETH**

### Example 4: Early withdrawal fee (Team 3)

- Principal: 1 ETH, fee 500 BP (5%), withdrawal at the 299th second
- Fee: 1 ETH × 500 / 10,000 = 0.05 ETH (added to the reserves)
- Interest: 0 (the deposit is not mature)
- **Total payout: 0.95 ETH**

Other cases: fee 0 BP → payout 1 ETH; fee 10 000 BP (100%) → payout 0 ETH and the whole principal goes to the reserves.

### Example 5: Rounding (Team 3)

- Fee: 12,345 wei at 333 BP → 12,345 × 333 / 10,000 = 411.0885 → **fee 411 wei**, payout 11,934 wei
- Interest: 12,345 wei at 100 BP → 123.45 → **123 wei per minute** (rounded down first, then multiplied by the minutes):
  615 wei after 5 minutes, 738 wei after 6 minutes

## Function Reference

### Owner Functions
- `setBankStatus(bool)` - Activate or deactivate the bank
- `addReserves()` - Add ETH reserves to cover interest (payable)
- `addAdmin(address)` - Grant admin rights
- `revokeAdmin(address)` - Revoke admin rights

### Owner or Admin Functions
- `setInterestRatePerMinuteBP(uint256)` - Set interest rate for NEW deposits
- `setEarlyWithdrawalFeeBP(uint256)` - Set the early withdrawal fee (0–10 000 BP) for NEW deposits **(Team 3)**
- `addAuthorizedUser(address)` - Whitelist a user
- `removeAuthorizedUser(address)` - Remove a user from whitelist

### User Functions
- `deposit()` - Deposit ETH (payable, must be authorized). Stores the current rate **and fee** in the deposit.
- `withdrawDeposit(uint256)` - Withdraw a specific deposit. **(Team 3)** Before the 300th second: principal minus fee, no
  interest. From the 300th second: principal plus interest, no fee.

### View Functions
- `getEthBalance()` - Get contract's total ETH balance
- `getReserves()` - Get total reserves for interest (including collected fees)
- `getUserDepositsCount(address)` - Get number of deposits for a user
- `getDeposit(address, uint256)` - Get deposit details. **(Team 3)** Returns six values, the sixth is
  `earlyWithdrawalFeeBPAtDeposit`.
- `previewInterest(address, uint256)` - Preview current interest for a deposit. **(Team 3)** Returns 0 before maturity.
- `previewWithdrawal(address, uint256)` - **(Team 3)** Returns `(isEarly, interest, fee, netPayout)` for a withdrawal
  made now.
- `earlyWithdrawalFeeBP()` - **(Team 3)** Current fee for new deposits
- Constants **(Team 3)**: `DEPOSIT_LOCK_MINUTES` = 5, `MAX_EARLY_WITHDRAWAL_FEE_BP` = 10000

### Events
- `DepositMade(account, depositIndex, amount, rateBP, timestamp)` - unchanged
- `WithdrawalMade(account, depositIndex, principal, interest, timestamp)` - unchanged; for early withdrawals
  `interest` = 0
- `EarlyWithdrawalFeeChanged(by, oldFeeBP, newFeeBP)` - **(Team 3)** fee setting changed
- `EarlyWithdrawalFeeCharged(account, depositIndex, feeBP, fee, netPayout, timestamp)` - **(Team 3)** emitted in
  addition to `WithdrawalMade`, only for early withdrawals

## Security Features

1. **Checks-Effects-Interactions Pattern**: Prevents reentrancy attacks
2. **Separate Reserve Accounting**: Reserves tracked separately from deposits
3. **Role-Based Access Control**: Three-tier permission system
4. **Deposit Maturity Lock**: Defines when interest is paid and when the early withdrawal fee applies **(Team 3: no longer blocks early withdrawals)**
5. **Interest Rate Snapshot**: Each deposit locks in its rate
6. **Overflow Protection**: Solidity 0.8+ built-in checks
7. **No Direct Transfers**: `receive()` and `fallback()` reject accidental ETH
8. **Fee Cap (Team 3)**: The fee cannot exceed 10 000 BP (100%), so the payout can never underflow
9. **Fee Snapshot (Team 3)**: Each deposit locks in its fee; later changes cannot make an open deposit more expensive
10. **No Double Payout (Team 3)**: The `withdrawn` flag is set before the transfer, also for early withdrawals
11. **Atomic Failure (Team 3)**: If the reserves cannot cover the interest, the whole withdrawal reverts

## Common Issues

### "User is not authorized"
- The user must be whitelisted using `addAuthorizedUser()`

### "Bank is not active"
- Owner must call `setBankStatus(true)`

### "Your deposit has not reached maturity"
- **(Team 3)** This message no longer exists. Withdrawing before maturity is allowed, but costs the early withdrawal fee
  and earns no interest. (In the base contract: wait at least 2 minutes after depositing.)

### "Insufficient reserves to cover interest"
- Owner needs to add more reserves using `addReserves()`
- **(Team 3)** Only mature withdrawals can fail like this; early withdrawals owe no interest

### "Deposit does not exist"
- Check the deposit index using `getUserDepositsCount()`

### "Deposit already withdrawn" (Team 3)
- Each deposit can be paid out only once, early or mature. Use another index.

### "Fee must be between 0 and 10000 BP." (Team 3)
- The fee is in basis points: 500 = 5%, 10000 = 100%.

### I received less than I deposited (Team 3)
- The deposit was withdrawn before the 300th second. Check the `EarlyWithdrawalFeeCharged` event and the
  `earlyWithdrawalFeeBPAtDeposit` value in `getDeposit`.

### `previewInterest` returns 0 (Team 3)
- The deposit is younger than 300 seconds. Use `previewWithdrawal` to see the fee and the net payout.

## Notes for Students

- Interest is calculated using **integer math**, which rounds down
- Time is measured in **whole minutes** (partial minutes don't count)
- The interest rate is in **basis points**: 100 BP = 1%, 10 BP = 0.1%
- Each user can have **multiple active deposits**
- Each deposit remembers its own interest rate
- The contract uses **wei** (1 ETH = 10^18 wei)
- **(Team 3)** Each deposit also remembers its own early withdrawal fee
- **(Team 3)** The fee is calculated on the **principal**; the interest never reduces it
- **(Team 3)** The fee is rounded down; at the exact 300th second no fee applies
- **(Team 3)** Time is the `block.timestamp` of the withdrawal transaction

## Automated Tests (Hardhat)

The Hardhat tests are optional additions to the manual Remix scenario. The file `test/UniBank.test.js` contains the base
tests and the Team 3 tests (84 in total). Some base expectations change in this variant (5-minute maturity, early
withdrawal allowed); they are listed in `TESTING_GUIDE-Group3.md`.

```bash
npm test
```

## License

MIT License - Educational purposes
