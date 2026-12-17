const { test: base, expect } = require("@playwright/test");
const { ethers } = require("ethers");
const { startStack } = require("../scripts/local");

const test = base.extend({
  lab: [
    async ({}, use) => {
      const stack = await startStack({ test: true });
      const provider = new ethers.JsonRpcProvider(stack.rpc, undefined, {
        cacheTimeout: -1,
        batchMaxCount: 1,
      });
      try {
        const accounts = await provider.listAccounts();
        const bank = new ethers.Contract(
          stack.config.address,
          stack.config.abi,
          accounts[0],
        );
        const mine = async (seconds) => {
          await provider.send("evm_increaseTime", [seconds]);
          await provider.send("evm_mine", []);
        };
        await use({ ...stack, provider, accounts, bank, mine });
      } finally {
        provider.destroy();
        await stack.close();
      }
    },
    { scope: "worker" },
  ],
  wallet: async ({ page, lab }, use) => {
    const { provider } = lab;
    const snapshot = await provider.send("evm_snapshot", []);
    try {
      await use(await openWallet(page, lab));
    } finally {
      await page.close();
      await provider.send("evm_revert", [snapshot]);
    }
  },
});
async function openWallet(page, lab) {
  const { provider, accounts } = lab;
  let selected = 2,
    connected = false,
    wrong = false,
    reject = false;
  await page.exposeFunction("classroomRPC", async ({ method, params = [] }) => {
    if (method === "eth_requestAccounts") connected = true;
    if (["eth_accounts", "eth_requestAccounts"].includes(method))
      return connected ? [accounts[selected].address] : [];
    if (method === "eth_chainId" && wrong) return "0x1";
    if (method === "eth_sendTransaction") {
      if (
        !connected ||
        params[0].from.toLowerCase() !==
          accounts[selected].address.toLowerCase()
      )
        throw Error("Incorrect signer");
      if (reject) {
        reject = false;
        return { declined: true };
      }
    }
    return provider.send(method, params);
  });
  await page.addInitScript(() => {
    const bus = new EventTarget();
    window.ethereum = {
      on: (name, cb) => bus.addEventListener(name, cb),
      removeListener: (name, cb) => bus.removeEventListener(name, cb),
      async request(query) {
        const result = await window.classroomRPC(query);
        if (result?.declined)
          throw Object.assign(Error("Rejected"), { code: 4001 });
        return result;
      },
    };
    window.walletEvent = (name) => bus.dispatchEvent(new Event(name));
  });
  const event = (name) => page.evaluate((n) => window.walletEvent(n), name);
  await page.goto(lab.url);
  return {
    async connect(i = 2) {
      selected = i;
      await page.getByRole("button", { name: "Connect wallet" }).click();
      await expect(
        page.getByText("Welcome, " + lab.config.accounts[i].name),
      ).toBeVisible();
    },
    async switch(i) {
      selected = i;
      await event("accountsChanged");
    },
    async wrong(value) {
      wrong = value;
      await event("chainChanged");
    },
    disconnect: () => event("disconnect"),
    reject: () => {
      reject = true;
    },
  };
}
module.exports = { test, expect, openWallet };
