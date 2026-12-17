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
  earlyFeeBP: bigint;
  early: boolean;
  fee: bigint;
  payout: bigint;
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
  previousRate?: bigint;
  feeBP?: bigint;
  previousFeeBP?: bigint;
  fee?: bigint;
  netPayout?: bigint;
  payout?: bigint;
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

/**
 * Project an open deposit's preview to a live clock value. The contract uses
 * block.timestamp, so elapsed whole minutes, maturity and payouts follow the
 * same integer math here while the UI ticks between mined blocks.
 */
export function previewDepositAt(d: Deposit, now: number): Deposit {
  if (d.closed) return d;
  if (now < d.maturity) {
    const fee = (d.principal * d.earlyFeeBP) / 10000n;
    return {
      ...d,
      early: true,
      interest: 0n,
      fee,
      payout: d.principal - fee,
    };
  }
  const minutes = BigInt(Math.max(0, Math.floor((now - d.opened) / 60)));
  const interest = ((d.principal * d.rate) / 10000n) * minutes;
  return {
    ...d,
    early: false,
    interest,
    fee: 0n,
    payout: d.principal + interest,
  };
}

export function projectBank(bank: Bank, now: number): Bank {
  return {
    ...bank,
    time: now,
    deposits: bank.deposits.map((d) => previewDepositAt(d, now)),
  };
}

export function formatCountdown(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

/** Seconds until interest grows for a mature, open deposit. */
export function nextInterestIn(d: Deposit, now: number) {
  if (d.closed || now < d.maturity) return undefined;
  const elapsedMinutes = Math.max(0, Math.floor((now - d.opened) / 60));
  return d.opened + (elapsedMinutes + 1) * 60 - now;
}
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
        previousRate: a.oldRateBP,
        feeBP: a.feeBP ?? a.newFeeBP,
        previousFeeBP: a.oldFeeBP,
        fee: a.fee,
        netPayout: a.netPayout,
      });
    }
    // An early withdrawal emits WithdrawalMade followed by
    // EarlyWithdrawalFeeCharged. Attach the net payout to the withdrawal so the
    // activity list shows what the user actually received.
    for (const charged of batch) {
      if (charged.type !== "EarlyWithdrawalFeeCharged") continue;
      const withdrawal = batch.find(
        (e) =>
          e.type === "WithdrawalMade" &&
          e.hash === charged.hash &&
          e.deposit === charged.deposit,
      );
      if (withdrawal && charged.netPayout !== undefined)
        withdrawal.payout = charged.netPayout;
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
      authorizedUsers,
      active,
      totalReserves,
      reserves,
      contractBalance,
      rate,
      earlyFee,
      maxEarlyFee,
      lock,
      balance,
      count,
    ] = (await Promise.all([
      bank.owner(opts),
      bank.admins(address, opts),
      bank.authorizedUsers(address, opts),
      bank.active(opts),
      bank.totalReserves(opts),
      bank.getReserves(opts),
      bank.getEthBalance(opts),
      bank.interestRatePerMinuteBP(opts),
      bank.earlyWithdrawalFeeBP(opts),
      bank.MAX_EARLY_WITHDRAWAL_FEE_BP(opts),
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
      bigint,
      bigint,
      bigint,
      bigint,
    ];
    const isOwner = owner.toLowerCase() === address.toLowerCase();
    await history(block.number);
    const deposits: Deposit[] = await Promise.all(
      Array.from({ length: Number(count) }, async (_, id) => {
        const [principal, opened, bp, minutes, closed, earlyFeeBP] =
          (await bank.getDeposit(address, id, opts)) as [
            bigint,
            bigint,
            bigint,
            bigint,
            boolean,
            bigint,
          ];
        const withdrawal = closed
          ? entries.find(
              (e) =>
                e.account === address &&
                e.deposit === id &&
                e.type === "WithdrawalMade",
            )
          : undefined;
        const charged = closed
          ? entries.find(
              (e) =>
                e.account === address &&
                e.deposit === id &&
                e.type === "EarlyWithdrawalFeeCharged",
            )
          : undefined;
        let early = false;
        let interest = 0n;
        let fee = 0n;
        let payout = principal;
        if (closed) {
          interest = withdrawal?.interest ?? 0n;
          fee = charged?.fee ?? 0n;
          early = !!charged;
          payout =
            charged?.netPayout ??
            withdrawal?.payout ??
            principal + interest - fee;
        } else {
          const [previewEarly, previewInterest, previewFee, previewPayout] =
            (await bank.previewWithdrawal(address, id, opts)) as [
              boolean,
              bigint,
              bigint,
              bigint,
            ];
          early = previewEarly;
          interest = previewInterest;
          fee = previewFee;
          payout = previewPayout;
        }
        return {
          id,
          principal,
          rate: bp,
          opened: Number(opened),
          maturity: Number(opened + minutes * 60n),
          closed,
          interest,
          earlyFeeBP,
          early,
          fee,
          payout,
        };
      }),
    );
    return {
      address,
      owner: isOwner,
      ownerAddress: owner,
      admin,
      authorizedUsers,
      authorized: authorizedUsers,
      active,
      reserves,
      totalReserves,
      contractBalance,
      depositsCount: Number(count),
      rate,
      earlyFee,
      maxEarlyFee,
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
  // Early withdrawals earn no interest and are never limited by reserves.
  // Only matured withdrawals need the reserves to cover the interest.
  if (deposit && !deposit.early && bank.reserves < deposit.interest)
    return "The bank has insufficient reserves to pay the interest. Contact the bank owner.";
  return "";
}
export function available(bank: Bank) {
  let remaining = bank.reserves,
    total = 0n;
  for (const d of bank.deposits) {
    if (blocked(bank, d)) continue;
    if (d.early) {
      total += d.payout;
    } else if (remaining >= d.interest) {
      total += d.payout;
      remaining -= d.interest;
    }
  }
  return total;
}
