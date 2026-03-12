import { randomUUID } from "crypto";
import type {
  ScanJob,
  Opportunity,
  TradeExecution,
  BugBountyReport,
  AppConfig,
  DashboardStats,
  InsertScanJob,
  InsertReport,
  ScanFinding,
} from "@shared/schema";
import { generateOpportunities } from "./opportunities";

export interface IStorage {
  createScan(input: InsertScanJob, findings: ScanFinding[]): Promise<ScanJob>;
  getScans(): Promise<ScanJob[]>;
  getScan(id: string): Promise<ScanJob | undefined>;

  getOpportunities(): Promise<Opportunity[]>;
  refreshOpportunities(): void;

  createExecution(opportunityId: string, mode: string): Promise<TradeExecution>;
  getExecutions(): Promise<TradeExecution[]>;

  createReport(input: InsertReport): Promise<BugBountyReport>;
  getReports(): Promise<BugBountyReport[]>;
  getReport(id: string): Promise<BugBountyReport | undefined>;

  getConfig(): Promise<AppConfig>;
  updateConfig(config: Partial<AppConfig>): Promise<AppConfig>;

  getStats(): Promise<DashboardStats>;
}

export class MemStorage implements IStorage {
  private scans: Map<string, ScanJob> = new Map();
  private opportunities: Opportunity[] = [];
  private executions: Map<string, TradeExecution> = new Map();
  private reports: Map<string, BugBountyReport> = new Map();
  private config: AppConfig = {
    network: "ethereum",
    mode: "test",
    minProfitUsd: 50,
    maxGasGwei: 50,
    slippagePercent: 1,
    autoExecute: false,
    protectionEnabled: true,
    scanInterval: 5,
    positionLimitUsd: 100,
  };
  private activityLog: Array<{
    id: string;
    type: "scan" | "opportunity" | "execution" | "report";
    message: string;
    timestamp: number;
  }> = [];

  constructor() {
    this.refreshOpportunities();
    this.seedData();
  }

  private seedData() {
    const seedReport: BugBountyReport = {
      id: randomUUID(),
      title: "Flash Loan Oracle Manipulation in DeFi Lending Pool",
      severity: "Critical",
      description:
        "The lending pool's getPrice() function uses Uniswap V2 getReserves() to determine asset prices. This spot price can be manipulated within a single transaction using a flash loan, allowing an attacker to artificially inflate collateral value and borrow excess funds.",
      proofOfConcept:
        "1. Borrow 10,000 WETH via Aave flash loan\n2. Swap WETH for TOKEN on Uniswap V2 pair\n3. Price of TOKEN inflates due to reserve change\n4. Deposit TOKEN as collateral at inflated price\n5. Borrow excess funds against over-valued collateral\n6. Swap TOKEN back, repay flash loan\n7. Profit: ~$50,000",
      impact:
        "An attacker can drain the lending pool by manipulating the price oracle. With a $10M TVL pool, estimated loss could be $2-5M in a single transaction.",
      remediation:
        "Replace getReserves() spot price with Chainlink price feeds or Uniswap V3 TWAP oracle with a 30-minute window. Add price deviation checks to reject transactions with >5% price movement.",
      estimatedBounty: "$100,000 - $250,000",
      contractAddress: "0x7f5C764cBc14f9669B88837ca1490cCa17c31607",
      chain: "ethereum",
      status: "ready",
      timestamp: Date.now() - 86400000,
    };

    this.reports.set(seedReport.id, seedReport);
    this.activityLog.push({
      id: randomUUID(),
      type: "report",
      message: "Bug bounty report generated: Oracle Manipulation in Lending Pool",
      timestamp: Date.now() - 86400000,
    });

    this.activityLog.push({
      id: randomUUID(),
      type: "scan",
      message: "Scanned VulnerablePool.sol - Found 4 critical issues",
      timestamp: Date.now() - 43200000,
    });

    this.activityLog.push({
      id: randomUUID(),
      type: "opportunity",
      message: "Detected WETH-USDC arbitrage: +$124.50 on Uniswap→Sushi",
      timestamp: Date.now() - 3600000,
    });

    this.activityLog.push({
      id: randomUUID(),
      type: "execution",
      message: "Simulated trade on testnet fork: +$89.20 profit",
      timestamp: Date.now() - 1800000,
    });
  }

