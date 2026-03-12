import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { fetchAndScanContract, KNOWN_DEFI_CONTRACTS, type FetchedContract } from "./etherscan";
import { seedKnownContracts, startDiscovery, stopDiscovery, onDiscovery, getDiscoveryStatus } from "./contract-discovery";
import { storage } from "./storage";
import type { ScanFinding } from "@shared/schema";
import { scanLog } from "./scan-logger";
import { generateExploitContracts } from "./exploit-generator";
import { isWhitelistedContract } from "./scanner";
import { getContractBalances } from "./token-balances";

const VULNERABLE_CONTRACTS_DIR = path.join(process.cwd(), "vulnerable_contracts");
const DRAINABLE_TARGETS_DIR = path.join(process.cwd(), "drainable_targets");
const CHAINS_TO_CRAWL = ["ethereum", "polygon", "arbitrum", "bsc", "base"];

if (!fs.existsSync(VULNERABLE_CONTRACTS_DIR)) {
  fs.mkdirSync(VULNERABLE_CONTRACTS_DIR, { recursive: true });
}
if (!fs.existsSync(DRAINABLE_TARGETS_DIR)) {
  fs.mkdirSync(DRAINABLE_TARGETS_DIR, { recursive: true });
}

interface ContinuousScanState {
  isRunning: boolean;
  intervalMs: number;
  contractQueue: Array<{ address: string; chain: string; name: string }>;
  queueIndex: number;
  totalScanned: number;
  uniqueScanned: Map<string, number>;
  vulnerableFound: number;
  suppressedFindings: number;
  lastScanTime: number;
  savedFiles: string[];
  scanLog: Array<{
    address: string;
    chain: string;
    name: string;
    findingsCount: number;
    criticalCount: number;
    suppressedCount: number;
    timestamp: number;
    savedPath?: string;
  }>;
  discoveryEnabled: boolean;
}

const state: ContinuousScanState = {
  isRunning: false,
  intervalMs: 30000,
  contractQueue: [],
  queueIndex: 0,
  totalScanned: 0,
  uniqueScanned: new Map(),
  vulnerableFound: 0,
  suppressedFindings: 0,
  lastScanTime: 0,
  savedFiles: [],
  scanLog: [],
  discoveryEnabled: false,
};

let scanInterval: NodeJS.Timeout | null = null;

interface AutoExploitEntry {
  address: string;
  name: string;
  chain: string;
  findings: number;
  exploits: ReturnType<typeof generateExploitContracts>;
  timestamp: number;
}

const autoExploits: AutoExploitEntry[] = [];

function initializeQueue() {
  const knownContracts = seedKnownContracts();
  state.contractQueue = knownContracts;
  scanLog("info", "Discovery", `Initialized queue with ${state.contractQueue.length} contracts across multiple chains`);
}

initializeQueue();

onDiscovery((newContracts) => {
  let added = 0;
  for (const c of newContracts) {
    const exists = state.contractQueue.some(
      (q) => q.address.toLowerCase() === c.address.toLowerCase() && q.chain === c.chain
    );
    if (!exists) {
      state.contractQueue.push({
        address: c.address,
        chain: c.chain,
        name: c.name,
      });
      added++;
    }
  }
  if (added > 0) {
    scanLog("info", "Discovery", `Added ${added} new contracts to queue (total: ${state.contractQueue.length})`);
  }
});

function saveVulnerableContract(
  contract: FetchedContract,
  findings: ScanFinding[],
  contractName: string
): string {
  const sanitizedName = contractName.replace(/[^a-zA-Z0-9_-]/g, "_");
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `${sanitizedName}_${contract.chain}_${timestamp}.sol`;
  const filePath = path.join(VULNERABLE_CONTRACTS_DIR, filename);

  const header = `// ============================================
// AEGIS VULNERABILITY SCAN REPORT
// ============================================
// Contract: ${contractName}
// Address: ${contract.address}
// Chain: ${contract.chain}
// Compiler: ${contract.compiler}
// Scanned: ${new Date().toISOString()}
// Findings: ${findings.length} total
//   Critical: ${findings.filter((f) => f.severity === "Critical").length}
//   High: ${findings.filter((f) => f.severity === "High").length}
//   Medium: ${findings.filter((f) => f.severity === "Medium").length}
//   Low: ${findings.filter((f) => f.severity === "Low" || f.severity === "Info").length}
// ============================================
//
// VULNERABILITY DETAILS:
${findings
  .map(
    (f, i) =>
      `// [${i + 1}] ${f.severity} - ${f.type} (Line ${f.line})
//     ${f.description.substring(0, 120)}...
//     Remediation: ${f.remediation.substring(0, 120)}...
//     Bounty Estimate: ${f.bountyEstimate || "N/A"}`
  )
  .join("\n")}
