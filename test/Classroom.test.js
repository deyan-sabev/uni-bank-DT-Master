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
    await bank.connect(customer).deposit({ value: 10001n });
    const start = Number(
      (await bank.getDeposit(customer.address, 0)).depositTimestamp,
    );
    return { bank, start, owner, admin, customer };
  }
  it("rejects at 119 seconds and pays the exact floor-rounded amount at 120 seconds", async () => {
    const { bank, start, customer } = await loadFixture(opened);
    await bank.addReserves({ value: 200n });
    await time.setNextBlockTimestamp(start + 119);
    await expect(bank.connect(customer).withdrawDeposit(0)).to.be.revertedWith(
      "Your deposit has not reached maturity.",
    );
    await time.setNextBlockTimestamp(start + 120);
    await expect(bank.connect(customer).withdrawDeposit(0))
      .to.emit(bank, "WithdrawalMade")
      .withArgs(customer.address, 0, 10001n, 200n, start + 120);
    expect(await bank.totalReserves()).to.equal(0n);
  });
  it("keeps the original deposit after a reserve shortfall, pause and customer revocation", async () => {
    const { bank, start, customer, admin } = await loadFixture(opened);
    const withdraw = () => bank.connect(customer).withdrawDeposit(0);
    await time.increaseTo(start + 120);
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
    await bank.addReserves({ value: 500n });
    await time.setNextBlockTimestamp(start + 300);
    await expect(withdraw())
      .to.emit(bank, "WithdrawalMade")
      .withArgs(customer.address, 0, 10001n, 500n, start + 300);
  });
  it("requires explicit customer authorization for staff", async () => {
    const { bank, owner, admin } = await loadFixture(opened);
    for (const user of [owner, admin])
      await expect(
        bank.connect(user).deposit({ value: 1n }),
      ).to.be.revertedWith("User is not authorized.");
  });
});
