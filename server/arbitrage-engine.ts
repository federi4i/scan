import { randomUUID } from "crypto";

const RPC_URLS: Record<string, string> = {
  ethereum: "https://ethereum-rpc.publicnode.com",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  bsc: "https://bsc-rpc.publicnode.com",
  arbitrum: "https://arbitrum-one-rpc.publicnode.com",
  base: "https://mainnet.base.org",   // ← ADDED
};

const DEX_ROUTERS: Record<string, Record<string, string>> = {
  ethereum: {
    "Uniswap V2": "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
    "SushiSwap": "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F",
  },
  polygon: {
    "QuickSwap": "0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff",
    "SushiSwap": "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506",
  },
  bsc: {
    "PancakeSwap": "0x10ED43C718714eb63d5aA57B78B54704E256024E",
  },
  arbitrum: {
    "SushiSwap": "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506",
  },
};

const TOKEN_ADDRESSES: Record<string, Record<string, string>> = {
  ethereum: {
    WETH: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    DAI: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    WBTC: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
    LINK: "0x514910771AF9Ca656af840dff83E8264EcF986CA",
    UNI: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
  },
  polygon: {
    WMATIC: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    WETH: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619",
    USDC: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174",
    USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
  },
  bsc: {
    WBNB: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    USDT: "0x55d398326f99059fF775485246999027B3197955",
    BUSD: "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56",
    USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
  },
  arbitrum: {
    WETH: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
    USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
    LINK: "0xf97f4df75117a78c1A5a0DBb814Af92458539FB4",
  },
};

const TOKEN_DECIMALS: Record<string, number> = {
  WETH: 18, WBTC: 8, USDC: 6, USDT: 6, DAI: 18, LINK: 18, UNI: 18,
  WMATIC: 18, WBNB: 18, BUSD: 18, ARB: 18,
};

const ARBITRAGE_PAIRS: Array<{ base: string; quote: string; chains: string[] }> = [
  { base: "WETH", quote: "USDC", chains: ["ethereum", "polygon", "arbitrum"] },
  { base: "WETH", quote: "USDT", chains: ["ethereum", "polygon", "arbitrum"] },
  { base: "WBTC", quote: "USDC", chains: ["ethereum"] },
  { base: "WBTC", quote: "WETH", chains: ["ethereum"] },
  { base: "LINK", quote: "WETH", chains: ["ethereum", "arbitrum"] },
  { base: "UNI", quote: "WETH", chains: ["ethereum"] },
  { base: "WMATIC", quote: "USDC", chains: ["polygon"] },
  { base: "WBNB", quote: "USDT", chains: ["bsc"] },
  { base: "WBNB", quote: "BUSD", chains: ["bsc"] },
];

const GET_AMOUNTS_OUT_SIG = "0xd06ca61f";

function encodeGetAmountsOut(amountIn: bigint, path: string[]): string {
  const amountHex = amountIn.toString(16).padStart(64, "0");
  const offsetHex = (64).toString(16).padStart(64, "0");
  const lengthHex = path.length.toString(16).padStart(64, "0");
  const pathHex = path.map((addr) => addr.toLowerCase().replace("0x", "").padStart(64, "0")).join("");
  return GET_AMOUNTS_OUT_SIG + amountHex + offsetHex + lengthHex + pathHex;
}

function decodeAmountsOut(hex: string): bigint[] {
  const data = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (data.length < 128) return [];
  const count = parseInt(data.slice(64, 128), 16);
  const amounts: bigint[] = [];
  for (let i = 0; i < count; i++) {
    const start = 128 + i * 64;
    const chunk = data.slice(start, start + 64);
    if (chunk.length === 64) {
      amounts.push(BigInt("0x" + chunk));
    }
  }
  return amounts;
}

async function rpcCall(rpcUrl: string, to: string, data: string): Promise<string | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_call",
        params: [{ to, data }, "latest"],
      }),
      signal: AbortSignal.timeout(8000),
    });
    const json = await res.json();
    if (json.error) return null;
    return json.result;
  } catch {
    return null;
  }
}

async function getGasPrice(chain: string): Promise<number> {
  const rpc = RPC_URLS[chain];
  if (!rpc) return 30;
  try {
    const res = await fetch(rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_gasPrice", params: [] }),
      signal: AbortSignal.timeout(5000),
    });
    const json = await res.json();
    return Number(BigInt(json.result)) / 1e9;
  } catch {
    return chain === "ethereum" ? 30 : chain === "bsc" ? 3 : 0.1;
  }
}

export interface OnChainQuote {
  dex: string;
  chain: string;
  router: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string;
  amountInHuman: number;
  amountOutHuman: number;
  pricePerToken: number;
  timestamp: number;
}

