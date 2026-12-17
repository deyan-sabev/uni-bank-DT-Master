import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  Plus,
  ChevronRight,
  Wallet,
  Percent,
  LockKeyhole,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  Timer,
  CalendarDays,
} from "lucide-react";
import { useBank } from "./session";
import {
  money,
  eth,
  pct,
  date,
  short,
  blocked,
  available,
  explain,
  parseAmount,
  formatCountdown,
  nextInterestIn,
  type Deposit,
  type Entry,
  type Call,
  type Bank,
} from "./bank";

export function Back({
  to = "/",
  children = "Dashboard",
}: {
  to?: string;
  children?: ReactNode;
}) {
  return (
    <Link className="link back" to={to}>
      <ArrowLeft />
      {children}
    </Link>
  );
}
function Start() {
  const { bank } = useBank();
  return (
    <Link
      className="primary"
      to="/new"
      aria-disabled={!!blocked(bank)}
      onClick={(e) => {
        if (blocked(bank)) e.preventDefault();
      }}
    >
      <Plus />
      New deposit
    </Link>
  );
}
function personal(bank: Bank) {
  return bank.events.filter(
    (e) => e.account === bank.address && e.deposit !== undefined,
  );
}
function Value({
  amount,
  hidden = false,
}: {
  amount: bigint;
  hidden?: boolean;
}) {
  return (
    <>
      {hidden ? "••••" : money(amount)} <small>ETH</small>
    </>
  );
}
export function Dashboard() {
  const { bank: b } = useBank();
  const [hidden, hide] = useState(false);
  const open = b.deposits.filter((d) => !d.closed);
  const principal = open.reduce((s, d) => s + d.principal, 0n);
  const interest = open.reduce((s, d) => s + d.interest, 0n);
  return (
    <>
      <div className="title">
        <h1>Welcome, {b.name}</h1>
        <Start />
      </div>
      {blocked(b) && <p className="notice">{blocked(b)}</p>}
      <div className="columns">
        <section className="summary">
          <svg
            className="waves"
            viewBox="0 0 760 265"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {Array.from({ length: 44 }, (_, i) => (
              <path
                key={i}
                d={`M250 ${195 + i * 4} C 520 ${160 - i * 4},570 ${340 - i * 8},800 ${12 + i * 2}`}
              />
            ))}
          </svg>
          <div className="flex items-center gap-3">
            Total deposits
            <button
              aria-label={hidden ? "Show balances" : "Hide balances"}
              onClick={() => hide(!hidden)}
            >
              {hidden ? <EyeOff /> : <Eye />}
            </button>
          </div>
          <div className="total">
            <Value amount={principal} hidden={hidden} />
          </div>
          <div className="subtotals">
            <div>
              Accrued interest
              <strong>
                <Value amount={interest} hidden={hidden} />
              </strong>
            </div>
            <div>
              Available to withdraw
              <strong>
                <Value amount={available(b)} hidden={hidden} />
              </strong>
            </div>
          </div>
        </section>
        <section className="box metrics">
          <div>
            <i>
              <Wallet />
            </i>
            <div>
              Wallet balance
              <strong title={hidden ? undefined : eth(b.balance)}>
                {hidden
                  ? "••••"
                  : money(b.balance).replace(/(\.\d{4})\d+/, "$1")}{" "}
                <small>ETH</small>
              </strong>
            </div>
          </div>
          <div>
            <i>
              <Percent />
            </i>
            <div>
              Current interest rate
              <strong>
                {pct(b.rate)} <small>per minute</small>
              </strong>
            </div>
          </div>
          <div>
            <i>
              <LockKeyhole />
            </i>
            <div>
              Early withdrawal fee
              <strong>
                {pct(b.earlyFee)} <small>before {String(b.lock)} min</small>
              </strong>
            </div>
          </div>
        </section>
      </div>
      <section className="box panel">
        <div className="title">
          <h2>Active deposits</h2>
          <Link to="/deposits" className="link">
            View all <ArrowRight />
          </Link>
        </div>
        <Rows list={open.slice(-3).reverse()} hidden={hidden} />
      </section>
      <section className="box panel">
        <div className="title">
          <h2>Recent transactions</h2>
          <Link to="/history" className="link">
            View all <ArrowRight />
          </Link>
        </div>
        <Activity list={personal(b).slice(0, 4)} hidden={hidden} />
      </section>
    </>
  );
}

