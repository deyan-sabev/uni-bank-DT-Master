import { useState } from "react";
import { isAddress, ZeroAddress } from "ethers";
import { Activity, AmountInput, Confirm } from "./customer";
import { eth, pct, parseAmount, type Call, type Entry } from "./bank";
import { useBank } from "./session";

function roster(events: Entry[], admins: boolean) {
  const addresses = new Set<string>();
  for (const e of [...events].reverse()) {
    if (e.type === (admins ? "AdminAdded" : "UserWhitelisted"))
      addresses.add(e.account);
    if (e.type === (admins ? "AdminRevoked" : "UserRemoved"))
      addresses.delete(e.account);
  }
  return Array.from(addresses);
}
export function Admin() {
  const { bank: b } = useBank();
  const [tab, setTab] = useState("Overview");
  const [input, edit] = useState("");
  const [remove, setRemove] = useState("");
  const admins = tab === "Add administrator";
  const isUsers = tab === "Authorize user";
  const isRosterTab = isUsers || (admins && b.owner);
  const list = roster(b.events, admins);
  const tabs = [
    "Overview",
    "Interest rate",
    "Early withdrawal fee",
    ...(b.owner ? ["Reserves"] : []),
    "Authorize user",
    ...(b.owner ? ["Add administrator"] : []),
    "Activity",
  ];
  const trimmed = input.trim();
  const exists = list.some(
    (a) => a.toLowerCase() === trimmed.toLowerCase(),
  );
  const valid = isAddress(trimmed) && trimmed !== ZeroAddress;
  const targetExists =
    !!remove && list.some((a) => a.toLowerCase() === remove.toLowerCase());
  const amount = parseAmount(trimmed);
  const rate = /^\d{1,77}$/.test(trimmed) ? BigInt(trimmed) : undefined;
  const fee = /^\d{1,77}$/.test(trimmed) ? BigInt(trimmed) : undefined;
  let call: Call | undefined,
    label = "";
  if (tab === "Overview" && b.owner) {
    call = { method: "setBankStatus", args: [!b.active] };
    label = b.active ? "Deactivate bank" : "Activate bank";
  }
  if (tab === "Interest rate" && rate !== undefined && rate !== b.rate) {
    call = { method: "setInterestRatePerMinuteBP", args: [rate] };
    label = "Set interest rate";
  }
  if (
    tab === "Early withdrawal fee" &&
    fee !== undefined &&
    fee <= b.maxEarlyFee &&
    fee !== b.earlyFee
  ) {
    call = { method: "setEarlyWithdrawalFeeBP", args: [fee] };
    label = "Set early withdrawal fee";
  }
  if (
    tab === "Reserves" &&
    b.owner &&
    amount > 0n &&
    amount < b.balance
  ) {
    call = { method: "addReserves", value: amount };
    label = "Add reserves";
  }
  if (isUsers && valid && !exists && !remove) {
    call = { method: "addAuthorizedUser", args: [trimmed] };
    label = "Authorize user";
  }
  if (isUsers && targetExists) {
    call = { method: "removeAuthorizedUser", args: [remove] };
    label = "Remove user";
  }
  if (admins && b.owner && valid && !exists && !remove) {
    call = { method: "addAdmin", args: [trimmed] };
    label = "Add administrator";
  }
  if (admins && b.owner && targetExists) {
    call = { method: "revokeAdmin", args: [remove] };
    label = "Revoke administrator";
  }
  return (
    <>
      <h1>Administration</h1>
      <section className="box">
        <div className="tabs">
          {tabs.map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                edit("");
                setRemove("");
                setTab(t);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === "Overview" && (
          <>
            <h2>Bank overview</h2>
            <dl>
              <dt>Bank status</dt>
              <dd>
                <strong>{b.active ? "Active" : "Inactive"}</strong>
              </dd>
              <dt>Interest per minute</dt>
              <dd>
                <strong>{pct(b.rate)}</strong>
              </dd>
              <dt>Early withdrawal fee</dt>
              <dd>
                <strong>{pct(b.earlyFee)}</strong>
              </dd>
              <dt>Reserves</dt>
              <dd>
                <strong>{eth(b.reserves)}</strong>
              </dd>
              <dt>Authorized users</dt>
              <dd>{roster(b.events, false).length}</dd>
              <dt>Administrators</dt>
              <dd>{roster(b.events, true).length}</dd>
            </dl>
            {b.owner && b.active && (
              <p>Deactivating the bank pauses all deposits and withdrawals.</p>
            )}
          </>
        )}
        {tab === "Interest rate" && (
          <>
            <h2>Interest rate</h2>
            <p>
              Currently <strong>{pct(b.rate)}</strong> per minute. Only new
              deposits receive the updated rate.
            </p>
            <label>
              Basis points per minute
              <input
                inputMode="numeric"
                value={input}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            <p>
              {rate === undefined
                ? "Use whole numbers. 100 basis points equals 1%."
                : "New rate · " + pct(rate) + " per minute"}
            </p>
          </>
        )}
        {tab === "Early withdrawal fee" && (
          <>
            <h2>Early withdrawal fee</h2>
            <p>
              Currently{" "}
              <strong>
                {pct(b.earlyFee)} ({b.earlyFee.toString()} BP)
              </strong>{" "}
              for new deposits. Before{" "}
              <strong>
                {String(b.lock)} minutes ({String(b.lock * 60n)} seconds)
              </strong>
              , withdrawals pay no interest and deduct this fee from the
              principal; the fee is added to bank reserves. From maturity onward
              the normal interest applies with no fee. Only new deposits receive
              an updated fee.
            </p>
            <label>
              Basis points (0–{b.maxEarlyFee.toString()})
              <input
                inputMode="numeric"
                value={input}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            {fee !== undefined && fee > b.maxEarlyFee ? (
              <p role="alert" className="warn">
                Fee must be between 0 and {b.maxEarlyFee.toString()} BP.
              </p>
            ) : (
              <p>
                {fee === undefined
                  ? "Use whole numbers. 100 basis points equals 1%; 500 BP equals 5%."
                  : fee === b.earlyFee
                    ? "This is already the current fee."
                    : `New fee · ${pct(fee)} (${fee.toString()} BP)`}
              </p>
            )}
            <p>
              A fee of {b.maxEarlyFee.toString()} BP (100%) means an early
              withdrawal returns 0 ETH and moves the whole principal to the
              reserves.
            </p>
          </>
        )}
        {tab === "Reserves" && b.owner && (
          <>
            <h2>Add reserves</h2>
            <p>
              Current reserves · <strong>{eth(b.reserves)}</strong>
            </p>
            <AmountInput value={input} setValue={edit} />
            {input && !call && (
              <p className="warn">
                Enter a positive amount below the wallet balance.
              </p>
            )}
          </>
        )}
        {isRosterTab && (
          <>
            <h2>{admins ? "Add administrator" : "Authorize user"}</h2>
            <label>
              Wallet address
              <input
                placeholder="0x…"
                value={input}
                onChange={(e) => {
                  setRemove("");
                  edit(e.target.value);
                }}
              />
            </label>
            {input &&
              !call &&
              !remove && (
                <p className="warn">
                  {exists
                    ? admins
                      ? "Already an administrator."
                      : "Already authorized."
                    : "Enter a valid nonzero address."}
                </p>
              )}
            {call && !remove && <Confirm call={call} label={label} />}
            <div className="mt-6">
              <h2>{admins ? "Revoke administrator" : "Remove user"}</h2>
              {remove ? (
                <>
                  <p className="notice">
                    {admins
                      ? "This account will lose administrator rights."
                      : "This user will be unable to deposit or withdraw until reauthorized."}{" "}
                    {remove}{" "}
                    <button className="link" onClick={() => setRemove("")}>
                      Cancel
                    </button>
                  </p>
                  {call && <Confirm call={call} label={label} />}
                </>
              ) : list.length === 0 ? (
                <p className="empty">No accounts to show.</p>
              ) : (
                list.map((a) => (
                  <div className="row roster" key={a}>
                    <span>{a}</span>
                    <button
                      className="link"
                      onClick={() => {
                        setRemove(a);
                        edit("");
                      }}
                    >
                      {admins ? "Revoke administrator" : "Remove user"}
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}
        {call && !isRosterTab && <Confirm call={call} label={label} />}
        {tab === "Activity" && <Activity list={b.events} />}
      </section>
    </>
  );
}