export interface ArbitrageOpportunity {
  id: string;
  chain: string;
  tokenPair: string;
  buyDex: string;
  sellDex: string;
  buyRouter: string;
  sellRouter: string;
  tokenInAddress: string;
  tokenOutAddress: string;
  buyPrice: number;
  sellPrice: number;
  spreadPercent: number;
  inputAmount: number;
  estimatedProfit: number;
  gasCostUsd: number;
  netProfit: number;
  riskScore: number;
  buyQuote: OnChainQuote;
  sellQuote: OnChainQuote;
  timestamp: number;
  onChain: boolean;
}

const APPROX_USD_PRICES: Record<string, number> = {
  WETH: 2000, WBTC: 68000, USDC: 1, USDT: 1, DAI: 1,
  LINK: 9, UNI: 4, WMATIC: 0.5, WBNB: 600, BUSD: 1, ARB: 0.1,
};

async function getOnChainQuotes(
  chain: string,
  tokenInSymbol: string,
  tokenOutSymbol: string,
  capitalUsd: number
): Promise<OnChainQuote[]> {
  const rpc = RPC_URLS[chain];
  const routers = DEX_ROUTERS[chain];
  const tokens = TOKEN_ADDRESSES[chain];
  if (!rpc || !routers || !tokens) return [];

  const tokenInAddr = tokens[tokenInSymbol];
  const tokenOutAddr = tokens[tokenOutSymbol];
  if (!tokenInAddr || !tokenOutAddr) return [];

  const decimalsIn = TOKEN_DECIMALS[tokenInSymbol] || 18;
  const decimalsOut = TOKEN_DECIMALS[tokenOutSymbol] || 18;

  const approxPrice = APPROX_USD_PRICES[tokenInSymbol] || 1;
  const tokenAmount = capitalUsd / approxPrice;
  const amountInWei = BigInt(Math.floor(tokenAmount * 10 ** decimalsIn));
  if (amountInWei <= BigInt(0)) return [];

  const callData = encodeGetAmountsOut(amountInWei, [tokenInAddr, tokenOutAddr]);

  const quotes: OnChainQuote[] = [];
  const promises = Object.entries(routers).map(async ([dexName, routerAddr]) => {
    const result = await rpcCall(rpc, routerAddr, callData);
    if (!result || result === "0x") return;

    const amounts = decodeAmountsOut(result);
    if (amounts.length < 2) return;

    const amountOut = amounts[1];
    const amountOutHuman = Number(amountOut) / 10 ** decimalsOut;

    if (amountOutHuman > 0) {
      quotes.push({
        dex: dexName,
        chain,
        router: routerAddr,
        tokenIn: tokenInAddr,
        tokenOut: tokenOutAddr,
        amountIn: amountInWei.toString(),
        amountOut: amountOut.toString(),
        amountInHuman: tokenAmount,
        amountOutHuman,
        pricePerToken: amountOutHuman / tokenAmount,
        timestamp: Date.now(),
      });
    }
  });

  await Promise.allSettled(promises);
  console.log(`[Arbitrage] ${chain} ${tokenInSymbol}->${tokenOutSymbol} ($${capitalUsd}): ${quotes.length} quotes from ${Object.keys(routers).length} DEXes`);
  return quotes;
}

interface ArbitrageConfig {
  minProfitUsd: number;
  maxGasGwei: number;
  slippagePercent: number;
  capitalAmounts: number[];
  chains: string[];
}

const DEFAULT_CONFIG: ArbitrageConfig = {
  minProfitUsd: 1,
  maxGasGwei: 100,
  slippagePercent: 0.5,
  capitalAmounts: [100, 500, 1000, 5000],
  chains: ["ethereum", "polygon", "arbitrum", "bsc"],
};

let scanHistory: ArbitrageOpportunity[] = [];
let tradeHistory: Array<{
  id: string;
  opportunityId: string;
  txHash: string;
  status: "pending" | "success" | "failed" | "reverted";
  chain: string;
  tokenPair: string;
  dexBuy: string;
  dexSell: string;
  amountIn: number;
  amountOut: number;
  profit: number;
  gasCost: number;
  timestamp: number;
  blockNumber?: number;
  walletAddress: string;
}> = [];
let totalProfitUsd = 0;
let totalTradesExecuted = 0;
let totalGasSpent = 0;

