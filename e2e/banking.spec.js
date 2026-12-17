const { test, expect, openWallet } = require("./fixtures");
const { parseEther: wei } = require("ethers");
const button = (p, name) => p.getByRole("button", { name, exact: true });
const link = (p, name) => p.getByRole("link", { name, exact: true });
async function nav(page, name) {
  const toggle = button(page, "Toggle navigation");
  if (await toggle.isVisible()) await toggle.click();
  await link(page.getByRole("navigation"), name).click();
}
async function review(page, amount) {
  await link(page, "New deposit").click();
  await page.getByLabel("Amount in ETH").fill(amount);
  await button(page, "Review deposit").click();
  await expect(button(page, "Confirm in MetaMask")).toBeEnabled();
}
async function confirm(page, label = "Confirm in MetaMask") {
  await page.locator("button.primary").filter({ hasText: label }).click();
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Network fee", { exact: true }).locator("+dd"),
  ).toContainText("ETH");
}
test("E01 E02 E11 E18 account, network and connection changes", async ({
  wallet,
  page,
}) => {
  await wallet.connect();
  await expect(page.locator(".total")).toHaveText("2.25 ETH");
  await wallet.switch(3);
  await expect(page.locator(".total")).toHaveText("2.00 ETH");
  await wallet.switch(4);
  await expect(page.getByText(/not authorized/)).toBeVisible();
  await expect(link(page, "New deposit")).toBeDisabled();
  await wallet.wrong(true);
  await expect(page.getByText(/Switch MetaMask/)).toBeVisible();
  await wallet.wrong(false);
  await expect(page.getByText("Welcome, Guest")).toBeVisible();
  await wallet.disconnect();
  await expect(page.getByText(/Wallet disconnected/)).toBeVisible();
});
for (const mobile of [false, true])
  test(
    "E03–E08 E17 E19 deposit, mature, withdraw, statement " +
      (mobile ? "mobile" : "desktop"),
    async ({ wallet, lab, page }) => {
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      const { bank, accounts, provider, mine } = lab;
      const who = accounts[2].address;
      const before = await provider.getBalance(who);
      await wallet.connect();
      if (process.env.UNIBANK_SCREENSHOTS)
        await page.screenshot({
          path:
            "output/playwright/" + (mobile ? "mobile" : "dashboard") + ".png",
          fullPage: true,
          animations: "disabled",
        });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBeTruthy();
      await review(page, "1");
      await confirm(page);
      const depositTx = await provider.getTransactionReceipt(
        page.url().split("/").pop(),
      );
      expect((await bank.getDeposit(who, 2)).amount).toBe(wei("1"));
      expect(await provider.getBalance(who)).toBe(
        before - wei("1") - depositTx.fee,
      );
      await link(page, "View deposit").click();
      await expect(page.getByText("Early payout (no interest)")).toBeVisible();
      await expect(button(page, "Withdraw early")).toBeEnabled();
      await mine(300);
      await expect(page.getByText("0.05 ETH", { exact: true })).toBeVisible();
      await button(page, "Withdraw").click();
      await confirm(page);
      await expect(page.getByText("1.05 ETH", { exact: true })).toBeVisible();
      const tx = await provider.getTransactionReceipt(
        page.url().split("/").pop(),
      );
      expect(await provider.getBalance(who)).toBe(
        before + wei("0.05") - depositTx.fee - tx.fee,
      );
      expect(await bank.totalReserves()).toBe(wei("49.95"));
      await link(page, "View deposit").click();
      await expect(page.getByText("Closed", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: /^Withdraw/ })).toHaveCount(0);
      await nav(page, "Transactions");
      await page.getByLabel("Type").selectOption("WithdrawalMade");
      await expect(page.locator(".activity")).toHaveCount(1);
      await page.locator(".activity").click();
      await page.reload();
      await expect(page.getByText(tx.hash)).toBeVisible();
    },
  );
