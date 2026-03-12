import { useState, useCallback, useEffect, useRef } from "react";

declare global {
  interface Window {
    ethereum?: {
      isMetaMask?: boolean;
      request: (args: { method: string; params?: any[] }) => Promise<any>;
      on: (event: string, handler: (...args: any[]) => void) => void;
      removeListener: (event: string, handler: (...args: any[]) => void) => void;
      selectedAddress: string | null;
    };
  }
}

export interface WalletState {
  address: string | null;
  chainId: number | null;
  balance: string | null;
  isConnecting: boolean;
  error: string | null;
}

const CHAIN_IDS_TO_NAME: Record<number, string> = {
  1: "ethereum",
  137: "polygon",
  56: "bsc",
  42161: "arbitrum",
  10: "optimism",
  43114: "avalanche",
  8453: "base",
};

const CHAIN_CONFIG: Record<string, { chainId: string; chainName: string; rpcUrls: string[]; nativeCurrency: { name: string; symbol: string; decimals: number }; blockExplorerUrls: string[] }> = {
  ethereum: {
    chainId: "0x1",
    chainName: "Ethereum Mainnet",
    rpcUrls: ["https://eth.llamarpc.com"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    blockExplorerUrls: ["https://etherscan.io"],
  },
  polygon: {
    chainId: "0x89",
    chainName: "Polygon",
    rpcUrls: ["https://polygon.llamarpc.com"],
    nativeCurrency: { name: "MATIC", symbol: "MATIC", decimals: 18 },
    blockExplorerUrls: ["https://polygonscan.com"],
  },
  bsc: {
    chainId: "0x38",
    chainName: "BNB Smart Chain",
    rpcUrls: ["https://bsc-dataseed.binance.org"],
    nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
    blockExplorerUrls: ["https://bscscan.com"],
  },
  arbitrum: {
    chainId: "0xa4b1",
    chainName: "Arbitrum One",
    rpcUrls: ["https://arb1.arbitrum.io/rpc"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    blockExplorerUrls: ["https://arbiscan.io"],
  },
  optimism: {
    chainId: "0xa",
    chainName: "OP Mainnet",
    rpcUrls: ["https://mainnet.optimism.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    blockExplorerUrls: ["https://optimistic.etherscan.io"],
  },
  avalanche: {
    chainId: "0xa86a",
    chainName: "Avalanche C-Chain",
    rpcUrls: ["https://api.avax.network/ext/bc/C/rpc"],
    nativeCurrency: { name: "Avalanche", symbol: "AVAX", decimals: 18 },
    blockExplorerUrls: ["https://snowtrace.io"],
  },
  base: {
    chainId: "0x2105",
    chainName: "Base",
    rpcUrls: ["https://mainnet.base.org"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    blockExplorerUrls: ["https://basescan.org"],
  },
};

const NATIVE_SYMBOLS: Record<string, string> = {
  ethereum: "ETH",
  polygon: "MATIC",
  bsc: "BNB",
  arbitrum: "ETH",
  optimism: "ETH",
  avalanche: "AVAX",
  base: "ETH",
};

export function getChainName(chainId: number): string {
  return CHAIN_IDS_TO_NAME[chainId] || `unknown`;
}

export function getNativeSymbol(chain: string): string {
  return NATIVE_SYMBOLS[chain] || "ETH";
}

export function getExplorerUrl(chain: string, hash: string): string {
  const config = CHAIN_CONFIG[chain];
  if (!config) return `https://etherscan.io/tx/${hash}`;
  return `${config.blockExplorerUrls[0]}/tx/${hash}`;
}

export function getExplorerAddressUrl(chain: string, address: string): string {
  const config = CHAIN_CONFIG[chain];
  if (!config) return `https://etherscan.io/address/${address}`;
  return `${config.blockExplorerUrls[0]}/address/${address}`;
}

export function useWallet() {
  const [state, setState] = useState<WalletState>({
    address: null,
    chainId: null,
    balance: null,
    isConnecting: false,
    error: null,
  });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const updateBalance = useCallback(async (address: string) => {
    if (!window.ethereum) return;
    try {
      const balanceHex = await window.ethereum.request({
        method: "eth_getBalance",
        params: [address, "latest"],
      });
      const balanceWei = BigInt(balanceHex);
      const balanceEth = Number(balanceWei) / 1e18;
      if (mountedRef.current) {
        setState((prev) => ({ ...prev, balance: balanceEth.toFixed(6) }));
      }
    } catch {
      // silent
    }
  }, []);

  const connect = useCallback(async () => {
    if (!window.ethereum) {
      setState((prev) => ({ ...prev, error: "MetaMask not detected. Install MetaMask browser extension to connect your wallet." }));
      return;
    }

    setState((prev) => ({ ...prev, isConnecting: true, error: null }));

    try {
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      const chainIdHex = await window.ethereum.request({ method: "eth_chainId" });
      const chainId = parseInt(chainIdHex, 16);
      const address = accounts[0];

      if (mountedRef.current) {
        setState({ address, chainId, balance: null, isConnecting: false, error: null });
        updateBalance(address);
      }
    } catch (err: any) {
      if (mountedRef.current) {
        setState((prev) => ({
          ...prev,
          isConnecting: false,
          error: err.code === 4001 ? "Connection rejected by user" : (err.message || "Failed to connect"),
        }));
      }
    }
  }, [updateBalance]);

  const disconnect = useCallback(() => {
    setState({ address: null, chainId: null, balance: null, isConnecting: false, error: null });
  }, []);

  const switchChain = useCallback(async (chain: string) => {
    if (!window.ethereum) return false;
    const config = CHAIN_CONFIG[chain];
    if (!config) return false;

    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: config.chainId }],
      });
      return true;
    } catch (switchError: any) {
      if (switchError.code === 4902) {
        try {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [config],
          });
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }
  }, []);

  useEffect(() => {
    if (!window.ethereum) return;

    const handleAccountsChanged = (accounts: string[]) => {
      if (!mountedRef.current) return;
      if (accounts.length === 0) {
        disconnect();
      } else {
        setState((prev) => ({ ...prev, address: accounts[0] }));
        updateBalance(accounts[0]);
      }
    };

    const handleChainChanged = (chainIdHex: string) => {
      if (!mountedRef.current) return;
      const chainId = parseInt(chainIdHex, 16);
      setState((prev) => ({ ...prev, chainId }));
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);

    if (window.ethereum.selectedAddress) {
      const addr = window.ethereum.selectedAddress;
      window.ethereum.request({ method: "eth_chainId" }).then((chainIdHex: string) => {
        if (!mountedRef.current) return;
        setState({ address: addr, chainId: parseInt(chainIdHex, 16), balance: null, isConnecting: false, error: null });
        updateBalance(addr);
      });
    }

    return () => {
      if (window.ethereum) {
        window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
        window.ethereum.removeListener("chainChanged", handleChainChanged);
      }
    };
  }, [disconnect, updateBalance]);

  const chainName = state.chainId ? getChainName(state.chainId) : null;

  return {
    ...state,
    isConnected: !!state.address,
    chainName,
    nativeSymbol: chainName ? getNativeSymbol(chainName) : "ETH",
    connect,
    disconnect,
    switchChain,
    refreshBalance: () => { if (state.address) updateBalance(state.address); },
  };
}
