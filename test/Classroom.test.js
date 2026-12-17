const { expect } = require("chai");
const { ethers } = require("hardhat");
const {
  time,
  loadFixture,
} = require("@nomicfoundation/hardhat-network-helpers");

describe("Classroom deposit boundaries", function () {
  async function opened() {
    const [owner, admin, customer] = await ethers.getSigners();
    const bank = await ethers.deployContract("UniBank");
    await bank.setBankStatus(true);
    await bank.addAdmin(admin.address);
    await bank.addAuthorizedUser(customer.address);
    await bank.setInterestRatePerMinuteBP(100);
    await bank.setEarlyWithdrawalFeeBP(500);
    await bank.connect(customer).deposit({ value: 10001n });
    const start = Number(
      (await bank.getDeposit(customer.address, 0)).depositTimestamp,
    );
    return { bank, start, owner, admin, customer };
  }
  it("pays the fee-reduced principal before 300 seconds and interest from 300 seconds", async () => {
    const { bank, start, customer } = await loadFixture(opened);
    await time.setNextBlockTimestamp(start + 299);
    await expect(bank.connect(customer).withdrawDeposit(0))
      .to.emit(bank, "WithdrawalMade")
      .withArgs(customer.address, 0, 10001n, 0n, start + 299)
      .and.to.emit(bank, "EarlyWithdrawalFeeCharged")
      .withArgs(customer.address, 0, 500n, 500n, 9501n, start + 299);
    expect(await bank.totalReserves()).to.equal(500n);
  });
  it("switches from early fee to mature interest at the 300-second boundary", async () => {
    const { bank, start, customer } = await loadFixture(opened);
    await bank.addReserves({ value: 500n });
    await bank.connect(customer).deposit({ value: 10001n });
    const second = Number(
      (await bank.getDeposit(customer.address, 1)).depositTimestamp,
    );
    await time.setNextBlockTimestamp(second + 299);
    await expect(bank.connect(customer).withdrawDeposit(1))
      .to.emit(bank, "EarlyWithdrawalFeeCharged")
      .withArgs(customer.address, 1, 500n, 500n, 9501n, second + 299);
    await time.setNextBlockTimestamp(second + 300);
    await expect(bank.connect(customer).withdrawDeposit(0))
      .to.emit(bank, "WithdrawalMade")
      .withArgs(customer.address, 0, 10001n, 500n, second + 300);
    expect(await bank.totalReserves()).to.equal(500n);
    expect(start).to.be.lessThan(second);
  });
  it("keeps the original deposit after a reserve shortfall, pause and customer revocation", async () => {
    const { bank, start, customer, admin } = await loadFixture(opened);
    const withdraw = () => bank.connect(customer).withdrawDeposit(0);
    await time.setNextBlockTimestamp(start + 300);
    await expect(withdraw()).to.be.revertedWith(
      "Insufficient reserves to cover interest.",
    );
    await bank.setBankStatus(false);
    await expect(withdraw()).to.be.revertedWith("Bank is not active.");
    await bank.setBankStatus(true);
    await bank.connect(admin).removeAuthorizedUser(customer.address);
    await expect(withdraw()).to.be.revertedWith("User is not authorized.");
    expect((await bank.getDeposit(customer.address, 0)).withdrawn).to.equal(
      false,
    );
    await bank.connect(admin).addAuthorizedUser(customer.address);
    await bank.addReserves({ value: 600n });
    await time.setNextBlockTimestamp(start + 400);
    await expect(withdraw())
      .to.emit(bank, "WithdrawalMade")
      .withArgs(customer.address, 0, 10001n, 600n, start + 400);
  });
  it("requires explicit customer authorization for staff", async () => {
    const { bank, owner, admin } = await loadFixture(opened);
    for (const user of [owner, admin])
      await expect(
        bank.connect(user).deposit({ value: 1n }),
      ).to.be.revertedWith("User is not authorized.");
  });
});
