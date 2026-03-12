import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { scanSolidityCode, type ScanOptions } from "./scanner";
import { fetchAndScanContract, fetchContractSource, KNOWN_DEFI_CONTRACTS } from "./etherscan";
import { fetchLiveOpportunities, getPriceCacheStatus } from "./live-prices";
import {
  startContinuousScanning,
  stopContinuousScanning,
  addToScanQueue,
  getContinuousScanStatus,
  getSavedVulnerableContracts,
  getVulnerableContractSource,
  getAutoExploits,
  getDrainableTargets,
  getDrainableTargetSource,
} from "./continuous-scanner";
import { getScanLogs, clearScanLogs } from "./scan-logger";
import { z } from "zod";
import { insertScanJobSchema, insertReportSchema, appConfigSchema } from "@shared/schema";
import { generateExploitContracts } from "./exploit-generator";
import { buildExploitPackage } from "./exploit-deployer";
import { getContractBalances } from "./token-balances";
import {
  scanForArbitrage,
  recordTrade,
  getTradeHistory,
  getArbitrageStats,
  getLastScanResults,
} from "./arbitrage-engine";
import {
  startFileWatcher,
  stopFileWatcher,
  getFileWatcherStatus,
  getFileWatcherResults,
  addWatchDirectory,
} from "./file-watcher";

