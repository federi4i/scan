import { execFile } from "child_process";
import { writeFile, unlink, mkdtemp } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { randomUUID } from "crypto";
import type { ScanFinding } from "@shared/schema";
import { scanLog } from "./scan-logger";

/**
 * Slither detector-to-schema vulnerability type mapping.
 * Maps Slither's detector names to our ScanFinding schema types.
 */
const SLITHER_DETECTOR_MAP: Record<string, {
  type: ScanFinding["type"];
  severity: ScanFinding["severity"];
}> = {
  // Reentrancy detectors
  "reentrancy-eth": { type: "reentrancy", severity: "Critical" },
  "reentrancy-no-eth": { type: "reentrancy", severity: "High" },
  "reentrancy-benign": { type: "reentrancy", severity: "Low" },
  "reentrancy-events": { type: "reentrancy", severity: "Low" },
  "reentrancy-unlimited-gas": { type: "reentrancy", severity: "Medium" },

  // Oracle / price manipulation
  "oracle-manipulation": { type: "oracle_manipulation", severity: "Critical" },
  "price-manipulation": { type: "oracle_manipulation", severity: "Critical" },

  // Access control
  "unprotected-upgrade": { type: "access_control", severity: "Critical" },
  "suicidal": { type: "access_control", severity: "Critical" },
  "protected-vars": { type: "access_control", severity: "High" },
  "missing-zero-check": { type: "access_control", severity: "Low" },
  "tx-origin": { type: "access_control", severity: "Medium" },

  // Delegatecall
  "controlled-delegatecall": { type: "delegatecall_injection", severity: "Critical" },
  "delegatecall-loop": { type: "delegatecall_injection", severity: "High" },

  // Unchecked return values
  "unchecked-transfer": { type: "unchecked_return", severity: "High" },
  "unchecked-lowlevel": { type: "unchecked_return", severity: "Medium" },
  "unchecked-send": { type: "unchecked_return", severity: "Medium" },

  // Integer overflow
  "divide-before-multiply": { type: "integer_overflow", severity: "Medium" },
  "tautology": { type: "integer_overflow", severity: "Medium" },

  // Slippage / MEV
  "arbitrary-send-erc20": { type: "no_slippage", severity: "High" },
  "arbitrary-send-eth": { type: "no_slippage", severity: "High" },

  // Callback
  "unimplemented-functions": { type: "unprotected_callback", severity: "Medium" },
};

/**
 * Severity ordering for Slither's impact levels → our schema severities.
 */
const SLITHER_IMPACT_MAP: Record<string, ScanFinding["severity"]> = {
  "High": "Critical",
  "Medium": "High",
  "Low": "Medium",
  "Informational": "Info",
  "Optimization": "Info",
};

interface SlitherDetectorResult {
  check: string;
  impact: string;
  confidence: string;
  description: string;
  elements: Array<{
    type: string;
    name: string;
    source_mapping?: {
      start: number;
      length: number;
      lines: number[];
      filename_relative?: string;
      filename_absolute?: string;
    };
  }>;
  first_markdown_element?: string;
  markdown?: string;
}

interface SlitherOutput {
  success: boolean;
  error: string | null;
  results: {
    detectors?: SlitherDetectorResult[];
  };
}

/**
 * Remediation suggestions based on vulnerability type
 */
const REMEDIATION_MAP: Record<string, string> = {
  reentrancy: "Use OpenZeppelin's ReentrancyGuard. Follow Checks-Effects-Interactions pattern: update state before external calls.",
  oracle_manipulation: "Use TWAP oracles (Uniswap V3) or Chainlink price feeds. Avoid relying on spot DEX prices.",
  access_control: "Add onlyOwner or role-based access control (OpenZeppelin AccessControl) to sensitive functions.",
  delegatecall_injection: "Hardcode or use immutable for delegatecall targets. Use ERC1967 proxy patterns from OpenZeppelin.",
  unchecked_return: "Use OpenZeppelin SafeERC20 (safeTransfer, safeApprove) to handle non-standard token implementations.",
  integer_overflow: "Use Solidity 0.8+ which has built-in overflow checks. Avoid unchecked blocks for critical arithmetic.",
  no_slippage: "Always set a non-zero minAmountOut in swap calls. Calculate expected output off-chain with slippage tolerance.",
  unprotected_callback: "Verify msg.sender matches the expected lending pool address in all flash loan callbacks.",
};

/**
 * Run Slither on a Solidity file and return parsed findings.
 * @param filePath - Absolute path to the .sol file
 * @returns Array of ScanFinding objects matching the project schema
 */
