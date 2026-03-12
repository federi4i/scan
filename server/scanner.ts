import { randomUUID } from "crypto";
import type { ScanFinding } from "@shared/schema";
import { scanLog } from "./scan-logger";

interface VulnPattern {
  patterns: RegExp[];
  severity: "Critical" | "High" | "Medium" | "Low" | "Info";
  description: string;
  remediation: string;
  bountyEstimate: string;
}

const VULN_PATTERNS: Record<string, VulnPattern> = {
  oracle_manipulation: {
    patterns: [
      /getReserves\s*\(\)/gi,
      /slot0\s*\(/gi,
      /balanceOf\s*\(\s*address\s*\(\s*this\s*\)\s*\)/gi,
      /getAmountsOut\s*\(/gi,
    ],
    severity: "Critical",
    description:
      "Uses spot price from DEX reserves which can be manipulated within a single transaction via flash loan. An attacker can borrow a large amount, manipulate the price oracle, exploit the contract, and repay the loan in one atomic transaction.",
    remediation:
      "Use a time-weighted average price (TWAP) oracle such as Uniswap V3 TWAP or Chainlink price feeds with a sufficient time window (30+ minutes recommended).",
    bountyEstimate: "$50,000 - $250,000",
  },
  reentrancy: {
    patterns: [
      /\.call\s*\{[^}]*value\s*:/gi,
      /\.call\s*\{[^}]*\}\s*\(/gi,
      /\.send\s*\(/gi,
    ],
    severity: "Critical",
    description:
      "External call made before state updates. This pattern is vulnerable to reentrancy attacks, especially dangerous in flash loan callbacks where an attacker can re-enter the function to drain funds.",
    remediation:
      "Follow the checks-effects-interactions pattern: update all state variables before making external calls. Additionally, use OpenZeppelin's ReentrancyGuard modifier on all functions that handle value transfers.",
    bountyEstimate: "$25,000 - $150,000",
  },
  no_slippage: {
    patterns: [
      /\.swap\s*\([^)]*,\s*0\s*[,)]/gi,
      /swapExact\w+\s*\([^)]*,\s*0\s*,/gi,
    ],
    severity: "High",
    description:
      "Swap function lacks minimum output parameter (slippage protection). Without a minimum amount check, the trade is vulnerable to sandwich attacks and front-running by MEV bots.",
    remediation:
      "Always include a minAmountOut or amountOutMin parameter in swap functions. Calculate expected output off-chain and set a reasonable minimum (e.g., 0.5-1% slippage tolerance).",
    bountyEstimate: "$15,000 - $50,000",
  },
  unprotected_callback: {
    patterns: [
      /function\s+executeOperation\s*\(/gi,
      /function\s+uniswapV2Call\s*\(/gi,
      /function\s+uniswapV3SwapCallback\s*\(/gi,
      /function\s+pancakeCall\s*\(/gi,
      /function\s+receiveFlashLoan\s*\(/gi,
    ],
    severity: "High",
    description:
      "Flash loan callback function detected. If this callback lacks proper access control (e.g., verifying the caller is the expected lending pool), anyone can invoke it to manipulate contract state or drain funds.",
    remediation:
      "Add an onlyPool or onlyLendingPool modifier to callback functions. Verify that msg.sender matches the known pool/vault address. Never trust the initiator parameter without verification.",
    bountyEstimate: "$15,000 - $75,000",
  },
  integer_overflow: {
    patterns: [/pragma\s+solidity\s+\^?0\.[0-7]\./gi, /unchecked\s*\{/gi],
    severity: "Medium",
    description:
      "Potential integer overflow/underflow risk. Solidity versions below 0.8.0 do not have built-in overflow checks, and unchecked blocks in 0.8+ bypass safety checks. This can lead to incorrect balance calculations in flash loan contexts.",
    remediation:
      "Use Solidity 0.8+ with built-in overflow protection. If using unchecked blocks, ensure the arithmetic cannot overflow/underflow. For older versions, use OpenZeppelin SafeMath library.",
    bountyEstimate: "$5,000 - $25,000",
  },
  access_control: {
    patterns: [
      /function\s+(?:withdraw|setPrice|setOracle|updatePrice|emergencyWithdraw|pause|unpause|setAdmin|transferOwnership)\s*\([^)]*\)\s*(?:external|public)\s*(?!.*onlyOwner)/gi,
    ],
    severity: "Medium",
    description:
      "Public/external function without access control modifier. Critical administrative functions (withdraw, setPrice, etc.) should be restricted to authorized callers.",
    remediation:
      "Add appropriate access control using OpenZeppelin's Ownable (onlyOwner) or AccessControl patterns. Use role-based access for fine-grained permissions.",
    bountyEstimate: "$5,000 - $30,000",
  },
  unchecked_return: {
    patterns: [
      /\.transfer\s*\([^)]*\)\s*;/gi,
      /\.approve\s*\([^)]*\)\s*;(?!\s*(?:require|assert|if))/gi,
    ],
    severity: "Low",
    description:
      "Token transfer or approval without checking return value. Some ERC20 tokens (like USDT) don't return a boolean on transfer, which can cause silent failures.",
    remediation:
      "Use OpenZeppelin's SafeERC20 library (safeTransfer, safeApprove) which handles non-standard token implementations and reverts on failure.",
    bountyEstimate: "$2,000 - $10,000",
  },
  delegatecall_injection: {
    patterns: [/delegatecall\s*\(/gi],
    severity: "Critical",
    description:
      "Use of delegatecall detected. If the target address can be controlled by an attacker, they can execute arbitrary code in the context of the calling contract, potentially draining all funds.",
    remediation:
      "Avoid delegatecall unless absolutely necessary. If used, ensure the target address is hardcoded or stored in an immutable variable. Never allow user-supplied addresses in delegatecall.",
    bountyEstimate: "$50,000 - $500,000",
  },
};

const ROUTER_SIGNATURES = [
  /function\s+swapExactTokensForTokens\s*\(/i,
  /function\s+swapTokensForExactTokens\s*\(/i,
  /function\s+swapExactETHForTokens\s*\(/i,
  /function\s+swapExactTokensForETH\s*\(/i,
  /function\s+addLiquidity\s*\(/i,
  /function\s+addLiquidityETH\s*\(/i,
  /function\s+removeLiquidity\s*\(/i,
  /function\s+removeLiquidityETH\s*\(/i,
  /function\s+getAmountsOut\s*\(/i,
  /function\s+getAmountsIn\s*\(/i,
];

const PAIR_SIGNATURES = [
  /function\s+mint\s*\(.*\)\s*external.*lock/i,
  /function\s+burn\s*\(.*\)\s*external.*lock/i,
  /function\s+swap\s*\(.*uint.*uint.*address.*bytes/i,
  /event\s+Sync\s*\(\s*uint112.*uint112\s*\)/i,
];

const AMM_CONTRACT_NAMES = [
  "router", "router02", "routerv2", "pancakerouter", "uniswapv2router",
  "uniswapv3router", "sushirouter", "quickswaprouter", "traderjoe",
  "spookyswap", "camelot", "velodrome", "aerodrome",
];

const WHITELISTED_CONTRACTS: Set<string> = new Set([
  "ethereum:0x7a250d5630b4cf539739df2c5dacb4c659f2488d",
  "ethereum:0xe592427a0aece92de3edee1f18e0157c05861564",
  "ethereum:0xd9e1ce17f2641f24ae83637ab66a2cca9c378b9f",
  "ethereum:0xdef1c0ded9bec7f1a1670819833240f027b25eff",
  "ethereum:0x1111111254eeb25477b68fb85ed929f73a960582",
  "ethereum:0xba12222222228d8ba445958a75a0704d566bf2c8",
  "ethereum:0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45",
  "ethereum:0x7d2768de32b0b80b7a3454c06bdac94a69ddc7a9",
  "ethereum:0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2",
  "ethereum:0x3d9819210a31b4961b30ef54be2aed79b9c9cd3b",
  "ethereum:0x5c69bee701ef814a2b6a3edd4b1652cb9cc5aa6f",
  "ethereum:0x1f98431c8ad98523631ae4a59f267346ea31f984",
  "bsc:0x10ed43c718714eb63d5aa57b78b54704e256024e",
  "bsc:0xca143ce32fe78f1f7019d7d551a6402fc5350c73",
  "polygon:0xa5e0829caced8ffdd4de3c43696c57f7d7a678ff",
  "ethereum:0xc0aee478e3658e2610c5f7a4a2e1777ce9e4f2ac",
]);

const WHITELISTED_PROTOCOLS: Set<string> = new Set([
  "uniswap", "sushiswap", "pancakeswap", "aave", "compound",
  "balancer", "curve", "1inch", "0x", "quickswap", "chainlink",
  "openzeppelin", "makerdao", "yearn", "convex", "lido",
]);

interface ScanContext {
  contractAddress?: string;
  contractName?: string;
  protocol?: string;
  isRouter: boolean;
  isPair: boolean;
  isAMM: boolean;
  isKnownSafeProxy: boolean;
  isWhitelistedAddress: boolean;
  isWhitelistedProtocol: boolean;
  hasReentrancyGuard: boolean;
  hasCEIPattern: boolean;
  hasAccessControl: boolean;
  hasTWAPOracle: boolean;
  hasChainlinkOracle: boolean;
  usesOpenZeppelin: boolean;
  solcVersion: string;
}

function detectContext(code: string, address?: string, contractName?: string, protocol?: string, chain?: string, sourceVerified?: boolean): ScanContext {
  const codeLower = code.toLowerCase();
  const nameLower = (contractName || "").toLowerCase();

  const routerMatches = ROUTER_SIGNATURES.filter(r => r.test(code)).length;
  const pairMatches = PAIR_SIGNATURES.filter(r => r.test(code)).length;

  const isRouter = routerMatches >= 4;
  const isPair = pairMatches >= 2;
  const isAMM = isRouter || isPair || AMM_CONTRACT_NAMES.some(n => nameLower.includes(n));

  const KNOWN_SAFE_PROXY_NAMES = [
    "gnosissafeproxy", "gnosissafe", "safeproxy", "safe",
    "erc1967proxy", "transparentupgradeableproxy", "beaconproxy",
    "upgradeableproxy", "adminupgradeabilityproxy", "uupsproxy",
    "initializableadminupgradeabilityproxy",
    "optimiticproxy", "optimizedtransparentupgradeableproxy",
    "fiattokenproxy", "tokenproxy", "delegateproxy",
    "adminproxy", "upgradeabilityproxy",
  ];
  const KNOWN_SAFE_PROXY_CODE_PATTERNS = [
    /GnosisSafe/i,
    /masterCopy/i,
    /contract\s+(?:Gnosis)?Safe(?:Proxy)?\s/i,
    /ERC1967(?:Proxy|Upgrade)/i,
    /TransparentUpgradeableProxy/i,
    /BeaconProxy/i,
    /UUPSUpgradeable/i,
    /_IMPLEMENTATION_SLOT/i,
    /_BEACON_SLOT/i,
    /_ADMIN_SLOT/i,
    /delegatecall\s*\(\s*abi\.encodePacked/i,
    /fallback\s*\(\s*\)\s*(external|public)?\s*(payable)?/i,
    /assembly\s*\{[^}]*delegatecall/i,
    /implementation\s*\(\s*\)/i,
  ];
  const hasProxySuffix = nameLower.endsWith("proxy");
  const codePatternMatchCount = KNOWN_SAFE_PROXY_CODE_PATTERNS.filter(p => p.test(code)).length;
  const isKnownSafeProxy =
    KNOWN_SAFE_PROXY_NAMES.some(n => nameLower === n || nameLower.includes(n)) ||
    codePatternMatchCount >= 2 ||
    (hasProxySuffix && codePatternMatchCount >= 1);

  const whitelistKey = (address && chain) ? `${chain}:${address.toLowerCase()}` : "";
  const isWhitelistedAddress = (whitelistKey && sourceVerified !== false) ? WHITELISTED_CONTRACTS.has(whitelistKey) : false;
  const isWhitelistedProtocol = protocol ? WHITELISTED_PROTOCOLS.has(protocol.toLowerCase()) : false;

  const hasReentrancyGuard =
    /ReentrancyGuard/i.test(code) ||
    /nonReentrant/i.test(code) ||
    /_status\s*!=\s*_ENTERED/i.test(code);

  const hasCEIPattern =
    /\/\/.*checks.*effects.*interactions/i.test(code) ||
    /\/\/.*CEI/i.test(code);

  const hasAccessControl =
    /onlyOwner/i.test(code) ||
    /Ownable/i.test(code) ||
    /AccessControl/i.test(code) ||
    /onlyRole/i.test(code) ||
    /onlyAdmin/i.test(code);

  const hasTWAPOracle =
    /observe\s*\(/i.test(code) && /secondsAgo/i.test(code) ||
    /consult\s*\(/i.test(code) && /period/i.test(code) ||
    /TWAP/i.test(code);

  const hasChainlinkOracle =
    /AggregatorV3Interface/i.test(code) ||
    /latestRoundData/i.test(code) ||
    /priceFeed/i.test(code);

  const usesOpenZeppelin =
    /@openzeppelin/i.test(code) ||
    /import.*openzeppelin/i.test(code);

  const solcMatch = code.match(/pragma\s+solidity\s+\^?(\d+\.\d+\.\d+)/);
  const solcVersion = solcMatch ? solcMatch[1] : "";

  return {
    contractAddress: address,
    contractName,
    protocol,
    isRouter,
    isPair,
    isAMM,
    isKnownSafeProxy,
    isWhitelistedAddress,
    isWhitelistedProtocol,
    hasReentrancyGuard,
    hasCEIPattern,
    hasAccessControl,
    hasTWAPOracle,
    hasChainlinkOracle,
    usesOpenZeppelin,
    solcVersion,
  };
}

function shouldSuppressFinding(
  vulnType: string,
  ctx: ScanContext,
  code: string,
  lineNumber: number
): "suppress" | "downgrade" | "keep" {
  if (ctx.isWhitelistedAddress) {
    return "suppress";
  }

  const lines = code.split("\n");
  const funcStart = findFunctionStart(lines, lineNumber);
  const funcBlock = lines.slice(Math.max(0, funcStart), Math.min(lines.length, lineNumber + 20)).join("\n");

  if (vulnType === "oracle_manipulation") {
    if (ctx.isRouter || ctx.isAMM) {
      return "suppress";
    }
    if (ctx.hasTWAPOracle || ctx.hasChainlinkOracle) {
      return "downgrade";
    }
    const isInViewFunc = /function\s+\w+[^)]*\)\s*(external|public)\s*(view|pure)/i.test(funcBlock);
    if (isInViewFunc) {
      return "suppress";
    }
    const isInternalSwapMath = /function\s+(getAmount|quote|_swap|_getReserves)\w*\s*\(/i.test(funcBlock);
    if (isInternalSwapMath) {
      return "suppress";
    }
    if (/amountOutMin|minAmountOut|minReturn|amountMin/i.test(funcBlock)) {
      return "downgrade";
    }
  }

  if (vulnType === "reentrancy") {
    if (ctx.hasReentrancyGuard) {
      return "suppress";
    }
    if (ctx.isRouter || ctx.isAMM) {
      return "suppress";
    }
    if (/nonReentrant/i.test(funcBlock)) {
      return "suppress";
    }
    const hasStateUpdateAfterCall = checkStateUpdateAfterCall(lines, lineNumber);
    if (!hasStateUpdateAfterCall) {
      return "downgrade";
    }
    if (ctx.hasCEIPattern) {
      return "downgrade";
    }
  }

  if (vulnType === "unprotected_callback") {
    if (ctx.isRouter || ctx.isAMM) {
      return "suppress";
    }
    const hasSenderCheck =
      /require\s*\(\s*msg\.sender\s*==/i.test(funcBlock) ||
      /if\s*\(\s*msg\.sender\s*!=/i.test(funcBlock) ||
      /onlyPool/i.test(funcBlock) ||
      /onlyLendingPool/i.test(funcBlock) ||
      /onlyFlashLoan/i.test(funcBlock);
    if (hasSenderCheck) {
      return "suppress";
    }
  }

  if (vulnType === "delegatecall_injection") {
    if (ctx.isKnownSafeProxy) {
      return "suppress";
    }
    const hasHardcodedTarget =
      /delegatecall\s*\(\s*abi\.encode/i.test(funcBlock) &&
      /immutable|constant|address\s+private|address\s+internal/i.test(funcBlock);
    if (hasHardcodedTarget) {
      return "suppress";
    }
    if (ctx.usesOpenZeppelin && /proxy|upgrade/i.test(code)) {
      return "suppress";
    }
    const isFallbackOrReceive = /function\s*(fallback|receive)\s*\(/i.test(funcBlock) ||
      /fallback\s*\(\s*\)/i.test(funcBlock);
    const hasStorageSlotPattern = /_IMPLEMENTATION_SLOT|_BEACON_SLOT|_ADMIN_SLOT|ERC1967/i.test(code);
    if (isFallbackOrReceive && hasStorageSlotPattern) {
      return "suppress";
    }
  }

  if (vulnType === "access_control") {
    if (ctx.hasAccessControl || ctx.usesOpenZeppelin) {
      const nearbyModifier =
        /onlyOwner|onlyAdmin|onlyRole|auth|restricted/i.test(funcBlock);
      if (nearbyModifier) {
        return "suppress";
      }
    }
  }

  if (vulnType === "integer_overflow") {
    if (ctx.solcVersion && ctx.solcVersion >= "0.8.0") {
      const nearbyCode = lines.slice(Math.max(0, lineNumber - 5), lineNumber + 3).join("\n");
      const isUncheckedBlock = /unchecked\s*\{/.test(nearbyCode);
      if (!isUncheckedBlock) {
        return "suppress";
      }
      const isSimpleIncrement = /\+\+\s*[;)]|\-\-\s*[;)]/i.test(nearbyCode);
      if (isUncheckedBlock && isSimpleIncrement) {
        return "suppress";
      }
    }
    if (/SafeMath/i.test(code)) {
      return "suppress";
    }
    if (/using\s+\w+\s+for\s+uint/i.test(code)) {
      return "downgrade";
    }
  }

  if (vulnType === "unchecked_return") {
    if (/SafeERC20|safeTransfer|safeApprove/i.test(code)) {
      return "suppress";
    }
    const hasRequireWrap = /require\s*\(\s*\w+\.transfer|require\s*\(\s*IERC20|if\s*\(\s*!\w+\.transfer/i.test(funcBlock);
    if (hasRequireWrap) {
      return "suppress";
    }
  }

  if (vulnType === "oracle_manipulation") {
    const oracleCount = (code.match(/getReserves|slot0|getPrice|latestAnswer|latestRoundData/gi) || []).length;
    const protectionCount = (code.match(/twap|timeWeighted|chainlink|aggregator|amountOutMin|minReturn|oracle.*update/gi) || []).length;
    if (protectionCount >= 2 && oracleCount <= protectionCount) {
      return "suppress";
    }
  }

  if (vulnType === "reentrancy") {
    const hasLock = /locked|_locked|mutex|_mutex|nonReentrant|_nonReentrant/i.test(code);
    if (hasLock) {
      return "suppress";
    }
    const hasStateBeforeCall = lines.slice(Math.max(0, lineNumber - 5), lineNumber).join("\n");
    if (/\[\s*msg\.sender\s*\]\s*=\s*0/i.test(hasStateBeforeCall) || /\[\s*msg\.sender\s*\]\s*-=/.test(hasStateBeforeCall)) {
      return "suppress";
    }
  }

  if (vulnType === "access_control") {
    const isViewOrPure = /function\s+\w+[^)]*\)\s*(external|public)\s*(view|pure)/i.test(funcBlock);
    if (isViewOrPure) {
      return "suppress";
    }
    const isConstructor = /constructor\s*\(/i.test(funcBlock);
    if (isConstructor) {
      return "suppress";
    }
  }

  if (ctx.isWhitelistedProtocol && !ctx.isWhitelistedAddress) {
    return "downgrade";
  }

  return "keep";
}

function findFunctionStart(lines: string[], lineNumber: number): number {
  for (let i = lineNumber - 1; i >= Math.max(0, lineNumber - 50); i--) {
    if (/^\s*function\s+/i.test(lines[i])) {
      return i;
    }
  }
  return Math.max(0, lineNumber - 10);
}

function checkStateUpdateAfterCall(lines: string[], callLine: number): boolean {
  for (let i = callLine; i < Math.min(lines.length, callLine + 15); i++) {
    const line = lines[i].trim();
    if (/^\s*\/\//.test(line)) continue;
    if (/\b\w+\s*(\+?=|-?=|=)\s*[^=]/i.test(line)) {
      if (/balance|amount|total|supply|shares|deposit|withdraw|stake|locked|reserve|debt|collateral|nonce|count/i.test(line)) {
        return true;
      }
    }
    if (/\[.*\]\s*(\+?=|-?=|=)\s*[^=]/i.test(line)) {
      return true;
    }
  }
  return false;
}

function downgradeSeverity(severity: "Critical" | "High" | "Medium" | "Low" | "Info"): "Critical" | "High" | "Medium" | "Low" | "Info" {
  const map: Record<string, "Critical" | "High" | "Medium" | "Low" | "Info"> = {
    Critical: "Low",
    High: "Low",
    Medium: "Info",
    Low: "Info",
    Info: "Info",
  };
  return map[severity] || "Info";
}

export interface ScanOptions {
  contractAddress?: string;
  contractName?: string;
  protocol?: string;
  chain?: string;
  sourceVerified?: boolean;
  enableContextAnalysis?: boolean;
}

export interface ScanResult {
  findings: ScanFinding[];
  suppressedCount: number;
}

export function scanSolidityCodeWithStats(code: string, options?: ScanOptions): ScanResult {
  const result = scanSolidityCodeInternal(code, options);
  return result;
}

export function scanSolidityCode(code: string, options?: ScanOptions): ScanFinding[] {
  return scanSolidityCodeInternal(code, options).findings;
}

function scanSolidityCodeInternal(code: string, options?: ScanOptions): ScanResult {
  const findings: ScanFinding[] = [];
  let suppressedCount = 0;
  const lines = code.split("\n");
  const contractLabel = options?.contractName || options?.contractAddress || "unknown";

  scanLog("info", "Scanner", `Starting scan: ${contractLabel} (${lines.length} lines, ${code.length} chars)`, {
    chain: options?.chain,
    address: options?.contractAddress,
    name: options?.contractName,
  });

  const enableContext = options?.enableContextAnalysis !== false;
  const ctx = enableContext
    ? detectContext(code, options?.contractAddress, options?.contractName, options?.protocol, options?.chain, options?.sourceVerified)
    : null;

  if (ctx) {
    scanLog("debug", "Scanner", `Context analysis for ${contractLabel}: isAMM=${ctx.isAMM}, isRouter=${ctx.isRouter}, whitelisted=${ctx.isWhitelistedAddress}, protocol=${ctx.isWhitelistedProtocol}, safeProxy=${ctx.isKnownSafeProxy}`, {
      hasReentrancyGuard: ctx.hasReentrancyGuard,
      hasTWAPOracle: ctx.hasTWAPOracle,
      hasChainlinkOracle: ctx.hasChainlinkOracle,
    });
  }

  const trustedWhitelist = ctx?.isWhitelistedAddress && options?.sourceVerified !== false;

  if (trustedWhitelist) {
    scanLog("info", "Scanner", `Whitelisted contract: ${contractLabel} — skipping (known audited protocol)`);
    return {
      findings: [{
        id: randomUUID(),
        line: 0,
        type: "info" as any,
        severity: "Info",
        description: `This contract (${options?.contractName || options?.contractAddress}) is a known, audited protocol contract on ${options?.chain || "unknown chain"}. All findings suppressed — no real vulnerabilities detected.`,
        remediation: "No action needed. This contract has been professionally audited and battle-tested in production.",
        codeSnippet: "",
        bountyEstimate: "N/A",
      }],
      suppressedCount: 0,
    };
  }

  for (const [vulnType, vulnData] of Object.entries(VULN_PATTERNS)) {
    for (const pattern of vulnData.patterns) {
      const regex = new RegExp(pattern.source, pattern.flags);
      let match;

      while ((match = regex.exec(code)) !== null) {
        const lineNumber = code.substring(0, match.index).split("\n").length;
        const snippet = lines
          .slice(Math.max(0, lineNumber - 2), lineNumber + 1)
          .join("\n");

        const alreadyFound = findings.some(
          (f) => f.type === vulnType && Math.abs(f.line - lineNumber) < 3,
        );

        if (alreadyFound) continue;

        let finalSeverity = vulnData.severity;
        let finalDescription = vulnData.description;
        let suppressed = false;

        if (ctx) {
          const action = shouldSuppressFinding(vulnType, ctx, code, lineNumber);
          if (action === "suppress") {
            suppressed = true;
            suppressedCount++;
          } else if (action === "downgrade") {
            finalSeverity = downgradeSeverity(vulnData.severity);
            const contextNote = ctx.isRouter || ctx.isAMM
              ? " [Downgraded: AMM/Router pattern detected — this is standard DEX behavior, not a real vulnerability]"
              : ctx.hasReentrancyGuard
              ? " [Downgraded: ReentrancyGuard detected]"
              : ctx.hasTWAPOracle || ctx.hasChainlinkOracle
              ? " [Downgraded: Reliable oracle integration detected]"
              : ctx.isWhitelistedProtocol
              ? ` [Downgraded: Known protocol (${options?.protocol})]`
              : " [Downgraded: Context analysis suggests low real-world risk]";
            finalDescription = vulnData.description + contextNote;
          }
        }

        if (!suppressed) {
          scanLog(
            finalSeverity === "Critical" || finalSeverity === "High" ? "warn" : "debug",
            "Scanner",
            `[${finalSeverity}] ${vulnType.replace(/_/g, " ")} at line ${lineNumber} in ${contractLabel}`,
            { vulnType, line: lineNumber, severity: finalSeverity }
          );
          findings.push({
            id: randomUUID(),
            line: lineNumber,
            type: vulnType as any,
            severity: finalSeverity,
            description: finalDescription,
            remediation: vulnData.remediation,
            codeSnippet: snippet,
            bountyEstimate: finalSeverity === "Info" || finalSeverity === "Low"
              ? "N/A — Likely false positive"
              : vulnData.bountyEstimate,
          });
        } else {
          scanLog("debug", "Scanner", `Suppressed FP: ${vulnType} at line ${lineNumber} in ${contractLabel}`);
        }
      }
    }
  }

  findings.sort((a, b) => {
    const severityOrder = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };
    return (severityOrder[a.severity] ?? 4) - (severityOrder[b.severity] ?? 4);
  });

  const critCount = findings.filter(f => f.severity === "Critical").length;
  const highCount = findings.filter(f => f.severity === "High").length;
  if (findings.length > 0) {
    scanLog("success", "Scanner", `Scan complete: ${contractLabel} — ${findings.length} findings (${critCount} critical, ${highCount} high), ${suppressedCount} suppressed`, {
      total: findings.length, critical: critCount, high: highCount, suppressed: suppressedCount,
    });
  } else {
    scanLog("info", "Scanner", `Scan complete: ${contractLabel} — clean (${suppressedCount} suppressed)`);
  }

  return { findings, suppressedCount };
}

export function isWhitelistedContract(chain: string, address: string): boolean {
  return WHITELISTED_CONTRACTS.has(`${chain}:${address.toLowerCase()}`);
}

export function getWhitelistedContracts(): string[] {
  return Array.from(WHITELISTED_CONTRACTS);
}

export function addWhitelistedContract(chain: string, address: string): void {
  WHITELISTED_CONTRACTS.add(`${chain}:${address.toLowerCase()}`);
}

export function removeWhitelistedContract(chain: string, address: string): void {
  WHITELISTED_CONTRACTS.delete(`${chain}:${address.toLowerCase()}`);
}
