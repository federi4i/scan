import { randomUUID } from "crypto";
import type { Opportunity } from "@shared/schema";

const DEX_PAIRS = [
  { pair: "WETH-USDC", basePrice: 3200 },
  { pair: "WETH-USDT", basePrice: 3198 },
  { pair: "WBTC-WETH", basePrice: 21.5 },
  { pair: "LINK-WETH", basePrice: 0.0045 },
  { pair: "UNI-WETH", basePrice: 0.003 },
  { pair: "AAVE-WETH", basePrice: 0.035 },
  { pair: "ARB-WETH", basePrice: 0.0003 },
  { pair: "MATIC-USDC", basePrice: 0.52 },
];

const DEXES = [
  "Uniswap V3",
  "Uniswap V2",
  "SushiSwap",
  "Curve",
  "PancakeSwap",
  "Balancer",
  "1inch",
];

const CHAINS: Array<"ethereum" | "polygon" | "bsc" | "arbitrum"> = [
  "ethereum",
  "polygon",
  "bsc",
  "arbitrum",
];

const FLASH_LOAN_FEES: Record<string, number> = {
  ethereum: 0.0009,
  polygon: 0.0009,
  bsc: 0.00025,
  arbitrum: 0.0009,
};

function randomFloat(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateOpportunities(count: number = 8): Opportunity[] {
  const opportunities: Opportunity[] = [];

  for (let i = 0; i < count; i++) {
    const pairData = pickRandom(DEX_PAIRS);
    const chain = pickRandom(CHAINS);
    const dexBuy = pickRandom(DEXES);
    let dexSell = pickRandom(DEXES);
    while (dexSell === dexBuy) {
      dexSell = pickRandom(DEXES);
    }

    const spreadPercent = randomFloat(0.15, 1.2);
    const buyPrice = pairData.basePrice * (1 - spreadPercent / 200);
    const sellPrice = pairData.basePrice * (1 + spreadPercent / 200);

    const capitalAmounts = [10000, 25000, 50000, 100000, 250000];
    const requiredCapital = pickRandom(capitalAmounts);
    const flashLoanFee = requiredCapital * FLASH_LOAN_FEES[chain];
    const gasCost = chain === "ethereum" ? randomFloat(15, 50) : randomFloat(0.1, 2);
    const grossProfit = requiredCapital * (spreadPercent / 100);
    const netProfit = grossProfit - flashLoanFee - gasCost;

    if (netProfit > 10) {
      const riskScore = Math.floor(
        20 +
          (chain === "ethereum" ? 10 : 0) +
          (requiredCapital > 100000 ? 15 : 0) +
          randomFloat(0, 20)
      );

      opportunities.push({
        id: randomUUID(),
        chain,
        dexBuy,
        dexSell,
        tokenPair: pairData.pair,
        buyPrice: parseFloat(buyPrice.toFixed(4)),
        sellPrice: parseFloat(sellPrice.toFixed(4)),
        profitPercent: parseFloat(spreadPercent.toFixed(3)),
        requiredCapital,
        flashLoanFee: parseFloat(flashLoanFee.toFixed(2)),
        netProfit: parseFloat(netProfit.toFixed(2)),
        riskScore: Math.min(100, riskScore),
        timestamp: Date.now(),
      });
    }
  }

  return opportunities.sort((a, b) => b.netProfit - a.netProfit);
}
