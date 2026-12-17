import {
  BrowserProvider,
  Contract,
  formatEther,
  parseEther,
  type Eip1193Provider,
  type InterfaceAbi,
} from "ethers";

export interface Wallet extends Eip1193Provider {
  on(event: string, callback: () => void): void;
  removeListener(event: string, callback: () => void): void;
}
declare global {
  interface Window {
    ethereum?: Wallet;
  }
}
export type Deployment = {
  chainId: number;
  address: string;
  block: number;
  abi: InterfaceAbi;
  accounts: { name: string; address: string }[];
};
export type Deposit = {
  id: number;
  principal: bigint;
  opened: number;
  rate: bigint;
  maturity: number;
  closed: boolean;
  interest: bigint;
};
export type Entry = {
  hash: string;
  index: number;
  block: number;
  type: string;
  account: string;
  time: number;
  amount: bigint;
  interest: bigint;
  deposit?: number;
  rate?: bigint;
};
export type Call = {
  method: string;
  args?: Array<string | number | bigint | boolean>;
  value?: bigint;
};
export const short = (a: string) => a.slice(0, 6) + "…" + a.slice(-4);
export function money(value: bigint) {
  const [whole, fraction] = formatEther(value).split(".");
  return BigInt(whole).toLocaleString("en-US") + "." + fraction.padEnd(2, "0");
}
export const eth = (value: bigint) => money(value) + " ETH";
export const pct = (bp: bigint) =>
  bp / 100n + "." + (bp % 100n).toString().padStart(2, "0") + "%";
export const date = (sec: number) =>
  new Date(sec * 1000).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export const parseAmount = (s: string) =>
  /^\d{1,20}(\.\d{1,18})?$/.test(s) ? parseEther(s) : 0n;
export function explain(error: unknown): string {
  const e = error as {
    code?: string | number;
    reason?: string;
    message?: string;
    shortMessage?: string;
  };
  if (e.code === 4001 || e.code === "ACTION_REJECTED")
    return "You declined the request in your wallet.";
  if (e.code === "INSUFFICIENT_FUNDS")
    return "Insufficient funds for the amount and network fee.";
  return (
    e.reason ||
    e.shortMessage ||
    e.message ||
    "Unable to reach the bank. Check your connection."
  );
}

export function client(wallet: Wallet, config: Deployment, address: string) {
  const provider = new BrowserProvider(wallet, config.chainId, {
    cacheTimeout: -1,
    pollingInterval: 400,
  });
  const bank = new Contract(config.address, config.abi, provider);
  const entries: Entry[] = [];
  let last = config.block - 1;
  const timestamps = new Map<number, number>();
  async function history(to: number) {
    if (to < last) {
      entries.length = 0;
      timestamps.clear();
      last = config.block - 1;
    }
    if (to === last) return;
    const logs = await provider.getLogs({
      address: config.address,
      fromBlock: last + 1,
      toBlock: to,
    });
    const batch: Entry[] = [];
    for (const log of logs) {
      const event = bank.interface.parseLog(log);
      if (!event) continue;
      const a = event.args;
      if (!a.timestamp && !timestamps.has(log.blockNumber))
        timestamps.set(log.blockNumber, (await log.getBlock()).timestamp);
      batch.push({
        type: event.name,
        hash: log.transactionHash,
        index: log.index,
        block: log.blockNumber,
        time: Number(a.timestamp ?? timestamps.get(log.blockNumber)),
        account: a.account ?? a.by ?? a.from ?? "",
        deposit:
          a.depositIndex === undefined ? undefined : Number(a.depositIndex),
        amount: a.amount ?? a.principal ?? 0n,
        interest: a.interest ?? 0n,
        rate: a.newRateBP ?? a.rateBP,
      });
    }
    entries.push(...batch);
    last = to;
  }
  async function read() {
    const block = await provider.getBlock("latest");
    if (!block || block.number < config.block)
      throw Error("Bank deployment unavailable. Check your local network.");
    const opts = { blockTag: block.number };
    const [
      owner,
      admin,
      authorized,
      active,
      reserves,
      rate,
      lock,
      balance,
      count,
    ] = (await Promise.all([
      bank.owner(opts),
      bank.admins(address, opts),
      bank.authorizedUsers(address, opts),
      bank.active(opts),
      bank.totalReserves(opts),
      bank.interestRatePerMinuteBP(opts),
      bank.DEPOSIT_LOCK_MINUTES(opts),
      provider.getBalance(address, block.number),
      bank.getUserDepositsCount(address, opts),
    ])) as [
      string,
      boolean,
      boolean,
      boolean,
      bigint,
      bigint,
      bigint,
      bigint,
      bigint,
    ];
    await history(block.number);
    const deposits: Deposit[] = await Promise.all(
      Array.from({ length: Number(count) }, async (_, id) => {
        const [principal, opened, bp, minutes, closed] = await bank.getDeposit(
          address,
          id,
          opts,
        );
        const payout = closed
          ? entries.find(
              (e) =>
                e.account === address &&
                e.deposit === id &&
                e.type === "WithdrawalMade",
            )
          : undefined;
        return {
          id,
          principal,
          rate: bp,
          opened: Number(opened),
          maturity: Number(opened + minutes * 60n),
          closed,
          interest: closed
            ? (payout?.interest ?? 0n)
            : await bank.previewInterest(address, id, opts),
        };
      }),
    );
    return {
      address,
      owner: owner === address,
      admin,
      authorized,
      active,
      reserves,
      rate,
      lock,
      balance,
      time: block.timestamp,
      block: block.number,
      deposits,
      events: [...entries].reverse(),
      name:
        config.accounts.find((a) => a.address === address)?.name ??
        short(address),
    };
  }
  const request = ({ method, args = [], value = 0n }: Call) =>
    bank[method].populateTransaction(...args, { value, from: address });
  async function estimate(call: Call) {
    const tx = await request(call);
    const [gas, fee] = await Promise.all([
      provider.estimateGas(tx),
      provider.getFeeData(),
    ]);
    return gas * (fee.maxFeePerGas ?? fee.gasPrice ?? 0n);
  }
  async function submit(call: Call) {
    const signer = await provider.getSigner(address);
    return signer.sendTransaction(await request(call));
  }
  return { provider, read, estimate, submit };
}
export type Client = ReturnType<typeof client>;
export type Bank = Awaited<ReturnType<Client["read"]>>;
export function blocked(bank: Bank, deposit?: Deposit) {
  if (deposit?.closed) return "This deposit has been withdrawn.";
  if (!bank.active)
    return "The bank is inactive. Deposits and withdrawals are paused.";
  if (!bank.authorized)
    return "This wallet is not authorized for deposits or withdrawals. Contact a bank administrator.";
  if (deposit && bank.time < deposit.maturity)
    return "Withdrawal opens at maturity.";
  if (deposit && bank.reserves < deposit.interest)
    return "The bank has insufficient reserves to pay the interest. Contact the bank owner.";
  return "";
}
export function available(bank: Bank) {
  let remaining = bank.reserves,
    total = 0n;
  for (const d of bank.deposits) {
    if (!blocked(bank, d) && remaining >= d.interest) {
      total += d.principal + d.interest;
      remaining -= d.interest;
    }
  }
  return total;
}
