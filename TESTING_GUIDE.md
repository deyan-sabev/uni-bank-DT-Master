# UniBank Testing Guide — Team 3: Early Withdrawal Fee

This guide explains how to run the comprehensive automated test suite for the UniBank smart contract.

> **Team 3 extension.** This guide contains the original text of the base testing guide, extended for the
> **early withdrawal fee** variant (DT-Zadanie-2026.pdf, *Team 3*). New or changed content is marked **(Team 3)**.
> The suite now has **84 tests**: 39 base tests (5 of them adapted, see
> [Changed Base Tests](#changed-base-tests-team-3)) and 45 new Team 3 tests.

## Prerequisites

- Node.js (v18 or higher recommended)
- npm or yarn

## Setup

The testing environment is already configured! All dependencies have been installed.

## Project Structure

```
uni-bank/
├── contracts/
│   └── UniBank.sol          # The smart contract (Team 3 version, contract name "UniBank")
├── test/
│   └── UniBank.test.js      # Comprehensive test suite (base tests + Team 3 tests)
├── hardhat.config.js        # Hardhat configuration
├── package.json             # NPM configuration
├── README.md                # General documentation (README-Group3.md for Team 3)
└── TESTING_GUIDE.md         # This guide (TESTING_GUIDE-Group3.md for Team 3)
```

## Running Tests

### Run All Tests

```bash
npm test
```

This will run all 84 test cases covering every requirement, base and Team 3.

### Run Tests with Verbose Output

```bash
npm run test:verbose
```

### Run Only the Team 3 Tests

```bash
npx hardhat test --grep "Team 3"
```

### Compile Contract Only

```bash
npm run compile
```

### Clean Build Artifacts

```bash
npm run clean
```

## Test Coverage

The test suite includes **9 major base test categories** and **7 Team 3 test groups** covering all requirements.

### Base Test Categories (39 tests)

### 1. 🏗️ Requirement 10: Deployment (4 tests)
- ✅ Deploy successfully with correct owner
- ✅ Start with bank inactive
- ✅ Initial interest rate at 0
- ✅ Deposit lock period of **5 minutes** *(Team 3 change, was 2)*

### 2. 💰 Requirement 12: Reserve Management (4 tests)
- ✅ Owner can add reserves
- ✅ Non-owner cannot add reserves
- ✅ Reject zero reserve amount
- ✅ Track reserves separately from deposits

### 3. 📊 Requirement 13: Interest Rate Management (3 tests)
- ✅ Owner can set interest rate
- ✅ Non-owner/non-admin cannot set rate
- ✅ Multiple rate changes work correctly

### 4. 👥 Requirements 16-18: Admin and User Management (8 tests)
- ✅ Owner can add administrator
- ✅ Non-owner cannot add admin
- ✅ Owner can revoke admin rights
- ✅ Admin can set interest rate
- ✅ Owner can whitelist users
- ✅ Admin can whitelist users
- ✅ Owner/admin can remove users
- ✅ Revoked admin cannot perform admin actions

### 5. 💵 Requirements 11 & 14: Deposits with Interest Rate Snapshot (6 tests)
- ✅ Authorized user can deposit
- ✅ Capture interest rate snapshot at deposit time *(maturity 5 minutes, Team 3 change)*
- ✅ Multiple deposits with different rates *(maturity 5 minutes, Team 3 change)*
- ✅ Unauthorized user cannot deposit
- ✅ Cannot deposit when bank inactive
- ✅ Reject zero deposit amount

### 6. 💸 Requirement 15: Withdrawals with Interest Calculation (7 tests)
- ✅ Calculate and pay interest correctly
- ✅ Emit WithdrawalMade event with correct values *(waits 5 minutes and checks all arguments, Team 3 change)*
- ✅ Use rate from deposit time, not current rate *(waits 5 minutes, Team 3 change)*
- ✅ Withdrawal before maturity pays the principal without interest *(Team 3 change, was: cannot withdraw before maturity)*
- ✅ Reserves decrease by interest amount
- ✅ Block withdrawal if reserves insufficient
- ✅ Prevent double withdrawal

### 7. 🔍 View Functions (4 tests)
- ✅ Return correct contract balance
- ✅ Return correct reserves
- ✅ Return correct deposit count
- ✅ Return correct interest rate

### 8. 🛡️ Security Features (2 tests)
- ✅ Reject direct ETH transfers
- ✅ Prevent reentrancy attacks

### 9. 🎯 Complete Integration Test (1 comprehensive test)
- ✅ Full lifecycle: deploy → setup → deposits → rate changes → withdrawals → admin revocation

### Team 3 Test Groups (45 tests)

All Team 3 tests are in the describe block **"🎓 Team 3: Early Withdrawal Fee (5-minute maturity)"** at the end of
`test/UniBank.test.js`.

### 10. ⚙️ Configuration and Constants (2 tests)
- ✅ 5-minute deposit lock and 10 000 BP fee cap
- ✅ Fee is 0 BP on a fresh contract

### 11. 🧾 Fee Management: `setEarlyWithdrawalFeeBP` (8 tests)
- ✅ Owner can set the fee and `EarlyWithdrawalFeeChanged` is emitted
- ✅ Admin can set the fee
- ✅ Regular and unauthorized users cannot set the fee
- ✅ Revoked admin cannot set the fee
- ✅ Boundary values 0 and 10 000 BP are accepted
- ✅ Fees above 10 000 BP (and `MaxUint256`) are rejected, the old fee is kept
- ✅ Old and new fee are reported correctly in each event
- ✅ Fee and interest rate are independent settings

### 12. 📸 Fee Snapshot at Deposit Time (4 tests)
- ✅ Deposit stores the fee, the rate and the 5-minute maturity
- ✅ `DepositMade` keeps its base arguments
- ✅ Changing the fee does not change existing deposits
- ✅ Fee and rate are snapshotted independently

### 13. 💸 Early Withdrawal, before the 300th second (13 tests)
- ✅ **Assignment check:** 0.95 ETH at the 299th second and 1.05 ETH at the 300th (two deposits of 1 ETH, 100 BP, fee 500 BP)
- ✅ `WithdrawalMade` (interest 0) and `EarlyWithdrawalFeeCharged` with correct values
- ✅ No interest even after 4 whole minutes (4 min 59 s)
- ✅ Exactly the fee is added to the reserves, the balance falls by the net payout
- ✅ Fee 0 BP: full principal back, event still emitted
- ✅ Fee 10 000 BP: nothing is paid, the whole principal moves to the reserves
- ✅ Fee rounds down (411 wei and 0 wei cases)
- ✅ The fee stored at deposit time is used, not the current fee
- ✅ Works with zero reserves (the fee seeds the reserves)
- ✅ Not blocked by reserves that could not pay the mature interest
- ✅ Other deposits stay untouched
- ✅ No second payout, neither right after nor after the maturity time
- ✅ Base access rules still apply (index, whitelist, bank status)

### 14. ✅ Mature Withdrawal, from the 300th second inclusive (9 tests)
- ✅ Exactly 300 s is mature: principal + interest, no fee, no fee event (even at 10 000 BP)
- ✅ Switch from fee to interest between 299 s and 300 s
- ✅ Interest keeps accruing per whole minute after maturity (7:59 → 1.07 ETH, 8:00 → 1.08 ETH)
- ✅ Stored interest rate is used, not the current one
- ✅ Reserves decrease by the interest only
- ✅ Per-minute interest rounds down before it is multiplied by the minutes (123 wei/min case)
- ✅ Succeeds when the reserves exactly equal the interest
- ✅ Whole withdrawal reverts atomically when reserves are insufficient, then succeeds after a top-up
- ✅ Fees collected from early exits count as reserves for later interest

### 15. 🔎 Preview Functions (8 tests)
- ✅ `previewInterest` returns 0 while the deposit is early (1 min and 4 min)
- ✅ `previewInterest` returns the real interest once mature
- ✅ `previewInterest` matches the interest actually paid
- ✅ `previewInterest` stays consistent with the stored rate after the rate changes
- ✅ `previewWithdrawal` (early): `isEarly = true`, fee, net payout
- ✅ `previewWithdrawal` (mature): interest, no fee
- ✅ `previewWithdrawal` matches what the user really receives
- ✅ Both previews revert for a missing or already withdrawn deposit

### 16. 🎯 Team 3 Integration Scenario (1 comprehensive test)
- ✅ Two users, changing fee and rate, two early exits and one mature exit at exactly 300 s; after every step the
  contract balance equals reserves plus the open principals

## Changed Base Tests (Team 3)

Team 3 changes two base rules (maturity 2 → 5 minutes, withdrawal before maturity allowed), so these base expectations
were adapted. The task description requires listing them:

| Base test | Change | Why |
|-----------|--------|-----|
| Should have deposit lock period of … minutes | 2 → 5 | The Team 3 maturity is 5 minutes (300 s) |
| Should capture interest rate snapshot at deposit time | `maturityPeriod` 2 → 5 | Same |
| Should allow multiple deposits with different rates | `maturity1/2` 2 → 5 | Same |
| Should emit WithdrawalMade event with correct values | Waits 5 minutes (was 3) and checks the arguments | Interest is only paid from the 300th second |
| Should use rate from deposit time, not current rate | Waits 5 minutes (was 2); expects ~1.05 ETH | Same |
| Should not allow withdrawal before maturity → Should allow withdrawal before maturity without interest | Revert expectation replaced by a successful withdrawal of the principal | Early withdrawal is allowed in Team 3 (the fee is 0 BP in that block, so the principal is returned) |

All other base tests are unchanged (roles, reserves, rate snapshot, double withdrawal, previews after 10 minutes, security,
integration).

## Understanding Test Output

### Successful Test Run

```
  UniBank Contract - Complete Test Suite

    📍 Contract deployed at: 0x5FbDB2315678afecb367f032d93F642f64180aa3

    🏗️  Requirement 10: Deployment
      ✅ Owner set correctly: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
      ✓ Should deploy successfully with correct owner
      ✅ Bank starts inactive
      ✓ Should start with bank inactive
      ✅ Initial interest rate: 0 BP
      ✓ Should have initial interest rate at 0
      ✅ Deposit lock: 5 minutes
      ✓ Should have deposit lock period of 5 minutes

    💰 Requirement 12: Reserve Management
      ✅ Added reserves: 10.0 ETH
      ✓ Should allow owner to add reserves
      ...

  84 passing (2s)
```

**(Team 3)** Output of the assignment check:

```
    🎓 Team 3: Early Withdrawal Fee (5-minute maturity)
      Early withdrawal (before the 300th second)
    ✅ 299 s: received 0.95 ETH (gas used: 81441)
    ✅ 300 s: received 1.05 ETH (gas used: 79017)
        ✔ Should pay 0.95 ETH at the 299th second and 1.05 ETH at the 300th (assignment check)
```

### Test Failure Example

If a test fails, you'll see detailed error messages:

```
  1) UniBank Contract - Complete Test Suite
       Requirement 15: Withdrawals with Interest Calculation
         Should calculate and pay interest correctly:
     
     AssertionError: expected 1020000000000000000 to be close to 1050000000000000000 ± 1000000000000000
```

**(Team 3)** Example when the maturity boundary is wrong (a contract that treats the 300th second as still early):

```
  1) UniBank Contract - Complete Test Suite
       🎓 Team 3: Early Withdrawal Fee (5-minute maturity)
         Early withdrawal (before the 300th second)
           Should pay 0.95 ETH at the 299th second and 1.05 ETH at the 300th (assignment check):
      AssertionError: expected 950000000000000000 to equal 1050000000000000000.
```

## Key Test Scenarios

### Interest Calculation Test

The test verifies:
- 1 ETH deposited at 100 BP (1% per minute)
- After 5 minutes: Expected interest = 0.05 ETH
- Total payout = 1.05 ETH

### Multi-Rate Deposit Test

1. User deposits at 100 BP (1%)
2. Admin changes rate to 200 BP (2%)
3. User makes second deposit
4. First deposit earns interest at 1%
5. Second deposit earns interest at 2%

### Admin Lifecycle Test

1. Owner creates admin
2. Admin performs actions (whitelist users, change rates)
3. Owner revokes admin rights
4. Former admin blocked from admin actions

### Reserve Protection Test

1. Large deposit made
2. Time passes (high interest accrual)
3. Withdrawal attempt when reserves < interest
4. Transaction reverts with clear error

### Early Withdrawal Fee Test (Team 3)

1. Admin sets the fee to 500 BP (5%) and the rate to 100 BP
2. User makes two deposits of 1 ETH
3. Deposit 0 is withdrawn at the 299th second → 0.95 ETH, the 0.05 ETH fee goes to the reserves, interest 0
4. Deposit 1 is withdrawn at the 300th second → 1.05 ETH, no fee, reserves −0.05 ETH

### Fee Snapshot Test (Team 3)

1. User deposits with fee 500 BP
2. Admin raises the fee to 9000 BP
3. The early withdrawal of the first deposit still costs 5% (0.95 ETH received), a new deposit would cost 90%

### Reserve From Fees Test (Team 3)

1. Fee is 10 000 BP, reserves are 0
2. User A leaves early → 1 ETH fee becomes the reserves
3. User B withdraws at the 300th second and the 0.05 ETH interest is paid from those reserves (0.95 ETH remain)

### Solvency Invariant (Team 3)

After every deposit and withdrawal the tests can check:

```
contract balance − totalReserves = sum of the principals of all open deposits
```

An early withdrawal removes `principal − fee` from the balance and adds `fee` to the reserves; a mature withdrawal
removes `principal + interest` from the balance and `interest` from the reserves. Both keep the invariant.

## Controlling Time in the Tests (Team 3)

The 299th/300th second boundary needs exact timestamps, so the Team 3 tests use a helper `withdrawAt(user, index, offsetSeconds)`:

```javascript
// Withdraw deposit `index` exactly `offsetSeconds` after it was opened
const timestamp = depositTimestamp + offsetSeconds;
await time.setNextBlockTimestamp(timestamp);          // the next block gets exactly this block.timestamp
const tx = await uniBank.connect(user).withdrawDeposit(index);
```

- `time.setNextBlockTimestamp(t)` gives the next mined transaction exactly `block.timestamp = t`. It is used for
  transactions that must succeed at an exact second (299 s vs. 300 s).
- `time.increase(seconds)` / `time.increaseTo(t)` mine a block and move the clock. They are used where a safety margin is
  enough (for example 6 minutes, or the middle of a minute for the `previewInterest` tests).
- The amount the user really received is `balanceAfter − balanceBefore + gasUsed × gasPrice`. With the gas added back,
  the tests compare **exactly** (`to.equal`), not with a tolerance.
- In the Hardhat network a reverted transaction is still mined and costs gas, so a test for a revert checks that the state
  is unchanged and that nothing was paid out, not that the wallet balance is identical.
- The helper and the constants live inside the Team 3 describe block. Put new Team 3 tests inside it.

## Gas Usage

The tests also report gas usage for each transaction, helping you understand the cost of operations.

**(Team 3)** The assignment asks to include the gas when the wallet is checked. The Team 3 helper adds the gas cost back
to the wallet difference, so the compared amount is exactly the payout from the contract (the same value as in the
events). In the assignment check an early withdrawal used about 81 400 gas and a mature one about 79 000 gas
(the early one also emits the additional `EarlyWithdrawalFeeCharged` event). The exact numbers depend on the compiler
settings and can vary slightly.

## Troubleshooting

### "Module not found" errors

```bash
npm install
```

### "Invalid opcode" or compilation errors

Make sure you're using Solidity 0.8.26:
```bash
npm run clean
npm run compile
```

### Tests timing out

Some tests use `time.increase()` to simulate time passing. These should be fast, but if tests hang:
- Check your Node.js version (v18+ recommended)
- Try running individual test files

### Running a specific test

```bash
npx hardhat test --grep "Should calculate and pay interest correctly"
```

### Error `HH701` (Team 3)

Two files in `contracts/` define a contract named `UniBank`. Keep only the Team 3 version in `contracts/UniBank.sol`
(or use a fully qualified name in `getContractFactory`).

### Base tests fail with "expected 5 to equal 2" or "did not revert" (Team 3)

You are running the **original** `UniBank.test.js` against the Team 3 contract. The original tests expect a 2-minute
maturity and a revert for early withdrawals. Use the extended test file from this repository, see
[Changed Base Tests](#changed-base-tests-team-3).

### `Timestamp is lower than previous block's timestamp` (Team 3)

`time.setNextBlockTimestamp(t)` needs `t` to be later than the latest block. Compute `t` from the deposit timestamp (as
`withdrawAt` does) and do not wait longer than the offset before the call. Do not leave a `setNextBlockTimestamp` pending
before a transaction that is expected to revert.

### An exact-amount test is off by a few thousand wei (Team 3)

You probably forgot to add the gas back to the balance difference (`gasUsed × gasPrice`).

## Testing Best Practices

1. **Run tests before deployment**: Always run the full test suite before deploying
2. **Check all tests pass**: All 84 tests should pass
3. **Review gas costs**: Check the gas usage is acceptable
4. **Test edge cases**: The suite covers edge cases, but add more if needed
5. **(Team 3) Test both sides of a boundary**: 299 s and 300 s, fee 0 and 10 000 BP, fee 10 001 BP

## Adding New Tests

To add new tests, edit `test/UniBank.test.js`:

```javascript
it("Should do something new", async function () {
  // Arrange
  await uniBank.setBankStatus(true);
  await uniBank.addAuthorizedUser(user1.address);
  
  // Act
  await uniBank.connect(user1).deposit({ value: toWei(1) });
  
  // Assert
  const count = await uniBank.getUserDepositsCount(user1.address);
  expect(count).to.equal(1);
});
```

**(Team 3)** A new test for the early withdrawal fee, placed inside the Team 3 describe block (the setup there already
activates the bank, adds an admin and two users, and sets 100 BP and 500 BP):

```javascript
it("Should charge 5% when withdrawing at the 100th second", async function () {
  // Arrange
  await uniBank.connect(user1).deposit({ value: toWei(2) });

  // Act: exactly 100 s after the deposit
  const { received } = await withdrawAt(user1, 0, 100);

  // Assert: 2 ETH - 5% = 1.9 ETH, the fee is in the reserves
  expect(received).to.equal(toWei(1.9));
  expect(await uniBank.totalReserves()).to.equal(toWei(0.1));
});
```

## Test Environment Details

- **Framework**: Hardhat
- **Assertion Library**: Chai
- **Network**: Hardhat local network (in-memory)
- **Solidity Version**: 0.8.26
- **Test Accounts**: 5 accounts with 10,000 ETH each

## Continuous Integration

To run tests in CI/CD pipelines:

```yaml
# Example for GitHub Actions
- name: Install dependencies
  run: npm install
  
- name: Run tests
  run: npm test
```

## Performance

The complete test suite runs in approximately **5-10 seconds** on a modern machine.

## Next Steps

After all tests pass:
1. ✅ Tests verify all requirements (10-18)
2. ✅ **(Team 3)** Tests verify the early withdrawal fee rules from the assignment
3. ✅ Review the test output for any warnings
4. ✅ Deploy to Remix VM (Prague) for manual testing
5. ✅ Use README-Group3.md for manual testing scenarios

## Support

If you encounter issues:
1. Check this guide
2. Review the test code in `test/UniBank.test.js`
3. Check Hardhat documentation: https://hardhat.org/

---

**Happy Testing! 🚀**