//
// ============================================

`;

  fs.writeFileSync(filePath, header + contract.sourceCode, "utf-8");

  // Save companion JSON metadata file
  const jsonFilename = filename.replace(/\.sol$/, ".json");
  const jsonPath = path.join(VULNERABLE_CONTRACTS_DIR, jsonFilename);
  const companionData = {
    contractName: contractName,
    contractAddress: contract.address,
    chain: contract.chain,
    compiler: contract.compiler,
    scanDate: new Date().toISOString(),
    findings: findings.map((f) => ({
      id: f.id,
      type: f.type,
      severity: f.severity,
      line: f.line,
      description: f.description,
      remediation: f.remediation,
      bountyEstimate: f.bountyEstimate || "N/A",
      codeSnippet: f.codeSnippet || "",
    })),
    exploitConsequences: findings
      .filter((f) => f.severity === "Critical" || f.severity === "High")
      .map((f) => f.description)
      .join("; "),
    estimatedBounty: findings
      .map((f) => f.bountyEstimate)
      .filter(Boolean)
      .join(", ") || "Unknown",
    severity: findings.some((f) => f.severity === "Critical")
      ? "Critical"
      : findings.some((f) => f.severity === "High")
        ? "High"
        : "Medium",
    verified: false,
    exploitCode: "",
    summary: {
      total: findings.length,
      critical: findings.filter((f) => f.severity === "Critical").length,
      high: findings.filter((f) => f.severity === "High").length,
      medium: findings.filter((f) => f.severity === "Medium").length,
      low: findings.filter((f) => f.severity === "Low" || f.severity === "Info").length,
    },
  };
  fs.writeFileSync(jsonPath, JSON.stringify(companionData, null, 2), "utf-8");

  return filename;
}

let batchInFlight = false;

async function scanNextBatch(): Promise<void> {
  if (batchInFlight) return;
  batchInFlight = true;
  try {
    const BATCH_SIZE = 5;
    for (let b = 0; b < BATCH_SIZE; b++) {
      await scanNextInQueue();
    }
  } finally {
    batchInFlight = false;
  }
}

async function scanNextInQueue(): Promise<void> {
  if (!state.isRunning || state.contractQueue.length === 0) return;

  const contract = state.contractQueue[state.queueIndex];
  state.queueIndex = (state.queueIndex + 1) % state.contractQueue.length;

  const scanKey = contract.address.toLowerCase() + ":" + contract.chain;
  const lastScannedAt = state.uniqueScanned.get(scanKey);
  const RESCAN_COOLDOWN_MS = 30 * 60 * 1000;
  if (lastScannedAt && (Date.now() - lastScannedAt) < RESCAN_COOLDOWN_MS) {
    return;
  }

  if (isWhitelistedContract(contract.chain, contract.address)) {
    state.totalScanned++;
    state.uniqueScanned.set(scanKey, Date.now());
    state.lastScanTime = Date.now();
    state.scanLog.unshift({
      address: contract.address,
      chain: contract.chain,
      name: contract.name,
      findingsCount: 0,
      criticalCount: 0,
      suppressedCount: 0,
      timestamp: Date.now(),
      savedPath: undefined,
    });
    if (state.scanLog.length > 200) state.scanLog = state.scanLog.slice(0, 200);
    scanLog("debug", "ContinuousScan", `Skipped whitelisted: ${contract.name} (${contract.chain})`);
    return;
  }

  scanLog("info", "ContinuousScan", `Scanning ${contract.name} (${contract.address.slice(0, 10)}...) on ${contract.chain} [${state.queueIndex}/${state.contractQueue.length}]`);

  try {
    const { contract: fetched, findings, suppressedCount: scanSuppressed, error } = await fetchAndScanContract(
      contract.address,
      contract.chain
    );

    state.totalScanned++;
    state.uniqueScanned.set(scanKey, Date.now());
    state.lastScanTime = Date.now();

    const realFindings = findings.filter(
      (f) => f.severity !== "Info" || !f.bountyEstimate?.includes("N/A")
    );
    const suppressedCount = scanSuppressed;
    state.suppressedFindings += suppressedCount;

    const logEntry = {
      address: contract.address,
      chain: contract.chain,
      name: contract.name,
      findingsCount: realFindings.length,
      criticalCount: realFindings.filter((f) => f.severity === "Critical").length,
      suppressedCount,
      timestamp: Date.now(),
      savedPath: undefined as string | undefined,
    };

    if (fetched && realFindings.length > 0) {
      state.vulnerableFound++;

      const alreadySaved = state.savedFiles.some((f) =>
        f.startsWith(contract.name.replace(/[^a-zA-Z0-9_-]/g, "_") + "_" + contract.chain)
      );

      let filename = "";
      if (!alreadySaved && state.savedFiles.length < 500) {
        filename = saveVulnerableContract(fetched, findings, contract.name);
        state.savedFiles.push(filename);
      }
      logEntry.savedPath = filename || undefined;

      await storage.createScan(
        {
          contractCode: fetched.sourceCode.substring(0, 50000),
          contractAddress: contract.address,
          chain: contract.chain as any,
        },
        findings
      );

      scanLog("warn", "ContinuousScan", `VULNERABLE: ${contract.name} — ${findings.length} findings${filename ? `, saved: ${filename}` : ""}`, {
        address: contract.address, chain: contract.chain, findings: findings.length,
      });

      try {
        const exploits = generateExploitContracts(realFindings, contract.address, contract.chain);
        if (exploits.length > 0) {
          autoExploits.push({
            address: contract.address,
            name: contract.name,
            chain: contract.chain,
            findings: realFindings.length,
            exploits,
            timestamp: Date.now(),
          });
          if (autoExploits.length > 100) autoExploits.splice(0, autoExploits.length - 100);
          scanLog("success", "AutoExploit", `Generated ${exploits.length} exploit contracts for ${contract.name} (${contract.chain})`);

          checkAndSaveDrainableTarget(contract, realFindings, exploits).catch(() => {});
        }
      } catch (e: any) {
        scanLog("error", "AutoExploit", `Failed to generate exploits for ${contract.name}: ${e.message}`);
      }
    } else if (error) {
      scanLog("debug", "ContinuousScan", `${contract.name}: ${error}`);
    } else {
      scanLog("debug", "ContinuousScan", `${contract.name}: Clean (${suppressedCount} suppressed)`);
    }

    state.scanLog.unshift(logEntry);
    if (state.scanLog.length > 200) {
      state.scanLog = state.scanLog.slice(0, 200);
    }
  } catch (error) {
    scanLog("error", "ContinuousScan", `Error scanning ${contract.name}: ${(error as Error).message}`);
  }
}

const drainableChecked = new Set<string>();

async function checkAndSaveDrainableTarget(
  contract: { address: string; chain: string; name: string },
  findings: ScanFinding[],
  exploits: ReturnType<typeof generateExploitContracts>
): Promise<void> {
  const key = `${contract.chain}:${contract.address.toLowerCase()}`;
  if (drainableChecked.has(key)) return;
  drainableChecked.add(key);

  try {
    const balances = await getContractBalances(contract.chain, contract.address);
    const nativeVal = parseFloat(balances.nativeBalance) || 0;
    const tokensWithBalance = (balances.tokens || []).filter(
      (t: any) => parseFloat(t.balance) > 0
    );
    const hasLiquidity = nativeVal > 0 || tokensWithBalance.length > 0;

    if (!hasLiquidity) return;

    const sanitizedName = contract.name.replace(/[^a-zA-Z0-9_-]/g, "_");
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `${sanitizedName}_${contract.chain}_${timestamp}.sol`;
    const filePath = path.join(DRAINABLE_TARGETS_DIR, filename);

    const balanceSummary = [
      nativeVal > 0 ? `Native: ${nativeVal}` : "",
      ...tokensWithBalance.map((t: any) => `${t.symbol}: ${t.balance}`),
    ].filter(Boolean).join(", ");

    const criticalCount = findings.filter(f => f.severity === "Critical").length;
    const highCount = findings.filter(f => f.severity === "High").length;

    let content = `// ╔══════════════════════════════════════════════════════════════╗
