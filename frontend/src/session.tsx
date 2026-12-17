import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import { getAddress } from "ethers";
import { useNavigate } from "react-router";
import {
  client,
  explain,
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
  const [error, setError] = useState("");
  const [txError, setTxError] = useState("");
  const [pending, setPending] = useState("");
  const submitting = useRef(false);
  const alive = useRef(true);
  const navigate = useNavigate();
  const force = useRef(true);
  useEffect(() => {
    let timer: number;
    let last = -1;
    async function refresh() {
      try {
        const height = await api.provider.getBlockNumber();
        if (height !== last || force.current) {
          force.current = false;
          const snapshot = await api.read();
          if (!alive.current) return;
          last = snapshot.block;
          setBank(snapshot);
          setError("");
        }
      } catch (e) {
        force.current = true;
        setError(explain(e));
      }
      if (alive.current) timer = window.setTimeout(refresh, 1000);
    }
    void refresh();
    return () => {
      alive.current = false;
      clearTimeout(timer);
      api.provider.destroy();
    };
  }, [api]);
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
      navigate("/receipt/" + receipt.hash);
    } catch (e) {
      if (alive.current) setTxError(explain(e));
    } finally {
      submitting.current = false;
      setPending("");
    }
  }
  if (!bank)
    return (
      <main className="shell">
        <div role="status">{error || "Loading account…"}</div>
        <button className="link" onClick={logout}>
          Disconnect
        </button>
      </main>
    );
  return (
    <Context.Provider value={{ bank, api, send, pending, config, logout }}>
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
