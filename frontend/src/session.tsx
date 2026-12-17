import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { getAddress } from "ethers";
import { useNavigate } from "react-router";
import {
  client,
  explain,
  projectBank,
  type Deployment,
  type Client,
  type Bank,
  type Call,
} from "./bank";

export function useWallet() {
  const [account, setAccount] = useState("");
  const [issue, setIssue] = useState("");
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [generation, setGeneration] = useState(0);
  const version = useRef(0);
  const navigate = useNavigate();
  const nav = useRef(navigate);
  nav.current = navigate;
  const connect = useCallback(async (prompt = false) => {
    const w = window.ethereum;
    const current = ++version.current;
    setIssue("");
    setWrong(false);
    if (!w) {
      if (prompt) setIssue("Install MetaMask in this browser to connect.");
      return;
    }
    if (!prompt && sessionStorage.getItem("signedOut")) return;
    setBusy(true);
    try {
      const accounts = (await w.request({
        method: prompt ? "eth_requestAccounts" : "eth_accounts",
      })) as string[];
      const chain = await w.request({ method: "eth_chainId" });
      if (current !== version.current) return;
      if (Number(chain) !== 1337 && accounts.length) {
        setWrong(true);
        setAccount("");
        return;
      }
      if (prompt) sessionStorage.removeItem("signedOut");
      setAccount(accounts[0] ? getAddress(accounts[0]) : "");
    } catch (e) {
      if (version.current === current) {
        setAccount("");
        setIssue(explain(e));
      }
    } finally {
      if (version.current === current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    const w = window.ethereum;
    function changed() {
      nav.current("/", { replace: true });
      setAccount("");
      setGeneration((g) => g + 1);
      void connect();
    }
    function lost() {
      ++version.current;
      setBusy(false);
      setAccount("");
      setIssue("Wallet disconnected. Reconnect to continue.");
    }
    w?.on("chainChanged", changed);
    w?.on("accountsChanged", changed);
    w?.on("disconnect", lost);
    void connect();
    return () => {
      ++version.current;
      w?.removeListener("chainChanged", changed);
      w?.removeListener("accountsChanged", changed);
      w?.removeListener("disconnect", lost);
    };
  }, [connect]);
  return {
    account,
    issue,
    wrong,
    busy,
    generation,
    connect: () => {
      sessionStorage.removeItem("signedOut");
      void connect(true);
    },
    logout() {
      sessionStorage.setItem("signedOut", "1");
      ++version.current;
      setAccount("");
      navigate("/", { replace: true });
    },
  };
}

type Session = {
  bank: Bank;
  api: Client;
  send: (c: Call) => Promise<void>;
  pending: string;
  config: Deployment;
  logout: () => void;
};
const Context = createContext<Session | null>(null);
export const useBank = () => useContext(Context)!;

// Empty Hardhat interval blocks should not trigger a full contract reload.
// A transaction or a large timestamp jump still updates the snapshot promptly,
// while the local clock handles second-by-second countdowns and whole-minute
// interest changes without RPC calls.
const SYNC_INTERVAL_MS = 5000;
const MAX_CLOCK_DRIFT_SECONDS = 5;
export function SessionProvider({
  config,
  address,
  logout,
  children,
}: {
  config: Deployment;
  address: string;
  logout: () => void;
  children: ReactNode;
}) {
  const [api] = useState(() => client(window.ethereum!, config, address));
  const [bank, setBank] = useState<Bank>();
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [error, setError] = useState("");
  const [txError, setTxError] = useState("");
  const [pending, setPending] = useState("");
  const submitting = useRef(false);
  const alive = useRef(true);
  const navigate = useNavigate();
  const force = useRef(true);
  const clock = useRef({ time: 0, wall: 0, synced: false });
  const kick = useRef<() => void>(() => {});
  useEffect(() => {
    let timer: number;
    let last = -1;
    let running = false;
    let queued = false;
    let stopped = false;
    alive.current = true;

    async function sync() {
      try {
        const height = await api.provider.getBlockNumber();
        let changed = force.current || last < 0 || height < last;
        if (!changed && height > last) {
          const blocks = await Promise.all(
            Array.from({ length: height - last }, (_, i) =>
              api.provider.getBlock(last + 1 + i),
            ),
          );
          const latest = blocks[blocks.length - 1];
          const projected = clock.current.synced
            ? clock.current.time +
              Math.floor(
                Math.max(0, Date.now() - clock.current.wall) / 1000,
              )
            : undefined;
          const jumped =
            !!latest &&
            projected !== undefined &&
            Math.abs(latest.timestamp - projected) > MAX_CLOCK_DRIFT_SECONDS;
          changed =
            jumped ||
            blocks.some((block) => !block || block.transactions.length > 0);
          if (!changed) last = height;
        }
        if (changed) {
          force.current = false;
          const snapshot = await api.read();
          if (!alive.current) return;
          last = snapshot.block;
          clock.current = {
            time: snapshot.time,
            wall: Date.now(),
            synced: true,
          };
          setNow(snapshot.time);
          setBank(snapshot);
          setError("");
        }
      } catch (e) {
        force.current = true;
        if (alive.current) setError(explain(e));
      }
    }

    async function loop() {
      if (stopped) return;
      if (running) {
        queued = true;
        return;
      }
      running = true;
      await sync();
      running = false;
      if (stopped || !alive.current) return;
      if (queued) {
        queued = false;
        void loop();
        return;
      }
      clearTimeout(timer);
      timer = window.setTimeout(loop, SYNC_INTERVAL_MS);
    }

    function wake() {
      clearTimeout(timer);
      void loop();
    }

    kick.current = wake;
    void loop();
    const visibility = () => {
      if (document.visibilityState === "visible") wake();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      stopped = true;
      alive.current = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      kick.current = () => {};
      api.provider.destroy();
    };
  }, [api]);
  useEffect(() => {
    let timer: number;
    function tick() {
      if (clock.current.synced) {
        const elapsed = Math.max(0, Date.now() - clock.current.wall);
        setNow(clock.current.time + Math.floor(elapsed / 1000));
      }
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 20);
    }
    tick();
    return () => clearTimeout(timer);
  }, []);
  const live = useMemo(
    () => (bank ? projectBank(bank, now) : undefined),
    [bank, now],
  );
  async function send(call: Call) {
    if (submitting.current || error) return;
    submitting.current = true;
    setPending("Awaiting wallet approval");
    setTxError("");
    try {
      const tx = await api.submit(call);
      setPending("Transaction submitted. Waiting for confirmation…");
      const receipt = await tx.wait();
      if (!alive.current || !receipt) return;
      force.current = true;
      kick.current();
      navigate("/receipt/" + receipt.hash);
    } catch (e) {
      if (alive.current) setTxError(explain(e));
    } finally {
      submitting.current = false;
      setPending("");
    }
  }
  if (!live)
    return (
      <main className="shell">
        <div role="status">{error || "Loading account…"}</div>
        <button className="link" onClick={logout}>
          Disconnect
        </button>
      </main>
    );
  return (
    <Context.Provider value={{ bank: live, api, send, pending, config, logout }}>
      {error && (
        <div role="alert" className="notice">
          Data may be out of date. {error} Retrying…
        </div>
      )}
      {pending && (
        <div className="overlay">
          <div role="status" className="box">
            <div className="spinner" />
            {pending}
          </div>
        </div>
      )}
      {txError && (
        <div role="alert" className="notice floating">
          {txError}{" "}
          <button className="link" onClick={() => setTxError("")}>
            Dismiss
          </button>
        </div>
      )}
      {children}
    </Context.Provider>
  );
}