function Status({ d }: { d: Deposit }) {
  const { bank } = useBank();
  const left = d.maturity - bank.time;
  const next = nextInterestIn(d, bank.time);
  return (
    <span
      className={"status " + (d.closed ? "closed" : left > 0 ? "locked" : "")}
      title={
        next === undefined
          ? undefined
          : `Next interest update in ${formatCountdown(next)}`
      }
    >
      {d.closed ? (
        "Closed"
      ) : left > 0 ? (
        <>
          <LockKeyhole />
          Early · {formatCountdown(left)}
        </>
      ) : (
        <>
          <Timer />
          <span>Matured</span>
          {next !== undefined && (
            <small>next interest {formatCountdown(next)}</small>
          )}
        </>
      )}
    </span>
  );
}
function Rows({ list, hidden = false }: { list: Deposit[]; hidden?: boolean }) {
  if (!list.length) return <p className="empty">No deposits to show.</p>;
  return (
    <div>
      <div className="depositGrid labels">
        <span>Deposit</span>
        <span>Principal</span>
        <span>Rate / min</span>
        <span>Interest</span>
        <span>Status</span>
      </div>
      {list.map((d) => (
        <Link className="depositGrid row" key={d.id} to={"/deposits/" + d.id}>
          <div className="identifier">
            <i>
              <Landmark />
            </i>
            <div>
              Deposit #{d.id + 1}
              <small>
                {date(d.opened)} · fee {pct(d.earlyFeeBP)}
              </small>
            </div>
          </div>
          <div>
            <Value amount={d.principal} hidden={hidden} />
          </div>
          <div>{pct(d.rate)}</div>
          <div className="green">
            +<Value amount={d.interest} hidden={hidden} />
          </div>
          <div>
            <Status d={d} />
          </div>
          <ChevronRight />
        </Link>
      ))}
    </div>
  );
}
export function Portfolio() {
  const { bank: b } = useBank();
  const [closed, setClosed] = useState(false);
  return (
    <>
      <div className="title">
        <h1>My deposits</h1>
        <Start />
      </div>
      {blocked(b) && <p className="notice">{blocked(b)}</p>}
      <section className="box panel">
        <div className="tabs">
          {["Active", "Closed"].map((t, i) => (
            <button
              key={t}
              aria-pressed={closed === !!i}
              onClick={() => setClosed(!!i)}
            >
              {t}
            </button>
          ))}
        </div>
        <Rows list={b.deposits.filter((d) => d.closed === closed).reverse()} />
      </section>
    </>
  );
}

export function Confirm({
  call,
  disabled = false,
  label = "Confirm in MetaMask",
}: {
  call: Call;
  disabled?: boolean;
  label?: string;
}) {
  const { api, bank, send, pending } = useBank();
  const key = JSON.stringify(call, (_, v) =>
    typeof v === "bigint" ? v.toString() : v,
  );
  const [quote, setQuote] = useState<{
    key: string;
    fee?: bigint;
    error?: string;
  }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let stale = false;
    api
      .estimate(call)
      .then((fee) => {
        if (!stale) setQuote({ key, fee });
      })
      .catch((e) => {
        if (!stale) setQuote({ key, error: explain(e) });
      });
    return () => {
      stale = true;
    };
  }, [api, key, retry]);
  const current = quote?.key === key ? quote : undefined;
  const fee = current?.fee;
  const insufficient =
    fee !== undefined && fee + (call.value ?? 0n) > bank.balance;
  return (
    <>
      <dl>
        <dt>Estimated network fee</dt>
        <dd>
          {current?.error
            ? "Unavailable"
            : fee !== undefined
              ? eth(fee)
              : "Estimating…"}
        </dd>
      </dl>
      {current?.error && (
        <p role="alert" className="notice">
          {current.error}{" "}
          <button className="link" onClick={() => setRetry(retry + 1)}>
            Retry
          </button>
        </p>
      )}
      {insufficient && (
        <p className="notice">Leave enough ETH for the network fee.</p>
      )}
      <button
        className="primary"
        disabled={disabled || !!pending || fee === undefined || insufficient}
        onClick={() => send(call)}
      >
        {label}
        <ArrowRight />
      </button>
    </>
  );
}

