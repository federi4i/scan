import chokidar from "chokidar";
import fs from "fs";
import path from "path";
import { scanSolidityCode } from "./scanner";
import type { ScanFinding } from "@shared/schema";

interface FileWatchResult {
  filePath: string;
  fileName: string;
  findings: ScanFinding[];
  scannedAt: number;
  fileSize: number;
}

interface FileWatcherState {
  isWatching: boolean;
  watchDirs: string[];
  results: FileWatchResult[];
  totalFilesScanned: number;
  totalVulnerabilities: number;
  lastScanTime: number;
}

const state: FileWatcherState = {
  isWatching: false,
  watchDirs: [],
  results: [],
  totalFilesScanned: 0,
  totalVulnerabilities: 0,
  lastScanTime: 0,
};

let watcher: chokidar.FSWatcher | null = null;

function scanFile(filePath: string): void {
  try {
    const code = fs.readFileSync(filePath, "utf-8");
    if (!code.trim()) return;

    const findings = scanSolidityCode(code);
    const fileName = path.basename(filePath);
    const fileSize = Buffer.byteLength(code, "utf-8");

    const existingIdx = state.results.findIndex(
      (r) => r.filePath === filePath
    );

    const result: FileWatchResult = {
      filePath,
      fileName,
      findings,
      scannedAt: Date.now(),
      fileSize,
    };

    if (existingIdx >= 0) {
      state.results[existingIdx] = result;
    } else {
      state.results.unshift(result);
    }

    if (state.results.length > 500) {
      state.results = state.results.slice(0, 500);
    }

    state.totalFilesScanned++;
    state.totalVulnerabilities = state.results.reduce(
      (sum, r) => sum + r.findings.length,
      0
    );
    state.lastScanTime = Date.now();

    if (findings.length > 0) {
      const critCount = findings.filter((f) => f.severity === "Critical").length;
      const highCount = findings.filter((f) => f.severity === "High").length;
      console.log(
        `[FileWatcher] ${fileName}: ${findings.length} vulnerabilities (${critCount} critical, ${highCount} high)`
      );
    } else {
      console.log(`[FileWatcher] ${fileName}: clean`);
    }
  } catch (err: any) {
    console.error(`[FileWatcher] Error scanning ${filePath}: ${err.message}`);
  }
}

export function startFileWatcher(): void {
  if (state.isWatching) {
    console.log("[FileWatcher] Already watching");
    return;
  }

  const watchDirs = [
    path.join(process.cwd(), "vulnerable_contracts"),
    path.join(process.cwd(), "contracts"),
  ].filter((dir) => {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      return true;
    } catch {
      return false;
    }
  });

  state.watchDirs = watchDirs;
  state.isWatching = true;

  watcher = chokidar.watch(watchDirs, {
    persistent: true,
    ignoreInitial: false,
    ignored: /(^|[\/\\])\../,
    awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
  });

  watcher.on("add", (fp: string) => {
    if (fp.endsWith(".sol")) scanFile(fp);
  });

  watcher.on("change", (fp: string) => {
    if (fp.endsWith(".sol")) scanFile(fp);
  });

  watcher.on("unlink", (fp: string) => {
    state.results = state.results.filter((r) => r.filePath !== fp);
    state.totalVulnerabilities = state.results.reduce(
      (sum, r) => sum + r.findings.length,
      0
    );
    console.log(`[FileWatcher] File removed: ${path.basename(fp)}`);
  });

  watcher.on("error", (error: Error) => {
    console.error(`[FileWatcher] Error: ${error.message}`);
  });

  console.log(`[FileWatcher] Watching ${watchDirs.length} directories for .sol files`);
  watchDirs.forEach((dir) => console.log(`  ${dir}`));
}

export async function stopFileWatcher(): Promise<void> {
  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  state.isWatching = false;
  state.watchDirs = [];
  console.log("[FileWatcher] Stopped");
}

export function getFileWatcherStatus(): FileWatcherState {
  return { ...state, results: state.results.slice(0, 100) };
}

export function getFileWatcherResults(): FileWatchResult[] {
  return state.results;
}

const PROJECT_ROOT = process.cwd();

function resolveSafePath(dir: string): string | null {
  if (path.isAbsolute(dir)) return null;
  if (dir.includes("..")) return null;
  const resolved = path.resolve(PROJECT_ROOT, dir);
  if (!resolved.startsWith(PROJECT_ROOT)) return null;
  return resolved;
}

export function addWatchDirectory(dir: string): string | null {
  const absDir = resolveSafePath(dir);
  if (!absDir) return null;
  try {
    if (!fs.existsSync(absDir)) {
      fs.mkdirSync(absDir, { recursive: true });
    }
    if (watcher) {
      watcher.add(absDir);
      if (!state.watchDirs.includes(absDir)) {
        state.watchDirs.push(absDir);
      }
      console.log(`[FileWatcher] Added directory: ${absDir}`);
    }
    return absDir;
  } catch (err: any) {
    console.error(`[FileWatcher] Failed to add directory ${dir}: ${err.message}`);
    return null;
  }
}
