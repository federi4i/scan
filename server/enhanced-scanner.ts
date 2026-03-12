import { randomUUID } from "crypto";
import type { ScanFinding } from "@shared/schema";
import { scanSolidityCode, scanSolidityCodeWithStats, type ScanOptions, type ScanResult } from "./scanner";
import { runSlitherScanOnCode } from "./slither-scanner";
import { scanLog } from "./scan-logger";

/**
 * Enhanced scanner that combines the regex-based scanner with Slither static analysis.
 * Deduplicates findings, merges results, and returns a prioritized list.
 */

/**
 * Run both the regex scanner and Slither, merge and deduplicate findings.
 * @param code - Solidity source code
 * @param options - Scan options (contractAddress, chain, etc.)
 * @returns Merged ScanResult with deduplicated findings
 */
export async function enhancedScan(code: string, options?: ScanOptions): Promise<ScanResult> {
  const label = options?.contractName || options?.contractAddress || "unknown";
  scanLog("info", "EnhancedScanner", `Starting enhanced scan for ${label} (regex + Slither)`);

  // Run both scanners in parallel
  const [regexResult, slitherFindings] = await Promise.all([
    Promise.resolve(scanSolidityCodeWithStats(code, options)),
    runSlitherScanSafe(code),
  ]);

  scanLog("info", "EnhancedScanner", `Regex scanner: ${regexResult.findings.length} findings, ${regexResult.suppressedCount} suppressed`);
  scanLog("info", "EnhancedScanner", `Slither scanner: ${slitherFindings.length} findings`);

  // Merge and deduplicate
  const merged = deduplicateFindings(regexResult.findings, slitherFindings);

  // Sort by severity priority
  merged.sort((a, b) => {
    const severityOrder: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };
    return (severityOrder[a.severity] ?? 4) - (severityOrder[b.severity] ?? 4);
  });

  scanLog("success", "EnhancedScanner", `Enhanced scan complete for ${label}: ${merged.length} unique findings (${regexResult.findings.length} regex + ${slitherFindings.length} slither, after dedup)`);

  return {
    findings: merged,
    suppressedCount: regexResult.suppressedCount,
  };
}

/**
 * Safely run Slither — returns empty array on failure so the regex scanner
 * results are still returned even if Slither is unavailable or crashes.
 */
async function runSlitherScanSafe(code: string): Promise<ScanFinding[]> {
  try {
    return await runSlitherScanOnCode(code);
  } catch (err) {
    scanLog("warn", "EnhancedScanner", `Slither scan failed (falling back to regex-only): ${(err as Error).message}`);
    return [];
  }
}

/**
 * Deduplicate findings from regex and Slither scanners.
 * 
 * Two findings are considered duplicates if:
 * 1. They have the same vulnerability type AND
 * 2. They are within 5 lines of each other
 * 
 * When duplicates are found, the finding with higher severity wins.
 * If severity is equal, Slither findings are preferred (more precise).
 */
function deduplicateFindings(
  regexFindings: ScanFinding[],
  slitherFindings: ScanFinding[],
): ScanFinding[] {
  // Tag findings with their source for merging
  const taggedRegex = regexFindings.map(f => ({
    ...f,
    _source: "regex" as const,
  }));
  const taggedSlither = slitherFindings.map(f => ({
    ...f,
    _source: "slither" as const,
    // Enhance Slither findings with source tag in description
    description: f.description.startsWith("[Slither:") ? f.description : `[Slither] ${f.description}`,
  }));

  const all = [...taggedRegex, ...taggedSlither];
  const merged: ScanFinding[] = [];
  const used = new Set<number>();

  const LINE_PROXIMITY = 5;
  const severityOrder: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };

  for (let i = 0; i < all.length; i++) {
    if (used.has(i)) continue;

    let best = all[i];
    used.add(i);

    // Find duplicates (same type, nearby lines)
    for (let j = i + 1; j < all.length; j++) {
      if (used.has(j)) continue;

      const candidate = all[j];

      if (candidate.type !== best.type) continue;
      if (Math.abs(candidate.line - best.line) > LINE_PROXIMITY) continue;

      // This is a duplicate — pick the better one
      used.add(j);

      const bestSev = severityOrder[best.severity] ?? 4;
      const candSev = severityOrder[candidate.severity] ?? 4;

      if (candSev < bestSev) {
        // Candidate has higher severity
        best = candidate;
      } else if (candSev === bestSev && candidate._source === "slither") {
        // Same severity — prefer Slither (more precise)
        best = candidate;
      }
      // If both are from the same scanner with same severity, keep the first
    }

    // Remove internal tags before pushing
    const { _source, ...cleanFinding } = best;
    merged.push(cleanFinding as ScanFinding);
  }

  return merged;
}
