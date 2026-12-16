import { useState, useEffect, useCallback } from 'react';
import { ethers } from 'ethers';
import { Toaster, toast } from 'react-hot-toast';
import {
  formatAddress,
  formatEther,
  formatTimestamp,
  bpToPercent,
  parseEtherSafe,
  calculateTimeRemaining,
} from './utils/format';
import { parseEthersError } from './utils/errors';
import UniBankABI from './abi/UniBank.json';

interface WithdrawalPreview {
  isEarly: boolean;
  interest: bigint;
  fee: bigint;
  netPayout: bigint;
}

interface Deposit {
  index: number;
  amount: bigint;
  timestamp: bigint;
  rateBP: bigint;
  maturityMinutes: bigint;
  withdrawn: boolean;
  earlyFeeBP: bigint;
  preview?: WithdrawalPreview;
}

interface UniBankContract {
  active(): Promise<boolean>;
  interestRatePerMinuteBP(): Promise<bigint>;
  earlyWithdrawalFeeBP(): Promise<bigint>;
  MAX_EARLY_WITHDRAWAL_FEE_BP(): Promise<bigint>;
  DEPOSIT_LOCK_MINUTES(): Promise<bigint>;
  totalReserves(): Promise<bigint>;
  owner(): Promise<string>;
  admins(address: string): Promise<boolean>;
  authorizedUsers(address: string): Promise<boolean>;
  getUserDepositsCount(address: string): Promise<bigint>;
  getDeposit(
    user: string,
    depositIndex: number
  ): Promise<[bigint, bigint, bigint, bigint, boolean, bigint]>;
  previewWithdrawal(
    user: string,
    depositIndex: number,
    overrides?: { blockTag?: ethers.BlockTag }
  ): Promise<{
    isEarly: boolean;
    interest: bigint;
    fee: bigint;
    netPayout: bigint;
    [index: number]: unknown;
  }>;
  previewInterest(user: string, depositIndex: number): Promise<bigint>;
  deposit(overrides: { value: bigint }): Promise<ethers.ContractTransactionResponse>;
  withdrawDeposit(depositIndex: number): Promise<ethers.ContractTransactionResponse>;
  setBankStatus(bankStatus: boolean): Promise<ethers.ContractTransactionResponse>;
  addReserves(overrides: { value: bigint }): Promise<ethers.ContractTransactionResponse>;
  setInterestRatePerMinuteBP(
    newRateBP: string | bigint
  ): Promise<ethers.ContractTransactionResponse>;
  setEarlyWithdrawalFeeBP(
    newFeeBP: bigint
  ): Promise<ethers.ContractTransactionResponse>;
  addAuthorizedUser(account: string): Promise<ethers.ContractTransactionResponse>;
  connect(signer: ethers.Signer): UniBankContract;
  interface: ethers.Interface;
}

function parseWithdrawalPreview(result: unknown): WithdrawalPreview {
  const p = result as {
    isEarly?: unknown;
    interest?: unknown;
    fee?: unknown;
    netPayout?: unknown;
    [index: number]: unknown;
  };
  return {
    isEarly: Boolean(p.isEarly ?? p[0]),
    interest: BigInt((p.interest ?? p[1]) as bigint),
    fee: BigInt((p.fee ?? p[2]) as bigint),
    netPayout: BigInt((p.netPayout ?? p[3]) as bigint),
  };
}

/**
 * Fetch a withdrawal preview using the "pending" block tag.
 *
 * On Hardhat (and other automine dev nodes) the default "latest" tag keeps the
 * timestamp of the last mined block, so previews stay stuck on "early" until
 * another transaction is mined. "pending" uses the timestamp the next block
 * (and therefore the next withdrawal transaction) will have. Fall back to
 * "latest" for providers that reject the pending tag.
 */
async function fetchWithdrawalPreview(
  contract: UniBankContract,
  user: string,
  depositIndex: number
): Promise<WithdrawalPreview> {
  try {
    const p = await contract.previewWithdrawal(user, depositIndex, { blockTag: 'pending' });
    return parseWithdrawalPreview(p);
  } catch {
    const p = await contract.previewWithdrawal(user, depositIndex);
    return parseWithdrawalPreview(p);
  }
}

