import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { parseEther } from "ethers";
import { Portfolio } from "../src/customer";
import { SessionProvider } from "../src/session";
import type { Bank, Deployment } from "../src/bank";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  getBlockNumber: vi.fn(),
  getBlock: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock("../src/bank", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/bank")>();
  return {
    ...actual,
    client: (() => ({
      provider: {
        getBlockNumber: mocks.getBlockNumber,
        getBlock: mocks.getBlock,
        destroy: mocks.destroy,
      },
      read: mocks.read,
      estimate: vi.fn(),
      submit: vi.fn(),
    })) as unknown as typeof actual.client,
  };
});

const config: Deployment = {
  chainId: 1337,
  address: "0x0000000000000000000000000000000000000001",
  block: 1,
  abi: [],
  accounts: [],
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_700_000_000_000);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it("ticks the live clock and flips deposit status to matured without a new block", async () => {
  const now = 1_700_000_000;
  const snapshot: Bank = {
    address: "0x0000000000000000000000000000000000000002",
    name: "Alice",
    owner: false,
    ownerAddress: "0x0000000000000000000000000000000000000001",
    admin: false,
    authorized: true,
    authorizedUsers: true,
    active: true,
    reserves: parseEther("50"),
    totalReserves: parseEther("50"),
    contractBalance: parseEther("56.25"),
    depositsCount: 1,
    rate: 100n,
    earlyFee: 500n,
    maxEarlyFee: 10000n,
    lock: 5n,
    balance: parseEther("5"),
    time: now,
    block: 1,
    deposits: [
      {
        id: 0,
        principal: parseEther("1"),
        opened: now - 299,
        maturity: now + 1,
        rate: 100n,
        closed: false,
        interest: 0n,
        earlyFeeBP: 500n,
        early: true,
        fee: parseEther("0.05"),
        payout: parseEther("0.95"),
      },
    ],
    events: [],
  };
  mocks.getBlockNumber.mockResolvedValue(1);
  mocks.read.mockResolvedValue(snapshot);
  mocks.getBlock.mockResolvedValue({
    number: 1,
    timestamp: now,
    transactions: [],
  });

  render(
    <MemoryRouter>
      <SessionProvider config={config} address={snapshot.address} logout={vi.fn()}>
        <Portfolio />
      </SessionProvider>
    </MemoryRouter>,
  );
  await act(async () => {});
  screen.getByText("Early · 0:01");
  expect(screen.queryByText("Matured")).toBeNull();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(1100);
  });
  screen.getByText("Matured");
  screen.getByText("next interest 1:00");
  expect(mocks.read).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/0\.05/)).toBeTruthy();
});

it("skips contract reloads for empty blocks and refreshes on transactions or time jumps", async () => {
  const now = 1_700_000_000;
  const snapshot: Bank = {
    address: "0x0000000000000000000000000000000000000002",
    name: "Alice",
    owner: false,
    ownerAddress: "0x0000000000000000000000000000000000000001",
    admin: false,
    authorized: true,
    authorizedUsers: true,
    active: true,
    reserves: parseEther("50"),
    totalReserves: parseEther("50"),
    contractBalance: parseEther("56.25"),
    depositsCount: 0,
    rate: 100n,
    earlyFee: 500n,
    maxEarlyFee: 10000n,
    lock: 5n,
    balance: parseEther("5"),
    time: now,
    block: 1,
    deposits: [],
    events: [],
  };
  mocks.getBlockNumber.mockResolvedValue(1);
  mocks.read.mockResolvedValue(snapshot);
  mocks.getBlock.mockResolvedValue({
    number: 1,
    timestamp: now,
    transactions: [],
  });

  render(
    <MemoryRouter>
      <SessionProvider config={config} address={snapshot.address} logout={vi.fn()}>
        <Portfolio />
      </SessionProvider>
    </MemoryRouter>,
  );
  await act(async () => {});
  expect(mocks.read).toHaveBeenCalledTimes(1);

  mocks.getBlockNumber.mockResolvedValue(2);
  mocks.getBlock.mockResolvedValue({
    number: 2,
    timestamp: now + 5,
    transactions: [],
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5100);
  });
  expect(mocks.read).toHaveBeenCalledTimes(1);

  mocks.getBlockNumber.mockResolvedValue(3);
  mocks.getBlock.mockResolvedValue({
    number: 3,
    timestamp: now + 10,
    transactions: ["0xactivity"],
  });
  mocks.read.mockResolvedValue({ ...snapshot, block: 3, time: now + 10 });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5100);
  });
  expect(mocks.read).toHaveBeenCalledTimes(2);

  mocks.getBlockNumber.mockResolvedValue(4);
  mocks.getBlock.mockResolvedValue({
    number: 4,
    timestamp: now + 400,
    transactions: [],
  });
  mocks.read.mockResolvedValue({ ...snapshot, block: 4, time: now + 400 });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5100);
  });
  expect(mocks.read).toHaveBeenCalledTimes(3);
});