const chainEnum = z.enum([
  "ethereum", 
  "polygon", 
  "bsc", 
  "arbitrum", 
  "optimism", 
  "avalanche", 
  "base"
]);

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  app.post("/api/scan", async (req, res) => {
    try {
      const parsed = insertScanJobSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid scan request" });
      }

      const { contractCode, contractAddress, chain } = parsed.data;

      let code = contractCode || "";

      if (code && code.length > 500000) {
        return res.status(400).json({ message: "Contract code too large (max 500KB)" });
      }

      let fetchedContractName = "";
      let dataSource: "pasted" | "etherscan" | "fallback" = "pasted";

      if (!code && contractAddress) {
        const fetched = await fetchContractSource(contractAddress, chain || "ethereum");
        if (fetched && fetched.sourceCode) {
          code = fetched.sourceCode;
          fetchedContractName = fetched.contractName;
          dataSource = "etherscan";
        } else {
          return res.status(400).json({
            message: `Could not fetch verified source code for ${contractAddress} on ${chain || "ethereum"}. Make sure the contract is verified on the block explorer.`,
          });
        }
      }

      if (!code) {
        return res.status(400).json({ message: "Provide contract code or address" });
      }

      const scanOptions: ScanOptions = {
        contractAddress: contractAddress || undefined,
        contractName: fetchedContractName || undefined,
        chain: chain || "ethereum",
        sourceVerified: dataSource === "etherscan",
        enableContextAnalysis: true,
      };
      const findings = scanSolidityCode(code, scanOptions);
      const scan = await storage.createScan(
        { contractCode: code, contractAddress, chain },
        findings
      );

      return res.json({
        ...scan,
        dataSource,
        contractName: fetchedContractName || undefined,
      });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/scans", async (_req, res) => {
    const scans = await storage.getScans();
    return res.json(scans);
  });

  app.get("/api/scans/:id", async (req, res) => {
    const scan = await storage.getScan(req.params.id);
    if (!scan) return res.status(404).json({ message: "Scan not found" });
    return res.json(scan);
  });

  app.get("/api/opportunities", async (_req, res) => {
    try {
      const result = await fetchLiveOpportunities();
      return res.json({
        opportunities: result.opportunities,
        dataSource: result.dataSource,
        lastUpdate: result.lastUpdate,
        priceStatus: getPriceCacheStatus(),
      });
    } catch (error: any) {
      storage.refreshOpportunities();
      const opportunities = await storage.getOpportunities();
      return res.json({
        opportunities,
        dataSource: "fallback",
        lastUpdate: 0,
        error: error.message,
      });
    }
  });

  app.post("/api/execute", async (req, res) => {
    try {
      const { opportunityId, mode } = req.body;
      if (!opportunityId || typeof opportunityId !== "string") {
        return res.status(400).json({ message: "opportunityId (string) required" });
      }
      const validModes = ["test", "live"];
      const safeMode = validModes.includes(mode) ? mode : "test";
      const execution = await storage.createExecution(opportunityId, safeMode);
      return res.json(execution);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports", async (_req, res) => {
    const reports = await storage.getReports();
    return res.json(reports);
  });

  app.post("/api/reports", async (req, res) => {
    try {
      const parsed = insertReportSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid report data", errors: parsed.error.errors });
      }
      const report = await storage.createReport(parsed.data);
      return res.json(report);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reports/:id", async (req, res) => {
    const report = await storage.getReport(req.params.id);
    if (!report) return res.status(404).json({ message: "Report not found" });
    return res.json(report);
  });

  app.get("/api/settings", async (_req, res) => {
    const config = await storage.getConfig();
    return res.json(config);
  });

  app.put("/api/settings", async (req, res) => {
    try {
      const partial = appConfigSchema.partial().safeParse(req.body);
      if (!partial.success) {
        return res.status(400).json({ message: "Invalid settings", errors: partial.error.errors });
      }
      const config = await storage.updateConfig(partial.data);
      return res.json(config);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/stats", async (_req, res) => {
    const stats = await storage.getStats();
    const continuousStatus = getContinuousScanStatus();
    return res.json({
      ...stats,
      continuousScanner: {
        isRunning: continuousStatus.isRunning,
        totalScanned: continuousStatus.totalScanned,
        vulnerableFound: continuousStatus.vulnerableFound,
      },
    });
  });

  app.post("/api/continuous-scan/start", async (req, res) => {
    const raw = Number(req.body.intervalMs);
    const intervalMs = Number.isFinite(raw) && raw >= 15000 ? Math.min(raw, 600000) : 30000;
    startContinuousScanning(intervalMs);
    return res.json({ message: "Continuous scanning started", status: getContinuousScanStatus() });
  });

  app.post("/api/continuous-scan/stop", async (_req, res) => {
    stopContinuousScanning();
    return res.json({ message: "Continuous scanning stopped", status: getContinuousScanStatus() });
  });

  app.get("/api/continuous-scan/status", async (_req, res) => {
    return res.json(getContinuousScanStatus());
  });

  app.post("/api/continuous-scan/add", async (req, res) => {
    const { address, chain, name } = req.body;
    if (!address || typeof address !== "string") {
      return res.status(400).json({ message: "address required" });
    }
    addToScanQueue(address, chain || "ethereum", name);
    return res.json({ message: "Added to scan queue", status: getContinuousScanStatus() });
  });

  app.get("/api/vulnerable-contracts", async (_req, res) => {
    const files = getSavedVulnerableContracts();
    return res.json(files);
  });

  app.get("/api/vulnerable-contracts/:filename", async (req, res) => {
    const source = getVulnerableContractSource(req.params.filename);
    if (!source) return res.status(404).json({ message: "File not found" });
    return res.json({ filename: req.params.filename, content: source });
  });

  app.get("/api/drainable-targets", async (_req, res) => {
    const files = getDrainableTargets();
    return res.json(files);
  });

  app.get("/api/drainable-targets/:filename", async (req, res) => {
    const source = getDrainableTargetSource(req.params.filename);
    if (!source) return res.status(404).json({ message: "File not found" });
    return res.json({ filename: req.params.filename, content: source });
  });

  app.get("/api/price-status", async (_req, res) => {
    return res.json(getPriceCacheStatus());
  });

  app.post("/api/auto-scan-exploits", async (req, res) => {
    try {
      const results: Array<{
        address: string;
        name: string;
        chain: string;
        protocol: string;
        findingsCount: number;
        exploits: ReturnType<typeof generateExploitContracts>;
        error?: string;
      }> = [];

      for (const contract of KNOWN_DEFI_CONTRACTS) {
        try {
          const { findings, error } = await fetchAndScanContract(contract.address, contract.chain);
          if (findings.length > 0) {
            const exploits = generateExploitContracts(findings, contract.address, contract.chain);
            results.push({
              address: contract.address,
              name: contract.name,
              chain: contract.chain,
              protocol: contract.protocol,
              findingsCount: findings.length,
              exploits,
            });
          } else {
            results.push({
              address: contract.address,
              name: contract.name,
              chain: contract.chain,
              protocol: contract.protocol,
              findingsCount: 0,
              exploits: [],
              error: error || undefined,
            });
          }
        } catch (err: any) {
          results.push({
            address: contract.address,
            name: contract.name,
            chain: contract.chain,
            protocol: contract.protocol,
            findingsCount: 0,
            exploits: [],
            error: err.message,
          });
        }
      }

      const totalExploits = results.reduce((sum, r) => sum + r.exploits.length, 0);
      const vulnerableCount = results.filter((r) => r.exploits.length > 0).length;

      return res.json({
        results,
        summary: {
          totalContracts: KNOWN_DEFI_CONTRACTS.length,
          vulnerableContracts: vulnerableCount,
          totalExploits,
          scannedAt: Date.now(),
        },
      });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/scan-single-exploit", async (req, res) => {
    try {
      const bodySchema = z.object({
        address: z.string().min(1).max(100),
        chain: chainEnum.default("ethereum"),
        name: z.string().max(200).optional(),
      });
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid request", errors: parsed.error.flatten().fieldErrors });
      }
      const { address, chain, name } = parsed.data;
      const { findings, error } = await fetchAndScanContract(address, chain);
      if (error && findings.length === 0) {
        return res.json({ address, chain, name, findingsCount: 0, exploits: [], error });
      }
      const exploits = findings.length > 0
        ? generateExploitContracts(findings, address, chain)
        : [];
      return res.json({
        address,
        chain,
        name: name || address,
        findingsCount: findings.length,
        exploits,
      });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/generate-exploits", async (req, res) => {
    try {
      const bodySchema = z.object({
        scanId: z.string().min(1).max(200),
        targetAddress: z.string().max(100).regex(/^(0x[a-fA-F0-9]{1,40})?$/).optional(),
       chain: chainEnum.optional(),
      });
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid request", errors: parsed.error.flatten().fieldErrors });
      }
      const { scanId, targetAddress, chain } = parsed.data;
      const scan = await storage.getScan(scanId);
      if (!scan) {
        return res.status(404).json({ message: "Scan not found" });
      }
      const exploits = scan.findings.length > 0
        ? generateExploitContracts(
            scan.findings,
            targetAddress || scan.contractAddress || "0xTARGET",
            chain || scan.chain || "ethereum"
          )
        : [];
      return res.json({ exploits, scanId, findingsCount: scan.findings.length });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/file-watcher/start", async (req, res) => {
    startFileWatcher();
    return res.json({ message: "File watcher started", status: getFileWatcherStatus() });
  });

  app.post("/api/file-watcher/stop", async (_req, res) => {
    await stopFileWatcher();
    return res.json({ message: "File watcher stopped", status: getFileWatcherStatus() });
  });

  app.get("/api/file-watcher/status", async (_req, res) => {
    return res.json(getFileWatcherStatus());
  });

  app.get("/api/file-watcher/results", async (_req, res) => {
    return res.json(getFileWatcherResults());
  });

  app.post("/api/file-watcher/add-dir", async (req, res) => {
    const { directory } = req.body;
    if (!directory || typeof directory !== "string" || directory.length > 500) {
      return res.status(400).json({ message: "directory (string) required" });
    }
    const result = addWatchDirectory(directory);
    if (!result) {
      return res.status(400).json({ message: "Invalid directory path. Must be a relative path within the project." });
    }
    return res.json({ message: `Added ${directory}`, status: getFileWatcherStatus() });
  });

  app.get("/api/arbitrage/scan", async (req, res) => {
    try {
      const chainsStr = req.query.chains as string | undefined;
      const chainsArr = chainsStr ? chainsStr.split(",").filter(Boolean) : undefined;
      const minProfit = req.query.minProfit ? Number(req.query.minProfit) : undefined;
      const config: Record<string, any> = {};
      if (chainsArr && chainsArr.length > 0) config.chains = chainsArr;
      if (minProfit && Number.isFinite(minProfit)) config.minProfitUsd = minProfit;
      const opportunities = await scanForArbitrage(config);
      return res.json({
        opportunities,
        count: opportunities.length,
        timestamp: Date.now(),
        onChain: true,
      });
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/arbitrage/opportunities", async (_req, res) => {
    const results = getLastScanResults();
    return res.json({ opportunities: results, count: results.length });
  });

  app.post("/api/arbitrage/record-trade", async (req, res) => {
    try {
      const schema = z.object({
        opportunityId: z.string(),
        txHash: z.string(),
        status: z.enum(["pending", "success", "failed", "reverted"]),
        chain: z.string(),
        tokenPair: z.string(),
        dexBuy: z.string(),
        dexSell: z.string(),
        amountIn: z.number(),
        amountOut: z.number(),
        profit: z.number(),
        gasCost: z.number(),
        blockNumber: z.number().optional(),
        walletAddress: z.string(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid trade data", errors: parsed.error.flatten().fieldErrors });
      }
      const entry = recordTrade(parsed.data);
      return res.json(entry);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/arbitrage/history", async (_req, res) => {
    return res.json(getTradeHistory());
  });

  app.get("/api/arbitrage/stats", async (_req, res) => {
    return res.json(getArbitrageStats());
  });

  app.post("/api/build-exploit-package", async (req, res) => {
    try {
      const bodySchema = z.object({
        exploitName: z.string().min(1).max(200),
        vulnType: z.string().min(1).max(100),
        severity: z.string().min(1).max(20),
        targetAddress: z.string().min(1).max(100),
        chain: chainEnum.default("ethereum"),
        exploitCode: z.string().min(1).max(100000),
      });
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid request", errors: parsed.error.flatten().fieldErrors });
      }
      const pkg = await buildExploitPackage(
        parsed.data.exploitName,
        parsed.data.vulnType,
        parsed.data.severity,
        parsed.data.targetAddress,
        parsed.data.chain,
        parsed.data.exploitCode
      );
      return res.json(pkg);
    } catch (error: any) {
      return res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/scan-logs", (req, res) => {
    const sinceId = req.query.sinceId ? parseInt(req.query.sinceId as string, 10) : undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 100;
    const logs = getScanLogs(sinceId, limit);
    return res.json({ logs });
  });

  app.post("/api/scan-logs/clear", (_req, res) => {
    clearScanLogs();
    return res.json({ cleared: true });
  });

  app.get("/api/auto-exploits", (_req, res) => {
    const raw = getAutoExploits();
    const byKey = new Map<string, typeof raw[number]>();
    for (const e of raw) {
      const key = `${e.address.toLowerCase()}:${e.chain}`;
      byKey.set(key, e);
    }
    const exploits = Array.from(byKey.values()).sort((a, b) => b.timestamp - a.timestamp);
    return res.json({
      exploits,
      total: exploits.length,
      lastUpdate: exploits.length > 0 ? exploits[0].timestamp : 0,
    });
  });

  app.get("/api/contract-balances/:chain/:address", async (req, res) => {
    try {
      const { chain, address } = req.params;
      if (!/^0x[a-fA-F0-9]{40}$/.test(address)) {
        return res.status(400).json({ error: "Invalid address" });
      }
      const balances = await getContractBalances(chain, address);
      return res.json(balances);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ─── VERIFICATION & BOUNTY ROUTES (appended) ─────────────────

  // Lazy imports to avoid circular deps
  const getVerifyPipeline = async () => await import("./verify-pipeline");
  const getBountySubmitter = async () => await import("./bounty-submitter");
  const getEnhancedScanner = async () => await import("./enhanced-scanner");

  // POST /api/verify — Verify all findings for a scan job on chain fork
  app.post("/api/verify", async (req, res) => {
    try {
      const { scanJobId, contractAddress, chain } = req.body;
      if (!scanJobId) return res.status(400).json({ error: "scanJobId required" });

      const scanJob = await storage.getScan(scanJobId);
      if (!scanJob) return res.status(404).json({ error: "Scan job not found" });
      if (!scanJob.findings || scanJob.findings.length === 0) {
        return res.json({ message: "No findings to verify", verified: [] });
      }

      const { verifyAllFindings } = await getVerifyPipeline();
      const verified = await verifyAllFindings(
        scanJob.findings,
        contractAddress || scanJob.contractAddress || "",
        chain || scanJob.chain || "ethereum",
        scanJob.contractCode || ""
      );

      return res.json({
        total: scanJob.findings.length,
        verified: verified.filter(f => f.verified).length,
        results: verified,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // POST /api/bounty/lookup — Find bounty program for a contract
  app.post("/api/bounty/lookup", async (req, res) => {
    try {
      const { contractAddress, chain, contractName } = req.body;
      if (!contractAddress || !chain) {
        return res.status(400).json({ error: "contractAddress and chain required" });
      }

      const { findBountyProgram } = await getBountySubmitter();
      const program = await findBountyProgram(contractAddress, chain, contractName);

      if (program) {
        return res.json({ found: true, program });
      } else {
        return res.json({ found: false, message: "No known bounty program for this contract" });
      }
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // POST /api/bounty/prepare — Generate submission-ready report
  app.post("/api/bounty/prepare", async (req, res) => {
    try {
      const { findings, programName, contractAddress, chain } = req.body;
      if (!findings || !Array.isArray(findings)) {
        return res.status(400).json({ error: "findings array required" });
      }

      const bountyMod = await getBountySubmitter();
      let program: any = null;

      if (programName) {
        const programs = bountyMod.getBountyPrograms();
        program = programs.find((p: any) => p.name.toLowerCase() === programName.toLowerCase());
      }

      if (!program && contractAddress && chain) {
        program = await bountyMod.findBountyProgram(contractAddress, chain);
      }

      if (!program) {
        // No bounty program — generate direct contact email
        const email = bountyMod.generateDirectContactEmail(
          contractAddress || "unknown",
          chain || "unknown",
          findings
        );
        return res.json({
          found: false,
          format: "direct",
          report: email,
          submissionUrl: null,
          message: "No bounty program found. Direct contact email generated.",
        });
      }

      const submission = await bountyMod.prepareSubmission(findings, program, contractAddress, chain);
      return res.json(submission);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // POST /api/bounty/submit — Returns ready-to-submit report + URL
  app.post("/api/bounty/submit", async (req, res) => {
    try {
      const { submission } = req.body;
      if (!submission) return res.status(400).json({ error: "submission object required" });

      return res.json({
        readyToSubmit: submission.readyToSubmit,
        submissionUrl: submission.submissionUrl,
        report: submission.report,
        estimatedPayout: submission.estimatedPayout,
        instructions: `1. Open: ${submission.submissionUrl}\n2. Paste the report below into the submission form\n3. Set severity to: ${submission.format === "immunefi" ? "Critical/High" : "Critical"}\n4. Submit and wait for triage (usually 1-5 days)`,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // GET /api/bounty/programs — List all known bounty programs
  app.get("/api/bounty/programs", async (_req, res) => {
    try {
      const { getBountyPrograms: getPrograms } = await getBountySubmitter();
      return res.json(getPrograms());
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // POST /api/debug/full-pipeline — One-click: scan → verify → bounty → report
  app.post("/api/debug/full-pipeline", async (req, res) => {
    try {
      const { contractAddress, chain } = req.body;
      if (!contractAddress || !chain) {
        return res.status(400).json({ error: "contractAddress and chain required" });
      }

      const startTime = Date.now();
      const results: any = { contractAddress, chain, stages: {} };

      // Stage 1: Fetch source code
      try {
        const fetchResult = await fetchContractSource(contractAddress, chain as any);
        if (fetchResult && fetchResult.sourceCode) {
          results.stages.fetchSource = { success: true, codeLength: fetchResult.sourceCode.length, contractName: fetchResult.contractName };
          results.sourceCode = fetchResult.sourceCode;  // Extract the string, not the object
          results.contractName = fetchResult.contractName;
        } else {
          results.stages.fetchSource = { success: false, error: "No source code returned" };
          return res.json({ ...results, error: "No source code available (contract may not be verified)", durationMs: Date.now() - startTime });
        }
      } catch (err: any) {
        results.stages.fetchSource = { success: false, error: err.message };
        return res.json({ ...results, error: "Failed to fetch source code", durationMs: Date.now() - startTime });
      }

      if (!results.sourceCode || typeof results.sourceCode !== "string") {
        return res.json({ ...results, error: "No source code available (contract may not be verified)", durationMs: Date.now() - startTime });
      }

      // Stage 2: Enhanced scan (regex + Slither)
      try {
        const { enhancedScan } = await getEnhancedScanner();
        const scanResult = await enhancedScan(results.sourceCode, {
          contractAddress,
          chain,
          enableContextAnalysis: true,
        });
        results.stages.scan = {
          success: true,
          findings: scanResult.findings.length,
          suppressed: scanResult.suppressedCount,
        };
        results.findings = scanResult.findings;
      } catch (err: any) {
        // Fallback to regex-only
        const regexResult = scanSolidityCode(results.sourceCode, { contractAddress, chain });
        results.stages.scan = { success: true, findings: regexResult.length, fallback: "regex-only" };
        results.findings = regexResult;
      }

      if (results.findings.length === 0) {
        return res.json({ ...results, message: "No vulnerabilities found", durationMs: Date.now() - startTime });
      }

      // Stage 3: Verify on fork
      try {
        const { verifyAllFindings } = await getVerifyPipeline();
        const verified = await verifyAllFindings(
          results.findings, contractAddress, chain, results.sourceCode
        );
        results.verifiedFindings = verified;
        results.stages.verify = {
          success: true,
          total: verified.length,
          exploitable: verified.filter((f: any) => f.verified).length,
        };
      } catch (err: any) {
        results.stages.verify = { success: false, error: err.message };
        results.verifiedFindings = results.findings;
      }

      // Stage 4: Lookup bounty program
      try {
        const { findBountyProgram } = await getBountySubmitter();
        const program = await findBountyProgram(contractAddress, chain);
        results.bountyProgram = program;
        results.stages.bountyLookup = { success: true, found: !!program, program: program?.name || null };
      } catch (err: any) {
        results.stages.bountyLookup = { success: false, error: err.message };
      }

      // Stage 5: Generate report
      try {
        const bountyMod = await getBountySubmitter();
        if (results.bountyProgram) {
          const submission = await bountyMod.prepareSubmission(
            results.verifiedFindings,
            results.bountyProgram,
            contractAddress,
            chain
          );
          results.submission = submission;
          results.stages.report = { success: true, format: submission.format, estimatedPayout: submission.estimatedPayout };
        } else {
          const email = bountyMod.generateDirectContactEmail(
            contractAddress, chain, results.verifiedFindings
          );
          results.directContactEmail = email;
          results.stages.report = { success: true, format: "direct-email" };
        }
      } catch (err: any) {
        results.stages.report = { success: false, error: err.message };
      }

      results.durationMs = Date.now() - startTime;
      return res.json(results);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // GET /api/debug/status — System health check
  app.get("/api/debug/status", async (_req, res) => {
    try {
      const { execSync } = await import("child_process");
      const check = (cmd: string): string => {
        try {
          return execSync(cmd, { timeout: 5000 }).toString().trim();
        } catch {
          return "NOT INSTALLED";
        }
      };

      return res.json({
        system: {
          slither: check("slither --version 2>/dev/null || echo 'NOT INSTALLED'"),
          forge: check("forge --version 2>/dev/null | head -1 || echo 'NOT INSTALLED'"),
          anvil: check("which anvil 2>/dev/null && echo 'available' || echo 'NOT INSTALLED'"),
          solc: check("solc --version 2>/dev/null | tail -1 || echo 'NOT INSTALLED'"),
          node: check("node --version"),
        },
        project: {
          nodeModules: check("test -d node_modules && echo 'installed' || echo 'missing'"),
          vulnerableContracts: check("ls vulnerable_contracts/*.sol 2>/dev/null | wc -l"),
          drainableTargets: check("ls drainable_targets/*.sol 2>/dev/null | wc -l"),
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  return httpServer;
}