export async function scanForArbitrage(config?: Partial<ArbitrageConfig>): Promise<ArbitrageOpportunity[]> {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const opportunities: ArbitrageOpportunity[] = [];

  const gasPrices: Record<string, number> = {};
  await Promise.allSettled(
    cfg.chains.map(async (chain) => {
      gasPrices[chain] = await getGasPrice(chain);
    })
  );

  for (const pair of ARBITRAGE_PAIRS) {
    for (const chain of pair.chains) {
      if (!cfg.chains.includes(chain)) continue;
      const gasGwei = gasPrices[chain] || 30;
      if (gasGwei > cfg.maxGasGwei) continue;

      for (const capital of cfg.capitalAmounts) {
        const quotes = await getOnChainQuotes(chain, pair.base, pair.quote, capital);
        if (quotes.length < 2) continue;

        for (let i = 0; i < quotes.length; i++) {
          for (let j = 0; j < quotes.length; j++) {
            if (i === j) continue;

            const buyQuote = quotes[i];
            const sellQuote = quotes[j];

            if (sellQuote.pricePerToken <= buyQuote.pricePerToken) continue;

            const spread = ((sellQuote.pricePerToken - buyQuote.pricePerToken) / buyQuote.pricePerToken) * 100;
            if (spread < 0.01 || spread > 10) continue;

            const grossProfit = capital * (spread / 100);
            const gasEstimate = 300000;
            const gasCostEth = (gasGwei * gasEstimate) / 1e9;
            const ethPrice = chain === "bsc" ? 600 : chain === "polygon" ? 0.5 : 2000;
            const gasCostUsd = gasCostEth * ethPrice;
            const netProfit = grossProfit - gasCostUsd;

            if (netProfit < cfg.minProfitUsd) continue;

            const riskScore = Math.min(100, Math.floor(
              20 +
              (chain === "ethereum" ? 15 : 0) +
              (capital > 5000 ? 10 : 0) +
              (spread < 0.1 ? 25 : spread < 0.5 ? 15 : 5) +
              (gasGwei > 50 ? 10 : 0) +
              Math.random() * 10
            ));

            opportunities.push({
              id: randomUUID(),
              chain,
              tokenPair: `${pair.base}-${pair.quote}`,
              buyDex: buyQuote.dex,
              sellDex: sellQuote.dex,
              buyRouter: buyQuote.router,
              sellRouter: sellQuote.router,
              tokenInAddress: buyQuote.tokenIn,
              tokenOutAddress: buyQuote.tokenOut,
              buyPrice: buyQuote.pricePerToken,
              sellPrice: sellQuote.pricePerToken,
              spreadPercent: parseFloat(spread.toFixed(4)),
              inputAmount: capital,
              estimatedProfit: parseFloat(grossProfit.toFixed(2)),
              gasCostUsd: parseFloat(gasCostUsd.toFixed(2)),
              netProfit: parseFloat(netProfit.toFixed(2)),
              riskScore,
              buyQuote,
              sellQuote,
              timestamp: Date.now(),
              onChain: true,
            });
          }
        }
      }
    }
  }

  opportunities.sort((a, b) => b.netProfit - a.netProfit);
  const top = opportunities.slice(0, 25);
  scanHistory = top;
  return top;
}

export function recordTrade(trade: {
  opportunityId: string;
  txHash: string;
  status: "pending" | "success" | "failed" | "reverted";
  chain: string;
  tokenPair: string;
  dexBuy: string;
  dexSell: string;
  amountIn: number;
  amountOut: number;
  profit: number;
  gasCost: number;
  blockNumber?: number;
  walletAddress: string;
}) {
  const entry = { id: randomUUID(), timestamp: Date.now(), ...trade };
  tradeHistory.unshift(entry);
  if (tradeHistory.length > 200) tradeHistory = tradeHistory.slice(0, 200);

  if (trade.status === "success") {
    totalProfitUsd += trade.profit;
    totalTradesExecuted++;
    totalGasSpent += trade.gasCost;
  }

  return entry;
}

export function getTradeHistory() {
  return tradeHistory;
}

export function getArbitrageStats() {
  const successTrades = tradeHistory.filter((t) => t.status === "success");
  const failedTrades = tradeHistory.filter((t) => t.status === "failed" || t.status === "reverted");
  return {
    totalScans: scanHistory.length,
    totalTrades: totalTradesExecuted,
    totalProfit: parseFloat(totalProfitUsd.toFixed(2)),
    totalGasSpent: parseFloat(totalGasSpent.toFixed(2)),
    netProfit: parseFloat((totalProfitUsd - totalGasSpent).toFixed(2)),
    successRate: totalTradesExecuted > 0
      ? parseFloat(((successTrades.length / (successTrades.length + failedTrades.length)) * 100).toFixed(1))
      : 0,
    recentTrades: tradeHistory.slice(0, 20),
    currentOpportunities: scanHistory.length,
  };
}

export function getLastScanResults() {
  return scanHistory;
}
