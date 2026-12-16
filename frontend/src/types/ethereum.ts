import type { Eip1193Provider } from 'ethers';

export type MetaMaskProvider = Eip1193Provider & {
  on(event: string, listener: (...args: never[]) => void): void;
  removeListener(event: string, listener: (...args: never[]) => void): void;
};

declare global {
  interface Window {
    ethereum?: MetaMaskProvider;
  }
}