export function Details() {
  const { id } = useParams();
  const { bank: b } = useBank();
  const d = b.deposits[Number(id)];
  const [review, setReview] = useState(false);
  if (!d)
    return (
      <>
        <Back />
        <p>Deposit not found.</p>
      </>
    );
  const reason = blocked(b, d);
  const early = !d.closed && d.early;
  const nextInterest = nextInterestIn(d, b.time);
  return (
    <div className="narrow">
      <Back to="/deposits">My deposits</Back>
      <div className="title">
        <h1>
          {review
            ? early
              ? "Review early withdrawal"
              : "Review withdrawal"
            : "Deposit #" + (d.id + 1)}
        </h1>
        <Status d={d} />
      </div>
      <section className="box">
        <p>
          {d.closed
            ? "Paid out"
            : early
              ? "Early payout (no interest)"
              : "Current value"}
        </p>
        <h2 className="amount">{eth(d.payout)}</h2>
        <dl>
          <dt>Principal</dt>
          <dd>{eth(d.principal)}</dd>
          <dt>Interest</dt>
          <dd>{eth(d.interest)}</dd>
          <dt>Rate per minute</dt>
          <dd>{pct(d.rate)}</dd>
          <dt>Early withdrawal fee</dt>
          <dd>{pct(d.earlyFeeBP)}</dd>
          {d.early && (
            <>
              <dt>{d.closed ? "Early fee charged" : "Early withdrawal fee"}</dt>
              <dd>{eth(d.fee)}</dd>
            </>
          )}
          <dt>Opened</dt>
          <dd>{date(d.opened)}</dd>
          <dt>Maturity</dt>
          <dd>{date(d.maturity)}</dd>
          {nextInterest !== undefined && (
            <>
              <dt>Next interest in</dt>
              <dd>{formatCountdown(nextInterest)}</dd>
            </>
          )}
        </dl>
        {!d.closed && (
          <>
            {reason && <p className="notice">{reason}</p>}
            {review ? (
              <>
                {early ? (
                  <p className="notice">
                    This deposit has not matured. Withdrawing now pays no
                    interest and deducts the stored early withdrawal fee (
                    {pct(d.earlyFeeBP)}). The fee is added to bank reserves. Net
                    payout: {eth(d.payout)}. The contract settles using the
                    withdrawal block timestamp.
                  </p>
                ) : (
                  <p>
                    Withdraw the full deposit to {short(b.address)}. The final
                    interest is calculated when the transaction is mined.
                  </p>
                )}
                <Confirm
                  call={{ method: "withdrawDeposit", args: [d.id] }}
                  disabled={!!reason}
                />
                <button
                  className="secondary ml-2"
                  onClick={() => setReview(false)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                {early && (
                  <p className="notice">
                    Early withdrawal: no interest; {pct(d.earlyFeeBP)} fee (
                    {eth(d.fee)}) is withheld and added to reserves.
                  </p>
                )}
                <button
                  className="primary"
                  disabled={!!reason}
                  onClick={() => setReview(true)}
                >
                  {early ? "Withdraw early" : "Withdraw"}
                </button>
              </>
            )}
          </>
        )}
      </section>
      <div className="box panel">
        <h2>Transactions</h2>
        <Activity list={personal(b).filter((e) => e.deposit === d.id)} />
      </div>
    </div>
  );
}

export function AmountInput({
  value,
  setValue,
}: {
  value: string;
  setValue: (v: string) => void;
}) {
  return (
    <label>
      Amount in ETH
      <input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
    </label>
  );
}
export function NewDeposit() {
  const { bank: b } = useBank();
  const [text, setText] = useState("");
  const [review, setReview] = useState<{ rate: bigint; earlyFee: bigint }>();
  const amount = parseAmount(text);
  const earlyFee = (amount * b.earlyFee) / 10000n;
  const maturityInterest = ((amount * b.rate) / 10000n) * b.lock;
  const invalid =
    amount <= 0n
      ? "Enter a positive amount with up to 18 decimal places."
      : amount >= b.balance
        ? "Leave enough ETH for the network fee."
        : "";
  const reviewing = review !== undefined;
  const stale =
    !!review && (review.rate !== b.rate || review.earlyFee !== b.earlyFee);
  return (
    <div className="narrow">
      <Back />
      <h1>New deposit</h1>
      <section className="box">
        <div className="steps">
          {["Amount", "Review", "Receipt"].map((s, i) => (
            <span className={+reviewing === i ? "current" : ""} key={s}>
              {i + 1} {s}
            </span>
          ))}
        </div>
        <h2>{reviewing ? "Review deposit" : "Deposit amount"}</h2>
        {reviewing ? (
          <h2 className="amount">{eth(amount)}</h2>
        ) : (
          <>
            <AmountInput value={text} setValue={setText} />
            <p>Wallet balance · {eth(b.balance)}</p>
            {text && invalid && (
              <p role="alert" className="warn">
                {invalid}
              </p>
            )}
          </>
        )}
        <dl>
          <dt>Interest per minute</dt>
          <dd>{pct(b.rate)}</dd>
          <dt>Minimum term</dt>
          <dd>{String(b.lock)} minutes</dd>
          <dt>Estimated interest at maturity</dt>
          <dd>{eth(maturityInterest)}</dd>
          <dt>Estimated total at maturity</dt>
          <dd>{eth(amount + maturityInterest)}</dd>
          <dt>Early withdrawal fee</dt>
          <dd>{pct(b.earlyFee)}</dd>
          <dt>Estimated early payout</dt>
          <dd>{eth(amount - earlyFee)}</dd>
        </dl>
        <p className="mb-5">
          Your rate and early withdrawal fee are fixed when the deposit is
          mined. Before {String(b.lock)} minutes, withdrawing pays no interest
          and deducts the stored fee from the principal. From maturity, simple
          interest accrues every full minute and no fee applies. Payout requires
          sufficient bank reserves.
        </p>
        {blocked(b) && <p className="notice">{blocked(b)}</p>}
        {reviewing ? (
          <>
            {stale && (
              <p role="alert" className="notice">
                The rate has changed or the early withdrawal fee has changed. Go
                back and review the new terms.
              </p>
            )}
            <Confirm
              call={{ method: "deposit", value: amount }}
              disabled={!!blocked(b) || !!invalid || stale}
            />
            <button
              className="secondary ml-2"
              onClick={() => setReview(undefined)}
            >
              Back
            </button>
          </>
        ) : (
          <button
            className="primary"
            onClick={() => setReview({ rate: b.rate, earlyFee: b.earlyFee })}
            disabled={!!blocked(b) || !!invalid}
          >
            Review deposit <ArrowRight />
          </button>
        )}
      </section>
    </div>
  );
}
const names: Record<string, string> = {
  DepositMade: "Deposit",
  WithdrawalMade: "Withdrawal",
  EarlyWithdrawalFeeCharged: "Early withdrawal fee",
  EarlyWithdrawalFeeChanged: "Early withdrawal fee changed",
  AdminAdded: "Administrator added",
  AdminRevoked: "Administrator revoked",
  UserWhitelisted: "Customer authorized",
  UserRemoved: "Customer removed",
  InterestRateChanged: "Interest rate changed",
  ReserveAdded: "Reserves added",
  BankActivated: "Bank activated",
  BankDeactivated: "Bank deactivated",
};
export function Activity({
  list,
  hidden = false,
}: {
  list: Entry[];
  hidden?: boolean;
}) {
  if (!list.length) return <p className="empty">No transactions to show.</p>;
  return (
    <>
      {list.map((e) => (
        <Link
          className="row activity"
          key={e.hash + e.index}
          to={"/receipt/" + e.hash}
        >
          <div className="identifier">
            <i className={e.type === "WithdrawalMade" ? "in" : ""}>
              {e.type === "WithdrawalMade" ? (
                <ArrowDownLeft />
              ) : e.deposit !== undefined &&
                e.type !== "EarlyWithdrawalFeeCharged" ? (
                <ArrowUpRight />
              ) : (
                <FileText />
              )}
            </i>
            <div>
              {names[e.type]}
              {e.deposit !== undefined ? " #" + (e.deposit + 1) : ""}
              <small>{date(e.time)}</small>
            </div>
          </div>
          <strong>
            {e.type === "WithdrawalMade" ? (
              <Value
                amount={e.payout ?? e.amount + e.interest}
                hidden={hidden}
              />
            ) : e.type === "EarlyWithdrawalFeeCharged" ? (
              <Value amount={e.fee ?? 0n} hidden={hidden} />
            ) : e.type === "EarlyWithdrawalFeeChanged" ? (
              pct(e.feeBP ?? 0n)
            ) : e.amount ? (
              <Value amount={e.amount + e.interest} hidden={hidden} />
            ) : e.rate !== undefined ? (
              pct(e.rate)
            ) : e.account ? (
              short(e.account)
            ) : (
              ""
            )}
          </strong>
          <ChevronRight />
        </Link>
      ))}
    </>
  );
}
function displayDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}
function isoDate(value: string) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!m) return "";
  const day = Number(m[1]),
    month = Number(m[2]),
    year = Number(m[3]);
  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  )
    return "";
  return `${m[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function dateBound(value: string, end = false) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!m) return undefined;
  const day = Number(m[1]),
    month = Number(m[2]),
    year = Number(m[3]);
  const d = new Date(
    year,
    month - 1,
    day,
    end ? 23 : 0,
    end ? 59 : 0,
    end ? 59 : 0,
  );
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  )
    return undefined;
  return Math.floor(d.getTime() / 1000);
}
function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const id = "history-" + label.toLowerCase();
  return (
    <div className="dateFilter">
      <label htmlFor={id}>{label}</label>
      <div className="dateField">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/yyyy"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="dateButton"
          aria-label={`Choose ${label.toLowerCase()} date`}
          onClick={() => {
            const input = picker.current as
              | (HTMLInputElement & { showPicker?: () => void })
              | null;
            if (!input) return;
            if (typeof input.showPicker === "function") input.showPicker();
            else input.click();
          }}
        >
          <CalendarDays />
        </button>
        <input
          ref={picker}
          type="date"
          className="nativeDate"
          tabIndex={-1}
          aria-hidden="true"
          value={isoDate(value)}
          onChange={(e) => {
            if (e.target.value) onChange(displayDate(e.target.value));
          }}
        />
      </div>
    </div>
  );
}
export function History() {
  const { bank } = useBank();
  const [type, setType] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const start = dateBound(from);
  const end = dateBound(to, true);
  const matches = personal(bank).filter(
    (e) =>
      (!type || e.type === type) &&
      (start === undefined || e.time >= start) &&
      (end === undefined || e.time <= end),
  );
  return (
    <>
      <h1>Transaction history</h1>
      <section className="box panel">
        <div className="filters">
          <label>
            Type
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All transactions</option>
              <option value="DepositMade">Deposits</option>
              <option value="WithdrawalMade">Withdrawals</option>
              <option value="EarlyWithdrawalFeeCharged">
                Early withdrawal fees
              </option>
            </select>
          </label>
          <DateField label="From" value={from} onChange={setFrom} />
          <DateField label="To" value={to} onChange={setTo} />
          <button
            className="link"
            onClick={() => {
              setType("");
              setFrom("");
              setTo("");
            }}
          >
            Reset
          </button>
        </div>
        <Activity list={matches} />
      </section>
    </>
  );
}
export function Receipt() {
  const { bank: b, api } = useBank();
  const { hash } = useParams();
  const [networkFee, setNetworkFee] = useState<string>();
  const [missing, setMissing] = useState(false);
  const matches = b.events.filter(
    (v) => v.hash === hash && (v.account === b.address || b.admin || b.owner),
  );
  const e =
    matches.find((v) => v.type !== "EarlyWithdrawalFeeCharged") ?? matches[0];
  const charged = matches.find((v) => v.type === "EarlyWithdrawalFeeCharged");
  const payout = e
    ? (charged?.netPayout ?? e.amount + e.interest - (charged?.fee ?? 0n))
    : 0n;
  useEffect(() => {
    setNetworkFee(undefined);
    setMissing(false);
    if (!e) {
      const timeout = window.setTimeout(() => setMissing(true), 6000);
      return () => clearTimeout(timeout);
    }
    let stale = false;
    api.provider
      .getTransactionReceipt(e.hash)
      .then((r) => {
        if (!stale) setNetworkFee(r ? eth(r.fee) : "Unavailable");
      })
      .catch(() => {
        if (!stale) setNetworkFee("Unavailable");
      });
    return () => {
      stale = true;
    };
  }, [api, e?.hash]);
  return (
    <div className="narrow">
      <Back />
      <h1>Transaction receipt</h1>
      <section className="box">
        {!e ? (
          <p>
            {missing
              ? "Transaction unavailable for this account."
              : "Looking for this transaction in your activity…"}
          </p>
        ) : (
          <>
            <div className="flex items-center gap-2 green">
              <CheckCircle2 />
              Confirmed
            </div>
            <h2 className="amount">{names[e.type]}</h2>
            <dl>
              {e.amount > 0n && (
                <>
                  <dt>Amount</dt>
                  <dd>{eth(e.amount)}</dd>
                </>
              )}
              {e.type === "WithdrawalMade" && (
                <>
                  <dt>Interest</dt>
                  <dd>{eth(e.interest)}</dd>
                  {charged ? (
                    <>
                      <dt>Early withdrawal fee ({pct(charged.feeBP ?? 0n)})</dt>
                      <dd>{eth(charged.fee ?? 0n)}</dd>
                      <dt>Net payout</dt>
                      <dd>{eth(payout)}</dd>
                    </>
                  ) : (
                    <>
                      <dt>Total payout</dt>
                      <dd>{eth(payout)}</dd>
                    </>
                  )}
                </>
              )}
              {e.type === "EarlyWithdrawalFeeCharged" && (
                <>
                  <dt>Early withdrawal fee ({pct(e.feeBP ?? 0n)})</dt>
                  <dd>{eth(e.fee ?? 0n)}</dd>
                  <dt>Net payout</dt>
                  <dd>{eth(e.netPayout ?? 0n)}</dd>
                </>
              )}
              {e.type === "EarlyWithdrawalFeeChanged" && (
                <>
                  <dt>Previous fee</dt>
                  <dd>{pct(e.previousFeeBP ?? 0n)}</dd>
                  <dt>New fee</dt>
                  <dd>{pct(e.feeBP ?? 0n)}</dd>
                </>
              )}
              {e.type === "InterestRateChanged" &&
                e.previousRate !== undefined && (
                  <>
                    <dt>Previous rate per minute</dt>
                    <dd>{pct(e.previousRate)}</dd>
                  </>
                )}
              {e.rate !== undefined && (
                <>
                  <dt>Rate per minute</dt>
                  <dd>{pct(e.rate)}</dd>
                </>
              )}
              {e.account && (
                <>
                  <dt>Account</dt>
                  <dd>{e.account}</dd>
                </>
              )}
              <dt>Time</dt>
              <dd>{date(e.time)}</dd>
              <dt>Network fee</dt>
              <dd>{networkFee ?? "Loading…"}</dd>
              <dt>Block</dt>
              <dd>{e.block}</dd>
              <dt>Transaction hash</dt>
              <dd>{e.hash}</dd>
            </dl>
            {e.deposit !== undefined && e.account === b.address ? (
              <Link className="primary" to={"/deposits/" + e.deposit}>
                View deposit <ArrowRight />
              </Link>
            ) : b.admin || b.owner ? (
              <Link className="primary" to="/admin">
                Administration
              </Link>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
