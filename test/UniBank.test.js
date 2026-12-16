/**
 * UniBank test suite - extended for TEAM 3 (early withdrawal fee).
 *
 * Baseline expectations that CHANGE in the Team 3 variant (marked "TEAM 3 CHANGE" below):
 *  1. DEPOSIT_LOCK_MINUTES is 5 (was 2)                         -> deployment + snapshot tests
 *  2. getDeposit() has a 6th value (early fee snapshot); maturityPeriodMinutes is 5
 *  3. Withdrawing before maturity is NOT rejected any more: it is allowed, pays no
 *     interest and withholds the fee -> "before maturity" test now checks that behaviour
 *  4. Tests that withdrew after exactly 2 minutes and expected interest now wait 5 minutes,
 *     because before the 300th second the interest is 0
 * Everything else (roles, reserves, rate snapshot, double-withdrawal, security) is unchanged.
 * The new Team 3 tests are in the section "Team 3: Early Withdrawal Fee" at the end of the file.
 */
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("UniBank Contract - Complete Test Suite", function () {
  let uniBank;
  let owner;
  let admin;
  let user1;
  let user2;
  let unauthorized;

  // Helper function to convert ETH to Wei
  const toWei = (eth) => ethers.parseEther(eth.toString());
  
  // Helper function to convert Wei to ETH
  const fromWei = (wei) => ethers.formatEther(wei);

  // Deploy fresh contract before each test
  beforeEach(async function () {
    // Get signers
    [owner, admin, user1, user2, unauthorized] = await ethers.getSigners();

    // Deploy UniBank contract
    const UniBank = await ethers.getContractFactory("UniBank");
    uniBank = await UniBank.deploy();
    await uniBank.waitForDeployment();

    console.log(`\n    📍 Contract deployed at: ${await uniBank.getAddress()}`);
  });

  describe("🏗️  Requirement 10: Deployment", function () {
    it("Should deploy successfully with correct owner", async function () {
      expect(await uniBank.owner()).to.equal(owner.address);
      console.log(`    ✅ Owner set correctly: ${owner.address}`);
    });

    it("Should start with bank inactive", async function () {
      expect(await uniBank.active()).to.equal(false);
      console.log("    ✅ Bank starts inactive");
    });

    it("Should have initial interest rate at 0", async function () {
      expect(await uniBank.interestRatePerMinuteBP()).to.equal(0);
      console.log("    ✅ Initial interest rate: 0 BP");
    });

    // TEAM 3 CHANGE: maturity is 5 minutes (300 s) instead of 2
    it("Should have deposit lock period of 5 minutes", async function () {
      expect(await uniBank.DEPOSIT_LOCK_MINUTES()).to.equal(5);
      console.log("    ✅ Deposit lock: 5 minutes");
    });
  });

  describe("💰 Requirement 12: Reserve Management", function () {
    it("Should allow owner to add reserves", async function () {
      const reserveAmount = toWei(10);
      
      await expect(uniBank.addReserves({ value: reserveAmount }))
        .to.emit(uniBank, "ReserveAdded")
        .withArgs(owner.address, reserveAmount, reserveAmount);

      const reserves = await uniBank.totalReserves();
      expect(reserves).to.equal(reserveAmount);
      console.log(`    ✅ Added reserves: ${fromWei(reserves)} ETH`);
    });

    it("Should not allow non-owner to add reserves", async function () {
      await expect(
        uniBank.connect(user1).addReserves({ value: toWei(5) })
      ).to.be.revertedWith("Only owner can execute this.");
      console.log("    ✅ Non-owner cannot add reserves");
    });

    it("Should reject zero reserve amount", async function () {
      await expect(
        uniBank.addReserves({ value: 0 })
      ).to.be.revertedWith("Reserve amount must be greater than zero.");
      console.log("    ✅ Cannot add zero reserves");
    });

    it("Should track reserves separately from deposits", async function () {
      // Add reserves
      await uniBank.addReserves({ value: toWei(5) });
      const reservesAfter = await uniBank.totalReserves();
      
      // Contract balance includes reserves
      const contractBalance = await ethers.provider.getBalance(await uniBank.getAddress());
      
      expect(reservesAfter).to.equal(toWei(5));
      expect(contractBalance).to.equal(toWei(5));
      console.log(`    ✅ Reserves: ${fromWei(reservesAfter)} ETH, Balance: ${fromWei(contractBalance)} ETH`);
    });
  });

  describe("📊 Requirement 13: Interest Rate Management", function () {
    it("Should allow owner to set interest rate", async function () {
      const newRate = 100; // 1% per minute
      
      await expect(uniBank.setInterestRatePerMinuteBP(newRate))
        .to.emit(uniBank, "InterestRateChanged")
        .withArgs(owner.address, 0, newRate);

      expect(await uniBank.interestRatePerMinuteBP()).to.equal(newRate);
      console.log(`    ✅ Interest rate set to: ${newRate} BP (1% per minute)`);
    });

    it("Should not allow non-owner/non-admin to set rate", async function () {
      await expect(
        uniBank.connect(user1).setInterestRatePerMinuteBP(100)
      ).to.be.revertedWith("Only owner or admin can execute this.");
      console.log("    ✅ Non-owner/admin cannot set rate");
    });

    it("Should allow multiple rate changes", async function () {
      await uniBank.setInterestRatePerMinuteBP(100);
      await uniBank.setInterestRatePerMinuteBP(200);
      await uniBank.setInterestRatePerMinuteBP(50);
      
      expect(await uniBank.interestRatePerMinuteBP()).to.equal(50);
      console.log("    ✅ Multiple rate changes work correctly");
    });
  });

  describe("👥 Requirement 16-18: Admin and User Management", function () {
    it("Should allow owner to add administrator", async function () {
      await expect(uniBank.addAdmin(admin.address))
        .to.emit(uniBank, "AdminAdded")
        .withArgs(admin.address);

      expect(await uniBank.admins(admin.address)).to.equal(true);
      console.log(`    ✅ Admin added: ${admin.address}`);
    });

    it("Should not allow non-owner to add admin", async function () {
      await expect(
        uniBank.connect(user1).addAdmin(admin.address)
      ).to.be.revertedWith("Only owner can execute this.");
      console.log("    ✅ Non-owner cannot add admin");
    });

    it("Should allow owner to revoke admin rights", async function () {
      await uniBank.addAdmin(admin.address);
      
      await expect(uniBank.revokeAdmin(admin.address))
        .to.emit(uniBank, "AdminRevoked")
        .withArgs(admin.address);

      expect(await uniBank.admins(admin.address)).to.equal(false);
      console.log("    ✅ Admin rights revoked");
    });

    it("Should allow admin to set interest rate", async function () {
      await uniBank.addAdmin(admin.address);
      
      await expect(uniBank.connect(admin).setInterestRatePerMinuteBP(150))
        .to.emit(uniBank, "InterestRateChanged");

      expect(await uniBank.interestRatePerMinuteBP()).to.equal(150);
      console.log("    ✅ Admin can set interest rate");
    });

    it("Should allow owner to whitelist users", async function () {
      await expect(uniBank.addAuthorizedUser(user1.address))
        .to.emit(uniBank, "UserWhitelisted")
        .withArgs(user1.address);

      expect(await uniBank.authorizedUsers(user1.address)).to.equal(true);
      console.log(`    ✅ User whitelisted: ${user1.address}`);
    });

    it("Should allow admin to whitelist users", async function () {
      await uniBank.addAdmin(admin.address);
      
      await expect(uniBank.connect(admin).addAuthorizedUser(user1.address))
        .to.emit(uniBank, "UserWhitelisted")
        .withArgs(user1.address);

      expect(await uniBank.authorizedUsers(user1.address)).to.equal(true);
      console.log("    ✅ Admin can whitelist users");
    });

    it("Should allow owner/admin to remove users", async function () {
      await uniBank.addAuthorizedUser(user1.address);
      
      await expect(uniBank.removeAuthorizedUser(user1.address))
        .to.emit(uniBank, "UserRemoved")
        .withArgs(user1.address);

      expect(await uniBank.authorizedUsers(user1.address)).to.equal(false);
      console.log("    ✅ User removed from whitelist");
    });

    it("Should not allow revoked admin to perform admin actions", async function () {
      // Add admin
      await uniBank.addAdmin(admin.address);
      expect(await uniBank.admins(admin.address)).to.equal(true);
      
      // Admin can perform actions
      await uniBank.connect(admin).addAuthorizedUser(user1.address);
      
      // Revoke admin
      await uniBank.revokeAdmin(admin.address);
      
      // Should not be able to perform admin actions
      await expect(
        uniBank.connect(admin).addAuthorizedUser(user2.address)
      ).to.be.revertedWith("Only owner or admin can execute this.");
      
      console.log("    ✅ Revoked admin cannot perform admin actions");
    });
  });

  describe("💵 Requirement 11 & 14: Deposits with Interest Rate Snapshot", function () {
    beforeEach(async function () {
      // Setup: Activate bank, set rate, add reserves, whitelist user
      await uniBank.setBankStatus(true);
      await uniBank.setInterestRatePerMinuteBP(100); // 1% per minute
      await uniBank.addReserves({ value: toWei(100) });
      await uniBank.addAuthorizedUser(user1.address);
    });

    it("Should allow authorized user to deposit", async function () {
      const depositAmount = toWei(1);
      
      const tx = await uniBank.connect(user1).deposit({ value: depositAmount });
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      const depositTimestamp = block.timestamp;

      await expect(tx)
        .to.emit(uniBank, "DepositMade")
        .withArgs(user1.address, 0, depositAmount, 100, depositTimestamp);

      const count = await uniBank.getUserDepositsCount(user1.address);
      expect(count).to.equal(1);
      console.log(`    ✅ User deposited: ${fromWei(depositAmount)} ETH`);
    });

    it("Should capture interest rate snapshot at deposit time", async function () {
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      
      const [amount, timestamp, rate, maturityPeriod, withdrawn] = await uniBank.getDeposit(user1.address, 0);
      
      expect(rate).to.equal(100);
      expect(maturityPeriod).to.equal(5); // TEAM 3 CHANGE: 5 minutes
      expect(withdrawn).to.equal(false);
      console.log(`    ✅ Deposit captured rate: ${rate} BP, maturity: ${maturityPeriod} minutes`);
    });

    it("Should allow multiple deposits with different rates", async function () {
      // First deposit at 100 BP
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      
      // Change rate
      await uniBank.setInterestRatePerMinuteBP(200); // 2% per minute
      
      // Second deposit at 200 BP
      await uniBank.connect(user1).deposit({ value: toWei(2) });
      
      // Check both deposits
      const [, , rate1, maturity1] = await uniBank.getDeposit(user1.address, 0);
      const [, , rate2, maturity2] = await uniBank.getDeposit(user1.address, 1);
      
      expect(rate1).to.equal(100);
      expect(rate2).to.equal(200);
      expect(maturity1).to.equal(5); // TEAM 3 CHANGE: 5 minutes
      expect(maturity2).to.equal(5);
      console.log(`    ✅ Deposit 0: ${rate1} BP, Deposit 1: ${rate2} BP`);
    });

    it("Should not allow unauthorized user to deposit", async function () {
      await expect(
        uniBank.connect(unauthorized).deposit({ value: toWei(1) })
      ).to.be.revertedWith("User is not authorized.");
      console.log("    ✅ Unauthorized user cannot deposit");
    });

    it("Should not allow deposit when bank is inactive", async function () {
      await uniBank.setBankStatus(false);
      
      await expect(
        uniBank.connect(user1).deposit({ value: toWei(1) })
      ).to.be.revertedWith("Bank is not active.");
      console.log("    ✅ Cannot deposit when bank inactive");
    });

    it("Should reject zero deposit amount", async function () {
      await expect(
        uniBank.connect(user1).deposit({ value: 0 })
      ).to.be.revertedWith("Deposit amount must be greater than zero.");
      console.log("    ✅ Cannot deposit zero amount");
    });
  });

  describe("💸 Requirement 15: Withdrawals with Interest Calculation", function () {
    beforeEach(async function () {
      // Setup: Activate bank, set rate, add reserves, whitelist user
      await uniBank.setBankStatus(true);
      await uniBank.setInterestRatePerMinuteBP(100); // 1% per minute
      await uniBank.addReserves({ value: toWei(100) });
      await uniBank.addAuthorizedUser(user1.address);
      
      // Make a deposit
      await uniBank.connect(user1).deposit({ value: toWei(1) });
    });

    it("Should calculate and pay interest correctly", async function () {
      // Wait 5 minutes
      await time.increase(5 * 60);
      
      // Expected interest: 1 ETH * 100 BP / 10000 * 5 minutes = 0.05 ETH
      const expectedInterest = toWei(0.05);
      const expectedTotal = toWei(1.05);
      
      const balanceBefore = await ethers.provider.getBalance(user1.address);
      
      const tx = await uniBank.connect(user1).withdrawDeposit(0);
      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed * receipt.gasPrice;
      
      const balanceAfter = await ethers.provider.getBalance(user1.address);
      const actualReceived = balanceAfter - balanceBefore + gasUsed;
      
      // Check received amount (allowing small rounding difference)
      expect(actualReceived).to.be.closeTo(expectedTotal, toWei(0.001));
      console.log(`    ✅ Received: ${fromWei(actualReceived)} ETH (expected ~${fromWei(expectedTotal)} ETH)`);
    });

    it("Should emit WithdrawalMade event with correct values", async function () {
      // TEAM 3 CHANGE: wait 5 minutes (was 3), earlier withdrawals earn no interest
      await time.increase(5 * 60);
      
      // Expected: 1 ETH * 100 BP / 10000 * 5 = 0.05 ETH interest
      const expectedInterest = toWei(0.05);
      
      const tx = await uniBank.connect(user1).withdrawDeposit(0);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      
      await expect(tx)
        .to.emit(uniBank, "WithdrawalMade")
        .withArgs(user1.address, 0, toWei(1), expectedInterest, block.timestamp);
      
      console.log("    ✅ WithdrawalMade event emitted correctly");
    });

    it("Should use rate from deposit time, not current rate", async function () {
      // Change rate after deposit
      await uniBank.setInterestRatePerMinuteBP(500); // 5% per minute
      
      // TEAM 3 CHANGE: wait 5 minutes (was 2) - the deposit must be mature to earn interest
      await time.increase(5 * 60);
      
      // Should still use old rate (100 BP)
      // Expected: 1 ETH * 100 BP / 10000 * 5 = 0.05 ETH
      const balanceBefore = await ethers.provider.getBalance(user1.address);
      
      const tx = await uniBank.connect(user1).withdrawDeposit(0);
      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed * receipt.gasPrice;
      
      const balanceAfter = await ethers.provider.getBalance(user1.address);
      const actualReceived = balanceAfter - balanceBefore + gasUsed;
      
      // Should be ~1.05 ETH, not 1.25 ETH (5 minutes at the current 500 BP)
      expect(actualReceived).to.be.closeTo(toWei(1.05), toWei(0.001));
      console.log(`    ✅ Used original rate: ${fromWei(actualReceived)} ETH`);
    });

    // TEAM 3 CHANGE: the base contract rejected withdrawals before maturity.
    // In Team 3 they are allowed: no interest, the fee (0 BP by default here) is withheld.
    it("Should allow withdrawal before maturity without interest", async function () {
      const reservesBefore = await uniBank.totalReserves();
      const balanceBefore = await ethers.provider.getBalance(user1.address);
      
      const tx = await uniBank.connect(user1).withdrawDeposit(0);
      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed * receipt.gasPrice;
      const balanceAfter = await ethers.provider.getBalance(user1.address);
      
      // Fee is 0 BP in this describe block, so exactly the principal comes back
      expect(balanceAfter - balanceBefore + gasUsed).to.equal(toWei(1));
      expect(await uniBank.totalReserves()).to.equal(reservesBefore);
      console.log("    ✅ Early withdrawal: principal only, no interest");
    });

    it("Should decrease reserves by interest amount", async function () {
      const reservesBefore = await uniBank.totalReserves();
      
      await time.increase(5 * 60);
      await uniBank.connect(user1).withdrawDeposit(0);
      
      const reservesAfter = await uniBank.totalReserves();
      const expectedDecrease = toWei(0.05); // 5 minutes at 1%
      
      expect(reservesBefore - reservesAfter).to.be.closeTo(expectedDecrease, toWei(0.0001));
      console.log(`    ✅ Reserves decreased by: ${fromWei(reservesBefore - reservesAfter)} ETH`);
    });

    it("Should not allow withdrawal if reserves insufficient", async function () {
      // Withdraw all reserves first
      await uniBank.addReserves({ value: toWei(100) });
      const reserves = await uniBank.totalReserves();
      
      // Make a large deposit that would require more interest than reserves
      await uniBank.addAuthorizedUser(user2.address);
      await uniBank.connect(user2).deposit({ value: toWei(150) });
      
      // Wait a long time
      await time.increase(1000 * 60); // 1000 minutes
      
      // Try to withdraw - should fail due to insufficient reserves
      await expect(
        uniBank.connect(user2).withdrawDeposit(0)
      ).to.be.revertedWith("Insufficient reserves to cover interest.");
      console.log("    ✅ Withdrawal blocked when reserves insufficient");
    });

    it("Should not allow double withdrawal", async function () {
      await time.increase(5 * 60);
      await uniBank.connect(user1).withdrawDeposit(0);
      
      await expect(
        uniBank.connect(user1).withdrawDeposit(0)
      ).to.be.revertedWith("Deposit already withdrawn.");
      console.log("    ✅ Cannot withdraw twice");
    });
  });

  describe("🔍 View Functions", function () {
    beforeEach(async function () {
      await uniBank.setBankStatus(true);
      await uniBank.setInterestRatePerMinuteBP(100);
      await uniBank.addReserves({ value: toWei(10) });
      await uniBank.addAuthorizedUser(user1.address);
    });

    it("Should return correct contract balance", async function () {
      const balance = await uniBank.getEthBalance();
      expect(balance).to.equal(toWei(10));
      console.log(`    ✅ Contract balance: ${fromWei(balance)} ETH`);
    });

    it("Should return correct reserves", async function () {
      const reserves = await uniBank.getReserves();
      expect(reserves).to.equal(toWei(10));
      console.log(`    ✅ Reserves: ${fromWei(reserves)} ETH`);
    });

    it("Should return correct deposit count", async function () {
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      await uniBank.connect(user1).deposit({ value: toWei(2) });
      
      const count = await uniBank.getUserDepositsCount(user1.address);
      expect(count).to.equal(2);
      console.log(`    ✅ Deposit count: ${count}`);
    });

    it("Should preview interest correctly", async function () {
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      
      await time.increase(10 * 60); // 10 minutes
      
      const interest = await uniBank.previewInterest(user1.address, 0);
      const expectedInterest = toWei(0.1); // 1 ETH * 1% * 10 minutes
      
      expect(interest).to.be.closeTo(expectedInterest, toWei(0.001));
      console.log(`    ✅ Preview interest: ${fromWei(interest)} ETH`);
    });
  });

  describe("🛡️  Security Features", function () {
    it("Should reject direct ETH transfers", async function () {
      await expect(
        owner.sendTransaction({
          to: await uniBank.getAddress(),
          value: toWei(1)
        })
      ).to.be.revertedWith("Please use deposit() or addReserves() functions.");
      console.log("    ✅ Direct transfers rejected");
    });

    it("Should prevent reentrancy attacks", async function () {
      // This is inherently protected by the Checks-Effects-Interactions pattern
      // The withdrawn flag is set before the transfer
      await uniBank.setBankStatus(true);
      await uniBank.setInterestRatePerMinuteBP(100);
      await uniBank.addReserves({ value: toWei(10) });
      await uniBank.addAuthorizedUser(user1.address);
      
      await uniBank.connect(user1).deposit({ value: toWei(1) });
      await time.increase(5 * 60);
      
      // Normal withdrawal should work
      await uniBank.connect(user1).withdrawDeposit(0);
      
      // Second attempt should fail
      await expect(
        uniBank.connect(user1).withdrawDeposit(0)
      ).to.be.revertedWith("Deposit already withdrawn.");
      
      console.log("    ✅ Reentrancy protection working");
    });
  });

  describe("🎯 Complete Integration Test", function () {
    it("Should handle complete lifecycle correctly", async function () {
      console.log("\n    🎬 Starting complete integration test...\n");
      
      // 1. Owner activates bank
      await uniBank.setBankStatus(true);
      console.log("    ✅ Step 1: Bank activated");
      
      // 2. Owner sets interest rate
      await uniBank.setInterestRatePerMinuteBP(100);
      console.log("    ✅ Step 2: Interest rate set to 100 BP");
      
      // 3. Owner adds reserves
      await uniBank.addReserves({ value: toWei(50) });
      console.log("    ✅ Step 3: Added 50 ETH reserves");
      
      // 4. Owner creates admin
      await uniBank.addAdmin(admin.address);
      console.log("    ✅ Step 4: Admin created");
      
      // 5. Admin whitelists users
      await uniBank.connect(admin).addAuthorizedUser(user1.address);
      await uniBank.connect(admin).addAuthorizedUser(user2.address);
      console.log("    ✅ Step 5: Users whitelisted by admin");
      
      // 6. User1 makes first deposit
      await uniBank.connect(user1).deposit({ value: toWei(5) });
      console.log("    ✅ Step 6: User1 deposited 5 ETH at 100 BP");
      
      // 7. Admin changes interest rate
      await uniBank.connect(admin).setInterestRatePerMinuteBP(200);
      console.log("    ✅ Step 7: Admin changed rate to 200 BP");
      
      // 8. User2 makes deposit at new rate
      await uniBank.connect(user2).deposit({ value: toWei(3) });
      console.log("    ✅ Step 8: User2 deposited 3 ETH at 200 BP");
      
      // 9. Wait for maturity
      await time.increase(10 * 60); // 10 minutes
      console.log("    ✅ Step 9: Waited 10 minutes");
      
      // 10. User1 withdraws (should get 5 ETH + 0.5 ETH interest = 5.5 ETH)
      const user1BalanceBefore = await ethers.provider.getBalance(user1.address);
      const tx1 = await uniBank.connect(user1).withdrawDeposit(0);
      const receipt1 = await tx1.wait();
      const gas1 = receipt1.gasUsed * receipt1.gasPrice;
      const user1BalanceAfter = await ethers.provider.getBalance(user1.address);
      const user1Received = user1BalanceAfter - user1BalanceBefore + gas1;
      
      expect(user1Received).to.be.closeTo(toWei(5.5), toWei(0.01));
      console.log(`    ✅ Step 10: User1 withdrew ~${fromWei(user1Received)} ETH`);
      
      // 11. User2 withdraws (should get 3 ETH + 0.6 ETH interest = 3.6 ETH)
      const user2BalanceBefore = await ethers.provider.getBalance(user2.address);
      const tx2 = await uniBank.connect(user2).withdrawDeposit(0);
      const receipt2 = await tx2.wait();
      const gas2 = receipt2.gasUsed * receipt2.gasPrice;
      const user2BalanceAfter = await ethers.provider.getBalance(user2.address);
      const user2Received = user2BalanceAfter - user2BalanceBefore + gas2;
      
      expect(user2Received).to.be.closeTo(toWei(3.6), toWei(0.01));
      console.log(`    ✅ Step 11: User2 withdrew ~${fromWei(user2Received)} ETH`);
      
      // 12. Owner revokes admin
      await uniBank.revokeAdmin(admin.address);
      console.log("    ✅ Step 12: Admin rights revoked");
      
      // 13. Former admin cannot perform admin actions
      await expect(
        uniBank.connect(admin).setInterestRatePerMinuteBP(300)
      ).to.be.revertedWith("Only owner or admin can execute this.");
      console.log("    ✅ Step 13: Former admin blocked");
      
      // 14. Check reserves decreased correctly
      const finalReserves = await uniBank.totalReserves();
      const expectedReserves = toWei(48.9); // 50 - 0.5 - 0.6
      expect(finalReserves).to.be.closeTo(expectedReserves, toWei(0.01));
      console.log(`    ✅ Step 14: Final reserves: ${fromWei(finalReserves)} ETH`);
      
      console.log("\n    🎉 Complete integration test passed!\n");
    });
  });

  // ==========================================================================
  // TEAM 3 EXTENSION: Early withdrawal fee (5-minute maturity)
  // --------------------------------------------------------------------------
  // Rules covered (see DT-Zadanie-2026.pdf, Team 3):
  //  - maturity is 5 minutes (300 s) instead of 2
  //  - admin/owner sets the fee in 0..10 000 BP; it is snapshotted per deposit
  //  - before the 300th second: no interest, fee = principal * feeBP / 10 000
  //    is withheld and added to totalReserves
  //  - from the 300th second (inclusive): principal + usual interest, no fee
  //  - previewInterest returns 0 for early withdrawals
  //
  // Exact boundary checks use time.setNextBlockTimestamp, so the withdrawal
  // transaction is mined with block.timestamp = depositTimestamp + offset.
  // ==========================================================================
  describe("🎓 Team 3: Early Withdrawal Fee (5-minute maturity)", function () {
    const RATE_BP = 100; // 1% per minute
    const FEE_BP = 500;  // 5% early withdrawal fee

    // Reference formulas (integer math, rounds down - same as the contract)
    const feeOf = (principal, feeBP) => (BigInt(principal) * BigInt(feeBP)) / 10000n;
    const interestOf = (principal, rateBP, wholeMinutes) =>
      ((BigInt(principal) * BigInt(rateBP)) / 10000n) * BigInt(wholeMinutes);

    const depositTimestamp = async (user, index) => {
      const d = await uniBank.getDeposit(user.address, index);
      return Number(d.depositTimestamp);
    };

    // Withdraw deposit `index` exactly `offsetSeconds` after it was opened.
    // `received` is the real wallet delta with the gas cost added back.
    const withdrawAt = async (user, index, offsetSeconds) => {
      const timestamp = (await depositTimestamp(user, index)) + offsetSeconds;
      await time.setNextBlockTimestamp(timestamp);

      const balanceBefore = await ethers.provider.getBalance(user.address);
      const tx = await uniBank.connect(user).withdrawDeposit(index);
      const receipt = await tx.wait();
      const gasCost = receipt.gasUsed * receipt.gasPrice;
      const balanceAfter = await ethers.provider.getBalance(user.address);

      return { tx, receipt, timestamp, gasUsed: receipt.gasUsed, received: balanceAfter - balanceBefore + gasCost };
    };

    // Solvency invariant: contract balance = reserves + still-open principals
    const expectSolvency = async (outstandingPrincipal) => {
      const balance = await ethers.provider.getBalance(await uniBank.getAddress());
      const reserves = await uniBank.totalReserves();
      expect(balance - reserves).to.equal(outstandingPrincipal);
    };

    beforeEach(async function () {
      await uniBank.setBankStatus(true);
      await uniBank.addAdmin(admin.address);
      await uniBank.connect(admin).addAuthorizedUser(user1.address);
      await uniBank.connect(admin).addAuthorizedUser(user2.address);
      await uniBank.connect(admin).setInterestRatePerMinuteBP(RATE_BP);
      await uniBank.connect(admin).setEarlyWithdrawalFeeBP(FEE_BP);
      // NOTE: reserves are NOT added here, tests add them explicitly when needed
    });

    // ------------------------------------------------------------------------
    describe("Configuration and constants", function () {
      it("Should have a 5-minute deposit lock and a 10 000 BP fee cap", async function () {
        expect(await uniBank.DEPOSIT_LOCK_MINUTES()).to.equal(5);
        expect(await uniBank.MAX_EARLY_WITHDRAWAL_FEE_BP()).to.equal(10000);
        console.log("    ✅ Lock: 5 minutes, max fee: 10000 BP");
      });

      it("Should start with a fee of 0 BP on a fresh contract", async function () {
        const UniBank = await ethers.getContractFactory("UniBank");
        const fresh = await UniBank.deploy();
        await fresh.waitForDeployment();
        expect(await fresh.earlyWithdrawalFeeBP()).to.equal(0);
        console.log("    ✅ Initial fee: 0 BP");
      });
    });

    // ------------------------------------------------------------------------
    describe("Fee management: setEarlyWithdrawalFeeBP", function () {
      it("Should let the owner set the fee and emit EarlyWithdrawalFeeChanged", async function () {
        await expect(uniBank.setEarlyWithdrawalFeeBP(750))
          .to.emit(uniBank, "EarlyWithdrawalFeeChanged")
          .withArgs(owner.address, FEE_BP, 750);
        expect(await uniBank.earlyWithdrawalFeeBP()).to.equal(750);
        console.log("    ✅ Owner changed fee 500 -> 750 BP");
      });

      it("Should let an admin set the fee", async function () {
        await expect(uniBank.connect(admin).setEarlyWithdrawalFeeBP(1000))
          .to.emit(uniBank, "EarlyWithdrawalFeeChanged")
          .withArgs(admin.address, FEE_BP, 1000);
        expect(await uniBank.earlyWithdrawalFeeBP()).to.equal(1000);
        console.log("    ✅ Admin changed fee 500 -> 1000 BP");
      });

      it("Should not let regular or unauthorized users set the fee", async function () {
        await expect(
          uniBank.connect(user1).setEarlyWithdrawalFeeBP(100)
        ).to.be.revertedWith("Only owner or admin can execute this.");
        await expect(
          uniBank.connect(unauthorized).setEarlyWithdrawalFeeBP(100)
        ).to.be.revertedWith("Only owner or admin can execute this.");
        expect(await uniBank.earlyWithdrawalFeeBP()).to.equal(FEE_BP);
        console.log("    ✅ Non-admins cannot set the fee");
      });

      it("Should not let a revoked admin set the fee", async function () {
        await uniBank.revokeAdmin(admin.address);
        await expect(
          uniBank.connect(admin).setEarlyWithdrawalFeeBP(100)
        ).to.be.revertedWith("Only owner or admin can execute this.");
        console.log("    ✅ Revoked admin cannot set the fee");
      });

      it("Should accept the boundary values 0 and 10000 BP", async function () {
        await uniBank.connect(admin).setEarlyWithdrawalFeeBP(0);
        expect(await uniBank.earlyWithdrawalFeeBP()).to.equal(0);
        await uniBank.connect(admin).setEarlyWithdrawalFeeBP(10000);
        expect(await uniBank.earlyWithdrawalFeeBP()).to.equal(10000);
        console.log("    ✅ Fee boundaries 0 and 10000 BP accepted");
      });

      it("Should reject fees above 10000 BP and keep the old fee", async function () {
        await expect(
          uniBank.connect(admin).setEarlyWithdrawalFeeBP(10001)
        ).to.be.revertedWith("Fee must be between 0 and 10000 BP.");
        await expect(
          uniBank.connect(admin).setEarlyWithdrawalFeeBP(ethers.MaxUint256)
        ).to.be.revertedWith("Fee must be between 0 and 10000 BP.");
        expect(await uniBank.earlyWithdrawalFeeBP()).to.equal(FEE_BP);
        console.log("    ✅ Fee above 10000 BP rejected");
      });

      it("Should report the previous fee in each change event", async function () {
        await expect(uniBank.setEarlyWithdrawalFeeBP(100))
          .to.emit(uniBank, "EarlyWithdrawalFeeChanged").withArgs(owner.address, FEE_BP, 100);
        await expect(uniBank.setEarlyWithdrawalFeeBP(200))
          .to.emit(uniBank, "EarlyWithdrawalFeeChanged").withArgs(owner.address, 100, 200);
        console.log("    ✅ Old/new fee reported correctly");
      });

      it("Should not change the interest rate when the fee changes (and vice versa)", async function () {
        await uniBank.setEarlyWithdrawalFeeBP(1234);
        expect(await uniBank.interestRatePerMinuteBP()).to.equal(RATE_BP);
        await uniBank.setInterestRatePerMinuteBP(300);
        expect(await uniBank.earlyWithdrawalFeeBP()).to.equal(1234);
        console.log("    ✅ Fee and rate are independent settings");
      });
    });

    // ------------------------------------------------------------------------
    describe("Fee snapshot at deposit time", function () {
      it("Should store the current fee, rate and 5-minute maturity in the deposit", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        const d = await uniBank.getDeposit(user1.address, 0);

        expect(d.amount).to.equal(toWei(1));
        expect(d.interestRateBPAtDeposit).to.equal(RATE_BP);
        expect(d.maturityPeriodMinutes).to.equal(5);
        expect(d.withdrawn).to.equal(false);
        expect(d.earlyWithdrawalFeeBPAtDeposit).to.equal(FEE_BP);
        console.log(`    ✅ Snapshot: rate ${d.interestRateBPAtDeposit} BP, fee ${d.earlyWithdrawalFeeBPAtDeposit} BP, lock ${d.maturityPeriodMinutes} min`);
      });

      it("Should still emit DepositMade with the base arguments", async function () {
        const tx = await uniBank.connect(user1).deposit({ value: toWei(1) });
        const receipt = await tx.wait();
        const block = await ethers.provider.getBlock(receipt.blockNumber);
        await expect(tx)
          .to.emit(uniBank, "DepositMade")
          .withArgs(user1.address, 0, toWei(1), RATE_BP, block.timestamp);
        console.log("    ✅ DepositMade unchanged");
      });

      it("Should not change the fee of existing deposits when the fee changes", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        await uniBank.connect(admin).setEarlyWithdrawalFeeBP(1000);
        await uniBank.connect(user1).deposit({ value: toWei(1) });

        const d0 = await uniBank.getDeposit(user1.address, 0);
        const d1 = await uniBank.getDeposit(user1.address, 1);
        expect(d0.earlyWithdrawalFeeBPAtDeposit).to.equal(500);
        expect(d1.earlyWithdrawalFeeBPAtDeposit).to.equal(1000);
        console.log("    ✅ Deposit 0: 500 BP, Deposit 1: 1000 BP");
      });

      it("Should snapshot fee and rate independently", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) });   // rate 100, fee 500
        await uniBank.setInterestRatePerMinuteBP(300);
        await uniBank.setEarlyWithdrawalFeeBP(0);
        await uniBank.connect(user1).deposit({ value: toWei(1) });   // rate 300, fee 0

        const d0 = await uniBank.getDeposit(user1.address, 0);
        const d1 = await uniBank.getDeposit(user1.address, 1);
        expect([d0.interestRateBPAtDeposit, d0.earlyWithdrawalFeeBPAtDeposit]).to.deep.equal([100n, 500n]);
        expect([d1.interestRateBPAtDeposit, d1.earlyWithdrawalFeeBPAtDeposit]).to.deep.equal([300n, 0n]);
        console.log("    ✅ (rate, fee) pairs: (100, 500) and (300, 0)");
      });
    });

    // ------------------------------------------------------------------------
    describe("Early withdrawal (before the 300th second)", function () {
      it("Should pay 0.95 ETH at the 299th second and 1.05 ETH at the 300th (assignment check)", async function () {
        await uniBank.addReserves({ value: toWei(10) });
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        const reservesStart = await uniBank.totalReserves();

        // Deposit 0 at 299 s -> early: 1 ETH - 5% fee, no interest
        const early = await withdrawAt(user1, 0, 299);
        expect(early.received).to.equal(toWei(0.95));
        expect(await uniBank.totalReserves()).to.equal(reservesStart + toWei(0.05));
        console.log(`    ✅ 299 s: received ${fromWei(early.received)} ETH (gas used: ${early.gasUsed})`);

        // Deposit 1 at 300 s -> mature: 1 ETH + 5 minutes * 1% = 1.05 ETH, no fee
        const mature = await withdrawAt(user1, 1, 300);
        expect(mature.received).to.equal(toWei(1.05));
        expect(await uniBank.totalReserves()).to.equal(reservesStart); // +0.05 fee, -0.05 interest
        console.log(`    ✅ 300 s: received ${fromWei(mature.received)} ETH (gas used: ${mature.gasUsed})`);

        await expectSolvency(0n);
      });

      it("Should emit WithdrawalMade (interest 0) and EarlyWithdrawalFeeCharged with correct values", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(2) });
        const { tx, timestamp } = await withdrawAt(user1, 0, 120);

        await expect(tx)
          .to.emit(uniBank, "WithdrawalMade")
          .withArgs(user1.address, 0, toWei(2), 0, timestamp);
        await expect(tx)
          .to.emit(uniBank, "EarlyWithdrawalFeeCharged")
          .withArgs(user1.address, 0, FEE_BP, toWei(0.1), toWei(1.9), timestamp);
        console.log("    ✅ Events: fee 0.1 ETH, net payout 1.9 ETH, interest 0");
      });

      it("Should pay no interest even after several whole minutes (4 min 59 s)", async function () {
        await uniBank.addReserves({ value: toWei(10) });
        await uniBank.connect(user1).deposit({ value: toWei(1) });

        // 299 s = 4 whole minutes: a mature deposit would earn 0.04 ETH, an early one earns 0
        const { received, tx, timestamp } = await withdrawAt(user1, 0, 299);
        expect(received).to.equal(toWei(0.95));
        await expect(tx).to.emit(uniBank, "WithdrawalMade").withArgs(user1.address, 0, toWei(1), 0, timestamp);
        console.log("    ✅ No interest in the 4th minute");
      });

      it("Should add exactly the fee to the reserves and reduce the balance by the net payout", async function () {
        await uniBank.addReserves({ value: toWei(10) });
        await uniBank.connect(user1).deposit({ value: toWei(4) });

        const reservesBefore = await uniBank.totalReserves();
        const balanceBefore = await uniBank.getEthBalance();

        const { received } = await withdrawAt(user1, 0, 60);
        const fee = feeOf(toWei(4), FEE_BP); // 0.2 ETH

        expect(fee).to.equal(toWei(0.2));
        expect(received).to.equal(toWei(4) - fee);
        expect(await uniBank.totalReserves()).to.equal(reservesBefore + fee);
        expect(await uniBank.getEthBalance()).to.equal(balanceBefore - received);
        await expectSolvency(0n);
        console.log(`    ✅ Reserves +${fromWei(fee)} ETH, balance -${fromWei(received)} ETH`);
      });

      it("Should return the full principal when the fee is 0 BP (and still flag it as early)", async function () {
        await uniBank.setEarlyWithdrawalFeeBP(0);
        await uniBank.connect(user1).deposit({ value: toWei(1) });

        const { received, tx, timestamp } = await withdrawAt(user1, 0, 30);
        expect(received).to.equal(toWei(1));
        expect(await uniBank.totalReserves()).to.equal(0);
        await expect(tx)
          .to.emit(uniBank, "EarlyWithdrawalFeeCharged")
          .withArgs(user1.address, 0, 0, 0, toWei(1), timestamp);
        console.log("    ✅ Fee 0 BP: full principal returned");
      });

      it("Should pay nothing back when the fee is 10000 BP (100%)", async function () {
        await uniBank.setEarlyWithdrawalFeeBP(10000);
        await uniBank.connect(user1).deposit({ value: toWei(1) });

        const { received } = await withdrawAt(user1, 0, 30);
        expect(received).to.equal(0);
        expect(await uniBank.totalReserves()).to.equal(toWei(1));
        await expectSolvency(0n);
        console.log("    ✅ Fee 10000 BP: whole principal moved to reserves");
      });

      it("Should round the fee down (integer math)", async function () {
        // 12345 wei * 333 BP / 10000 = 411.0885 -> 411
        await uniBank.setEarlyWithdrawalFeeBP(333);
        await uniBank.connect(user2).deposit({ value: 12345 });
        const a = await withdrawAt(user2, 0, 30);
        expect(a.received).to.equal(12345n - 411n);
        expect(await uniBank.totalReserves()).to.equal(411n);

        // 999 wei * 1 BP / 10000 = 0.0999 -> 0 (no fee at all)
        await uniBank.setEarlyWithdrawalFeeBP(1);
        await uniBank.connect(user2).deposit({ value: 999 });
        const b = await withdrawAt(user2, 1, 30);
        expect(b.received).to.equal(999n);
        expect(await uniBank.totalReserves()).to.equal(411n);
        console.log("    ✅ Fee rounds down: 411 wei and 0 wei");
      });

      it("Should use the fee stored at deposit time, not the current fee", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) }); // fee 500
        await uniBank.connect(admin).setEarlyWithdrawalFeeBP(9000);

        const { received } = await withdrawAt(user1, 0, 60);
        expect(received).to.equal(toWei(0.95)); // not 0.10 ETH
        console.log(`    ✅ Used stored fee: ${fromWei(received)} ETH (current fee is 9000 BP)`);
      });

      it("Should allow early withdrawal with zero reserves (no interest is owed)", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        expect(await uniBank.totalReserves()).to.equal(0);

        const { received } = await withdrawAt(user1, 0, 45);
        expect(received).to.equal(toWei(0.95));
        expect(await uniBank.totalReserves()).to.equal(toWei(0.05)); // the fee seeds the reserves
        console.log("    ✅ Early withdrawal works without reserves");
      });

      it("Should allow early withdrawal even when reserves could not pay the mature interest", async function () {
        await uniBank.addReserves({ value: toWei(0.01) }); // far below the 0.05 ETH interest at maturity
        await uniBank.connect(user1).deposit({ value: toWei(1) });

        const { received } = await withdrawAt(user1, 0, 200);
        expect(received).to.equal(toWei(0.95));
        console.log("    ✅ Early withdrawal not blocked by low reserves");
      });

      it("Should only touch the withdrawn deposit and leave the others open", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        await uniBank.connect(user1).deposit({ value: toWei(2) });
        await uniBank.connect(user2).deposit({ value: toWei(3) });

        await withdrawAt(user1, 0, 60);

        const d0 = await uniBank.getDeposit(user1.address, 0);
        const d1 = await uniBank.getDeposit(user1.address, 1);
        const other = await uniBank.getDeposit(user2.address, 0);
        expect(d0.withdrawn).to.equal(true);
        expect(d1.withdrawn).to.equal(false);
        expect(d1.amount).to.equal(toWei(2));
        expect(other.withdrawn).to.equal(false);
        expect(other.amount).to.equal(toWei(3));
        await expectSolvency(toWei(5));
        console.log("    ✅ Other deposits untouched, outstanding principal 5 ETH");
      });

      it("Should not allow a second payout after an early withdrawal", async function () {
        await uniBank.addReserves({ value: toWei(10) });
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        await withdrawAt(user1, 0, 60);

        const reservesBefore = await uniBank.totalReserves();
        const balanceBefore = await uniBank.getEthBalance();

        // Immediately after
        await expect(
          uniBank.connect(user1).withdrawDeposit(0)
        ).to.be.revertedWith("Deposit already withdrawn.");

        // ... and also after the deposit would have matured (no interest payout either)
        await time.increase(10 * 60);
        await expect(
          uniBank.connect(user1).withdrawDeposit(0)
        ).to.be.revertedWith("Deposit already withdrawn.");

        expect(await uniBank.totalReserves()).to.equal(reservesBefore);
        expect(await uniBank.getEthBalance()).to.equal(balanceBefore);
        console.log("    ✅ No repeated payout, before or after maturity");
      });

      it("Should keep the base access rules for early withdrawals", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) });

        // Wrong index / not the owner of the deposit
        await expect(
          uniBank.connect(user1).withdrawDeposit(1)
        ).to.be.revertedWith("Deposit does not exist.");
        await expect(
          uniBank.connect(user2).withdrawDeposit(0)
        ).to.be.revertedWith("Deposit does not exist.");

        // Removed from the whitelist
        await uniBank.removeAuthorizedUser(user1.address);
        await expect(
          uniBank.connect(user1).withdrawDeposit(0)
        ).to.be.revertedWith("User is not authorized.");
        await uniBank.addAuthorizedUser(user1.address);

        // Bank deactivated
        await uniBank.setBankStatus(false);
        await expect(
          uniBank.connect(user1).withdrawDeposit(0)
        ).to.be.revertedWith("Bank is not active.");

        // Nothing was paid out during the failed attempts
        const d = await uniBank.getDeposit(user1.address, 0);
        expect(d.withdrawn).to.equal(false);
        console.log("    ✅ Index, whitelist and bank-status checks still apply");
      });
    });

    // ------------------------------------------------------------------------
    describe("Mature withdrawal (from the 300th second, inclusive)", function () {
      beforeEach(async function () {
        await uniBank.addReserves({ value: toWei(10) });
      });

      it("Should treat exactly 300 s as mature: principal + interest, no fee (even at 10000 BP)", async function () {
        await uniBank.setEarlyWithdrawalFeeBP(10000);
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        const reservesBefore = await uniBank.totalReserves();

        const { received, tx, timestamp } = await withdrawAt(user1, 0, 300);
        expect(received).to.equal(toWei(1.05));
        await expect(tx)
          .to.emit(uniBank, "WithdrawalMade")
          .withArgs(user1.address, 0, toWei(1), toWei(0.05), timestamp);
        await expect(tx).to.not.emit(uniBank, "EarlyWithdrawalFeeCharged");
        expect(await uniBank.totalReserves()).to.equal(reservesBefore - toWei(0.05));
        console.log("    ✅ 300 s: 1.05 ETH, no fee event");
      });

      it("Should switch from fee to interest between the 299th and the 300th second", async function () {
        await uniBank.setEarlyWithdrawalFeeBP(10000); // makes the difference impossible to miss
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        await uniBank.connect(user1).deposit({ value: toWei(1) });

        const at299 = await withdrawAt(user1, 0, 299);
        const at300 = await withdrawAt(user1, 1, 300);
        expect(at299.received).to.equal(0);
        expect(at300.received).to.equal(toWei(1.05));
        console.log("    ✅ 299 s: 0 ETH (100% fee), 300 s: 1.05 ETH");
      });

      it("Should keep accruing interest per whole minute after maturity", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        await uniBank.connect(user1).deposit({ value: toWei(1) });

        const at479 = await withdrawAt(user1, 0, 479); // 7 whole minutes
        const at480 = await withdrawAt(user1, 1, 480); // 8 whole minutes
        expect(at479.received).to.equal(toWei(1) + interestOf(toWei(1), RATE_BP, 7));
        expect(at480.received).to.equal(toWei(1) + interestOf(toWei(1), RATE_BP, 8));
        expect(at479.received).to.equal(toWei(1.07));
        expect(at480.received).to.equal(toWei(1.08));
        console.log("    ✅ 7:59 -> 1.07 ETH, 8:00 -> 1.08 ETH");
      });

      it("Should use the interest rate stored at deposit time, not the current rate", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        await uniBank.setInterestRatePerMinuteBP(500);

        const { received } = await withdrawAt(user1, 0, 300);
        expect(received).to.equal(toWei(1.05)); // not 1.25
        console.log("    ✅ Stored 100 BP used while the current rate is 500 BP");
      });

      it("Should decrease the reserves by the interest only (the fee does not apply)", async function () {
        await uniBank.connect(user1).deposit({ value: toWei(1) });
        const reservesBefore = await uniBank.totalReserves();

        await withdrawAt(user1, 0, 360);
        expect(await uniBank.totalReserves()).to.equal(reservesBefore - toWei(0.06));
        await expectSolvency(0n);
        console.log("    ✅ Reserves -0.06 ETH after 6 minutes");
      });

      it("Should round the per-minute interest down before multiplying by the minutes", async function () {
        // 12345 wei * 100 / 10000 = 123.45 -> 123 per minute
        await uniBank.connect(user2).deposit({ value: 12345 });
        await uniBank.connect(user2).deposit({ value: 12345 });

        const five = await withdrawAt(user2, 0, 300);
        const six = await withdrawAt(user2, 1, 360);
        expect(five.received).to.equal(12345n + 123n * 5n);
        expect(six.received).to.equal(12345n + 123n * 6n);
        console.log("    ✅ 123 wei per minute: 615 wei after 5 min, 738 wei after 6 min");
      });

      it("Should succeed when the reserves are exactly equal to the interest", async function () {
        // Fresh contract state for an exact reserve figure
        const UniBank = await ethers.getContractFactory("UniBank");
        const bank = await UniBank.deploy();
        await bank.waitForDeployment();
        await bank.setBankStatus(true);
        await bank.setInterestRatePerMinuteBP(RATE_BP);
        await bank.addAuthorizedUser(user1.address);
        await bank.addReserves({ value: toWei(0.05) });
        await bank.connect(user1).deposit({ value: toWei(1) });

        const [, ts] = await bank.getDeposit(user1.address, 0);
        await time.setNextBlockTimestamp(Number(ts) + 300);
        await bank.connect(user1).withdrawDeposit(0);

        expect(await bank.totalReserves()).to.equal(0);
        expect(await ethers.provider.getBalance(await bank.getAddress())).to.equal(0);
        console.log("    ✅ Reserves exactly cover the interest");
      });

      it("Should revert the whole mature withdrawal when reserves are insufficient, then succeed after a top-up", async function () {
        // 10 ETH from beforeEach is not what we want here: use a fresh contract
        const UniBank = await ethers.getContractFactory("UniBank");
        const bank = await UniBank.deploy();
        await bank.waitForDeployment();
        await bank.setBankStatus(true);
        await bank.setInterestRatePerMinuteBP(RATE_BP);
        await bank.addAuthorizedUser(user1.address);
        await bank.addReserves({ value: toWei(0.04) });          // interest after 6 min = 0.06 ETH
        await bank.connect(user1).deposit({ value: toWei(1) });

        await time.increase(6 * 60);

        const userBalanceBefore = await ethers.provider.getBalance(user1.address);
        await expect(
          bank.connect(user1).withdrawDeposit(0)
        ).to.be.revertedWith("Insufficient reserves to cover interest.");

        // Everything is unchanged
        const d = await bank.getDeposit(user1.address, 0);
        expect(d.withdrawn).to.equal(false);
        expect(await bank.totalReserves()).to.equal(toWei(0.04));
        expect(await ethers.provider.getBalance(await bank.getAddress())).to.equal(toWei(1.04));
        // The reverted transaction is mined and costs gas, but nothing may be paid out to the user
        expect(await ethers.provider.getBalance(user1.address)).to.be.lte(userBalanceBefore);

        // After the owner tops up the reserves the same deposit can be withdrawn
        await bank.addReserves({ value: toWei(1) });
        const timestamp = Number(d.depositTimestamp) + 6 * 60 + 20;
        await time.setNextBlockTimestamp(timestamp);
        await expect(bank.connect(user1).withdrawDeposit(0))
          .to.emit(bank, "WithdrawalMade")
          .withArgs(user1.address, 0, toWei(1), toWei(0.06), timestamp);
        console.log("    ✅ Reverted atomically, then paid 1.06 ETH after the top-up");
      });

      it("Should let fees collected from early exits count as reserves for later interest", async function () {
        // The fee of one user's early exit is added to totalReserves and can pay another user's interest.
        const UniBank = await ethers.getContractFactory("UniBank");
        const bank = await UniBank.deploy();
        await bank.waitForDeployment();
        await bank.setBankStatus(true);
        await bank.setInterestRatePerMinuteBP(RATE_BP);
        await bank.setEarlyWithdrawalFeeBP(10000);
        await bank.addAuthorizedUser(user1.address);
        await bank.addAuthorizedUser(user2.address);

        await bank.connect(user1).deposit({ value: toWei(1) });  // will leave early -> 1 ETH fee
        await bank.connect(user2).deposit({ value: toWei(1) });  // will mature, needs 0.05 ETH interest

        const [, ts1] = await bank.getDeposit(user1.address, 0);
        await time.setNextBlockTimestamp(Number(ts1) + 30);
        await bank.connect(user1).withdrawDeposit(0);
        expect(await bank.totalReserves()).to.equal(toWei(1));

        const [, ts2] = await bank.getDeposit(user2.address, 0);
        await time.setNextBlockTimestamp(Number(ts2) + 300);
        await bank.connect(user2).withdrawDeposit(0);
        expect(await bank.totalReserves()).to.equal(toWei(0.95));
        console.log("    ✅ Collected fee (1 ETH) became reserves and paid 0.05 ETH of interest");
      });
    });

    // ------------------------------------------------------------------------
    describe("Preview functions", function () {
      beforeEach(async function () {
        await uniBank.addReserves({ value: toWei(10) });
        await uniBank.connect(user1).deposit({ value: toWei(1) });
      });

      it("Should return 0 from previewInterest while the deposit is early", async function () {
        const ts = await depositTimestamp(user1, 0);

        await time.increaseTo(ts + 60);
        expect(await uniBank.previewInterest(user1.address, 0)).to.equal(0);

        await time.increaseTo(ts + 4 * 60); // 4 whole minutes elapsed, still early
        expect(await uniBank.previewInterest(user1.address, 0)).to.equal(0);
        console.log("    ✅ previewInterest = 0 at 1 min and 4 min");
      });

      it("Should return the real interest from previewInterest once the deposit is mature", async function () {
        const ts = await depositTimestamp(user1, 0);
        await time.increaseTo(ts + 7 * 60 + 20);

        const interest = await uniBank.previewInterest(user1.address, 0);
        expect(interest).to.equal(interestOf(toWei(1), RATE_BP, 7));
        expect(interest).to.equal(toWei(0.07));
        console.log(`    ✅ previewInterest at 7m20s: ${fromWei(interest)} ETH`);
      });

      it("Should make previewInterest match the interest actually paid", async function () {
        const ts = await depositTimestamp(user1, 0);
        await time.increaseTo(ts + 6 * 60 + 20);
        const previewed = await uniBank.previewInterest(user1.address, 0);

        const { tx, timestamp, received } = await withdrawAt(user1, 0, 6 * 60 + 25); // same whole minute
        await expect(tx)
          .to.emit(uniBank, "WithdrawalMade")
          .withArgs(user1.address, 0, toWei(1), previewed, timestamp);
        expect(received).to.equal(toWei(1) + previewed);
        console.log(`    ✅ Preview ${fromWei(previewed)} ETH == paid interest`);
      });

      it("Should keep previewInterest consistent with the stored rate after the rate changes", async function () {
        await uniBank.setInterestRatePerMinuteBP(500); // must not affect the existing deposit
        const ts = await depositTimestamp(user1, 0);
        await time.increaseTo(ts + 7 * 60 + 20);

        expect(await uniBank.previewInterest(user1.address, 0)).to.equal(toWei(0.07)); // not 0.35
        console.log("    ✅ previewInterest uses the deposit's own rate");
      });

      it("Should preview an early withdrawal with previewWithdrawal", async function () {
        const ts = await depositTimestamp(user1, 0);
        await time.increaseTo(ts + 120);

        const r = await uniBank.previewWithdrawal(user1.address, 0);
        expect(r.isEarly).to.equal(true);
        expect(r.interest).to.equal(0);
        expect(r.fee).to.equal(toWei(0.05));
        expect(r.netPayout).to.equal(toWei(0.95));
        console.log("    ✅ previewWithdrawal (early): fee 0.05, net 0.95 ETH");
      });

      it("Should preview a mature withdrawal with previewWithdrawal", async function () {
        const ts = await depositTimestamp(user1, 0);
        await time.increaseTo(ts + 7 * 60 + 20);

        const r = await uniBank.previewWithdrawal(user1.address, 0);
        expect(r.isEarly).to.equal(false);
        expect(r.interest).to.equal(toWei(0.07));
        expect(r.fee).to.equal(0);
        expect(r.netPayout).to.equal(toWei(1.07));
        console.log("    ✅ previewWithdrawal (mature): interest 0.07, net 1.07 ETH");
      });

      it("Should make previewWithdrawal match what the user actually receives (early)", async function () {
        const ts = await depositTimestamp(user1, 0);
        await time.increaseTo(ts + 100);
        const r = await uniBank.previewWithdrawal(user1.address, 0);

        const { received } = await withdrawAt(user1, 0, 105);
        expect(received).to.equal(r.netPayout);
        console.log(`    ✅ Previewed net ${fromWei(r.netPayout)} ETH == received`);
      });

      it("Should revert the previews for a missing or already withdrawn deposit", async function () {
        await expect(uniBank.previewInterest(user1.address, 5))
          .to.be.revertedWith("Deposit does not exist.");
        await expect(uniBank.previewWithdrawal(user1.address, 5))
          .to.be.revertedWith("Deposit does not exist.");

        await withdrawAt(user1, 0, 60);
        await expect(uniBank.previewInterest(user1.address, 0))
          .to.be.revertedWith("Deposit already withdrawn.");
        await expect(uniBank.previewWithdrawal(user1.address, 0))
          .to.be.revertedWith("Deposit already withdrawn.");
        console.log("    ✅ Previews revert for missing / withdrawn deposits");
      });
    });

    // ------------------------------------------------------------------------
    describe("🎯 Team 3 integration scenario", function () {
      it("Should keep the books balanced through early and mature withdrawals with changing fee and rate", async function () {
        console.log("\n    🎬 Starting Team 3 lifecycle test...\n");

        // Setup: reserves, user1 = 2 ETH, user2 = 4 ETH (rate 100 BP, fee 500 BP)
        await uniBank.addReserves({ value: toWei(5) });
        await uniBank.connect(user1).deposit({ value: toWei(2) });
        await uniBank.connect(user2).deposit({ value: toWei(4) });
        await expectSolvency(toWei(6));
        console.log("    ✅ Step 1: deposits 2 ETH + 4 ETH @ (100 BP, fee 500 BP)");

        // Admin changes conditions - only NEW deposits are affected
        await uniBank.connect(admin).setInterestRatePerMinuteBP(200);
        await uniBank.connect(admin).setEarlyWithdrawalFeeBP(2000);
        await uniBank.connect(user2).deposit({ value: toWei(1) });
        await expectSolvency(toWei(7));
        console.log("    ✅ Step 2: admin sets 200 BP / fee 2000 BP, user2 deposits 1 ETH");

        // user1 leaves early (fee 5% of 2 ETH = 0.1 ETH)
        const e1 = await withdrawAt(user1, 0, 100);
        expect(e1.received).to.equal(toWei(1.9));
        expect(await uniBank.totalReserves()).to.equal(toWei(5.1));
        await expectSolvency(toWei(5));
        console.log("    ✅ Step 3: user1 early exit -> 1.9 ETH, fee 0.1 ETH");

        // user2's newest deposit leaves early (fee 20% of 1 ETH = 0.2 ETH)
        const e2 = await withdrawAt(user2, 1, 120);
        expect(e2.received).to.equal(toWei(0.8));
        expect(await uniBank.totalReserves()).to.equal(toWei(5.3));
        await expectSolvency(toWei(4));
        console.log("    ✅ Step 4: user2 early exit (deposit 1) -> 0.8 ETH, fee 0.2 ETH");

        // user2's first deposit matures at exactly 300 s with the OLD rate (100 BP)
        const m = await withdrawAt(user2, 0, 300);
        expect(m.received).to.equal(toWei(4) + interestOf(toWei(4), 100, 5)); // 4.2 ETH
        expect(m.received).to.equal(toWei(4.2));
        expect(await uniBank.totalReserves()).to.equal(toWei(5.1));
        await expectSolvency(0n);
        console.log("    ✅ Step 5: user2 mature exit (deposit 0) -> 4.2 ETH, interest 0.2 ETH");

        // Final books: everything is paid out, the remaining balance equals the reserves
        expect(await uniBank.getEthBalance()).to.equal(await uniBank.getReserves());
        console.log(`    ✅ Step 6: final reserves = balance = ${fromWei(await uniBank.getReserves())} ETH`);

        // A revoked admin can no longer change the fee
        await uniBank.revokeAdmin(admin.address);
        await expect(
          uniBank.connect(admin).setEarlyWithdrawalFeeBP(0)
        ).to.be.revertedWith("Only owner or admin can execute this.");
        console.log("\n    🎉 Team 3 lifecycle test passed!\n");
      });
    });
  });
});