test("E10 declined approval leaves balances and deposits unchanged", async ({
  wallet,
  page,
  lab,
}) => {
  await wallet.connect();
  const { bank, accounts, provider } = lab;
  const initial = await provider.getBalance(accounts[2].address);
  await review(page, "1");
  wallet.reject();
  await button(page, "Confirm in MetaMask").click();
  await expect(page.getByRole("alert")).toContainText("declined");
  expect(await bank.getUserDepositsCount(accounts[2].address)).toBe(2n);
  expect(await provider.getBalance(accounts[2].address)).toBe(initial);
});
test("E12 E13 E15 owner controls and independent permissions", async ({
  page,
  wallet,
  lab,
}) => {
  const { bank, accounts } = lab;
  await wallet.connect(0);
  await expect(link(page, "New deposit")).toBeDisabled();
  await nav(page, "Administration");
  await confirm(page, "Deactivate bank");
  expect(await bank.active()).toBe(false);
  await nav(page, "Dashboard");
  await expect(page.getByText(/bank is inactive/)).toBeVisible();
  await nav(page, "Administration");
  await confirm(page, "Activate bank");
  expect(await bank.active()).toBe(true);
  await nav(page, "Dashboard");
  await nav(page, "Administration");
  await button(page, "Reserves").click();
  await page.getByLabel("Amount in ETH").fill("5");
  await confirm(page, "Add reserves");
  expect(await bank.totalReserves()).toBe(wei("55"));
  await nav(page, "Dashboard");
  await nav(page, "Administration");
  await button(page, "Add administrator").click();
  await page.getByLabel("Wallet address").fill(accounts[4].address);
  await confirm(page, "Add administrator");
  expect(await bank.admins(accounts[4].address)).toBe(true);
  await nav(page, "Dashboard");
  await nav(page, "Administration");
  await button(page, "Add administrator").click();
  await page
    .locator(".roster")
    .filter({ hasText: accounts[4].address })
    .getByRole("button")
    .click();
  await confirm(page, "Revoke administrator");
  expect(await bank.admins(accounts[4].address)).toBe(false);
});
test("E09 E14 administrator authorizes a customer and changes rates between deposits", async ({
  page,
  wallet,
  lab,
}) => {
  const { bank, accounts } = lab;
  const who = accounts[4].address;
  await wallet.connect(1);
  await nav(page, "Administration");
  await expect(page.getByText(/Deactivate bank/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reserves" })).toHaveCount(0);
  await button(page, "Authorize user").click();
  await page.getByLabel("Wallet address").fill(who);
  await confirm(page, "Authorize user");
  expect(await bank.authorizedUsers(who)).toBe(true);
  await nav(page, "Dashboard");
  await wallet.switch(4);
  await expect(page.getByText("Welcome, Guest")).toBeVisible();
  await review(page, "2");
  await confirm(page);
  await nav(page, "Dashboard");
  await wallet.switch(1);
  await nav(page, "Administration");
  await button(page, "Interest rate").click();
  await page.getByLabel("Basis points per minute").fill("200");
  await confirm(page, "Set interest rate");
  expect(await bank.interestRatePerMinuteBP()).toBe(200n);
  await nav(page, "Dashboard");
  await wallet.switch(4);
  await expect(page.getByText("Welcome, Guest")).toBeVisible();
  await review(page, "2");
  await confirm(page);
  await lab.mine(300);
  await nav(page, "My deposits");
  await expect(page.locator(".depositGrid.row").first()).toContainText(
    "0.20 ETH",
  );
  await expect(page.locator(".depositGrid.row").last()).toContainText(
    "0.10 ETH",
  );
  await page.locator(".depositGrid.row").first().click();
  await button(page, "Withdraw").click();
  await confirm(page);
  expect((await bank.getDeposit(who, 1)).withdrawn).toBe(true);
  expect(await bank.totalReserves()).toBe(wei("49.80"));
  await nav(page, "Dashboard");
  await wallet.switch(1);
  await nav(page, "Administration");
  await button(page, "Authorize user").click();
  await page
    .locator(".roster")
    .filter({ hasText: who })
    .getByRole("button")
    .click();
  await confirm(page, "Remove user");
  expect(await bank.authorizedUsers(who)).toBe(false);
  await nav(page, "Dashboard");
  await wallet.switch(4);
  await expect(page.getByText(/not authorized/)).toBeVisible();
  await page.locator(".depositGrid.row").click();
  await expect(page.getByRole("button", { name: /^Withdraw/ })).toBeDisabled();
});
test("E16 matured but unfunded withdrawal, then reserve top-up", async ({
  wallet,
  page,
  lab,
}) => {
  await wallet.connect();
  await lab.mine(4000 * 60);
  await page.locator(".depositGrid.row").last().click();
  await expect(page.getByText(/insufficient reserves/)).toBeVisible();
  await expect(button(page, "Withdraw")).toBeDisabled();
  await (await lab.bank.addReserves({ value: wei("30") })).wait();
  await expect(button(page, "Withdraw")).toBeEnabled();
});

test("E21 Team 3 early withdrawal fee, admin control and early exit", async ({
  wallet,
  page,
  lab,
}) => {
  const { bank, accounts } = lab;
  await wallet.connect(0);
  await nav(page, "Administration");
  await expect(page.getByText("5.00%", { exact: true }).first()).toBeVisible();
  await button(page, "Early withdrawal fee").click();
  const feeInput = page.getByLabel(/Basis points/);
  await feeInput.fill("10001");
  await expect(
    page.getByText("Fee must be between 0 and 10000 BP."),
  ).toBeVisible();
  await expect(button(page, "Set early withdrawal fee")).toHaveCount(0);
  await feeInput.fill("750");
  await confirm(page, "Set early withdrawal fee");
  expect(await bank.earlyWithdrawalFeeBP()).toBe(750n);
  await wallet.switch(2);
  await expect(page.getByText("Welcome, Alice")).toBeVisible();
  await review(page, "1");
  await page.getByText("7.50%", { exact: true }).first().waitFor();
  await page.getByText("0.925 ETH", { exact: true }).waitFor();
  await confirm(page);
  expect(
    (await bank.getDeposit(accounts[2].address, 2))
      .earlyWithdrawalFeeBPAtDeposit,
  ).toBe(750n);
  await link(page, "View deposit").click();
  await button(page, "Withdraw early").click();
  await confirm(page);
  await expect(page.getByText(/Early withdrawal fee \(7\.50%\)/)).toBeVisible();
  await expect(page.getByText("0.925 ETH", { exact: true })).toBeVisible();
  expect((await bank.getDeposit(accounts[2].address, 2)).withdrawn).toBe(true);
  expect(await bank.totalReserves()).toBe(wei("50.075"));
});

test("E20 owner, administrator and customer see live changes in separate browsers", async ({
  browser,
  page,
  wallet,
  lab,
}) => {
  test.setTimeout(80000);
  const staff = await browser.newPage();
  const customer = await browser.newPage();
  try {
    const owner = wallet;
    await owner.connect(0);
    const admin = await openWallet(staff, lab);
    await admin.connect(4);
    const alice = await openWallet(customer, lab);
    await alice.connect(2);
    await expect(link(staff, "Administration")).toHaveCount(0);
    await nav(page, "Administration");
    await button(page, "Add administrator").click();
    const guest = lab.accounts[4].address;
    await page.getByLabel("Wallet address").fill(guest);
    await confirm(page, "Add administrator");
    await nav(staff, "Administration");
    await review(customer, "1");
    await button(staff, "Interest rate").click();
    await staff.getByLabel("Basis points per minute").fill("150");
    await confirm(staff, "Set interest rate");
    await expect(customer.getByText(/rate has changed/)).toBeVisible();
    await expect(button(customer, "Confirm in MetaMask")).toBeDisabled();
    await button(customer, "Back").click();
    await button(customer, "Review deposit").click();
    await confirm(customer);
    await link(customer, "View deposit").click();
    await lab.mine(300);
    await button(customer, "Withdraw").click();
    await confirm(customer);
    await expect(customer.getByText("1.075 ETH")).toBeVisible();
    await nav(page, "Administration");
    await expect(page.getByText("49.925 ETH").first()).toBeVisible();
    await button(page, "Add administrator").click();
    await page
      .locator(".roster")
      .filter({ hasText: guest })
      .getByRole("button")
      .click();
    await confirm(page, "Revoke administrator");
    await expect(link(staff, "Administration")).toHaveCount(0);
    expect(await lab.bank.admins(guest)).toBe(false);
  } finally {
    await staff.close();
    await customer.close();
  }
});
