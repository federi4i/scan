import type { VerifiedFinding } from "./verify-pipeline";
import { generateBountyReport } from "./report-generator";
import type { ForkTestResult } from "./fork-tester";

// ─── Types ──────────────────────────────────────────────────────

export interface BountyProgram {
  name: string;
  platform: "immunefi" | "hackerone" | "code4rena" | "direct";
  url: string;
  maxPayout: string;
  maxPayoutUsd: number;
  contracts: Array<{ address: string; chain: string }>;
  /** Keywords for fuzzy matching contract names */
  keywords: string[];
  submissionUrl: string;
  active: boolean;
}

export interface BountySubmission {
  program: BountyProgram;
  report: string;
  format: "immunefi" | "hackerone" | "code4rena" | "direct";
  submissionUrl: string;
  readyToSubmit: boolean;
  estimatedPayout: string;
  contractAddress: string;
  chain: string;
  verifiedFindings: number;
  totalFindings: number;
}

// ─── Bounty Program Registry ────────────────────────────────────
// 20+ major programs with real submission URLs and contract addresses

const BOUNTY_REGISTRY: BountyProgram[] = [
  {
    name: "Aave",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/aave/",
    maxPayout: "$250,000",
    maxPayoutUsd: 250000,
    contracts: [
      { address: "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2", chain: "ethereum" },
      { address: "0x7d2768dE32b0b80b7a3454c06BdAc94A69DDc7A9", chain: "ethereum" },
      { address: "0x794a61358D6845594F94dc1DB02A252b5b4814aD", chain: "arbitrum" },
      { address: "0x794a61358D6845594F94dc1DB02A252b5b4814aD", chain: "polygon" },
      { address: "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5", chain: "base" },
    ],
    keywords: ["aave", "atoken", "aavev2", "aavev3", "lending pool", "aaveprotocol"],
    submissionUrl: "https://immunefi.com/bounty/aave/",
    active: true,
  },
  {
    name: "Uniswap",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/uniswap/",
    maxPayout: "$150,000",
    maxPayoutUsd: 150000,
    contracts: [
      { address: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D", chain: "ethereum" },
      { address: "0xE592427A0AEce92De3Edee1F18E0157C05861564", chain: "ethereum" },
      { address: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45", chain: "ethereum" },
      { address: "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD", chain: "ethereum" },
      { address: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f", chain: "ethereum" },
      { address: "0x1F98431c8aD98523631AE4a59f267346ea31F984", chain: "ethereum" },
    ],
    keywords: ["uniswap", "uniswapv2", "uniswapv3", "universal router"],
    submissionUrl: "https://immunefi.com/bounty/uniswap/",
    active: true,
  },
  {
    name: "Compound",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/compound/",
    maxPayout: "$150,000",
    maxPayoutUsd: 150000,
    contracts: [
      { address: "0x3d9819210A31b4961b30EF54bE2aeD79B9c9Cd3B", chain: "ethereum" },
      { address: "0xc3D688B66703497DAA19211EEdff47f25384cdc3", chain: "ethereum" },
      { address: "0xA17581A9E3356d9A858b789D68B4d866e593aE94", chain: "ethereum" },
    ],
    keywords: ["compound", "comptroller", "ctoken", "compoundv3", "comet"],
    submissionUrl: "https://immunefi.com/bounty/compound/",
    active: true,
  },
  {
    name: "GMX",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/gmx/",
    maxPayout: "$50,000",
    maxPayoutUsd: 50000,
    contracts: [
      { address: "0x489ee077994B6658eAfA855C308275EAd8097C4A", chain: "arbitrum" },
      { address: "0xbfd8137f7d1516D3ea5cA83523914859ec47F573", chain: "arbitrum" },
      { address: "0x4277f8F2c384827B5273592FF7CeBd9f2C1ac258", chain: "arbitrum" },
      { address: "0xfc5A1A6EB076a2C7aD06eD22C90d7E710E35ad0a", chain: "arbitrum" },
    ],
    keywords: ["gmx", "glp", "gmxvault", "gmxrouter"],
    submissionUrl: "https://immunefi.com/bounty/gmx/",
    active: true,
  },
  {
    name: "Lido",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/lido/",
    maxPayout: "$250,000",
    maxPayoutUsd: 250000,
    contracts: [
      { address: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", chain: "ethereum" },
      { address: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", chain: "ethereum" },
    ],
    keywords: ["lido", "steth", "wsteth", "lidofinance"],
    submissionUrl: "https://immunefi.com/bounty/lido/",
    active: true,
  },
  {
    name: "MakerDAO",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/makerdao/",
    maxPayout: "$100,000",
    maxPayoutUsd: 100000,
    contracts: [
      { address: "0x35D1b3F3D7966A1DFe207aa4514C12a259A0492B", chain: "ethereum" },
      { address: "0x9759A6Ac90977b93B58547b4A71c78317f391A28", chain: "ethereum" },
      { address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", chain: "ethereum" },
    ],
    keywords: ["maker", "makerdao", "dai", "vat", "daijoin", "dschief"],
    submissionUrl: "https://immunefi.com/bounty/makerdao/",
    active: true,
  },
  {
    name: "Curve Finance",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/curve/",
    maxPayout: "$250,000",
    maxPayoutUsd: 250000,
    contracts: [
      { address: "0xbEbc44782C7dB0a1A60Cb6fe97d0b483032FF1C7", chain: "ethereum" },
      { address: "0xD51a44d3FaE010294C616388b506AcdA1bfAAE46", chain: "ethereum" },
      { address: "0x8dAE6Cb04688C62d939ed9B68d32Bc62e49970b1", chain: "ethereum" },
    ],
    keywords: ["curve", "crvusd", "curvefi", "stableswap", "tricrypto", "3pool"],
    submissionUrl: "https://immunefi.com/bounty/curve/",
    active: true,
  },
  {
    name: "Balancer",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/balancer/",
    maxPayout: "$50,000",
    maxPayoutUsd: 50000,
    contracts: [
      { address: "0xBA12222222228d8Ba445958a75a0704d566BF2C8", chain: "ethereum" },
    ],
    keywords: ["balancer", "balancervault", "weightedpool", "balancerv2"],
    submissionUrl: "https://immunefi.com/bounty/balancer/",
    active: true,
  },
  {
    name: "1inch",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/1inch/",
    maxPayout: "$50,000",
    maxPayoutUsd: 50000,
    contracts: [
      { address: "0x1111111254EEB25477B68fb85Ed929f73A960582", chain: "ethereum" },
      { address: "0x1111111254EEB25477B68fb85Ed929f73A960582", chain: "arbitrum" },
      { address: "0x1111111254EEB25477B68fb85Ed929f73A960582", chain: "polygon" },
      { address: "0x1111111254EEB25477B68fb85Ed929f73A960582", chain: "bsc" },
    ],
    keywords: ["1inch", "1inchv5", "aggregation", "1inchrouter"],
    submissionUrl: "https://immunefi.com/bounty/1inch/",
    active: true,
  },
  {
    name: "Synthetix",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/synthetix/",
    maxPayout: "$75,000",
    maxPayoutUsd: 75000,
    contracts: [],
    keywords: ["synthetix", "snx", "synth", "synthetixv3"],
    submissionUrl: "https://immunefi.com/bounty/synthetix/",
    active: true,
  },
  {
    name: "Yearn Finance",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/yearnfinance/",
    maxPayout: "$200,000",
    maxPayoutUsd: 200000,
    contracts: [],
    keywords: ["yearn", "yvault", "yearnv3", "yfi", "yearnfinance"],
    submissionUrl: "https://immunefi.com/bounty/yearnfinance/",
    active: true,
  },
  {
    name: "Convex Finance",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/convexfinance/",
    maxPayout: "$100,000",
    maxPayoutUsd: 100000,
    contracts: [],
    keywords: ["convex", "cvx", "convexfinance", "baserewardpool"],
    submissionUrl: "https://immunefi.com/bounty/convexfinance/",
    active: true,
  },
  {
    name: "OpenSea",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/opensea/",
    maxPayout: "$25,000",
    maxPayoutUsd: 25000,
    contracts: [
      { address: "0x7Be8076f4EA4A4AD08075C2508e481d6C946D12b", chain: "ethereum" },
      { address: "0x00000000006c3852cbEf3e08E8dF289169EdE581", chain: "ethereum" },
      { address: "0x00000000000001ad428e4906aE43D8F9852d0dD6", chain: "ethereum" },
    ],
    keywords: ["opensea", "seaport", "wyvern"],
    submissionUrl: "https://immunefi.com/bounty/opensea/",
    active: true,
  },
  {
    name: "dYdX",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/dydx/",
    maxPayout: "$100,000",
    maxPayoutUsd: 100000,
    contracts: [],
    keywords: ["dydx", "perpetual", "dydxprotocol"],
    submissionUrl: "https://immunefi.com/bounty/dydx/",
    active: true,
  },
  {
    name: "PancakeSwap",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/pancakeswap/",
    maxPayout: "$75,000",
    maxPayoutUsd: 75000,
    contracts: [
      { address: "0x10ED43C718714eb63d5aA57B78B54704E256024E", chain: "bsc" },
      { address: "0x13f4EA83D0bd40E75C8222255bc855a974568Dd4", chain: "bsc" },
      { address: "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73", chain: "bsc" },
    ],
    keywords: ["pancakeswap", "pancakerouter", "pancakefactory", "cake"],
    submissionUrl: "https://immunefi.com/bounty/pancakeswap/",
    active: true,
  },
  {
    name: "SushiSwap",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/sushiswap/",
    maxPayout: "$40,000",
    maxPayoutUsd: 40000,
    contracts: [
      { address: "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F", chain: "ethereum" },
      { address: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506", chain: "polygon" },
      { address: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506", chain: "arbitrum" },
    ],
    keywords: ["sushiswap", "sushirouter", "sushi", "masterchef"],
    submissionUrl: "https://immunefi.com/bounty/sushiswap/",
    active: true,
  },
  {
    name: "Frax Finance",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/frax/",
    maxPayout: "$100,000",
    maxPayoutUsd: 100000,
    contracts: [
      { address: "0xCBCdF9626bC03E24f779434178A73a0B4bad62eD", chain: "ethereum" },
      { address: "0x5E8422345238F34275888049021821E8E08CAa1f", chain: "ethereum" },
      { address: "0xac3E018457B222d93114458476f3E3416Abbe38F", chain: "ethereum" },
    ],
    keywords: ["frax", "frxeth", "sfrxeth", "fraxfinance"],
    submissionUrl: "https://immunefi.com/bounty/frax/",
    active: true,
  },
  {
    name: "Euler Finance",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/euler/",
    maxPayout: "$50,000",
    maxPayoutUsd: 50000,
    contracts: [],
    keywords: ["euler", "eulerv2", "eulerliquidator"],
    submissionUrl: "https://immunefi.com/bounty/euler/",
    active: true,
  },
  {
    name: "Morpho",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/morpho/",
    maxPayout: "$50,000",
    maxPayoutUsd: 50000,
    contracts: [],
    keywords: ["morpho", "morphoblue", "morphoadaptor"],
    submissionUrl: "https://immunefi.com/bounty/morpho/",
    active: true,
  },
  {
    name: "Stargate Finance",
    platform: "immunefi",
    url: "https://immunefi.com/bounty/stargate/",
    maxPayout: "$50,000",
    maxPayoutUsd: 50000,
    contracts: [],
    keywords: ["stargate", "stargaterouter", "layerzero", "stargatebridge"],
    submissionUrl: "https://immunefi.com/bounty/stargate/",
    active: true,
  },
];

// ─── Functions ──────────────────────────────────────────────────

/**
 * Find a bounty program that covers the given contract
 */
export async function findBountyProgram(
  contractAddress: string,
  chain: string,
  contractName?: string
): Promise<BountyProgram | null> {
  const addrLower = contractAddress.toLowerCase();

  // 1. Exact address match
  for (const program of BOUNTY_REGISTRY) {
    if (!program.active) continue;
    for (const c of program.contracts) {
      if (c.address.toLowerCase() === addrLower && c.chain === chain) {
        return program;
      }
    }
  }

  // 2. Fuzzy match on contract name
  if (contractName) {
    const nameLower = contractName.toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const program of BOUNTY_REGISTRY) {
      if (!program.active) continue;
      for (const keyword of program.keywords) {
        if (nameLower.includes(keyword) || keyword.includes(nameLower)) {
          return program;
        }
      }
    }
  }

  return null;
}

/**
 * Prepare a submission-ready bug bounty report
 */
export async function prepareSubmission(
  findings: VerifiedFinding[],
  program: BountyProgram,
  contractAddress?: string,
  chain?: string
): Promise<BountySubmission> {
  const verifiedCount = findings.filter(f => f.verified).length;
  const highestSeverity = findings[0]?.severity || "Medium";

  // Convert VerifiedFinding[] to ScanFinding[] for report generator
  const scanFindings = findings.map(f => ({
    id: f.id,
    line: f.line,
    type: f.type,
    severity: f.severity,
    description: f.description,
    remediation: f.remediation,
    codeSnippet: f.codeSnippet,
    bountyEstimate: f.bountyEstimate,
  }));

  // Get fork test results for verified findings
  const exploitResults = findings
    .filter(f => f.forkTestResult)
    .map(f => f.forkTestResult as ForkTestResult);

  const format = program.platform === "hackerone" ? "hackerone" : "immunefi";
  const report = generateBountyReport(scanFindings, exploitResults, format);

  // Estimate payout based on severity
  let estimatedPayout = "$0";
  if (verifiedCount > 0) {
    if (highestSeverity === "Critical") {
      estimatedPayout = `Up to ${program.maxPayout}`;
    } else if (highestSeverity === "High") {
      estimatedPayout = `$${Math.floor(program.maxPayoutUsd * 0.4).toLocaleString()} - $${Math.floor(program.maxPayoutUsd * 0.7).toLocaleString()}`;
    } else if (highestSeverity === "Medium") {
      estimatedPayout = `$${Math.floor(program.maxPayoutUsd * 0.1).toLocaleString()} - $${Math.floor(program.maxPayoutUsd * 0.3).toLocaleString()}`;
    } else {
      estimatedPayout = `$${Math.floor(program.maxPayoutUsd * 0.02).toLocaleString()} - $${Math.floor(program.maxPayoutUsd * 0.1).toLocaleString()}`;
    }
  }

  return {
    program,
    report,
    format,
    submissionUrl: program.submissionUrl,
    readyToSubmit: verifiedCount > 0,
    estimatedPayout,
    contractAddress: contractAddress || "",
    chain: chain || "",
    verifiedFindings: verifiedCount,
    totalFindings: findings.length,
  };
}

/**
 * Generate a direct contact email template for contracts without bounty programs
 */
export function generateDirectContactEmail(
  contractAddress: string,
  chain: string,
  findings: VerifiedFinding[],
  contractName?: string
): string {
  const verifiedCount = findings.filter(f => f.verified).length;
  const criticalCount = findings.filter(f => f.severity === "Critical").length;
  const highCount = findings.filter(f => f.severity === "High").length;

  return `Subject: Security Vulnerability Disclosure — ${contractName || contractAddress}

Dear ${contractName || "Protocol"} Security Team,

I am a security researcher writing to responsibly disclose ${findings.length} potential vulnerability(ies) discovered in your smart contract deployed at:

Address: ${contractAddress}
Chain: ${chain}
${verifiedCount > 0 ? `\n⚠️ ${verifiedCount} of these have been VERIFIED as exploitable via fork testing.\n` : ""}
Summary:
- Critical severity: ${criticalCount}
- High severity: ${highCount}
- Total findings: ${findings.length}

I have NOT exploited these vulnerabilities on mainnet. All testing was conducted on local chain forks.

I would appreciate the opportunity to share the full technical report, including:
- Detailed vulnerability descriptions
- Proof-of-concept exploit code
- Fork test results demonstrating exploitability
- Recommended remediations

If you have a bug bounty program or responsible disclosure policy, please direct me to it. Otherwise, I am happy to coordinate disclosure at your convenience.

Best regards,
[Your Name]
[Your Contact]

---
This disclosure follows responsible disclosure practices.
No mainnet exploitation was performed.`;
}

/**
 * Get all registered bounty programs
 */
export function getBountyPrograms(): BountyProgram[] {
  return BOUNTY_REGISTRY.filter(p => p.active);
}
