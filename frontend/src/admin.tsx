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
  const admins = tab === "Administrators";
  const list = roster(b.events, admins);
  const tabs = [
    "Overview",
    "Interest rate",
    ...(b.owner ? ["Reserves"] : []),
    "Customers",
    ...(b.owner ? ["Administrators"] : []),
    "Activity",
  ];
  const user = remove || input.trim();
  const exists = list.some((a) => a.toLowerCase() === user.toLowerCase());
  const valid = isAddress(user) && user !== ZeroAddress;
  const amount = parseAmount(input);
  const rate = /^\d{1,77}$/.test(input) ? BigInt(input) : undefined;
  let call: Call | undefined,
    label = "";
  if (tab === "Overview" && b.owner) {
    call = { method: "setBankStatus", args: [!b.active] };
    label = b.active ? "Deactivate bank" : "Activate bank";
  }
  if (tab === "Reserves" && b.owner && amount > 0n && amount < b.balance) {
    call = { method: "addReserves", value: amount };
    label = "Add reserves";
  }
  if (tab === "Interest rate" && rate !== undefined && rate !== b.rate) {
    call = { method: "setInterestRatePerMinuteBP", args: [rate] };
    label = "Set interest rate";
  }
  if (
    (tab === "Customers" || (admins && b.owner)) &&
    valid &&
    exists === !!remove
  ) {
    call = {
      method: admins
        ? remove
          ? "revokeAdmin"
          : "addAdmin"
        : remove
          ? "removeAuthorizedUser"
          : "addAuthorizedUser",
      args: [user],
    };
    label = admins
      ? remove
        ? "Revoke administrator"
        : "Add administrator"
      : remove
        ? "Remove customer"
        : "Authorize customer";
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
              <dd>{b.active ? "Active" : "Inactive"}</dd>
              <dt>Interest per minute</dt>
              <dd>{pct(b.rate)}</dd>
              <dt>Reserves</dt>
              <dd>{eth(b.reserves)}</dd>
              <dt>Customers</dt>
              <dd>{list.length}</dd>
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
              Currently {pct(b.rate)} per minute. Only new deposits receive the
              updated rate.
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
        {tab === "Reserves" && b.owner && (
          <>
            <h2>Add reserves</h2>
            <p>Current reserves · {eth(b.reserves)}</p>
            <AmountInput value={input} setValue={edit} />
            {input && !call && (
              <p className="warn">
                Enter a positive amount below the wallet balance.
              </p>
            )}
          </>
        )}
        {(tab === "Customers" || (admins && b.owner)) && (
          <>
            <h2>{tab}</h2>
            <label>
              Wallet address
              <input
                placeholder="0x…"
                value={user}
                onChange={(e) => {
                  setRemove("");
                  edit(e.target.value);
                }}
              />
            </label>
            {remove ? (
              <p className="notice">
                {admins
                  ? "This account will lose administrator rights."
                  : "This customer will be unable to deposit or withdraw until reauthorized."}{" "}
                <button className="link" onClick={() => setRemove("")}>
                  Cancel
                </button>
              </p>
            ) : (
              input &&
              !call && (
                <p className="warn">
                  {exists
                    ? "Already listed."
                    : "Enter a valid nonzero address."}
                </p>
              )
            )}
          </>
        )}
        {call && <Confirm call={call} label={label} />}
        {(tab === "Customers" || (admins && b.owner)) && (
          <div className="mt-6">
            {list.map((a) => (
              <div className="row roster" key={a}>
                <span>{a}</span>
                <button
                  className="link"
                  onClick={() => {
                    setRemove(a);
                    edit("");
                  }}
                >
                  {admins ? "Revoke" : "Remove"}
                </button>
              </div>
            ))}
          </div>
        )}
        {tab === "Activity" && <Activity list={b.events} />}
      </section>
    </>
  );
}
