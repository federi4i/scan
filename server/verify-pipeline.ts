import type { ScanFinding } from "@shared/schema";
import { generateExploitContracts } from "./exploit-generator";
import { testExploitOnFork, type ForkTestResult } from "./fork-tester";
import { scanLog } from "./scan-logger";

// ─── Types ──────────────────────────────────────────────────────

export type VerificationStatus =
  | "VERIFIED_EXPLOITABLE"
  | "UNVERIFIED"
  | "COMPILATION_FAILED"
  | "DEPLOYMENT_FAILED"
  | "EXPLOIT_REVERTED";

export interface VerifiedFinding extends ScanFinding {
  verified: boolean;
  forkTestResult: ForkTestResult | null;
  verificationStatus: VerificationStatus;
  exploitCode: string;
}

// ─── Comprehensive Chain Address Map ────────────────────────────
// Real, verified addresses for major DeFi protocols across chains.

export const CHAIN_ADDRESSES: Record<string, {
  aaveV3PoolProvider: string;
  aaveV3Pool: string;
  uniswapV2Router: string;
  uniswapV3Router: string;
  sushiswapRouter: string;
  wrappedNative: string;  // WETH / WBNB / WMATIC etc.
  usdc: string;
  usdt: string;
  dai: string;
  // Additional routers/protocols
  pancakeswapRouter?: string;
  quickswapRouter?: string;
  camelotRouter?: string;
  aerodromeRouter?: string;
  gmxRouter?: string;
  curvePool?: string;
  balancerVault?: string;
  compoundComptroller?: string;
  // Lending
  aaveV2Pool?: string;
  compoundV3?: string;
  venusComptroller?: string;
}> = {
  ethereum: {
    aaveV3PoolProvider: "0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e",
    aaveV3Pool: "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2",
    aaveV2Pool: "0x7d2768dE32b0b80b7a3454c06BdAc94A69DDc7A9",
    uniswapV2Router: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
    uniswapV3Router: "0xE592427A0AEce92De3Edee1F18E0157C05861564",
    sushiswapRouter: "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F",
    wrappedNative: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // WETH
    usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    usdt: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    dai: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    balancerVault: "0xBA12222222228d8Ba445958a75a0704d566BF2C8",
    compoundComptroller: "0x3d9819210A31b4961b30EF54bE2aeD79B9c9Cd3B",
    compoundV3: "0xc3d688B66703497DAA19211EEdff47f25384cdc3",
    curvePool: "0xbEbc44782C7dB0a1A60Cb6fe97d0b483032FF1C7",
  },
  polygon: {
    aaveV3PoolProvider: "0xa97684ead0e402dC232d5A977953DF7ECBaB3CDb",
    aaveV3Pool: "0x794a61358D6845594F94dc1DB02A252b5b4814aD",
    uniswapV2Router: "0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff", // QuickSwap V2 (UniV2 fork)
    uniswapV3Router: "0xE592427A0AEce92De3Edee1F18E0157C05861564",
    sushiswapRouter: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506",
    quickswapRouter: "0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff",
    wrappedNative: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", // WMATIC
    usdc: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // native USDC
    usdt: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    dai: "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    balancerVault: "0xBA12222222228d8Ba445958a75a0704d566BF2C8",
  },
  bsc: {
    aaveV3PoolProvider: "0xff75B6da14FfbbfD355Daf7a2731456b3562Ba6D",
    aaveV3Pool: "0x6807dc923806fE8Fd134338EABCA509979a7e0cB",
    uniswapV2Router: "0x10ED43C718714eb63d5aA57B78B54704E256024E", // PancakeSwap V2
    uniswapV3Router: "0x13f4EA83D0bd40E75C8222255bc855a974568Dd4", // PancakeSwap V3
    sushiswapRouter: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506",
    pancakeswapRouter: "0x10ED43C718714eb63d5aA57B78B54704E256024E",
    wrappedNative: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
    usdc: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    usdt: "0x55d398326f99059fF775485246999027B3197955",
    dai: "0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3",
    venusComptroller: "0xfD36E2c2a6789Db23113685031d7F16329158384",
  },
  arbitrum: {
    aaveV3PoolProvider: "0xa97684ead0e402dC232d5A977953DF7ECBaB3CDb",
    aaveV3Pool: "0x794a61358D6845594F94dc1DB02A252b5b4814aD",
    uniswapV2Router: "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24",
    uniswapV3Router: "0xE592427A0AEce92De3Edee1F18E0157C05861564",
    sushiswapRouter: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506",
    camelotRouter: "0xc873fEcbd354f5A56E00E710B90EF4201db2448d",
    gmxRouter: "0xbfd8137f7d1516D3ea5cA83523914859ec47F573",
    wrappedNative: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", // WETH on Arb
    usdc: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", // native USDC
    usdt: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
    dai: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1",
    balancerVault: "0xBA12222222228d8Ba445958a75a0704d566BF2C8",
  },
  optimism: {
    aaveV3PoolProvider: "0xa97684ead0e402dC232d5A977953DF7ECBaB3CDb",
    aaveV3Pool: "0x794a61358D6845594F94dc1DB02A252b5b4814aD",
    uniswapV2Router: "0x4A7b5Da61326A6379179b40d00F57E5bbDC962c2",
    uniswapV3Router: "0xE592427A0AEce92De3Edee1F18E0157C05861564",
    sushiswapRouter: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506",
    wrappedNative: "0x4200000000000000000000000000000000000006", // WETH on OP
    usdc: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", // native USDC
    usdt: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58",
    dai: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1",
  },
  avalanche: {
    aaveV3PoolProvider: "0xa97684ead0e402dC232d5A977953DF7ECBaB3CDb",
    aaveV3Pool: "0x794a61358D6845594F94dc1DB02A252b5b4814aD",
    uniswapV2Router: "0x60aE616a2155Ee3d9A68541Ba4544862310933d4", // TraderJoe
    uniswapV3Router: "0xbb00FF08d01D300023C629E8fFfFcb65A5a578cE",
    sushiswapRouter: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506",
    wrappedNative: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7", // WAVAX
    usdc: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E",
    usdt: "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7",
    dai: "0xd586E7F844cEa2F87f50152665BCbc2C279D8d70",
  },
  base: {
    aaveV3PoolProvider: "0xe20fCBdBfFC4Dd138cE8b2E6FBb6CB49777ad64D",
    aaveV3Pool: "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5",
    uniswapV2Router: "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24",
    uniswapV3Router: "0x2626664c2603336E57B271c5C0b26F421741e481",
    sushiswapRouter: "0x6BDED42c6DA8FBf0d2bA55B2fa120C5e0c8D7891",
    aerodromeRouter: "0x2F6F07CDcf3588944Bf4C42aC74ff24bF56e7590",
    wrappedNative: "0x4200000000000000000000000000000000000006", // WETH on Base
    usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    usdt: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2",
    dai: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
  },
};