// ║          AEGIS — DRAINABLE TARGET IDENTIFIED                ║
// ╠══════════════════════════════════════════════════════════════╣
// ║  Contract: ${contract.name.padEnd(48)}║
// ║  Address:  ${contract.address.padEnd(48)}║
// ║  Chain:    ${contract.chain.padEnd(48)}║
// ║  Scanned:  ${new Date().toISOString().padEnd(48)}║
// ╠══════════════════════════════════════════════════════════════╣
// ║  ON-CHAIN LIQUIDITY (CONFIRMED POSITIVE)                    ║
// ╠══════════════════════════════════════════════════════════════╣
`;

    if (nativeVal > 0) {
      content += `// ║  Native Balance: ${String(nativeVal).padEnd(42)}║\n`;
    }
    for (const t of tokensWithBalance) {
      const line = `${t.symbol}: ${t.balance} (${t.address})`;
      content += `// ║  ${line.padEnd(58)}║\n`;
    }

    content += `// ╠══════════════════════════════════════════════════════════════╣
// ║  VULNERABILITIES: ${String(findings.length).padEnd(40)}║
// ║  Critical: ${String(criticalCount).padEnd(49)}║
// ║  High: ${String(highCount).padEnd(53)}║
// ║  Exploits Generated: ${String(exploits.length).padEnd(38)}║
// ╚══════════════════════════════════════════════════════════════╝

// ============================================================
// VULNERABILITY FINDINGS
// ============================================================
`;

    for (let i = 0; i < findings.length; i++) {
      const f = findings[i];
      content += `// [${i + 1}] ${f.severity} — ${f.type} (Line ${f.line})
//     ${f.description.substring(0, 200)}
//     Remediation: ${f.remediation.substring(0, 200)}
//     Bounty: ${f.bountyEstimate || "N/A"}
`;
    }

    content += `\n`;

    for (let i = 0; i < exploits.length; i++) {
      const e = exploits[i];
      content += `// ============================================================
// EXPLOIT ${i + 1}/${exploits.length}: ${e.name}
// Type: ${e.vulnType} | Severity: ${e.severity}
// Difficulty: ${e.difficulty || "Unknown"}
// Impact: ${e.estimatedImpact}
// Attack Vector: ${e.attackVector}
// Gas Estimate: ${e.gasEstimate}
// Time Estimate: ${e.timeEstimate || "Unknown"}
// Profit Estimate: ${e.profitEstimate || "Depends on target TVL"}
// Confidence Score: ${e.falsePositiveScore ?? 50}% ${(e.falsePositiveScore ?? 50) >= 70 ? "(Likely Exploitable)" : (e.falsePositiveScore ?? 50) >= 40 ? "(Needs Verification)" : "(Likely False Positive)"}
// ============================================================
//
// FALSE POSITIVE ANALYSIS:
${(e.falsePositiveReasons || []).map(r => `//   • ${r}`).join("\n") || "//   • No specific signals detected"}
//
// PREREQUISITES:
${(e.prerequisites || []).map((p, j) => `//   ${j + 1}. ${p}`).join("\n") || "//   1. Foundry toolkit installed"}
//
// REQUIRED TOOLS: ${(e.requiredTools || []).join(", ") || "Foundry (forge)"}
//
// RISK WARNINGS:
${(e.riskWarnings || []).map(w => `//   ⚠ ${w}`).join("\n") || "//   ⚠ Always simulate before executing on mainnet"}
//
// STEP-BY-STEP GUIDE (FOR BEGINNERS):
${(e.stepByStepGuide || []).map((s, j) => `//   Step ${j + 1}: ${s}`).join("\n") || "//   Step 1: Install Foundry and deploy the contract"}
// ============================================================

${e.code}

`;
    }

    fs.writeFileSync(filePath, content, "utf-8");

    scanLog("success", "DrainableTarget", `SAVED: ${contract.name} (${contract.chain}) — Liquidity: ${balanceSummary} — ${exploits.length} exploits → ${filename}`);
  } catch (e: any) {
    scanLog("error", "DrainableTarget", `Balance check failed for ${contract.name}: ${e.message}`);
  }
}

export function getDrainableTargets(): Array<{
  filename: string;
  size: number;
  modified: number;
}> {
  try {
    const files = fs.readdirSync(DRAINABLE_TARGETS_DIR);
    return files
      .filter((f) => f.endsWith(".sol"))
      .map((f) => {
        const stat = fs.statSync(path.join(DRAINABLE_TARGETS_DIR, f));
        return { filename: f, size: stat.size, modified: stat.mtimeMs };
      })
      .sort((a, b) => b.modified - a.modified);
  } catch {
    return [];
  }
}

export function getDrainableTargetSource(filename: string): string | null {
  const safeName = path.basename(filename);
  const filePath = path.join(DRAINABLE_TARGETS_DIR, safeName);
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch {
    return null;
  }
}

export function startContinuousScanning(intervalMs: number = 30000, enableDiscovery: boolean = true): void {
  if (state.isRunning) {
    scanLog("info", "ContinuousScan", "Already running");
    return;
  }

  state.isRunning = true;
  state.intervalMs = intervalMs;
  state.discoveryEnabled = enableDiscovery;

  const chainSummary: Record<string, number> = {};
  state.contractQueue.forEach((c) => {
    chainSummary[c.chain] = (chainSummary[c.chain] || 0) + 1;
  });

  scanLog("success", "ContinuousScan", `Starting with ${state.contractQueue.length} contracts across ${Object.keys(chainSummary).length} chains`);
  scanLog("info", "ContinuousScan", `Chain breakdown: ${Object.entries(chainSummary).map(([c, n]) => `${c}: ${n}`).join(", ")}`);
  scanLog("info", "ContinuousScan", `Scan interval: ${intervalMs / 1000}s, Discovery: ${enableDiscovery ? "ON" : "OFF"}`);

  if (enableDiscovery) {
    startDiscovery(20000);
  }

  scanNextBatch();
  scanInterval = setInterval(scanNextBatch, intervalMs);
}

export function stopContinuousScanning(): void {
  if (scanInterval) {
    clearInterval(scanInterval);
    scanInterval = null;
  }
  state.isRunning = false;

  if (state.discoveryEnabled) {
    stopDiscovery();
    state.discoveryEnabled = false;
  }

  scanLog("info", "ContinuousScan", "Stopped");
}

export function addToScanQueue(address: string, chain: string, name?: string): void {
  const exists = state.contractQueue.some(
    (c) => c.address.toLowerCase() === address.toLowerCase() && c.chain === chain
  );
  if (!exists) {
    state.contractQueue.push({
      address,
      chain,
      name: name || `Custom_${address.substring(0, 8)}`,
    });
    scanLog("info", "ContinuousScan", `Added ${address} to scan queue (total: ${state.contractQueue.length})`);
  }
}

export function getContinuousScanStatus(): {
  isRunning: boolean;
  intervalMs: number;
  totalScanned: number;
  uniqueScanned: number;
  vulnerableFound: number;
  suppressedFindings: number;
  queueSize: number;
  queueIndex: number;
  lastScanTime: number;
  savedFiles: string[];
  recentScans: typeof state.scanLog;
  discoveryEnabled: boolean;
  discovery: ReturnType<typeof getDiscoveryStatus>;
} {
  return {
    isRunning: state.isRunning,
    intervalMs: state.intervalMs,
    totalScanned: state.totalScanned,
    uniqueScanned: state.uniqueScanned.size,
    vulnerableFound: state.vulnerableFound,
    suppressedFindings: state.suppressedFindings,
    queueSize: state.contractQueue.length,
    queueIndex: state.queueIndex,
    lastScanTime: state.lastScanTime,
    savedFiles: state.savedFiles,
    recentScans: state.scanLog.slice(0, 30),
    discoveryEnabled: state.discoveryEnabled,
    discovery: getDiscoveryStatus(),
  };
}

export function getSavedVulnerableContracts(): Array<{
  filename: string;
  size: number;
  modified: number;
  hasMetadata: boolean;
  metadata?: Record<string, any>;
}> {
  try {
    const files = fs.readdirSync(VULNERABLE_CONTRACTS_DIR);
    return files
      .filter((f) => f.endsWith(".sol"))
      .map((f) => {
        const stat = fs.statSync(path.join(VULNERABLE_CONTRACTS_DIR, f));
        const jsonName = f.replace(/\.sol$/, ".json");
        const jsonPath = path.join(VULNERABLE_CONTRACTS_DIR, jsonName);
        let hasMetadata = false;
        let metadata: Record<string, any> | undefined;
        try {
          if (fs.existsSync(jsonPath)) {
            hasMetadata = true;
            metadata = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
          }
        } catch {}
        return {
          filename: f,
          size: stat.size,
          modified: stat.mtimeMs,
          hasMetadata,
          metadata,
        };
      })
      .sort((a, b) => b.modified - a.modified);
  } catch {
    return [];
  }
}

export function getAutoExploits(): AutoExploitEntry[] {
  return autoExploits;
}

export function getVulnerableContractSource(filename: string): string | null {
  const safeName = path.basename(filename);
  const filePath = path.join(VULNERABLE_CONTRACTS_DIR, safeName);
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch {
    return null;
  }
}
