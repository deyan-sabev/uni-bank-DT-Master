interface EthersErrorLike {
  code?: string | number;
  reason?: string;
  info?: { error?: { message?: string } };
  shortMessage?: string;
  message?: string;
}

export function parseEthersError(error: unknown): string {
  if (typeof error === 'string') {
    return error;
  }

  const err = (error ?? {}) as EthersErrorLike;

  // User rejected
  if (err.code === 'ACTION_REJECTED' || err.code === 4001) {
    return 'Transaction rejected by user';
  }

  // Insufficient funds
  if (err.code === 'INSUFFICIENT_FUNDS' || err.message?.includes('insufficient funds')) {
    return 'Insufficient funds for transaction';
  }

  // Network/connection errors
  if (err.code === 'NETWORK_ERROR' || err.message?.includes('network')) {
    return 'Network error. Please check your connection';
  }

  // Contract revert with reason
  if (err.reason) {
    return err.reason;
  }

  // Try to extract error from nested structure
  if (err.info?.error?.message) {
    return err.info.error.message;
  }

  // Short message from ethers v6
  if (err.shortMessage) {
    return err.shortMessage;
  }

  // Generic message
  if (err.message) {
    // Clean up technical details
    const msg = err.message;
    if (msg.includes('execution reverted')) {
      const match = msg.match(/execution reverted:?\s*(.+?)(?:\s*\(|$)/i);
      if (match && match[1]) {
        return match[1].trim();
      }
      return 'Transaction failed: contract reverted';
    }
    return msg;
  }

  return 'An unknown error occurred';
}
