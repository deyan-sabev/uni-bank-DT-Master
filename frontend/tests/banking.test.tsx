import { it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { parseEther } from "ethers";
import { Dashboard, NewDeposit, Portfolio, Confirm } from "../src/customer";
import { Admin } from "../src/admin";
import { useBank } from "../src/session";
import {
  available,
  blocked,
  eth,
  parseAmount,
  pct,
  explain,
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
};
let bank: Bank;
const send = vi.fn(),
  estimate = vi.fn();
beforeEach(() => {
  bank = {
    address: "0x123",
    balance: parseEther("5"),
    name: "Alice",
    lock: 2n,
    reserves: 15n,
    time: 219,
    rate: 100n,
    block: 3,
    active: true,
    authorized: true,
    admin: false,
    owner: false,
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
it("renders lock status from block time up to exact maturity", () => {
  const view = render(
    <MemoryRouter>
      <Portfolio />
    </MemoryRouter>,
  );
  screen.getByText("Locked · 0:01");
  bank.time = 220;
  view.rerender(
    <MemoryRouter>
      <Portfolio />
    </MemoryRouter>,
  );
  screen.getByText("Matured");
  fireEvent.click(screen.getByText("Closed"));
  screen.getByText("No deposits to show.");
});
it("does not count the same reserve twice or offer frozen deposits", () => {
  bank.time = 220;
  bank.deposits.push({ ...d, id: 1 });
  expect(available(bank)).toBe(d.principal + d.interest);
  bank.authorized = false;
  expect(available(bank)).toBe(0n);
  bank.active = false;
  expect(blocked(bank, d)).toContain("inactive");
});
it("displays the empty dashboard without exposing customer actions to a non-whitelisted owner", () => {
  bank.owner = true;
  bank.authorized = false;
  bank.deposits = [];
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>,
  );
  expect(screen.getByText("New deposit").getAttribute("aria-disabled")).toBe(
    "true",
  );
  screen.getByText("No transactions to show.");
});
it("restricts reserve and status controls to the owner", () => {
  bank.admin = true;
  const view = render(<Admin />);
  expect(screen.queryByText("Deactivate bank")).toBeNull();
  expect(screen.queryByRole("button", { name: "Reserves" })).toBeNull();
  bank.owner = true;
  view.rerender(<Admin />);
  screen.getByText("Deactivate bank");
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
  screen.getByText("2.04 ETH");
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
  expect(screen.getByText("Confirm in MetaMask").hasAttribute("disabled")).toBe(
    true,
  );
  expect(send).not.toHaveBeenCalled();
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
