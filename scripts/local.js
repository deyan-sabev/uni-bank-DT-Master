const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { setTimeout: delay } = require("node:timers/promises");
const { ethers } = require("ethers");

const host = "127.0.0.1";
const cli = require.resolve("hardhat/internal/cli/cli");
const folder = (port) => path.resolve(".local", String(port), "public");
const file = (port) => path.join(folder(port), "unibank.json");
const rpc = (port) => "http://" + host + ":" + port;
function free(port = 0) {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject).listen(port, host, () => {
      const actual = s.address().port;
      s.close(() => resolve(actual));
    });
  });
}

async function startNode(port, demo, showAccounts = false) {
  await free(port);
  const child = spawn(
    process.execPath,
    [cli, "node", "--hostname", host, "--port", String(port)],
    {
      stdio: ["ignore", showAccounts ? "inherit" : "ignore", "inherit"],
      env: { ...process.env, UNIBANK_DEMO: demo ? "1" : "" },
    },
  );
  const stop = () => {
    if (child.exitCode === null && !child.killed) child.kill("SIGTERM");
  };
  process.once("exit", stop);
  try {
    for (let i = 0; i < 120 && child.exitCode === null; i++) {
      await delay(100);
      try {
        const res = await fetch(rpc(port), {
          method: "POST",
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "eth_chainId",
            params: [],
          }),
        });
        if ((await res.json()).result === "0x539") return { child, stop };
      } catch {
        /* Wait for the child to listen. */
      }
    }
    throw Error("Hardhat startup failed");
  } catch (e) {
    stop();
    throw e;
  }
}

async function setup(port, action) {
  const provider = new ethers.JsonRpcProvider(rpc(port), undefined, {
    cacheTimeout: -1,
    batchMaxCount: 1,
  });
  try {
    const { chainId, instanceId } = await provider.send("hardhat_metadata", []);
    if (chainId !== 1337 || !instanceId)
      throw Error("Expected local Hardhat chain 1337");
    let config = fs.existsSync(file(port))
      ? JSON.parse(fs.readFileSync(file(port), "utf8"))
      : null;
    if (config?.instanceId !== instanceId) config = null;
    if (action === "reuse") {
      if (!config?.seeded || (await provider.getCode(config.address)) === "0x")
        throw Error(
          "Port 8545 is occupied. No changes made. Stop the other node or run deploy and seed explicitly on your classroom node.",
        );
      return config;
    }
    const signers = await provider.listAccounts();
    const [owner, admin, alice, bob] = signers;
    if (!config) {
      if (action === "seed") throw Error("Deploy first with npm run deploy");
      const {
        abi,
        bytecode,
      } = require("../artifacts/contracts/UniBank.sol/UniBank.json");
      const contract = await new ethers.ContractFactory(
        abi,
        bytecode,
        owner,
      ).deploy();
      const receipt = await contract.deploymentTransaction().wait();
      config = {
        chainId,
        instanceId,
        abi,
        address: await contract.getAddress(),
        block: receipt.blockNumber,
        accounts: signers
          .slice(0, 5)
          .map((s, i) => ({
            name: ["Owner", "Administrator", "Alice", "Bob", "Guest"][i],
            address: s.address,
          })),
      };
      fs.mkdirSync(folder(port), { recursive: true });
      fs.writeFileSync(file(port), JSON.stringify(config));
    }
    if (action !== "deploy" && !config.seeded) {
      const bank = new ethers.Contract(config.address, config.abi, owner);
      const send = async (tx) => (await tx).wait();
      if (!(await bank.active())) await send(bank.setBankStatus(true));
      if ((await bank.interestRatePerMinuteBP()) === 0n)
        await send(bank.setInterestRatePerMinuteBP(100));
      if ((await bank.earlyWithdrawalFeeBP()) === 0n)
        await send(bank.setEarlyWithdrawalFeeBP(500));
      if ((await bank.totalReserves()) === 0n)
        await send(bank.addReserves({ value: ethers.parseEther("50") }));
      if (!(await bank.admins(admin.address)))
        await send(bank.addAdmin(admin.address));
      for (const [customer, amounts] of [
        [alice, ["1.5", "0.75"]],
        [bob, ["2"]],
      ]) {
        if (!(await bank.authorizedUsers(customer.address)))
          await send(bank.addAuthorizedUser(customer.address));
        const count = Number(await bank.getUserDepositsCount(customer.address));
        for (const amount of amounts.slice(count))
          await send(
            bank
              .connect(customer)
              .deposit({ value: ethers.parseEther(amount) }),
          );
      }
      config.seeded = true;
      fs.writeFileSync(file(port), JSON.stringify(config));
    }
    return config;
  } finally {
    provider.destroy();
  }
}

async function startStack({ test = false } = {}) {
  const port = test ? await free() : 8545;
  let node, server;
  try {
    try {
      node = await startNode(port, !test, !test);
    } catch (e) {
      if (test || e.code !== "EADDRINUSE") throw e;
    }
    const config = await setup(port, node ? "dev" : "reuse");
    const { createServer } = await import("vite");
    server = await createServer({
      configFile: path.resolve("frontend/vite.config.mts"),
      publicDir: folder(port),
      server: {
        host,
        port: test ? await free() : 5173,
        strictPort: true,
        open: false,
        hmr: !test,
      },
    });
    await server.listen();
    const close = async () => {
      node?.stop();
      await server.close();
      if (test)
        fs.rmSync(path.dirname(folder(port)), { recursive: true, force: true });
    };
    return {
      config,
      rpc: rpc(port),
      url: server.resolvedUrls.local[0],
      close,
      node,
    };
  } catch (e) {
    node?.stop();
    await server?.close();
    throw e;
  }
}
module.exports = { startStack };
async function main(action) {
  if (action !== "seed")
    execFileSync(process.execPath, [cli, "compile"], { stdio: "inherit" });
  if (action === "node") {
    await startNode(8545, true, true);
    console.log("Hardhat listening at " + rpc(8545));
    return;
  }
  if (action === "dev") {
    const stack = await startStack();
    console.log("UniBank", stack.url, stack.config.address);
    console.table(stack.config.accounts);
    const stop = async () => {
      await stack.close();
      process.exit();
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    return;
  }
  const config = await setup(8545, action);
  console.log("UniBank", config.address, "seeded", Boolean(config.seeded));
}
if (require.main === module)
  main(process.argv[2]).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