export async function runSlitherScan(filePath: string): Promise<ScanFinding[]> {
  scanLog("info", "Slither", `Starting Slither analysis on: ${filePath}`);

  return new Promise((resolve) => {
    const args = [
      filePath,
      "--json", "-",
      "--exclude-informational",
      "--exclude-optimization",
      "--exclude-low",
    ];

    execFile("slither", args, {
      timeout: 120_000, // 2 minute timeout
      maxBuffer: 10 * 1024 * 1024, // 10MB output buffer
      env: { ...process.env, PATH: `${process.env.HOME}/.solc-select/artifacts:${process.env.PATH}` },
    }, (error, stdout, stderr) => {
      // Slither exits with non-zero when it finds issues — that's expected
      let output: SlitherOutput;

      try {
        // stdout may have mixed content; extract the JSON object
        const jsonStart = stdout.indexOf("{");
        const jsonEnd = stdout.lastIndexOf("}");
        if (jsonStart === -1 || jsonEnd === -1) {
          scanLog("warn", "Slither", `No JSON output from Slither. stderr: ${stderr.slice(0, 500)}`);
          resolve([]);
          return;
        }
        output = JSON.parse(stdout.substring(jsonStart, jsonEnd + 1));
      } catch (parseErr) {
        scanLog("warn", "Slither", `Failed to parse Slither JSON output: ${(parseErr as Error).message}`);
        resolve([]);
        return;
      }

      if (!output.results?.detectors || output.results.detectors.length === 0) {
        scanLog("info", "Slither", "Slither analysis complete — no detectors triggered");
        resolve([]);
        return;
      }

      const findings: ScanFinding[] = [];

      for (const detector of output.results.detectors) {
        const mapping = SLITHER_DETECTOR_MAP[detector.check];

        // Determine vulnerability type and severity
        const vulnType = mapping?.type || inferVulnType(detector.check, detector.description);
        const severity = mapping?.severity || SLITHER_IMPACT_MAP[detector.impact] || "Medium";

        // Extract line number from elements
        let line = 0;
        const elements = detector.elements || [];
        for (const el of elements) {
          if (el.source_mapping?.lines && el.source_mapping.lines.length > 0) {
            line = el.source_mapping.lines[0];
            break;
          }
        }

        // Build code snippet from element names
        const elementNames = elements
          .filter(e => e.name)
          .map(e => `${e.type}: ${e.name}`)
          .join(", ");

        const finding: ScanFinding = {
          id: randomUUID(),
          line,
          type: vulnType,
          severity,
          description: `[Slither:${detector.check}] ${cleanDescription(detector.description)}`,
          remediation: REMEDIATION_MAP[vulnType] || `Address the ${detector.check} issue identified by Slither. Impact: ${detector.impact}, Confidence: ${detector.confidence}.`,
          codeSnippet: elementNames || undefined,
          bountyEstimate: estimateBounty(severity),
        };

        findings.push(finding);
      }

      scanLog("success", "Slither", `Slither analysis complete: ${findings.length} findings from ${output.results.detectors.length} detectors`);
      resolve(findings);
    });
  });
}

/**
 * Run Slither on raw Solidity source code by writing to a temp file.
 * @param code - Raw Solidity source code
 * @returns Array of ScanFinding objects
 */
export async function runSlitherScanOnCode(code: string): Promise<ScanFinding[]> {
  let tmpDir: string | null = null;
  let tmpFile: string | null = null;

  try {
    tmpDir = await mkdtemp(join(tmpdir(), "slither-"));
    tmpFile = join(tmpDir, "Contract.sol");
    await writeFile(tmpFile, code, "utf-8");

    const findings = await runSlitherScan(tmpFile);
    return findings;
  } catch (err) {
    scanLog("error", "Slither", `Error running Slither on code: ${(err as Error).message}`);
    return [];
  } finally {
    if (tmpFile) {
      try { await unlink(tmpFile); } catch {}
    }
    if (tmpDir) {
      try {
        const { rmdir } = await import("fs/promises");
        await rmdir(tmpDir);
      } catch {}
    }
  }
}

/**
 * Infer vulnerability type from Slither detector name when not in our mapping.
 */
function inferVulnType(check: string, description: string): ScanFinding["type"] {
  const checkLower = check.toLowerCase();
  const descLower = description.toLowerCase();

  if (checkLower.includes("reentrancy") || descLower.includes("reentrancy")) return "reentrancy";
  if (checkLower.includes("delegatecall") || descLower.includes("delegatecall")) return "delegatecall_injection";
  if (checkLower.includes("oracle") || descLower.includes("oracle") || descLower.includes("price manipulation")) return "oracle_manipulation";
  if (checkLower.includes("overflow") || checkLower.includes("underflow")) return "integer_overflow";
  if (checkLower.includes("unchecked") || checkLower.includes("return")) return "unchecked_return";
  if (checkLower.includes("access") || checkLower.includes("unprotected") || checkLower.includes("suicidal")) return "access_control";
  if (checkLower.includes("slippage") || descLower.includes("arbitrary send")) return "no_slippage";
  if (checkLower.includes("callback") || descLower.includes("callback")) return "unprotected_callback";

  // Default fallback
  return "unchecked_return";
}

/**
 * Clean up Slither description text for display.
 */
function cleanDescription(desc: string): string {
  return desc
    .replace(/\n/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\t/g, " ")
    .trim()
    .slice(0, 500);
}

/**
 * Estimate bounty range based on severity.
 */
function estimateBounty(severity: ScanFinding["severity"]): string {
  switch (severity) {
    case "Critical": return "$50,000 - $250,000";
    case "High": return "$15,000 - $75,000";
    case "Medium": return "$5,000 - $25,000";
    case "Low": return "$1,000 - $5,000";
    case "Info": return "N/A";
    default: return "N/A";
  }
}