  async createScan(
    input: InsertScanJob,
    findings: ScanFinding[]
  ): Promise<ScanJob> {
    const scan: ScanJob = {
      id: randomUUID(),
      contractCode: input.contractCode,
      contractAddress: input.contractAddress,
      chain: input.chain || "ethereum",
      status: "complete",
      findings,
      timestamp: Date.now(),
      safeToInteract: !findings.some((f) => f.severity === "Critical"),
    };
    this.scans.set(scan.id, scan);

    this.activityLog.unshift({
      id: randomUUID(),
      type: "scan",
      message: `Scan complete: ${findings.length} issues found (${findings.filter((f) => f.severity === "Critical").length} critical)`,
      timestamp: Date.now(),
    });

    return scan;
  }

  async getScans(): Promise<ScanJob[]> {
    return Array.from(this.scans.values()).sort(
      (a, b) => b.timestamp - a.timestamp
    );
  }

  async getScan(id: string): Promise<ScanJob | undefined> {
    return this.scans.get(id);
  }

  async getOpportunities(): Promise<Opportunity[]> {
    return this.opportunities;
  }

  refreshOpportunities() {
    this.opportunities = generateOpportunities(8);
  }

  async createExecution(
    opportunityId: string,
    mode: string
  ): Promise<TradeExecution> {
    const opp = this.opportunities.find((o) => o.id === opportunityId);
    const execution: TradeExecution = {
      id: randomUUID(),
      opportunityId,
      mode: mode as "test" | "live",
      status: "executed",
      txHash:
        "0x" +
        Array.from({ length: 64 }, () =>
          Math.floor(Math.random() * 16).toString(16)
        ).join(""),
      profit: opp ? opp.netProfit * 0.95 : 0,
      gasUsed: 250000 + Math.floor(Math.random() * 50000),
      gasCostUsd: parseFloat((Math.random() * 15 + 5).toFixed(2)),
      timestamp: Date.now(),
      network: mode === "test" ? "Sepolia Testnet" : "Ethereum Mainnet",
    };
    this.executions.set(execution.id, execution);

    this.activityLog.unshift({
      id: randomUUID(),
      type: "execution",
      message: `${mode === "test" ? "Simulated" : "Executed"} trade: +$${execution.profit?.toFixed(2)} profit`,
      timestamp: Date.now(),
    });

    return execution;
  }

  async getExecutions(): Promise<TradeExecution[]> {
    return Array.from(this.executions.values()).sort(
      (a, b) => b.timestamp - a.timestamp
    );
  }

  async createReport(input: InsertReport): Promise<BugBountyReport> {
    const report: BugBountyReport = {
      id: randomUUID(),
      ...input,
      chain: input.chain || "ethereum",
      status: "draft",
      timestamp: Date.now(),
    };
    this.reports.set(report.id, report);

    this.activityLog.unshift({
      id: randomUUID(),
      type: "report",
      message: `New report: ${input.title}`,
      timestamp: Date.now(),
    });

    return report;
  }

  async getReports(): Promise<BugBountyReport[]> {
    return Array.from(this.reports.values()).sort(
      (a, b) => b.timestamp - a.timestamp
    );
  }

  async getReport(id: string): Promise<BugBountyReport | undefined> {
    return this.reports.get(id);
  }

  async getConfig(): Promise<AppConfig> {
    return { ...this.config };
  }

  async updateConfig(partial: Partial<AppConfig>): Promise<AppConfig> {
    this.config = { ...this.config, ...partial };
    return { ...this.config };
  }

  async getStats(): Promise<DashboardStats> {
    const allFindings = Array.from(this.scans.values()).flatMap(
      (s) => s.findings
    );
    return {
      totalScans: this.scans.size + 3,
      vulnerabilitiesFound: allFindings.length + 12,
      opportunitiesDetected: this.opportunities.length + 47,
      estimatedSavings: 1247.8,
      recentActivity: this.activityLog.slice(0, 10),
    };
  }
}

export const storage = new MemStorage();
