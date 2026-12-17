// Interactive smoke test. The operator owns the extension prompts. Playwright
// drives the banking UI and independently checks the isolated chain.
const { chromium, expect } = require("@playwright/test");
const { startStack } = require("./local");
const { ethers } = require("ethers");
const path = require("node:path");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { createInterface } = require("node:readline/promises");

const version = "12.20.1";
async function loadExtension() {
  const ext = path.resolve(".local/metamask-" + version);
  if (!fs.existsSync(path.join(ext, "manifest.json"))) {
    const response = await fetch(
      "https://github.com/MetaMask/metamask-extension/releases/download/v" +
        version +
        "/metamask-chrome-" +
        version +
        ".zip",
    );
    if (!response.ok)
      throw Error("MetaMask download failed: " + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (
      createHash("sha256").update(bytes).digest("hex") !==
      "498247c0fe6040652ec4b51ca43461cb6b2a99d389e17216ee48d1670ddc1101"
    )
      throw Error("Unexpected extension download");
    fs.mkdirSync(ext, { recursive: true });
    fs.writeFileSync(ext + ".zip", bytes);
    execFileSync("unzip", ["-qo", ext + ".zip", "-d", ext]);
  }
  return ext;
}
async function run() {
  const check = process.argv.includes("--check-extension");
  const ext = await loadExtension();
  const stack = await startStack({ test: true });
  const provider = new ethers.JsonRpcProvider(stack.rpc, undefined, {
    cacheTimeout: -1,
  });
  let ctx;
  try {
    ctx = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: check,
      args: [
        "--disable-extensions-except=" + ext,
        "--load-extension=" + ext,
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
      ],
    });
    await expect
      .poll(
        () => ctx.pages().some((p) => p.url().includes("onboarding/welcome")),
        { timeout: 30000 },
      )
      .toBe(true);
    const page = await ctx.newPage();
    page.setDefaultTimeout(120000);
    await page.goto(stack.url);
    await page.waitForFunction(() => window.ethereum?.isMetaMask, undefined, {
      timeout: 15000,
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const prompt = check
      ? null
      : createInterface({ input: process.stdin, output: process.stdout });
    try {
      console.log("MetaMask provider detected. Isolated RPC", stack.rpc);
      if (check) {
        await button("Connect wallet").click();
        await expect
          .poll(
            () =>
              ctx
                .pages()
                .some((p) => p.url().startsWith("chrome-extension://")),
            { timeout: 15000 },
          )
          .toBe(true);
        console.log(
          "Extension launch and injection checked only. Wallet transactions were not run.",
        );
        return;
      }
      await prompt.question(
        "Create a NEW disposable wallet in the temporary MetaMask window. Never import personal accounts. When onboarding is complete, press Enter here. ",
      );
    } finally {
      prompt?.close();
    }
    await page.bringToFront();
    console.log("Approve connection to UniBank.");
    await button("Connect wallet").click();
    const request = (method, params = []) =>
      page.evaluate(
        ({ method, params }) => window.ethereum.request({ method, params }),
        { method, params },
      );
    await expect
      .poll(async () => (await request("eth_accounts")).length, {
        timeout: 120000,
      })
      .toBeGreaterThan(0);
    const [address] = await request("eth_accounts");
    console.log("Approve the isolated Hardhat network and switch to it.");
    await request("wallet_addEthereumChain", [
      {
        chainId: "0x539",
        chainName: "Classroom Hardhat",
        rpcUrls: [stack.rpc],
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      },
    ]);
    if ((await request("eth_chainId")) !== "0x539")
      await request("wallet_switchEthereumChain", [{ chainId: "0x539" }]);
    const owner = await provider.getSigner(0);
    const bank = new ethers.Contract(
      stack.config.address,
      stack.config.abi,
      owner,
    );
    await (await bank.addAuthorizedUser(address)).wait();
    const funded = await (
      await owner.sendTransaction({
        to: address,
        value: ethers.parseEther("5"),
      })
    ).wait();
    await expect
      .poll(
        async () =>
          (
            await request("eth_getBlockByNumber", [
              ethers.toQuantity(funded.blockNumber),
              false,
            ])
          )?.hash,
        { timeout: 30000 },
      )
      .toBe(funded.blockHash);
    await page.reload();
    await page.getByRole("link", { name: "New deposit" }).click();
    await page.getByLabel("Amount in ETH").fill("1");
    await button("Review deposit").click();
    console.log("Reject the first deposit in MetaMask.");
    await button("Confirm in MetaMask").click();
    await page.getByText(/declined/).waitFor();
    expect(await bank.getUserDepositsCount(address)).toBe(0n);
    await button("Dismiss").click();
    console.log("Approve the second deposit.");
    await button("Confirm in MetaMask").click();
    await page.getByText("Confirmed", { exact: true }).waitFor();
    expect((await bank.getDeposit(address, 0)).amount).toBe(
      ethers.parseEther("1"),
    );
    await provider.send("evm_increaseTime", [300]);
    await provider.send("evm_mine", []);
    await page.getByRole("link", { name: "View deposit" }).click();
    await button("Withdraw").click();
    console.log("Approve withdrawal.");
    await button("Confirm in MetaMask").click();
    await page.getByText("Confirmed", { exact: true }).waitFor();
    expect((await bank.getDeposit(address, 0)).withdrawn).toBe(true);
    expect(await bank.totalReserves()).toBeLessThan(ethers.parseEther("50"));
    console.log(
      "MetaMask connection, rejection, deposit and withdrawal passed.",
    );
  } finally {
    await ctx?.close();
    provider.destroy();
    await stack.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
