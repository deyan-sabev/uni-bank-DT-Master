import { it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router";
import { parseEther } from "ethers";
import {
  Dashboard,
  NewDeposit,
  Portfolio,
  Details,
  Confirm,
} from "../src/customer";
import { Admin } from "../src/admin";
import { useBank } from "../src/session";
import {
  available,
  blocked,
  eth,
  parseAmount,
  pct,
  explain,
  formatCountdown,
  nextInterestIn,
  previewDepositAt,
  projectBank,
  type Bank,
  type Deposit,
} from "../src/bank";

vi.mock("../src/session", () => ({ useBank: vi.fn() }));
const d: Deposit = {
  id: 0,
  opened: 100,
  principal: parseEther("1"),
  interest: 10n,
  rate: 100n,
  closed: false,
  maturity: 220,
  earlyFeeBP: 500n,
  early: true,
  fee: 50n,
  payout: parseEther("1") - 50n,
};
let bank: Bank;
const send = vi.fn(),
  estimate = vi.fn();
beforeEach(() => {
  bank = {
    address: "0x123",
    balance: parseEther("5"),
    name: "Alice",
    lock: 5n,
    reserves: 15n,
    totalReserves: 15n,
    contractBalance: parseEther("51.5"),
    depositsCount: 1,
    time: 219,
    rate: 100n,
    earlyFee: 500n,
    maxEarlyFee: 10000n,
    block: 3,
    active: true,
    authorized: true,
    authorizedUsers: true,
    admin: false,
    owner: false,
    ownerAddress: "0x0000000000000000000000000000000000000001",
    deposits: [d],
    events: [],
  };
  estimate.mockResolvedValue(1000n);
  vi.mocked(useBank).mockReturnValue({
    bank,
    send,
    api: { estimate },
    pending: "",
  } as unknown as ReturnType<typeof useBank>);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("preserves wei when converting large numbers and rates", () => {
  expect(eth(parseAmount("12345.000000000000000001"))).toBe(
    "12,345.000000000000000001 ETH",
  );
  expect(pct(125n)).toBe("1.25%");
});
it("rejects exponent, negative and sub-wei inputs", () => {
  for (const bad of ["1e4", "-1", "1.0000000000000000001", "NaN", ""])
    expect(parseAmount(bad)).toBe(0n);
});
it("renders early status from block time up to exact maturity", () => {
  const view = render(
    <MemoryRouter>
      <Portfolio />
    </MemoryRouter>,
  );
  screen.getByText("Early · 0:01");
  bank.time = 220;
  view.rerender(
    <MemoryRouter>
      <Portfolio />
    </MemoryRouter>,
  );
  screen.getByText("Matured");
  screen.getByText("next interest 1:00");
  fireEvent.click(screen.getByText("Closed"));
  screen.getByText("No deposits to show.");
});
it("projects live maturity status, fee and interest at whole-minute boundaries", () => {
  const early: Deposit = {
    ...d,
    interest: 0n,
    fee: parseEther("0.05"),
    payout: parseEther("0.95"),
  };
  expect(previewDepositAt(early, 219)).toMatchObject({
    early: true,
    interest: 0n,
    fee: parseEther("0.05"),
    payout: parseEther("0.95"),
  });
  const mature = previewDepositAt(early, 220);
  expect(mature).toMatchObject({
    early: false,
    interest: parseEther("0.02"),
    fee: 0n,
    payout: parseEther("1.02"),
  });
  expect(previewDepositAt(early, 279).interest).toBe(parseEther("0.02"));
  expect(previewDepositAt(early, 280).interest).toBe(parseEther("0.03"));
  const live = projectBank(bank, 220);
  expect(live.time).toBe(220);
  expect(live.deposits[0].early).toBe(false);
  const closed = { ...early, closed: true };
  expect(previewDepositAt(closed, 500)).toBe(closed);
});
it("counts down to the next whole-minute interest update after maturity", () => {
  expect(nextInterestIn(d, 219)).toBeUndefined();
  expect(nextInterestIn(d, 220)).toBe(60);
  expect(nextInterestIn(d, 279)).toBe(1);
  expect(nextInterestIn(d, 280)).toBe(60);
  expect(nextInterestIn({ ...d, closed: true }, 280)).toBeUndefined();
  expect(formatCountdown(60)).toBe("1:00");
  expect(formatCountdown(9)).toBe("0:09");
});
it("does not count the same reserve twice or offer frozen deposits", () => {
  bank.time = 220;
  const matured: Deposit = {
    ...d,
    early: false,
    fee: 0n,
    interest: 10n,
    payout: d.principal + 10n,
  };
  bank.deposits = [matured, { ...matured, id: 1 }];
  expect(available(bank)).toBe(matured.principal + matured.interest);
  bank.authorized = false;
  expect(available(bank)).toBe(0n);
  bank.active = false;
  expect(blocked(bank, matured)).toContain("inactive");
});
it("offers early withdrawals without a reserve requirement and uses the net payout", () => {
  bank.reserves = 0n;
  const early: Deposit = {
    ...d,
    interest: 0n,
    early: true,
    fee: parseEther("0.05"),
    payout: parseEther("0.95"),
  };
  bank.deposits = [early];
  expect(blocked(bank, early)).toBe("");
  expect(available(bank)).toBe(parseEther("0.95"));
});
it("displays the empty dashboard without exposing customer actions to a non-whitelisted owner", () => {
  bank.owner = true;
  bank.authorized = false;
  bank.authorizedUsers = false;
  bank.deposits = [];
  expect(blocked(bank)).toContain("not authorized");
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>,
  );
  expect(screen.getByText("New deposit").getAttribute("aria-disabled")).toBe(
    "true",
  );
  screen.getByText("No transactions to show.");
  screen.getByText("5.00%");
});
it("restricts reserve and admin controls to the owner and exposes fee controls to staff", () => {
  bank.admin = true;
  const view = render(<Admin />);
  expect(screen.queryByText(/Deactivate bank/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Reserves" })).toBeNull();
  screen.getByRole("button", { name: "Early withdrawal fee" });
  screen.getByRole("button", { name: "Authorize user" });
  expect(
    screen.queryByRole("button", { name: "Add administrator" }),
  ).toBeNull();
  screen.getByText("Bank overview");
  bank.owner = true;
  view.rerender(<Admin />);
  screen.getByText(/Deactivate bank/);
  screen.getByRole("button", { name: "Reserves" });
  screen.getByRole("button", { name: "Add administrator" });
});
it("shows terms, requires review and blocks stale rates before submission", async () => {
  const view = render(
    <MemoryRouter>
      <NewDeposit />
    </MemoryRouter>,
  );
  const input = screen.getByLabelText("Amount in ETH");
  fireEvent.change(input, { target: { value: "5" } });
  expect(screen.getByText("Review deposit").hasAttribute("disabled")).toBe(
    true,
  );
  fireEvent.change(input, { target: { value: "2" } });
  screen.getByText("2.10 ETH");
  screen.getByText("1.90 ETH");
  fireEvent.click(screen.getByText("Review deposit"));
  await waitFor(() =>
    expect(
      screen.getByText("Confirm in MetaMask").hasAttribute("disabled"),
    ).toBe(false),
  );
  bank.rate = 200n;
  view.rerender(
    <MemoryRouter>
      <NewDeposit />
    </MemoryRouter>,
  );
  expect(
    screen.getByText("Confirm in MetaMask").hasAttribute("disabled"),
  ).toBe(true);
  expect(send).not.toHaveBeenCalled();
});
it("blocks stale early withdrawal fee terms before submission", async () => {
  const view = render(
    <MemoryRouter>
      <NewDeposit />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText("Amount in ETH"), {
    target: { value: "2" },
  });
  fireEvent.click(screen.getByText("Review deposit"));
  await waitFor(() =>
    expect(
      screen.getByText("Confirm in MetaMask").hasAttribute("disabled"),
    ).toBe(false),
  );
  bank.earlyFee = 1000n;
  view.rerender(
    <MemoryRouter>
      <NewDeposit />
    </MemoryRouter>,
  );
  screen.getByText(/rate has changed or the early withdrawal fee has changed/);
  expect(
    screen.getByText("Confirm in MetaMask").hasAttribute("disabled"),
  ).toBe(true);
});
it("lets administrators set the early withdrawal fee within the contract cap", async () => {
  bank.admin = true;
  render(<Admin />);
  fireEvent.click(
    screen.getByRole("button", { name: "Early withdrawal fee" }),
  );
  const input = screen.getByLabelText(/Basis points/);
  fireEvent.change(input, { target: { value: "10001" } });
  screen.getByText("Fee must be between 0 and 10000 BP.");
  expect(screen.queryByText(/Set early withdrawal fee/)).toBeNull();
  fireEvent.change(input, { target: { value: "750" } });
  screen.getByText("New fee · 7.50% (750 BP)");
  await waitFor(() =>
    expect(
      screen.getByText("Set early withdrawal fee").hasAttribute("disabled"),
    ).toBe(false),
  );
  fireEvent.click(screen.getByText("Set early withdrawal fee"));
  expect(send).toHaveBeenCalledWith({
    method: "setEarlyWithdrawalFeeBP",
    args: [750n],
  });
});
it("shows the early payout and enables early withdrawal from deposit details", () => {
  const early: Deposit = {
    ...d,
    interest: 0n,
    early: true,
    fee: parseEther("0.05"),
    payout: parseEther("0.95"),
  };
  bank.deposits = [early];
  render(
    <MemoryRouter initialEntries={["/deposits/0"]}>
      <Routes>
        <Route path="/deposits/:id" element={<Details />} />
      </Routes>
    </MemoryRouter>,
  );
  screen.getByText("Early payout (no interest)");
  screen.getAllByText("0.95 ETH");
  screen.getByText("5.00%");
  expect(
    screen.getByText("Withdraw early").hasAttribute("disabled"),
  ).toBe(false);
});
it("prevents signing until a fee is available and displays estimation errors", async () => {
  estimate.mockRejectedValueOnce(Error("Bank is not active."));
  render(<Confirm call={{ method: "deposit", value: 1n }} />);
  screen.getByText("Estimating…");
  await screen.findByText("Bank is not active.");
  expect(screen.getByText("Confirm in MetaMask").hasAttribute("disabled")).toBe(
    true,
  );
  expect(explain({ code: 4001 })).toContain("declined");
});
