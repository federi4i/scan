const RPC_ENDPOINTS: Record<string, string> = {
  ethereum: "https://ethereum-rpc.publicnode.com",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  bsc: "https://bsc-rpc.publicnode.com",
  arbitrum: "https://arbitrum-one-rpc.publicnode.com",
  optimism: "https://optimism-rpc.publicnode.com",
  avalanche: "https://avalanche-c-chain-rpc.publicnode.com",
  base: "https://base-rpc.publicnode.com",
};

const TOKENS: Record<string, Array<{ symbol: string; address: string; decimals: number }>> = {
  ethereum: [
    { symbol: "WETH", address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", decimals: 18 },
    { symbol: "USDC", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
    { symbol: "USDT", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
    { symbol: "DAI", address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", decimals: 18 },
    { symbol: "WBTC", address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", decimals: 8 },
    { symbol: "LINK", address: "0x514910771AF9Ca656af840dff83E8264EcF986CA", decimals: 18 },
    { symbol: "UNI", address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", decimals: 18 },
    { symbol: "AAVE", address: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", decimals: 18 },
    { symbol: "stETH", address: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", decimals: 18 },
  ],
  polygon: [
    { symbol: "WMATIC", address: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", decimals: 18 },
    { symbol: "USDC", address: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174", decimals: 6 },
    { symbol: "USDT", address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", decimals: 6 },
    { symbol: "WETH", address: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", decimals: 18 },
    { symbol: "DAI", address: "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063", decimals: 18 },
  ],
  bsc: [
    { symbol: "WBNB", address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", decimals: 18 },
    { symbol: "BUSD", address: "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56", decimals: 18 },
    { symbol: "USDT", address: "0x55d398326f99059fF775485246999027B3197955", decimals: 18 },
    { symbol: "USDC", address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18 },
  ],
  arbitrum: [
    { symbol: "WETH", address: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", decimals: 18 },
    { symbol: "USDC", address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 },
    { symbol: "USDT", address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 },
    { symbol: "ARB", address: "0x912CE59144191C1204E64559FE8253a0e49E6548", decimals: 18 },
  ],
  optimism: [
    { symbol: "WETH", address: "0x4200000000000000000000000000000000000006", decimals: 18 },
    { symbol: "USDC", address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", decimals: 6 },
    { symbol: "OP", address: "0x4200000000000000000000000000000000000042", decimals: 18 },
  ],
  avalanche: [
    { symbol: "WAVAX", address: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7", decimals: 18 },
    { symbol: "USDC", address: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E", decimals: 6 },
    { symbol: "USDT", address: "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7", decimals: 6 },
  ],
  base: [
    { symbol: "WETH", address: "0x4200000000000000000000000000000000000006", decimals: 18 },
    { symbol: "USDC", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 },
  ],
};

const BALANCE_OF_SELECTOR = "0x70a08231";

export interface TokenBalance {
  symbol: string;
  address: string;
  balance: string;
  balanceRaw: string;
  decimals: number;
}

export interface ContractBalances {
  contractAddress: string;
  chain: string;
  nativeBalance: string;
  tokens: TokenBalance[];
  totalValueUsd: number | null;
  fetchedAt: number;
}

const balanceCache = new Map<string, { data: ContractBalances; expiry: number }>();
const CACHE_TTL = 60_000;

async function rpcCall(rpcUrl: string, method: string, params: any[]): Promise<any> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
}

function padAddress(addr: string): string {
  return "0x" + addr.replace("0x", "").toLowerCase().padStart(64, "0");
}

function formatBalance(hexValue: string, decimals: number): string {
  if (!hexValue || hexValue === "0x" || hexValue === "0x0") return "0";
  const raw = BigInt(hexValue);
  if (raw === 0n) return "0";
  const divisor = 10n ** BigInt(decimals);
  const whole = raw / divisor;
  const remainder = raw % divisor;
  const remainderStr = remainder.toString().padStart(decimals, "0");
  const significantDecimals = Math.min(decimals, 6);
  const trimmed = remainderStr.slice(0, significantDecimals).replace(/0+$/, "");
  return trimmed ? `${whole}.${trimmed}` : whole.toString();
}

export async function getContractBalances(chain: string, contractAddress: string): Promise<ContractBalances> {
  const cacheKey = `${chain}:${contractAddress.toLowerCase()}`;
  const cached = balanceCache.get(cacheKey);
  if (cached && cached.expiry > Date.now()) return cached.data;

  const rpcUrl = RPC_ENDPOINTS[chain];
  if (!rpcUrl) {
    return { contractAddress, chain, nativeBalance: "0", tokens: [], totalValueUsd: null, fetchedAt: Date.now() };
  }

  const tokens = TOKENS[chain] || [];
  const addr = contractAddress.toLowerCase();

  const nativePromise = rpcCall(rpcUrl, "eth_getBalance", [addr, "latest"]).catch(() => "0x0");

  const tokenPromises = tokens.map(async (token): Promise<TokenBalance | null> => {
    try {
      const data = BALANCE_OF_SELECTOR + padAddress(addr).slice(2);
      const result = await rpcCall(rpcUrl, "eth_call", [{ to: token.address, data }, "latest"]);
      if (!result || result === "0x" || result === "0x0") return null;
      const raw = BigInt(result);
      if (raw === 0n) return null;
      return {
        symbol: token.symbol,
        address: token.address,
        balance: formatBalance(result, token.decimals),
        balanceRaw: raw.toString(),
        decimals: token.decimals,
      };
    } catch {
      return null;
    }
  });

  const [nativeHex, ...tokenResults] = await Promise.all([nativePromise, ...tokenPromises]);

  const nativeBalance = formatBalance(nativeHex, 18);
  const nonZeroTokens = tokenResults.filter((t): t is TokenBalance => t !== null);

  const result: ContractBalances = {
    contractAddress,
    chain,
    nativeBalance,
    tokens: nonZeroTokens,
    totalValueUsd: null,
    fetchedAt: Date.now(),
  };

  balanceCache.set(cacheKey, { data: result, expiry: Date.now() + CACHE_TTL });
  return result;
}
