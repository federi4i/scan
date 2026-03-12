/**
 * Contract File Deduplication Script
 * 
 * Scans vulnerable_contracts/ and drainable_targets/ directories,
 * groups files by contract name (everything before the timestamp),
 * keeps only the LATEST version of each contract, and moves
 * duplicates to a _archived/ subdirectory.
 * 
 * Usage: npx tsx scripts/dedup-contracts.ts
 */

import { readdir, mkdir, rename, stat } from "fs/promises";
import { join, basename } from "path";

const PROJECT_ROOT = new URL("..", import.meta.url).pathname;
const DIRS_TO_SCAN = ["vulnerable_contracts", "drainable_targets"];

interface ContractFile {
  filename: string;
  fullPath: string;
  contractKey: string; // Name without timestamp
  timestamp: Date;
  timestampStr: string;
}

/**
 * Parse a contract filename into its components.
 * 
 * Format: ContractName_chain_YYYY-MM-DDTHH-MM-SS-mmmZ.sol
 * Example: Proxy_ethereum_2026-03-08T15-23-20-902Z.sol
 * 
 * The contract key is everything before the ISO timestamp.
 */
function parseContractFilename(filename: string): ContractFile | null {
  // Match: anything_YYYY-MM-DDTHH-MM-SS-mmmZ.sol
  const match = filename.match(/^(.+?)_(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)\.sol$/);
  if (!match) return null;

  const contractKey = match[1];
  const timestampStr = match[2];

  // Convert timestamp format: 2026-03-08T15-23-20-902Z → 2026-03-08T15:23:20.902Z
  const isoTimestamp = timestampStr
    .replace(/^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3}Z)$/, "$1:$2:$3.$4");

  const timestamp = new Date(isoTimestamp);
  if (isNaN(timestamp.getTime())) return null;

  return {
    filename,
    fullPath: "", // Set later
    contractKey,
    timestamp,
    timestampStr,
  };
}

async function deduplicateDirectory(dirName: string): Promise<{
  totalFiles: number;
  uniqueContracts: number;
  duplicatesArchived: number;
  errors: string[];
}> {
  const dirPath = join(PROJECT_ROOT, dirName);
  const archivePath = join(dirPath, "_archived");

  let files: string[];
  try {
    files = await readdir(dirPath);
  } catch (err) {
    return { totalFiles: 0, uniqueContracts: 0, duplicatesArchived: 0, errors: [`Directory not found: ${dirPath}`] };
  }

  // Filter to .sol files only (skip directories like _archived)
  const solFiles = [];
  for (const f of files) {
    if (!f.endsWith(".sol")) continue;
    const fstat = await stat(join(dirPath, f)).catch(() => null);
    if (fstat?.isFile()) solFiles.push(f);
  }

  const errors: string[] = [];

  // Parse all filenames
  const parsed: ContractFile[] = [];
  for (const filename of solFiles) {
    const info = parseContractFilename(filename);
    if (info) {
      info.fullPath = join(dirPath, filename);
      parsed.push(info);
    }
    // Files that don't match the pattern are left alone
  }

  // Group by contract key
  const groups = new Map<string, ContractFile[]>();
  for (const file of parsed) {
    const existing = groups.get(file.contractKey) || [];
    existing.push(file);
    groups.set(file.contractKey, existing);
  }

  // Find duplicates (groups with more than 1 file)
  let duplicatesArchived = 0;

  for (const [contractKey, groupFiles] of groups) {
    if (groupFiles.length <= 1) continue;

    // Sort by timestamp descending — keep the latest
    groupFiles.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    const latest = groupFiles[0];
    const duplicates = groupFiles.slice(1);

    // Create archive directory if needed
    await mkdir(archivePath, { recursive: true });

    for (const dup of duplicates) {
      try {
        const destPath = join(archivePath, dup.filename);
        await rename(dup.fullPath, destPath);
        duplicatesArchived++;
      } catch (err) {
        errors.push(`Failed to archive ${dup.filename}: ${(err as Error).message}`);
      }
    }
  }

  return {
    totalFiles: solFiles.length,
    uniqueContracts: groups.size,
    duplicatesArchived,
    errors,
  };
}

async function main() {
  console.log("╔══════════════════════════════════════════════╗");
  console.log("║   BlockSentry Contract Deduplication Script  ║");
  console.log("╚══════════════════════════════════════════════╝\n");

  let grandTotal = 0;
  let grandUnique = 0;
  let grandArchived = 0;

  for (const dir of DIRS_TO_SCAN) {
    console.log(`\n📂 Processing: ${dir}/`);
    console.log("─".repeat(50));

    const result = await deduplicateDirectory(dir);

    console.log(`  Total .sol files:     ${result.totalFiles}`);
    console.log(`  Unique contracts:     ${result.uniqueContracts}`);
    console.log(`  Duplicates archived:  ${result.duplicatesArchived}`);

    if (result.errors.length > 0) {
      console.log(`  ⚠ Errors: ${result.errors.length}`);
      for (const err of result.errors) {
        console.log(`    - ${err}`);
      }
    }

    grandTotal += result.totalFiles;
    grandUnique += result.uniqueContracts;
    grandArchived += result.duplicatesArchived;
  }

  console.log("\n" + "═".repeat(50));
  console.log("📊 SUMMARY");
  console.log("═".repeat(50));
  console.log(`  Total files scanned:    ${grandTotal}`);
  console.log(`  Unique contracts:       ${grandUnique}`);
  console.log(`  Duplicates archived:    ${grandArchived}`);
  console.log(`  Space saved:            ${grandArchived} files moved to _archived/`);
  console.log("═".repeat(50));
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
