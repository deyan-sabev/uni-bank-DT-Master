import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router";
import {
  ArrowRight,
  ChevronDown,
  CircleHelp,
  Wallet,
  Menu,
  X,
  ShieldCheck,
  Network,
  LogOut,
  Copy,
  Check,
  ArrowUpRight,
} from "lucide-react";
import { useBank, useWallet, SessionProvider } from "./session";
import {
  Dashboard,
  Portfolio,
  Details,
  NewDeposit,
  History,
  Receipt,
} from "./customer";
import { Admin } from "./admin";
import { short, eth, pct, type Deployment } from "./bank";
import logo from "./logo.svg";
import "@fontsource-variable/inter";
import "./styles.css";

function Brand() {
  return (
    <Link className="brand" to="/">
      <img src={logo} alt="" />
      UniBank
    </Link>
  );
}
function NetworkInfo() {
  return (
    <span className="network">
      <span />
      Local network
    </span>
  );
}
function Welcome({
  wallet,
  problem,
}: {
  wallet: ReturnType<typeof useWallet>;
  problem: string;
}) {
  const [guide, setGuide] = useState(false);
  const show = guide;
  return (
    <>
      <header>
        <div className="wrap bar">
          <Brand />
          <div className="flex items-center gap-6">
            <NetworkInfo />
            <button
              className="help"
              onClick={() => setGuide(!guide)}
              aria-expanded={show}
            >
              <CircleHelp />
              Help
            </button>
          </div>
        </div>
      </header>
      <main className="wrap welcome">
        <section className="intro">
          <div className="introcopy">
            <div className="eyebrow">Online banking</div>
            <h1>
              Welcome to
              <br />
              <span>UniBank</span>
            </h1>
            <p>
              Connect your MetaMask wallet to manage deposits, track interest
              and view your transactions.
            </p>
            <button
              className="primary"
              onClick={wallet.connect}
              disabled={wallet.busy || !!problem}
            >
              <Wallet />
              {wallet.busy ? "Connecting…" : "Connect wallet"}
              <ArrowRight />
            </button>
            {(wallet.issue || wallet.wrong || problem) && (
              <p role="alert" className="warn">
                {problem ||
                  wallet.issue ||
                  "Switch MetaMask to Hardhat (chain 1337)."}
              </p>
            )}
            <button
              className="link"
              aria-expanded={show}
              onClick={() => setGuide(!guide)}
            >
              Wallet setup guide <ChevronDown />
            </button>
          </div>
        </section>
        {show && (
          <section className="box guide">
            <h2>Connect to the classroom network</h2>
            <ol className="list-decimal pl-5">
              <li>
                Install{" "}
                <a
                  className="link"
                  href="https://metamask.io/download/"
                  target="_blank"
                  rel="noreferrer"
                >
                  MetaMask <ArrowUpRight />
                </a>{" "}
                in a dedicated classroom browser profile.
              </li>
              <li>
                Add a network named Hardhat with RPC URL{" "}
                <code>http://127.0.0.1:8545</code>, chain ID 1337 and currency
                ETH.
              </li>
              <li>
                Import a classroom account using the project guide. Select this
                network and connect your wallet.
              </li>
            </ol>
          </section>
        )}
        <div className="infoBand">
          <div>
            <Network />
            <section>
              <h3>Hardhat network</h3>
              <p>Local blockchain · Chain ID 1337</p>
            </section>
          </div>
          <div>
            <ShieldCheck />
            <section>
              <h3>Educational environment</h3>
              <p>Use test ETH and classroom accounts only.</p>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
function Shell() {
  const { bank: b } = useBank();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);
  const staff = b.admin || b.owner;
  return (
    <>
      <header>
        <div className="wrap bar">
          <Brand />
          <nav className={open ? "open" : ""}>
            <NavLink to="/">Dashboard</NavLink>
            <NavLink to="/deposits">My deposits</NavLink>
            <NavLink to="/history">Transactions</NavLink>
            {staff && <NavLink to="/admin">Administration</NavLink>}
          </nav>
          <div className="tools">
            <NetworkInfo />
            <Link
              to="/wallet"
              className="profile"
              aria-label="Wallet and connection"
            >
              <span>{b.name.slice(0, 1)}</span>
              <b>{b.name}</b>
              <ChevronDown />
            </Link>
            <button
              className="mobile"
              aria-label="Toggle navigation"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap content">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="deposits" element={<Portfolio />} />
          <Route path="deposits/:id" element={<Details />} />
          <Route path="new" element={<NewDeposit />} />
          <Route path="history" element={<History />} />
          <Route path="receipt/:hash" element={<Receipt />} />
          <Route path="wallet" element={<Connection />} />
          {staff && <Route path="admin" element={<Admin />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
function Connection() {
  const { bank: b, logout, config } = useBank();
  const [copied, setCopied] = useState(false);
  return (
    <div className="narrow">
      <h1>Wallet & connection</h1>
      <section className="box">
        <h2>MetaMask</h2>
        <dl>
          <dt>Account</dt>
          <dd>{b.name}</dd>
          <dt>Address</dt>
          <dd>
            {b.address}{" "}
            <button
              className="link"
              aria-label="Copy address"
              onClick={async () => {
                await navigator.clipboard.writeText(b.address);
                setCopied(true);
              }}
            >
              {copied ? <Check /> : <Copy />}
            </button>
          </dd>
          <dt>Wallet balance</dt>
          <dd>{eth(b.balance)}</dd>
          <dt>Permissions</dt>
          <dd>
            {[
              b.owner && "Owner",
              b.admin && "Administrator",
              b.authorized && "Deposit / Withdraw",
            ]
              .filter(Boolean)
              .join(", ") || "Read only"}
          </dd>
          <dt>Network</dt>
          <dd>Hardhat · {config.chainId}</dd>
          <dt>Contract</dt>
          <dd title={config.address}>{short(config.address)}</dd>
        </dl>
        <p>Switch accounts in MetaMask to use a different wallet.</p>
        <button className="secondary mt-5" onClick={logout}>
          <LogOut />
          Disconnect
        </button>
      </section>
      <section className="box">
        <h2>Contract view functions</h2>
        <dl>
          <dt>owner()</dt>
          <dd title={b.ownerAddress}>{b.ownerAddress || "Unavailable"}</dd>
          <dt>active()</dt>
          <dd>{String(b.active)}</dd>
          <dt>getEthBalance()</dt>
          <dd>{eth(b.contractBalance)}</dd>
          <dt>getReserves()</dt>
          <dd>{eth(b.reserves)}</dd>
          <dt>totalReserves()</dt>
          <dd>{eth(b.totalReserves)}</dd>
          <dt>interestRatePerMinuteBP()</dt>
          <dd>{pct(b.rate)}</dd>
          <dt>earlyWithdrawalFeeBP()</dt>
          <dd>{pct(b.earlyFee)}</dd>
          <dt>MAX_EARLY_WITHDRAWAL_FEE_BP()</dt>
          <dd>{b.maxEarlyFee.toString()} BP</dd>
          <dt>DEPOSIT_LOCK_MINUTES()</dt>
          <dd>{String(b.lock)} minutes</dd>
          <dt>admins(address)</dt>
          <dd>{String(b.admin)}</dd>
          <dt>authorizedUsers(address)</dt>
          <dd>{String(b.authorizedUsers)}</dd>
          <dt>getUserDepositsCount(address)</dt>
          <dd>{b.depositsCount}</dd>
        </dl>
      </section>
    </div>
  );
}
function App() {
  const wallet = useWallet();
  const [config, setConfig] = useState<Deployment>();
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/unibank.json", { cache: "no-store" })
      .then((r) => r.json())
      .then(setConfig)
      .catch(() =>
        setError(
          "Bank deployment unavailable. Start the local bank and reload.",
        ),
      );
  }, []);
  return (
    <>
      {wallet.account && config ? (
        <SessionProvider
          key={wallet.account + wallet.generation}
          config={config}
          address={wallet.account}
          logout={wallet.logout}
        >
          <Shell />
        </SessionProvider>
      ) : (
        <Welcome wallet={wallet} problem={error} />
      )}
      <footer className="wrap">
        <span>© UniBank 2026</span>
        <span>Hardhat · Test ETH only</span>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