function showTxError(error: unknown, toastId?: string) {
  const message = parseEthersError(error);
  if (toastId) {
    toast.error(message, { id: toastId });
  } else {
    toast.error(message);
  }
}

function App() {
  const [provider, setProvider] = useState<ethers.BrowserProvider>();
  const [signer, setSigner] = useState<ethers.Signer>();
  const [address, setAddress] = useState<string>();
  const [balance, setBalance] = useState<bigint>();
  const [contractAddr, setContractAddr] = useState<string>(() => localStorage.getItem('unibank:contractAddress') || '');
  const [contract, setContract] = useState<UniBankContract>();
  const [bankActive, setBankActive] = useState(false);
  const [interestRate, setInterestRate] = useState<bigint>(0n);
  const [earlyFeeBP, setEarlyFeeBP] = useState<bigint>(0n);
  const [lockMinutes, setLockMinutes] = useState<bigint>(5n);
  const [maxEarlyFeeBP, setMaxEarlyFeeBP] = useState<bigint>(10000n);
  const [reserves, setReserves] = useState<bigint>(0n);
  const [role, setRole] = useState<'OWNER' | 'ADMIN' | 'USER' | 'NONE'>('NONE');
  const [tab, setTab] = useState<'overview' | 'deposit' | 'admin'>('overview');
  const [depositAmount, setDepositAmount] = useState('');
  const [feeInput, setFeeInput] = useState('');
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const isMetaMask = typeof window !== 'undefined' && !!window.ethereum;

  const loadDeposits = useCallback(async (ct?: UniBankContract) => {
    const target = ct || contract;
    if (!target || !address) return;

    try {
      const count = await target.getUserDepositsCount(address);
      const deps: Deposit[] = [];
      for (let i = 0; i < Number(count); i++) {
        const [amount, timestamp, rateBP, maturityMinutes, withdrawn, earlyFeeBPAtDeposit] =
          await target.getDeposit(address, i);

        let preview: WithdrawalPreview | undefined;
        if (!withdrawn) {
          try {
            preview = await fetchWithdrawalPreview(target, address, i);
          } catch (previewError) {
            console.error(`Preview withdrawal error for deposit ${i}:`, previewError);
          }
        }

        deps.push({
          index: i,
          amount: BigInt(amount),
          timestamp: BigInt(timestamp),
          rateBP: BigInt(rateBP),
          maturityMinutes: BigInt(maturityMinutes),
          withdrawn: Boolean(withdrawn),
          earlyFeeBP: BigInt(earlyFeeBPAtDeposit),
          preview,
        });
      }
      setDeposits(deps);
    } catch (error) {
      console.error('Load deposits error:', error);
    }
  }, [contract, address]);

  const loadBankData = useCallback(async (ct?: UniBankContract) => {
    const target = ct || contract;
    if (!target || !address) return;

    try {
      const [active, rate, fee, maxFee, lock, res, own] = await Promise.all([
        target.active().catch(() => false),
        target.interestRatePerMinuteBP().catch(() => 0n),
        target.earlyWithdrawalFeeBP().catch(() => 0n),
        target.MAX_EARLY_WITHDRAWAL_FEE_BP().catch(() => 10000n),
        target.DEPOSIT_LOCK_MINUTES().catch(() => 5n),
        target.totalReserves().catch(() => 0n),
        target.owner().catch(() => ''),
      ]);

      setBankActive(Boolean(active));
      setInterestRate(BigInt(rate));
      setEarlyFeeBP(BigInt(fee));
      setMaxEarlyFeeBP(BigInt(maxFee));
      setLockMinutes(BigInt(lock));
      setReserves(BigInt(res));

      if (own && address.toLowerCase() === String(own).toLowerCase()) {
        setRole('OWNER');
      } else {
        const isAdmin = await target.admins(address).catch(() => false);
        if (isAdmin) {
          setRole('ADMIN');
        } else {
          const isAuth = await target.authorizedUsers(address).catch(() => false);
          setRole(isAuth ? 'USER' : 'NONE');
        }
      }

      await loadDeposits(target);
    } catch (error) {
      console.error('Load bank data error:', error);
    }
  }, [contract, address, loadDeposits]);

  const connectWallet = async () => {
    if (!window.ethereum) {
      toast.error('MetaMask not detected');
      return;
    }
    setLoading(true);
    try {
      const prov = new ethers.BrowserProvider(window.ethereum);
      const accounts = await prov.send('eth_requestAccounts', []);
      const addr = ethers.getAddress(accounts[0]);
      const sig = await prov.getSigner();
      const bal = await prov.getBalance(addr);

      setProvider(prov);
      setSigner(sig);
      setAddress(addr);
      setBalance(bal);
      toast.success('Wallet connected');
    } catch (error) {
      toast.error(parseEthersError(error));
    } finally {
      setLoading(false);
    }
  };

  const saveContractAddress = () => {
    if (!ethers.isAddress(contractAddr)) {
      toast.error('Invalid address');
      return;
    }
    localStorage.setItem('unibank:contractAddress', contractAddr);
    if (provider) {
      const c = new ethers.Contract(
        contractAddr,
        UniBankABI.abi as unknown as ethers.InterfaceAbi,
        provider
      ) as unknown as UniBankContract;
      setContract(c);
      toast.success('Contract address set');
      loadBankData(c);
    }
  };

  const handleDeposit = async () => {
    if (!contract || !signer || !depositAmount) return;

    const value = parseEtherSafe(depositAmount);
    if (value <= 0n) {
      toast.error('Enter an amount greater than 0 ETH');
      return;
    }

    setLoading(true);
    let toastId: string | undefined;
    try {
      const contractWithSigner = contract.connect(signer);
      const tx = await contractWithSigner.deposit({ value });
      toastId = toast.loading('Transaction submitted');
      await tx.wait();
      toast.success('Deposit successful!', { id: toastId });
      setDepositAmount('');
      await loadBankData();
      if (provider && address) {
        const bal = await provider.getBalance(address);
        setBalance(bal);
      }
    } catch (error) {
      showTxError(error, toastId);
    } finally {
      setLoading(false);
    }
  };

  const handleWithdraw = async (depositIndex: number) => {
    if (!contract || !signer || !address) return;

    setLoading(true);
    let toastId: string | undefined;
    try {
      // Fetch a fresh preview right before sending: the contract decides early vs.
      // mature from the withdrawal block's timestamp.
      let freshPreview: WithdrawalPreview | undefined;
      try {
        freshPreview = await fetchWithdrawalPreview(contract, address, depositIndex);
      } catch (previewError) {
        console.error('Preview withdrawal error:', previewError);
      }

      const storedPreview = deposits.find((dep) => dep.index === depositIndex)?.preview;
      const effectivePreview = freshPreview || storedPreview;

      if (effectivePreview?.isEarly) {
        const deposit = deposits.find((dep) => dep.index === depositIndex);
        const feeBP = deposit?.earlyFeeBP ?? earlyFeeBP;
        const confirmed = window.confirm(
          `This deposit has not reached maturity yet.\n\n` +
          `Early withdrawal pays no interest and charges a fee of ${bpToPercent(feeBP)} (${formatEther(effectivePreview.fee, 6)} ETH).\n` +
          `Net payout: ${formatEther(effectivePreview.netPayout, 6)} ETH\n\n` +
          `Continue with the early withdrawal?`
        );
        if (!confirmed) {
          return;
        }
      }

      const contractWithSigner = contract.connect(signer);
      const tx = await contractWithSigner.withdrawDeposit(depositIndex);
      toastId = toast.loading('Transaction submitted');
      const receipt = await tx.wait();

      let earlyFee: bigint | undefined;
      let netPayout: bigint | undefined;
      let interest: bigint | undefined;

      for (const log of receipt?.logs ?? []) {
        try {
          const parsed = contract.interface.parseLog(log);
          if (!parsed) continue;
          if (parsed.name === 'EarlyWithdrawalFeeCharged') {
            earlyFee = BigInt(parsed.args[3]);
            netPayout = BigInt(parsed.args[4]);
          } else if (parsed.name === 'WithdrawalMade') {
            interest = BigInt(parsed.args[3]);
          }
        } catch {
          // Ignore logs that are not emitted by the UniBank contract.
        }
      }

      if (earlyFee !== undefined) {
        toast.success(
          `Early withdrawal complete: ${formatEther(netPayout ?? 0n, 6)} ETH ` +
          `(fee ${formatEther(earlyFee, 6)} ETH)`,
          { id: toastId }
        );
      } else if (interest !== undefined) {
        toast.success(
          `Withdrawal complete: principal + ${formatEther(interest, 6)} ETH interest`,
          { id: toastId }
        );
      } else {
        toast.success('Withdrawal successful!', { id: toastId });
      }

      await loadBankData();
      if (provider && address) {
        const bal = await provider.getBalance(address);
        setBalance(bal);
      }
    } catch (error) {
      showTxError(error, toastId);
    } finally {
      setLoading(false);
    }
  };

  const toggleBank = async () => {
    if (!contract || !signer) return;

    setLoading(true);
    let toastId: string | undefined;
    try {
      const contractWithSigner = contract.connect(signer);
      const tx = await contractWithSigner.setBankStatus(!bankActive);
      toastId = toast.loading('Transaction submitted');
      await tx.wait();
      toast.success('Bank status updated!', { id: toastId });
      await loadBankData();
    } catch (error) {
      showTxError(error, toastId);
    } finally {
      setLoading(false);
    }
  };

  const addReserves = async (amount: string) => {
    if (!contract || !signer || !amount) return;

    const value = parseEtherSafe(amount);
    if (value <= 0n) {
      toast.error('Enter an amount greater than 0 ETH');
      return;
    }

    setLoading(true);
    let toastId: string | undefined;
    try {
      const contractWithSigner = contract.connect(signer);
      const tx = await contractWithSigner.addReserves({ value });
      toastId = toast.loading('Transaction submitted');
      await tx.wait();
      toast.success('Reserves added!', { id: toastId });
      await loadBankData();
      if (provider && address) {
        const bal = await provider.getBalance(address);
        setBalance(bal);
      }
    } catch (error) {
      showTxError(error, toastId);
    } finally {
      setLoading(false);
    }
  };

  const setRate = async (bp: string) => {
    if (!contract || !signer || !bp) return;

    setLoading(true);
    let toastId: string | undefined;
    try {
      const contractWithSigner = contract.connect(signer);
      const tx = await contractWithSigner.setInterestRatePerMinuteBP(bp);
      toastId = toast.loading('Transaction submitted');
      await tx.wait();
      toast.success('Interest rate updated!', { id: toastId });
      await loadBankData();
    } catch (error) {
      showTxError(error, toastId);
    } finally {
      setLoading(false);
    }
  };

  const setEarlyFee = async (bp: string) => {
    if (!contract || !signer) return;

    const trimmed = bp.trim();
    if (!/^\d+$/.test(trimmed)) {
      toast.error('Enter a whole number of basis points (0–10000)');
      return;
    }

    const newFeeBP = BigInt(trimmed);
    if (newFeeBP < 0n || newFeeBP > maxEarlyFeeBP) {
      toast.error(`Fee must be between 0 and ${maxEarlyFeeBP.toString()} BP.`);
      return;
    }

    setLoading(true);
    let toastId: string | undefined;
    try {
      const contractWithSigner = contract.connect(signer);
      const tx = await contractWithSigner.setEarlyWithdrawalFeeBP(newFeeBP);
      toastId = toast.loading('Transaction submitted');
      await tx.wait();
      toast.success('Early withdrawal fee updated!', { id: toastId });
      setFeeInput('');
      await loadBankData();
    } catch (error) {
      showTxError(error, toastId);
    } finally {
      setLoading(false);
    }
  };

  const addUser = async (userAddr: string) => {
    if (!contract || !signer || !userAddr || !ethers.isAddress(userAddr)) return;

    setLoading(true);
    let toastId: string | undefined;
    try {
      const contractWithSigner = contract.connect(signer);
      const tx = await contractWithSigner.addAuthorizedUser(userAddr);
      toastId = toast.loading('Transaction submitted');
      await tx.wait();
      toast.success('User authorized!', { id: toastId });
    } catch (error) {
      showTxError(error, toastId);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isMetaMask && provider && contract) {
      loadBankData();
    }
  }, [isMetaMask, provider, contract, address, loadBankData]);

  // Keep countdowns and maturity indicators ticking without a page reload.
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Periodically refresh on-chain previews (interest accrues per whole minute
  // and deposits become mature according to the chain's block timestamp).
  useEffect(() => {
    if (!provider || !contract || !address) return;
    const id = window.setInterval(() => {
      loadBankData();
    }, 5000);
    return () => window.clearInterval(id);
  }, [provider, contract, address, loadBankData]);

  // Refresh right when the next open deposit reaches maturity so the card flips
  // from early to matured without waiting for the next polling tick.
  useEffect(() => {
    if (!provider || !contract || !address) return;
    const nextMaturity = deposits
      .filter((dep) => !dep.withdrawn)
      .map((dep) => Number(dep.timestamp) + Number(dep.maturityMinutes) * 60)
      .filter((maturity) => maturity * 1000 > Date.now())
      .sort((a, b) => a - b)[0];
    if (nextMaturity === undefined) return;

    const delay = nextMaturity * 1000 - Date.now() + 500;
    if (delay > 2147483647) return;

    const id = window.setTimeout(() => {
      loadBankData();
    }, delay);
    return () => window.clearTimeout(id);
  }, [provider, contract, address, deposits, loadBankData]);

  useEffect(() => {
    const eth = window.ethereum;
    if (!isMetaMask || !eth) return;

    const handleAccountsChanged = () => window.location.reload();
    const handleChainChanged = () => window.location.reload();

    eth.on('accountsChanged', handleAccountsChanged);
    eth.on('chainChanged', handleChainChanged);

    return () => {
      eth.removeListener('accountsChanged', handleAccountsChanged);
      eth.removeListener('chainChanged', handleChainChanged);
    };
  }, [isMetaMask]);

  if (!isMetaMask) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="bg-white/10 backdrop-blur-md p-8 rounded-2xl text-white text-center">
          <h1 className="text-2xl font-bold mb-4">MetaMask Required</h1>
          <p className="mb-4">Please install MetaMask to use this dapp</p>
          <a href="https://metamask.io" target="_blank" rel="noopener noreferrer" 
             className="bg-orange-500 hover:bg-orange-600 px-6 py-3 rounded-lg inline-block">
            Install MetaMask
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-white p-4">
      <Toaster position="top-right" />
      
      <div className="max-w-6xl mx-auto mb-8">
        <div className="bg-white/10 backdrop-blur-md rounded-2xl p-6 flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold">UniBank</h1>
            <p className="text-sm text-gray-300">Web3 Banking Dapp</p>
          </div>
          <div className="flex items-center gap-4 flex-wrap">
            {address && (
              <>
                <div className="text-right">
                  <div className="text-sm text-gray-300">Balance</div>
                  <div className="font-mono">{formatEther(balance || 0n)} ETH</div>
                </div>
                <div className="bg-blue-500/20 px-4 py-2 rounded-lg">
                  <div className="text-xs text-gray-300">Role</div>
                  <div className="font-semibold">{role}</div>
                </div>
                <div className="bg-white/5 px-4 py-2 rounded-lg font-mono text-sm">
                  {formatAddress(address)}
                </div>
              </>
            )}
            {!address ? (
              <button onClick={connectWallet} disabled={loading}
                      className="bg-blue-600 hover:bg-blue-700 px-6 py-3 rounded-lg font-semibold disabled:opacity-50 transition-colors">
                Connect Wallet
              </button>
            ) : (
              <button onClick={() => window.location.reload()}
                      className="bg-red-500/20 hover:bg-red-500/30 px-4 py-2 rounded-lg text-sm transition-colors">
                Disconnect
              </button>
            )}
          </div>
        </div>
      </div>

      {address && (
        <div className="max-w-6xl mx-auto mb-8">
          <div className="bg-white/10 backdrop-blur-md rounded-2xl p-6">
            <h2 className="font-semibold mb-3">Contract Address</h2>
            <div className="flex gap-3 flex-wrap">
              <input 
                type="text"
                value={contractAddr}
                onChange={(e) => setContractAddr(e.target.value)}
                placeholder="0x..."
                className="flex-1 min-w-[300px] bg-white/5 border border-white/10 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 transition-colors"
              />
              <button onClick={saveContractAddress}
                      className="bg-blue-600 hover:bg-blue-700 px-6 py-2 rounded-lg font-semibold transition-colors">
                Set Contract
              </button>
            </div>
          </div>
        </div>
      )}

      {address && contract && (
        <div className="max-w-6xl mx-auto">
          <div className="flex gap-2 mb-6 flex-wrap">
            <button onClick={() => setTab('overview')}
                    className={`px-6 py-3 rounded-t-lg font-semibold transition-colors ${tab === 'overview' ? 'bg-white/10' : 'bg-white/5 hover:bg-white/7'}`}>
              Overview
            </button>
            <button onClick={() => setTab('deposit')}
                    className={`px-6 py-3 rounded-t-lg font-semibold transition-colors ${tab === 'deposit' ? 'bg-white/10' : 'bg-white/5 hover:bg-white/7'}`}>
              Deposits
            </button>
            {(role === 'OWNER' || role === 'ADMIN') && (
              <button onClick={() => setTab('admin')}
                      className={`px-6 py-3 rounded-t-lg font-semibold transition-colors ${tab === 'admin' ? 'bg-white/10' : 'bg-white/5 hover:bg-white/7'}`}>
                Admin
              </button>
            )}
          </div>

          <div className="bg-white/10 backdrop-blur-md rounded-2xl p-6">
            {tab === 'overview' && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-6">
                <div className="bg-white/5 rounded-xl p-6">
                  <div className="text-sm text-gray-300 mb-2">Bank Status</div>
                  <div className={`text-2xl font-bold ${bankActive ? 'text-green-400' : 'text-red-400'}`}>
                    {bankActive ? 'Active' : 'Inactive'}
                  </div>
                </div>
                <div className="bg-white/5 rounded-xl p-6">
                  <div className="text-sm text-gray-300 mb-2">Interest Rate</div>
                  <div className="text-2xl font-bold">{bpToPercent(interestRate)}</div>
                  <div className="text-xs text-gray-400">per minute</div>
                </div>
                <div className="bg-white/5 rounded-xl p-6">
                  <div className="text-sm text-gray-300 mb-2">Early Withdrawal Fee</div>
                  <div className="text-2xl font-bold">{bpToPercent(earlyFeeBP)}</div>
                  <div className="text-xs text-gray-400">for new deposits</div>
                </div>
                <div className="bg-white/5 rounded-xl p-6">
                  <div className="text-sm text-gray-300 mb-2">Lock Period</div>
                  <div className="text-2xl font-bold">{lockMinutes.toString()} min</div>
                  <div className="text-xs text-gray-400">until maturity</div>
                </div>
                <div className="bg-white/5 rounded-xl p-6">
                  <div className="text-sm text-gray-300 mb-2">Reserves</div>
                  <div className="text-2xl font-bold">{formatEther(reserves)} ETH</div>
                </div>
              </div>
            )}

            {tab === 'deposit' && (
              <div className="space-y-6">
                {(role === 'USER' || role === 'ADMIN' || role === 'OWNER') && bankActive && (
                  <div className="bg-white/5 rounded-xl p-6">
                    <h3 className="font-semibold mb-4">Make Deposit</h3>
                    <div className="flex gap-3 flex-wrap">
                      <input 
                        type="number"
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                        placeholder="Amount in ETH"
                        step="0.01"
                        className="flex-1 min-w-[200px] bg-white/5 border border-white/10 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 transition-colors"
                      />
                      <button onClick={handleDeposit} disabled={loading || !depositAmount}
                              className="bg-green-600 hover:bg-green-700 px-8 py-2 rounded-lg font-semibold disabled:opacity-50 transition-colors">
                        Deposit
                      </button>
                    </div>
                    <p className="text-xs text-gray-400 mt-2">
                      Current rate: {bpToPercent(interestRate)} per minute • Lock period: {lockMinutes.toString()} minutes • Early withdrawal fee: {bpToPercent(earlyFeeBP)}
                    </p>
                    <p className="text-xs text-gray-500 mt-1">
                      Before maturity: no interest, fee deducted from principal. At/after maturity: principal + interest, no fee. The fee is fixed when you deposit.
                    </p>
                  </div>
                )}

                <div>
                  <h3 className="font-semibold mb-4">Your Deposits</h3>
                  {deposits.length === 0 ? (
                    <div className="text-center py-12 text-gray-400">
                      No deposits yet
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {deposits.map((dep) => {
                        const maturityTime = Number(dep.timestamp) + Number(dep.maturityMinutes) * 60;
                        const maturedLocal = now >= maturityTime;
                        // The contract's preview is authoritative (it uses block.timestamp),
                        // which also keeps time-travel tests accurate. Fall back to the
                        // browser clock while the preview is loading.
                        const isEarly = dep.preview ? dep.preview.isEarly : !maturedLocal;
                        const timeRemaining = calculateTimeRemaining(dep.timestamp, dep.maturityMinutes);
                        const preview = dep.preview;
                        return (
                          <div key={dep.index} className="bg-white/5 rounded-lg p-4 flex flex-wrap justify-between items-center gap-4">
                            <div className="flex-1">
                              <div className="font-mono text-lg">{formatEther(dep.amount)} ETH</div>
                              <div className="text-sm text-gray-400">
                                Rate: {bpToPercent(dep.rateBP)} per minute • Fee at deposit: {bpToPercent(dep.earlyFeeBP)} • {formatTimestamp(dep.timestamp)}
                              </div>
                              {!dep.withdrawn && (
                                <div className="text-sm text-gray-300 mt-1">
                                  {isEarly ? (
                                    <>
                                      Interest: 0.0000 ETH • Early fee: {preview ? `${formatEther(preview.fee, 6)} ETH` : 'updating…'} • Net payout: {preview ? `${formatEther(preview.netPayout, 6)} ETH` : 'updating…'}
                                    </>
                                  ) : (
                                    <>
                                      Interest now: {preview ? `${formatEther(preview.interest, 6)} ETH` : 'updating…'} • No early fee • Payout: {preview ? `${formatEther(preview.netPayout, 6)} ETH` : 'updating…'}
                                    </>
                                  )}
                                </div>
                              )}
                              <div className={`text-xs mt-1 ${dep.withdrawn ? 'text-gray-500' : isEarly ? 'text-yellow-400' : 'text-green-400'}`}>
                                {dep.withdrawn
                                  ? 'Withdrawn'
                                  : isEarly
                                    ? `Early withdrawal available — ${bpToPercent(dep.earlyFeeBP)} fee, no interest${timeRemaining.isMatured ? ' • Matures shortly' : ` • Matures in ${timeRemaining.humanReadable}`}`
                                    : 'Matured — principal + interest, no fee'}
                              </div>
                            </div>
                            {!dep.withdrawn && (
                              <button onClick={() => handleWithdraw(dep.index)} disabled={loading}
                                      className={`${isEarly ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-600 hover:bg-blue-700'} px-6 py-2 rounded-lg font-semibold disabled:opacity-50 transition-colors`}>
                                {isEarly ? 'Withdraw early' : 'Withdraw'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'admin' && (role === 'OWNER' || role === 'ADMIN') && (
              <div className="space-y-6">
                <div className="bg-white/5 rounded-xl p-6">
                  <h3 className="font-semibold mb-4">Bank Controls</h3>
                  <button onClick={toggleBank} disabled={loading}
                          className={`${bankActive ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'} px-6 py-2 rounded-lg font-semibold disabled:opacity-50 transition-colors`}>
                    {bankActive ? 'Deactivate Bank' : 'Activate Bank'}
                  </button>
                </div>

                {role === 'OWNER' && (
                  <div className="bg-white/5 rounded-xl p-6">
                    <h3 className="font-semibold mb-4">Add Reserves</h3>
                    <div className="flex gap-3 flex-wrap">
                      <input 
                        type="number"
                        id="reserves"
                        placeholder="Amount in ETH"
                        step="0.01"
                        className="flex-1 min-w-[200px] bg-white/5 border border-white/10 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 transition-colors"
                      />
                      <button onClick={() => {
                        const val = (document.getElementById('reserves') as HTMLInputElement).value;
                        addReserves(val);
                      }} disabled={loading}
                              className="bg-blue-600 hover:bg-blue-700 px-6 py-2 rounded-lg font-semibold disabled:opacity-50 transition-colors">
                        Add
                      </button>
                    </div>
                  </div>
                )}

                <div className="bg-white/5 rounded-xl p-6">
                  <h3 className="font-semibold mb-4">Set Interest Rate</h3>
                  <div className="flex gap-3 flex-wrap">
                    <input 
                      type="number"
                      id="rate"
                      placeholder="Basis points (100 = 1%)"
                      className="flex-1 min-w-[200px] bg-white/5 border border-white/10 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 transition-colors"
                    />
                    <button onClick={() => {
                      const val = (document.getElementById('rate') as HTMLInputElement).value;
                      setRate(val);
                    }} disabled={loading}
                            className="bg-blue-600 hover:bg-blue-700 px-6 py-2 rounded-lg font-semibold disabled:opacity-50 transition-colors">
                      Set Rate
                    </button>
                  </div>
                  <p className="text-xs text-gray-400 mt-2">Enter basis points (100 BP = 1%, 200 BP = 2%)</p>
                </div>

                <div className="bg-white/5 rounded-xl p-6">
                  <h3 className="font-semibold mb-4">Set Early Withdrawal Fee</h3>
                  <div className="flex gap-3 flex-wrap">
                    <input
                      type="number"
                      id="earlyFee"
                      min={0}
                      max={Number(maxEarlyFeeBP)}
                      step={1}
                      value={feeInput}
                      onChange={(e) => setFeeInput(e.target.value)}
                      placeholder="Basis points (500 = 5%)"
                      className="flex-1 min-w-[200px] bg-white/5 border border-white/10 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 transition-colors"
                    />
                    <button onClick={() => setEarlyFee(feeInput)} disabled={loading || !feeInput}
                            className="bg-blue-600 hover:bg-blue-700 px-6 py-2 rounded-lg font-semibold disabled:opacity-50 transition-colors">
                      Set Fee
                    </button>
                  </div>
                  <p className="text-xs text-gray-400 mt-2">
                    Current fee: {bpToPercent(earlyFeeBP)} ({earlyFeeBP.toString()} BP) • Range 0–{maxEarlyFeeBP.toString()} BP (max 100%). Applies only to new deposits; existing deposits keep their snapshotted fee.
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    A fee of 10,000 BP (100%) means an early withdrawal returns 0 ETH and moves the entire principal to the reserves.
                  </p>
                </div>

                <div className="bg-white/5 rounded-xl p-6">
                  <h3 className="font-semibold mb-4">Authorize User</h3>
                  <div className="flex gap-3 flex-wrap">
                    <input 
                      type="text"
                      id="useraddr"
                      placeholder="User address (0x...)"
                      className="flex-1 min-w-[300px] bg-white/5 border border-white/10 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 transition-colors"
                    />
                    <button onClick={() => {
                      const val = (document.getElementById('useraddr') as HTMLInputElement).value;
                      addUser(val);
                    }} disabled={loading}
                            className="bg-blue-600 hover:bg-blue-700 px-6 py-2 rounded-lg font-semibold disabled:opacity-50 transition-colors">
                      Add
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