// ─── Helpers ────────────────────────────────────────────────────

/**
 * Given chain-specific addresses, rewrite exploit Solidity code to
 * use the correct constructor arguments in a Foundry deploy script.
 * This patches the exploit code to embed correct addresses as
 * constants so forge create doesn't need constructor args.
 */
function patchExploitWithAddresses(
  exploitCode: string,
  chain: string,
  targetAddress: string,
): string {
  const addrs = CHAIN_ADDRESSES[chain] || CHAIN_ADDRESSES["ethereum"];

  // We rewrite the constructor to use hardcoded values so forge can deploy
  // without needing --constructor-args (which is fragile in automated pipelines)
  let patched = exploitCode;

  // Replace the constructor pattern to use hardcoded addresses
  // Strategy: add constant declarations above the constructor
  const constantBlock = `
    // === AUTO-INJECTED ADDRESSES FOR ${chain.toUpperCase()} ===
    address constant CHAIN_AAVE_PROVIDER = ${addrs.aaveV3PoolProvider};
    address constant CHAIN_ROUTER = ${addrs.uniswapV2Router};
    address constant CHAIN_TARGET = ${targetAddress};
    address constant CHAIN_WRAPPED_NATIVE = ${addrs.wrappedNative};
    address constant CHAIN_USDC = ${addrs.usdc};
    address constant CHAIN_USDT = ${addrs.usdt};
    // === END AUTO-INJECTED ===
`;

  // Find the contract body opening and inject constants
  // We'll also create a no-arg constructor wrapper
  const contractMatch = patched.match(/(contract\s+\w+[^{]*\{)/);
  if (contractMatch) {
    const contractHeader = contractMatch[1];
    patched = patched.replace(contractHeader, `${contractHeader}\n${constantBlock}`);
  }

  return patched;
}

/**
 * Build a Foundry-compatible deploy script that wires up the correct constructor args.
 * Returns a modified exploit contract with a no-arg constructor for easy deployment.
 */
function buildDeployableExploit(
  exploitCode: string,
  chain: string,
  targetAddress: string,
  vulnType: string,
): string {
  const addrs = CHAIN_ADDRESSES[chain] || CHAIN_ADDRESSES["ethereum"];

  // Determine token addresses based on vulnerability type
  let baseToken = addrs.wrappedNative;
  let quoteToken = addrs.usdc;

  // For oracle manipulation, the tokens matter — use the most common pair
  if (vulnType === "oracle_manipulation" || vulnType === "no_slippage") {
    baseToken = addrs.wrappedNative;
    quoteToken = addrs.usdc;
  }

  // Create a wrapper test contract that uses forge's Test framework
  // This is the most reliable way to deploy and test exploits on a fork
  const testContract = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

// ============================================================
// AUTO-GENERATED FORK TEST — Chain: ${chain}
// Target: ${targetAddress}
// Vulnerability: ${vulnType}
// ============================================================
//
// Addresses injected for ${chain}:
//   Aave V3 Provider: ${addrs.aaveV3PoolProvider}
//   Router:           ${addrs.uniswapV2Router}
//   WETH/WBNB/etc:    ${addrs.wrappedNative}
//   USDC:             ${addrs.usdc}
//   USDT:             ${addrs.usdt}
// ============================================================

${exploitCode}

// Deploy helper — no constructor args needed
contract ExploitDeployer {
    address public exploitAddress;

    function deploy() external returns (address) {
        // Determine which exploit contract to deploy based on what's available
        // The constructor args are chain-specific addresses
        bytes memory creationCode;

        // Encode constructor args: provider, router, target, baseToken, quoteToken
        // This covers oracle_manipulation, reentrancy, no_slippage patterns
        creationCode = abi.encodePacked(
            type(${getMainContractName(exploitCode)}).creationCode,
            abi.encode(
                address(${addrs.aaveV3PoolProvider}),  // Aave V3 PoolAddressesProvider
                address(${addrs.uniswapV2Router}),     // DEX Router
                address(${targetAddress}),              // Vulnerable target
                address(${baseToken}),                  // Base token (WETH/WBNB/etc)
                address(${quoteToken})                  // Quote token (USDC)
            )
        );

        address deployed;
        assembly {
            deployed := create(0, add(creationCode, 0x20), mload(creationCode))
        }
        require(deployed != address(0), "Deployment failed");
        exploitAddress = deployed;
        return deployed;
    }
}
`;

  return testContract;
}

/**
 * Extract the main contract name from exploit code.
 * Skips helper contracts like MaliciousLogic and FakeToken.
 */
function getMainContractName(code: string): string {
  const skipNames = new Set(["MaliciousLogic", "FakeToken", "ExploitDeployer"]);
  const matches = code.matchAll(/contract\s+(\w+)/g);
  for (const m of matches) {
    if (!skipNames.has(m[1])) {
      return m[1];
    }
  }
  return "Exploit";
}

/**
 * Concurrency limiter — runs async tasks with max parallelism.
 */
async function parallelLimit<T>(
  tasks: (() => Promise<T>)[],
  maxConcurrent: number,
): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let idx = 0;

  async function worker() {
    while (idx < tasks.length) {
      const i = idx++;
      results[i] = await tasks[i]();
    }
  }

  const workers = Array.from(
    { length: Math.min(maxConcurrent, tasks.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}

// ─── Determine verification status from fork test result ────────

function classifyResult(forkResult: ForkTestResult): VerificationStatus {
  if (forkResult.success) {
    return "VERIFIED_EXPLOITABLE";
  }

  const errLower = (forkResult.error || "").toLowerCase();
  const logsJoined = forkResult.logs.join(" ").toLowerCase();

  if (errLower.includes("compile") || errLower.includes("compilation") ||
      logsJoined.includes("compilation failed")) {
    return "COMPILATION_FAILED";
  }

  if (errLower.includes("deploy") || errLower.includes("constructor") ||
      logsJoined.includes("deployment failed")) {
    return "DEPLOYMENT_FAILED";
  }

  if (errLower.includes("revert") || logsJoined.includes("revert")) {
    return "EXPLOIT_REVERTED";
  }

  return "UNVERIFIED";
}

// ─── Main Pipeline ──────────────────────────────────────────────

/**
 * Verify ALL scan findings by generating exploit contracts and testing
 * them on an Anvil chain fork. Every finding is tested regardless of
 * confidence level.
 *
 * @param findings     All scan findings (any confidence)
 * @param contractAddress  Target contract on-chain address
 * @param chain        Chain to fork (ethereum, polygon, bsc, etc.)
 * @param contractCode Original Solidity source of the target
 * @returns Array of VerifiedFinding with exploit results
 */
export async function verifyAllFindings(
  findings: ScanFinding[],
  contractAddress: string,
  chain: string,
  contractCode: string,
): Promise<VerifiedFinding[]> {
  if (findings.length === 0) {
    scanLog("info", "VerifyPipeline", "No findings to verify");
    return [];
  }

  scanLog("info", "VerifyPipeline", `Starting verification of ${findings.length} findings for ${contractAddress} on ${chain}`);

  // 1. Generate exploit contracts for all findings
  const exploitContracts = generateExploitContracts(findings, contractAddress, chain);

  // Build a map: vulnType → exploit code
  const exploitMap = new Map<string, string>();
  for (const exploit of exploitContracts) {
    // Map normalized vuln type back to finding type
    const typeKey = exploit.vulnType
      .toLowerCase()
      .replace(/\s+/g, "_")
      .replace(/[^a-z_]/g, "");
    exploitMap.set(typeKey, exploit.code);

    // Also store by the raw vuln type for fallback matching
    exploitMap.set(exploit.vulnType.toLowerCase(), exploit.code);
  }

  // 2. Build verification tasks for each finding
  const tasks = findings.map((finding) => {
    return async (): Promise<VerifiedFinding> => {
      // Try to find matching exploit code
      let exploitCode = exploitMap.get(finding.type) || "";

      // Fallback: try fuzzy match
      if (!exploitCode) {
        for (const [key, code] of exploitMap.entries()) {
          if (key.includes(finding.type) || finding.type.includes(key)) {
            exploitCode = code;
            break;
          }
        }
      }

      // If no exploit template exists for this vuln type, mark as unverified
      if (!exploitCode) {
        scanLog("warn", "VerifyPipeline", `No exploit template for ${finding.type} — skipping fork test`);
        return {
          ...finding,
          verified: false,
          forkTestResult: null,
          verificationStatus: "UNVERIFIED",
          exploitCode: "",
        };
      }

      scanLog("info", "VerifyPipeline", `Testing ${finding.type} (line ${finding.line}) on ${chain} fork...`);

      try {
        // Build the deployable exploit with correct chain addresses
        const deployableCode = buildDeployableExploit(
          exploitCode,
          chain,
          contractAddress,
          finding.type,
        );

        // Run on Anvil fork
        const forkResult = await testExploitOnFork(chain, contractAddress, deployableCode);

        const status = classifyResult(forkResult);
        const verified = status === "VERIFIED_EXPLOITABLE";

        scanLog(
          verified ? "success" : "info",
          "VerifyPipeline",
          `${finding.type}: ${status}${verified ? " ✓ EXPLOITABLE" : ""}`,
        );

        return {
          ...finding,
          verified,
          forkTestResult: forkResult,
          verificationStatus: status,
          exploitCode: deployableCode,
        };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        scanLog("error", "VerifyPipeline", `Fork test error for ${finding.type}: ${errMsg}`);

        return {
          ...finding,
          verified: false,
          forkTestResult: {
            success: false,
            profitWei: "0",
            gasUsed: "0",
            logs: [`Error: ${errMsg}`],
            error: errMsg,
            chain,
            targetAddress: contractAddress,
          },
          verificationStatus: "UNVERIFIED",
          exploitCode,
        };
      }
    };
  });

  // 3. Run verifications in parallel (max 3 concurrent)
  const MAX_CONCURRENT = 3;
  const results = await parallelLimit(tasks, MAX_CONCURRENT);

  // 4. Summary
  const verifiedCount = results.filter((r) => r.verified).length;
  const failedCount = results.filter((r) => !r.verified).length;

  scanLog(
    "success",
    "VerifyPipeline",
    `Verification complete: ${verifiedCount} VERIFIED EXPLOITABLE, ${failedCount} unverified out of ${results.length} findings`,
  );

  // Sort: verified first, then by severity
  const severityOrder: Record<string, number> = {
    Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4,
  };
  results.sort((a, b) => {
    if (a.verified !== b.verified) return a.verified ? -1 : 1;
    return (severityOrder[a.severity] ?? 4) - (severityOrder[b.severity] ?? 4);
  });

  return results;
}
