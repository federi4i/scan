import { useState, useEffect, useRef, useCallback } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Search,
  AlertTriangle,
  ShieldAlert,
  Info,
  FileText,
  Copy,
  Loader2,
  Radio,
  PlayCircle,
  StopCircle,
  Plus,
  FolderOpen,
  RefreshCw,
  Eye,
  FolderPlus,
  Terminal,
  Flame,
  Trash2,
  ArrowRight,
  Zap,
  Upload,
  CheckCircle2,
  XCircle,
  FlaskConical,
  Rocket,
  ExternalLink,
  Clipboard,
  Activity,
  Server,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Link } from "wouter";
import type { ScanJob, ScanFinding } from "@shared/schema";
import { TokenBalanceRow } from "@/components/token-balance-row";

const EXAMPLE_CONTRACT = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract VulnerablePool {
    mapping(address => uint256) public balances;
    IERC20 public token;
    
    function getPrice() public view returns (uint256) {
        // Using spot price from reserves - manipulable!
        (uint112 reserve0, uint112 reserve1,) = IUniswapV2Pair(pairAddress).getReserves();
        return uint256(reserve1) * 1e18 / uint256(reserve0);
    }
    
    function deposit(uint256 amount) external {
        uint256 price = getPrice();
        uint256 shares = amount * 1e18 / price;
        balances[msg.sender] += shares;
        token.transferFrom(msg.sender, address(this), amount);
    }
    
    function withdraw(uint256 shares) external {
        uint256 price = getPrice();
        uint256 amount = shares * price / 1e18;
        
        // External call before state update - reentrancy!
        (bool success,) = msg.sender.call{value: amount}("");
        require(success, "Transfer failed");
        
        balances[msg.sender] -= shares;
    }
    
    function swap(address tokenIn, uint256 amountIn, address tokenOut) external {
        // No slippage protection!
        uint256 amountOut = getAmountsOut(amountIn, tokenIn, tokenOut);
        IERC20(tokenIn).transferFrom(msg.sender, address(this), amountIn);
        IERC20(tokenOut).transfer(msg.sender, amountOut);
    }
    
    function executeOperation(
        address asset,
        uint256 amount,
        uint256 premium,
        address initiator,
        bytes calldata params
    ) external returns (bool) {
        // No access control on callback!
        uint256 amountOwed = amount + premium;
        IERC20(asset).approve(msg.sender, amountOwed);
        return true;
    }
}`;

function SeverityBadge({ severity }: { severity: string }) {
  const variants: Record<string, string> = {
    Critical: "bg-destructive/15 text-destructive border-destructive/30",
    High: "bg-chart-3/15 text-chart-3 border-chart-3/30",
    Medium: "bg-chart-3/10 text-chart-3/80 border-chart-3/20",
    Low: "bg-chart-2/15 text-chart-2 border-chart-2/30",
    Info: "bg-muted text-muted-foreground border-border",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${variants[severity] || variants.Info}`}
      data-testid={`badge-severity-${severity.toLowerCase()}`}
    >
      {severity}
    </span>
  );
}

function FindingCard({
  finding,
  scanId,
  contractAddress,
  chain,
  verificationResult,
  onVerify,
  isVerifying,
}: {
  finding: ScanFinding;
  scanId?: string;
  contractAddress?: string;
  chain?: string;
  verificationResult?: any;
  onVerify?: () => void;
  isVerifying?: boolean;
}) {
  return (
    <div className="p-4 rounded-md bg-secondary/50 space-y-2" data-testid={`card-finding-${finding.id}`}>
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <SeverityBadge severity={finding.severity} />
          <span className="text-sm font-semibold capitalize">
            {finding.type.replace(/_/g, " ")}
          </span>
          {verificationResult && (
            verificationResult.verified ? (
              <Badge className="text-[10px] bg-green-500/15 text-green-400 border-green-500/30">
                <CheckCircle2 className="h-3 w-3 mr-1" />
                VERIFIED EXPLOITABLE
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                <XCircle className="h-3 w-3 mr-1" />
                UNVERIFIED
              </Badge>
            )
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground font-mono">Line {finding.line}</span>
          {onVerify && scanId && (
            <Button
              size="sm"
              variant="outline"
              onClick={onVerify}
              disabled={isVerifying}
              className="h-6 text-[10px] px-2"
              data-testid={`button-verify-${finding.id}`}
            >
              {isVerifying ? (
                <Loader2 className="h-3 w-3 mr-1 animate-spin" />
              ) : (
                <FlaskConical className="h-3 w-3 mr-1" />
              )}
              🧪 Verify on Fork
            </Button>
          )}
        </div>
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed">{finding.description}</p>
      <div className="p-2.5 rounded bg-card border border-border">
        <p className="text-xs text-muted-foreground mb-1 uppercase tracking-wide font-semibold">Remediation</p>
        <p className="text-sm">{finding.remediation}</p>
      </div>
      {finding.bountyEstimate && (
        <div className="flex items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">Estimated Bounty:</span>
          <span className="font-semibold text-primary">{finding.bountyEstimate}</span>
        </div>
      )}
      {verificationResult?.forkTestResult && (
        <div className="p-2.5 rounded bg-card border border-primary/20 space-y-1">
          <p className="text-xs text-primary uppercase tracking-wide font-semibold">Fork Test Details</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {verificationResult.forkTestResult.gasUsed && (
              <div>
                <span className="text-muted-foreground">Gas Used: </span>
                <span className="font-mono">{verificationResult.forkTestResult.gasUsed.toLocaleString()}</span>
              </div>
            )}
            {verificationResult.forkTestResult.profit && (
              <div>
                <span className="text-muted-foreground">Profit: </span>
                <span className="font-mono text-green-400">{verificationResult.forkTestResult.profit}</span>
              </div>
            )}
            {verificationResult.forkTestResult.blockNumber && (
              <div>
                <span className="text-muted-foreground">Block: </span>
                <span className="font-mono">{verificationResult.forkTestResult.blockNumber}</span>
              </div>
            )}
            {verificationResult.verificationStatus && (
              <div>
                <span className="text-muted-foreground">Status: </span>
                <span className="font-mono">{verificationResult.verificationStatus}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface FileWatcherStatus {
  isWatching: boolean;
  watchDirs: string[];
  results: Array<{
    filePath: string;
    fileName: string;
    findings: ScanFinding[];
    scannedAt: number;
    fileSize: number;
  }>;
  totalFilesScanned: number;
  totalVulnerabilities: number;
  lastScanTime: number;
}

function FileWatcherPanel() {
  const { toast } = useToast();
  const [addDir, setAddDir] = useState("");

  const { data: status, isLoading } = useQuery<FileWatcherStatus>({
    queryKey: ["/api/file-watcher/status"],
    refetchInterval: 3000,
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/file-watcher/start", {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/file-watcher/status"] });
      toast({ title: "File Watcher Started", description: "Monitoring .sol files for vulnerabilities" });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/file-watcher/stop", {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/file-watcher/status"] });
      toast({ title: "File Watcher Stopped" });
    },
  });

  const addDirMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/file-watcher/add-dir", { directory: addDir });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/file-watcher/status"] });
      setAddDir("");
      toast({ title: "Directory Added", description: `Now watching ${addDir}` });
    },
  });

  const isWatching = status?.isWatching || false;
  const results = status?.results || [];
  const vulnFiles = results.filter((r) => r.findings.length > 0);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <Eye className={`h-4 w-4 ${isWatching ? "text-primary animate-pulse" : "text-muted-foreground"}`} />
            File Watcher — Live .sol Monitoring
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3 flex-wrap">
            {!isWatching ? (
              <Button
                onClick={() => startMutation.mutate()}
                disabled={startMutation.isPending}
                data-testid="button-start-watcher"
              >
                {startMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <PlayCircle className="h-4 w-4 mr-2" />}
                Start Watching
              </Button>
            ) : (
              <Button
                variant="destructive"
                onClick={() => stopMutation.mutate()}
                disabled={stopMutation.isPending}
                data-testid="button-stop-watcher"
              >
                <StopCircle className="h-4 w-4 mr-2" />
                Stop Watching
              </Button>
            )}
            <Badge variant={isWatching ? "default" : "secondary"} className="text-[10px]" data-testid="badge-watcher-status">
              {isWatching ? "LIVE" : "STOPPED"}
            </Badge>
          </div>

          {isWatching && status && (
            <div className="grid grid-cols-4 gap-3 text-center">
              <div className="p-2 rounded bg-secondary/50">
                <p className="text-lg font-bold" data-testid="text-files-scanned">{status.totalFilesScanned}</p>
                <p className="text-[11px] text-muted-foreground">Files Scanned</p>
              </div>
              <div className="p-2 rounded bg-secondary/50">
                <p className="text-lg font-bold" data-testid="text-files-with-vulns">{vulnFiles.length}</p>
                <p className="text-[11px] text-muted-foreground">With Vulns</p>
              </div>
              <div className="p-2 rounded bg-secondary/50">
                <p className="text-lg font-bold text-destructive" data-testid="text-total-vulns">{status.totalVulnerabilities}</p>
                <p className="text-[11px] text-muted-foreground">Total Vulns</p>
              </div>
              <div className="p-2 rounded bg-secondary/50">
                <p className="text-lg font-bold">{status.watchDirs.length}</p>
                <p className="text-[11px] text-muted-foreground">Directories</p>
              </div>
            </div>
          )}

          {isWatching && status?.watchDirs && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">Watching Directories</p>
              {status.watchDirs.map((dir, i) => (
                <p key={i} className="text-xs font-mono text-muted-foreground flex items-center gap-1">
                  <FolderOpen className="h-3 w-3 shrink-0" />
                  {dir}
                </p>
              ))}
            </div>
          )}

          <div className="border-t pt-3">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-2 flex items-center gap-1">
              <FolderPlus className="h-3 w-3" /> Add Watch Directory
            </p>
            <div className="flex gap-2">
              <Input
                value={addDir}
                onChange={(e) => setAddDir(e.target.value)}
                placeholder="contracts/ or path/to/sol/files"
                className="font-mono flex-1"
                data-testid="input-watch-dir"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => addDirMutation.mutate()}
                disabled={!addDir.trim() || addDirMutation.isPending}
                data-testid="button-add-watch-dir"
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {results.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Scanned Files ({results.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {results.map((r, i) => (
              <div
                key={r.filePath}
                className={`flex items-center gap-3 p-2.5 rounded-md border ${r.findings.length > 0 ? "border-destructive/30 bg-destructive/5" : "border-border bg-muted/30"}`}
                data-testid={`row-watcher-file-${i}`}
              >
                {r.findings.length > 0 ? (
                  <ShieldAlert className="h-4 w-4 text-destructive shrink-0" />
                ) : (
                  <FileText className="h-4 w-4 text-chart-2 shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium font-mono truncate">{r.fileName}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {(r.fileSize / 1024).toFixed(1)} KB · {new Date(r.scannedAt).toLocaleTimeString()}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {r.findings.length > 0 ? (
                    <>
                      <Badge variant="destructive" className="text-[10px]">
                        {r.findings.filter((f) => f.severity === "Critical").length} critical
                      </Badge>
                      <Badge variant="outline" className="text-[10px] border-destructive/30 text-destructive">
                        {r.findings.length} total
                      </Badge>
                    </>
                  ) : (
                    <Badge variant="outline" className="text-[10px] text-chart-2 border-chart-2/30">clean</Badge>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {isLoading && (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full" />
        </div>
      )}
    </div>
  );
}

interface ScanLogEntry {
  id: number;
  timestamp: number;
  level: "info" | "debug" | "warn" | "error" | "success";
  source: string;
  message: string;
  data?: Record<string, any>;
}

function DebugLogPanel() {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<string>("all");
  const [lastId, setLastId] = useState(0);
  const [logs, setLogs] = useState<ScanLogEntry[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const { data } = useQuery<{ logs: ScanLogEntry[] }>({
    queryKey: ["/api/scan-logs", lastId],
    queryFn: async () => {
      const url = lastId ? `/api/scan-logs?sinceId=${lastId}&limit=100` : `/api/scan-logs?limit=100`;
      const res = await fetch(url);
      return res.json();
    },
    refetchInterval: isOpen ? 2000 : 10000,
  });

  useEffect(() => {
    if (data?.logs && data.logs.length > 0) {
      setLogs((prev) => {
        const newLogs = data.logs.filter((l) => !prev.some((p) => p.id === l.id));
        const combined = [...prev, ...newLogs].slice(-300);
        return combined;
      });
      const maxId = Math.max(...data.logs.map((l) => l.id));
      if (maxId > lastId) setLastId(maxId);
    }
  }, [data]);

  useEffect(() => {
    if (scrollRef.current && isOpen) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs, isOpen]);

  const clearMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/scan-logs/clear", {});
    },
    onSuccess: () => {
      setLogs([]);
      setLastId(0);
      toast({ title: "Logs cleared" });
    },
  });

  const filteredLogs = filter === "all" ? logs : logs.filter((l) => l.level === filter || l.source.toLowerCase().includes(filter));

  const levelColors: Record<string, string> = {
    info: "text-blue-400",
    debug: "text-zinc-500",
    warn: "text-yellow-400",
    error: "text-red-400",
    success: "text-green-400",
  };

  const sourceColors: Record<string, string> = {
    Scanner: "text-cyan-400",
    Etherscan: "text-amber-400",
    Sourcify: "text-purple-400",
    Blockscout: "text-orange-400",
    ContinuousScan: "text-blue-400",
    Discovery: "text-emerald-400",
    AutoExploit: "text-red-400",
    ContractFetch: "text-zinc-400",
  };

  return (
    <Card className="border-border/50">
      <CardHeader className="pb-2 cursor-pointer" onClick={() => setIsOpen(!isOpen)}>
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Terminal className="h-4 w-4 text-primary" />
            Debug Console
            {logs.length > 0 && (
              <Badge variant="outline" className="text-[10px] font-mono">{logs.length}</Badge>
            )}
            {logs.some((l) => l.level === "error") && (
              <Badge variant="destructive" className="text-[10px]">
                {logs.filter((l) => l.level === "error").length} errors
              </Badge>
            )}
          </CardTitle>
          <span className="text-xs text-muted-foreground">{isOpen ? "▲ collapse" : "▼ expand"}</span>
        </div>
      </CardHeader>
      {isOpen && (
        <CardContent className="space-y-2 pt-0">
          <div className="flex items-center gap-2 flex-wrap">
            {["all", "info", "warn", "error", "success", "debug"].map((f) => (
              <Button
                key={f}
                variant={filter === f ? "default" : "ghost"}
                size="sm"
                className="h-6 text-[10px] px-2"
                onClick={() => setFilter(f)}
                data-testid={`button-log-filter-${f}`}
              >
                {f.toUpperCase()}
              </Button>
            ))}
            <div className="flex-1" />
            <Button
              variant="ghost"
              size="sm"
              className="h-6 text-[10px] px-2 text-muted-foreground"
              onClick={() => clearMutation.mutate()}
              data-testid="button-clear-logs"
            >
              <Trash2 className="h-3 w-3 mr-1" />
              Clear
            </Button>
          </div>
          <div
            ref={scrollRef}
            className="bg-black/80 rounded-md p-3 font-mono text-[11px] leading-relaxed max-h-[320px] overflow-y-auto border border-border/30"
            data-testid="debug-log-panel"
          >
            {filteredLogs.length === 0 ? (
              <p className="text-zinc-600 text-center py-4">No log entries yet — start the scanner to see activity</p>
            ) : (
              filteredLogs.map((log) => (
                <div key={log.id} className="flex gap-2 hover:bg-white/5 px-1 py-0.5 rounded">
                  <span className="text-zinc-600 shrink-0 w-[52px]">
                    {new Date(log.timestamp).toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </span>
                  <span className={`shrink-0 w-[56px] uppercase font-bold ${levelColors[log.level] || "text-zinc-400"}`}>
                    {log.level}
                  </span>
                  <span className={`shrink-0 w-[100px] truncate ${sourceColors[log.source] || "text-zinc-400"}`}>
                    [{log.source}]
                  </span>
                  <span className="text-zinc-300 break-all">{log.message}</span>
                </div>
              ))
            )}
          </div>
        </CardContent>
      )}
    </Card>
  );
}

interface AutoExploitEntry {
  address: string;
  name: string;
  chain: string;
  findings: number;
  exploits: Array<{
    name: string;
    code: string;
    vulnType: string;
    severity: string;
    description: string;
  }>;
  timestamp: number;
}

function AutoExploitBanner() {
  const { data } = useQuery<{ exploits: AutoExploitEntry[]; total: number }>({
    queryKey: ["/api/auto-exploits"],
    refetchInterval: 10000,
  });

  if (!data || data.total === 0) return null;

  const totalExploits = data.exploits.reduce((sum, e) => sum + e.exploits.length, 0);

  return (
    <Card className="border-red-500/30 bg-red-950/10">
      <CardContent className="p-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-red-400 animate-pulse" />
          <div>
            <p className="text-sm font-semibold text-red-400" data-testid="text-auto-exploit-count">
              {totalExploits} exploit contract{totalExploits !== 1 ? "s" : ""} auto-generated from {data.total} vulnerable target{data.total !== 1 ? "s" : ""}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Continuous scanner detected vulnerabilities and generated flash loan exploit contracts
            </p>
          </div>
        </div>
        <Link href="/flash-loans">
          <Button size="sm" variant="destructive" data-testid="button-view-auto-exploits">
            <Flame className="h-3.5 w-3.5 mr-1.5" />
            View Exploits
            <ArrowRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}

interface ContinuousScanStatus {
  isRunning: boolean;
  totalScanned: number;
  uniqueScanned: number;
  vulnerableFound: number;
  suppressedFindings: number;
  queueSize: number;
  savedFiles: string[];
  recentScans: Array<{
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
  discovery: {
    isRunning: boolean;
    totalDiscovered: number;
    chainBreakdown: Record<string, number>;
    cycleCount: number;
    lastDiscoveryTime: number;
    chainsMonitored: string[];
    recentErrors: Array<{ chain: string; error: string; timestamp: number }>;
  };
}

function ContinuousScanPanel() {
  const { toast } = useToast();
  const [addAddress, setAddAddress] = useState("");
  const [addChain, setAddChain] = useState("ethereum");
  const [addName, setAddName] = useState("");

  const { data: status, isLoading } = useQuery<ContinuousScanStatus>({
    queryKey: ["/api/continuous-scan/status"],
    refetchInterval: 5000,
  });

  const { data: savedContracts } = useQuery<Array<{ filename: string; size: number; modified: number }>>({
    queryKey: ["/api/vulnerable-contracts"],
    refetchInterval: 10000,
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/continuous-scan/start", { intervalMs: 30000 });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/continuous-scan/status"] });
      toast({ title: "Continuous Scanner Started", description: "Scanning contracts across all chains with live discovery" });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/continuous-scan/stop", {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/continuous-scan/status"] });
      toast({ title: "Scanner Stopped" });
    },
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/continuous-scan/add", {
        address: addAddress,
        chain: addChain,
        name: addName || undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/continuous-scan/status"] });
      setAddAddress("");
      setAddName("");
      toast({ title: "Added to Queue", description: "Contract will be scanned in the next cycle" });
    },
  });

  if (isLoading) return <Skeleton className="h-32 w-full" />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Radio className={`h-4 w-4 ${status?.isRunning ? "text-primary animate-pulse" : "text-muted-foreground"}`} />
              Continuous Scanner
            </CardTitle>
            <div className="flex items-center gap-2">
              {status?.isRunning ? (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => stopMutation.mutate()}
                  disabled={stopMutation.isPending}
                  data-testid="button-stop-scanner"
                >
                  <StopCircle className="h-3.5 w-3.5 mr-1.5" />
                  Stop
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => startMutation.mutate()}
                  disabled={startMutation.isPending}
                  data-testid="button-start-scanner"
                >
                  <PlayCircle className="h-3.5 w-3.5 mr-1.5" />
                  Start Scanning
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-3 md:grid-cols-6 gap-3 text-center">
            <div>
              <p className="text-lg font-bold" data-testid="text-total-scanned">{status?.totalScanned || 0}</p>
              <p className="text-[11px] text-muted-foreground">Total Scans</p>
            </div>
            <div>
              <p className="text-lg font-bold" data-testid="text-unique-scanned">{status?.uniqueScanned || 0}</p>
              <p className="text-[11px] text-muted-foreground">Unique Scanned</p>
            </div>
            <div>
              <p className="text-lg font-bold text-destructive" data-testid="text-vulnerable-found">{status?.vulnerableFound || 0}</p>
              <p className="text-[11px] text-muted-foreground">Vulnerable</p>
            </div>
            <div>
              <p className="text-lg font-bold text-chart-2" data-testid="text-suppressed">{status?.suppressedFindings || 0}</p>
              <p className="text-[11px] text-muted-foreground">FP Suppressed</p>
            </div>
            <div>
              <p className="text-lg font-bold" data-testid="text-queue-size">{status?.queueSize || 0}</p>
              <p className="text-[11px] text-muted-foreground">In Queue</p>
            </div>
            <div>
              <p className="text-lg font-bold text-primary" data-testid="text-discovered">{status?.discovery?.totalDiscovered || 0}</p>
              <p className="text-[11px] text-muted-foreground">Discovered</p>
            </div>
          </div>

          {status?.discovery && Object.keys(status.discovery.chainBreakdown || {}).length > 0 && (
            <div className="pt-2 border-t">
              <p className="text-[11px] text-muted-foreground uppercase font-semibold mb-1.5">Chain Coverage</p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(status.discovery.chainBreakdown).map(([chain, count]) => (
                  <span key={chain} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted/50 border border-border/50">
                    <span className="uppercase">{chain}</span>
                    <span className="text-primary font-mono">{count}</span>
                  </span>
                ))}
                {status.discoveryEnabled && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20 animate-pulse">
                    <Radio className="h-2.5 w-2.5" />
                    Discovering
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="space-y-2 pt-2 border-t">
            <p className="text-xs font-semibold text-muted-foreground uppercase">Add Contract to Queue</p>
            <div className="flex gap-2 flex-wrap">
              <Input
                placeholder="0x... contract address"
                className="font-mono flex-1 min-w-[200px]"
                value={addAddress}
                onChange={(e) => setAddAddress(e.target.value)}
                data-testid="input-add-address"
              />
              <Input
                placeholder="Name (optional)"
                className="w-[140px]"
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                data-testid="input-add-name"
              />
              <Select value={addChain} onValueChange={setAddChain}>
                <SelectTrigger className="w-[120px]" data-testid="select-add-chain">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ethereum">Ethereum</SelectItem>
                  <SelectItem value="polygon">Polygon</SelectItem>
                  <SelectItem value="bsc">BSC</SelectItem>
                  <SelectItem value="arbitrum">Arbitrum</SelectItem>
                  <SelectItem value="optimism">Optimism</SelectItem>
                  <SelectItem value="avalanche">Avalanche</SelectItem>
                  <SelectItem value="base">Base</SelectItem>
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                onClick={() => addMutation.mutate()}
                disabled={addMutation.isPending || !addAddress}
                data-testid="button-add-to-queue"
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {status?.recentScans && status.recentScans.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <RefreshCw className="h-4 w-4" />
              Recent Scan Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-[300px] overflow-y-auto">
              {status.recentScans.map((scan, i) => (
                <div key={i} className="py-1.5 border-b border-border/50 last:border-0 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{scan.name}</p>
                      <p className="text-muted-foreground font-mono truncate">{scan.address}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-muted-foreground uppercase">{scan.chain}</span>
                      {scan.findingsCount > 0 ? (
                        <Badge variant="destructive" className="text-[10px]">
                          {scan.findingsCount} real ({scan.criticalCount} critical)
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-chart-2 border-chart-2/30">Clean</Badge>
                      )}
                      {scan.suppressedCount > 0 && (
                        <Badge variant="outline" className="text-[10px] text-muted-foreground">
                          {scan.suppressedCount} FP filtered
                        </Badge>
                      )}
                      {scan.savedPath && (
                        <Badge className="text-[10px] bg-primary/15 text-primary">Saved</Badge>
                      )}
                    </div>
                  </div>
                  <TokenBalanceRow address={scan.address} chain={scan.chain} />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {savedContracts && savedContracts.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <FolderOpen className="h-4 w-4" />
              Saved Vulnerable Contracts ({savedContracts.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
              {savedContracts.map((file) => (
                <div key={file.filename} className="flex items-center justify-between text-xs py-1 border-b border-border/50 last:border-0">
                  <span className="font-mono truncate flex-1">{file.filename}</span>
                  <span className="text-muted-foreground shrink-0 ml-2">
                    {(file.size / 1024).toFixed(1)} KB
                  </span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">
              Files saved to <code className="bg-muted px-1 py-0.5 rounded">vulnerable_contracts/</code> folder
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ─── 1A. Contract File Upload ──────────────────────────────────

function FileUploadArea({
  onScanResult,
  chain,
}: {
  onScanResult: (data: any) => void;
  chain: string;
}) {
  const { toast } = useToast();
  const [isDragging, setIsDragging] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadMutation = useMutation({
    mutationFn: async (code: string) => {
      const res = await apiRequest("POST", "/api/scan", { contractCode: code, chain });
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/scans"] });
      const critCount = data.findings?.filter((f: ScanFinding) => f.severity === "Critical").length || 0;
      toast({
        title: "File Scan Complete",
        description: `Found ${data.findings?.length || 0} issues (${critCount} critical)`,
      });
      onScanResult(data);
    },
    onError: (error: Error) => {
      toast({ title: "File Scan Failed", description: error.message, variant: "destructive" });
    },
  });

  const handleFile = useCallback((file: File) => {
    if (!file.name.endsWith(".sol")) {
      toast({ title: "Invalid File", description: "Only .sol files are accepted", variant: "destructive" });
      return;
    }
    if (file.size > 500000) {
      toast({ title: "File Too Large", description: "Max 500KB", variant: "destructive" });
      return;
    }
    setUploadedFile(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const code = e.target?.result as string;
      if (code) uploadMutation.mutate(code);
    };
    reader.readAsText(file);
  }, [chain]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  return (
    <div
      className={`relative border-2 border-dashed rounded-lg p-6 text-center transition-colors cursor-pointer ${
        isDragging
          ? "border-primary bg-primary/5"
          : "border-border/50 hover:border-primary/50 hover:bg-primary/5"
      }`}
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      onClick={() => fileInputRef.current?.click()}
      data-testid="file-upload-area"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".sol"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
        }}
      />
      {uploadMutation.isPending ? (
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Scanning {uploadedFile}...</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <Upload className="h-8 w-8 text-muted-foreground/50" />
          <div>
            <p className="text-sm font-medium">Drop a .sol file here or click to upload</p>
            <p className="text-xs text-muted-foreground mt-1">Solidity files up to 500KB</p>
          </div>
          {uploadedFile && (
            <Badge variant="outline" className="text-[10px] mt-1">
              Last: {uploadedFile}
            </Badge>
          )}
        </div>
      )}
    </div>
  );
}

// ─── 1B. Saved Contracts Browser ───────────────────────────────

function SavedContractsBrowser() {
  const { toast } = useToast();
  const [selectedContract, setSelectedContract] = useState<any>(null);
  const [showSection, setShowSection] = useState(false);

  const vulnerableQuery = useQuery<any[]>({
    queryKey: ["/api/vulnerable-contracts"],
    enabled: false,
  });

  const drainableQuery = useQuery<any[]>({
    queryKey: ["/api/drainable-targets"],
    enabled: false,
  });

  const fetchVulnerable = () => {
    vulnerableQuery.refetch();
    setShowSection(true);
    toast({ title: "Loading vulnerable contracts..." });
  };

  const fetchDrainable = () => {
    drainableQuery.refetch();
    setShowSection(true);
    toast({ title: "Loading drainable targets..." });
  };

  const contracts = [
    ...(vulnerableQuery.data || []).map((c: any) => ({ ...c, source: "vulnerable" })),
    ...(drainableQuery.data || []).map((c: any) => ({ ...c, source: "drainable" })),
  ];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <FolderOpen className="h-4 w-4 text-primary" />
          Saved Contracts Browser
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-2 flex-wrap">
          <Button
            size="sm"
            variant="outline"
            onClick={fetchDrainable}
            disabled={drainableQuery.isFetching}
            data-testid="button-scan-drainable"
          >
            {drainableQuery.isFetching ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <Flame className="h-3.5 w-3.5 mr-1.5 text-red-400" />
            )}
            📂 Scan Drainable Targets
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={fetchVulnerable}
            disabled={vulnerableQuery.isFetching}
            data-testid="button-scan-vulnerable"
          >
            {vulnerableQuery.isFetching ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 mr-1.5 text-yellow-400" />
            )}
            📂 Scan Vulnerable Contracts
          </Button>
        </div>

        {showSection && contracts.length > 0 && (
          <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
            {contracts.map((c: any, i: number) => (
              <div
                key={`${c.source}-${c.filename}`}
                className={`flex items-center justify-between text-xs py-2 px-3 rounded-md border cursor-pointer transition-colors ${
                  selectedContract?.filename === c.filename
                    ? "border-primary/50 bg-primary/5"
                    : "border-border/50 hover:border-primary/30 hover:bg-secondary/30"
                }`}
                onClick={() => setSelectedContract(selectedContract?.filename === c.filename ? null : c)}
                data-testid={`saved-contract-${i}`}
              >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  {c.source === "drainable" ? (
                    <Flame className="h-3.5 w-3.5 text-red-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 text-yellow-400 shrink-0" />
                  )}
                  <span className="font-mono truncate">{c.filename}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    variant={c.source === "drainable" ? "destructive" : "outline"}
                    className="text-[9px]"
                  >
                    {c.source === "drainable" ? "DRAINABLE" : "VULNERABLE"}
                  </Badge>
                  <span className="text-muted-foreground">{(c.size / 1024).toFixed(1)} KB</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {selectedContract && selectedContract.metadata && (
          <Card className="border-primary/20">
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">{selectedContract.metadata.contractName || selectedContract.filename}</p>
                <Badge className="text-[10px]">{selectedContract.metadata.severity || "Unknown"}</Badge>
              </div>
              {selectedContract.metadata.contractAddress && (
                <p className="text-xs font-mono text-muted-foreground">{selectedContract.metadata.contractAddress}</p>
              )}
              {selectedContract.metadata.chain && (
                <p className="text-xs text-muted-foreground uppercase">{selectedContract.metadata.chain}</p>
              )}
              {selectedContract.metadata.findings && (
                <div className="space-y-1">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase">
                    Findings ({selectedContract.metadata.findings.length})
                  </p>
                  {selectedContract.metadata.findings.slice(0, 5).map((f: any, idx: number) => (
                    <div key={idx} className="flex items-center gap-2 text-xs py-1 border-b border-border/30 last:border-0">
                      <SeverityBadge severity={f.severity} />
                      <span className="capitalize">{f.type?.replace(/_/g, " ")}</span>
                      <span className="text-muted-foreground ml-auto">Line {f.line}</span>
                    </div>
                  ))}
                  {selectedContract.metadata.findings.length > 5 && (
                    <p className="text-[10px] text-muted-foreground">
                      +{selectedContract.metadata.findings.length - 5} more findings
                    </p>
                  )}
                </div>
              )}
              {selectedContract.metadata.estimatedBounty && (
                <p className="text-xs">
                  <span className="text-muted-foreground">Est. Bounty: </span>
                  <span className="text-primary font-semibold">{selectedContract.metadata.estimatedBounty}</span>
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {showSection && contracts.length === 0 && !vulnerableQuery.isFetching && !drainableQuery.isFetching && (
          <p className="text-xs text-muted-foreground text-center py-3">
            No saved contracts found. Run the continuous scanner to discover vulnerable contracts.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// ─── 1D. Bounty Submission Panel ───────────────────────────────

function BountySubmissionPanel({
  findings,
  contractAddress,
  chain,
}: {
  findings: ScanFinding[];
  contractAddress?: string;
  chain?: string;
}) {
  const { toast } = useToast();
  const [bountyData, setBountyData] = useState<any>(null);
  const [isOpen, setIsOpen] = useState(false);

  const lookupMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/bounty/lookup", { contractAddress, chain });
      return res.json();
    },
    onError: (err: Error) => {
      toast({ title: "Bounty Lookup Failed", description: err.message, variant: "destructive" });
    },
  });

  const prepareMutation = useMutation({
    mutationFn: async (programName?: string) => {
      const res = await apiRequest("POST", "/api/bounty/prepare", {
        findings,
        programName,
        contractAddress,
        chain,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      setBountyData(data);
      toast({ title: "Bounty Report Generated", description: data.found ? `Program: ${data.program?.name}` : "Direct contact email generated" });
    },
    onError: (err: Error) => {
      toast({ title: "Report Generation Failed", description: err.message, variant: "destructive" });
    },
  });

  const handleLookupAndPrepare = async () => {
    try {
      const lookupRes = await apiRequest("POST", "/api/bounty/lookup", { contractAddress, chain });
      const lookup = await lookupRes.json();
      const programName = lookup.found ? lookup.program?.name : undefined;
      prepareMutation.mutate(programName);
    } catch (err: any) {
      // Even if lookup fails, try to prepare without a program
      prepareMutation.mutate(undefined);
    }
  };

  const copyReport = () => {
    const report = bountyData?.report || bountyData?.submission?.report || "";
    navigator.clipboard.writeText(report).then(
      () => toast({ title: "Report Copied", description: "Markdown report copied to clipboard" }),
      () => toast({ title: "Copy Failed", variant: "destructive" })
    );
  };

  if (!findings.length || !contractAddress) return null;

  return (
    <Card className="border-primary/20">
      <CardHeader className="pb-2 cursor-pointer" onClick={() => setIsOpen(!isOpen)}>
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-2">
            <Rocket className="h-4 w-4 text-primary" />
            🚀 Bug Bounty Submission
          </CardTitle>
          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </div>
      </CardHeader>
      {isOpen && (
        <CardContent className="space-y-3">
          <Button
            onClick={handleLookupAndPrepare}
            disabled={prepareMutation.isPending || lookupMutation.isPending}
            className="w-full"
            data-testid="button-prepare-bounty"
          >
            {prepareMutation.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Rocket className="h-4 w-4 mr-2" />
            )}
            🚀 Lookup Program & Generate Report
          </Button>

          {bountyData && (
            <div className="space-y-3 pt-2 border-t">
              {bountyData.found !== false && bountyData.program && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground uppercase font-semibold">Bounty Program</p>
                  <p className="text-sm font-semibold">{bountyData.program.name}</p>
                  {bountyData.estimatedPayout && (
                    <p className="text-xs">
                      <span className="text-muted-foreground">Est. Payout: </span>
                      <span className="text-green-400 font-semibold">{bountyData.estimatedPayout}</span>
                    </p>
                  )}
                </div>
              )}

              {bountyData.found === false && (
                <div className="p-2.5 rounded bg-yellow-500/10 border border-yellow-500/20">
                  <p className="text-xs text-yellow-400">{bountyData.message || "No bounty program found. Direct contact email generated."}</p>
                </div>
              )}

              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={copyReport}
                  data-testid="button-copy-bounty-report"
                >
                  <Clipboard className="h-3.5 w-3.5 mr-1.5" />
                  📋 Copy Report
                </Button>
                {bountyData.submissionUrl && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(bountyData.submissionUrl, "_blank")}
                    data-testid="button-open-submission"
                  >
                    <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                    🔗 Open Submission Page
                  </Button>
                )}
              </div>

              {(bountyData.report || bountyData.submission?.report) && (
                <div className="p-3 rounded bg-black/40 border border-border/30 max-h-[200px] overflow-y-auto">
                  <pre className="text-[11px] font-mono text-muted-foreground whitespace-pre-wrap">
                    {(bountyData.report || bountyData.submission?.report || "").substring(0, 2000)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

// ─── 1E. Full Pipeline ─────────────────────────────────────────

function FullPipelinePanel() {
  const { toast } = useToast();
  const [address, setAddress] = useState("");
  const [chain, setChain] = useState("ethereum");
  const [result, setResult] = useState<any>(null);
  const [isOpen, setIsOpen] = useState(false);

  const pipelineStages = [
    "fetchSource",
    "scan",
    "verify",
    "bountyLookup",
    "report",
  ];
  const stageLabels: Record<string, string> = {
    fetchSource: "📡 Fetching Source Code",
    scan: "🔍 Scanning for Vulnerabilities",
    verify: "🧪 Verifying on Fork",
    bountyLookup: "🏆 Finding Bounty Program",
    report: "📝 Generating Report",
  };

  const pipelineMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/debug/full-pipeline", { contractAddress: address, chain });
      return res.json();
    },
    onSuccess: (data: any) => {
      setResult(data);
      const findingsCount = data.findings?.length || 0;
      const verifiedCount = data.stages?.verify?.exploitable || 0;
      toast({
        title: "Pipeline Complete",
        description: `${findingsCount} findings, ${verifiedCount} verified. Duration: ${(data.durationMs / 1000).toFixed(1)}s`,
      });
    },
    onError: (err: Error) => {
      toast({ title: "Pipeline Failed", description: err.message, variant: "destructive" });
    },
  });

  const getStageProgress = (): number => {
    if (!result?.stages) return pipelineMutation.isPending ? 15 : 0;
    const completed = pipelineStages.filter((s) => result.stages[s]).length;
    return Math.round((completed / pipelineStages.length) * 100);
  };

  return (
    <Card className="border-primary/30 bg-gradient-to-br from-primary/5 to-transparent">
      <CardHeader className="pb-2 cursor-pointer" onClick={() => setIsOpen(!isOpen)}>
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-2">
            <Zap className="h-4 w-4 text-primary" />
            ⚡ Full Pipeline — Scan → Verify → Bounty → Report
          </CardTitle>
          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </div>
      </CardHeader>
      {isOpen && (
        <CardContent className="space-y-4">
          <div className="flex gap-2 flex-wrap">
            <Input
              placeholder="0x... contract address"
              className="font-mono flex-1 min-w-[240px]"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              data-testid="input-pipeline-address"
            />
            <Select value={chain} onValueChange={setChain}>
              <SelectTrigger className="w-[140px]" data-testid="select-pipeline-chain">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ethereum">Ethereum</SelectItem>
                <SelectItem value="polygon">Polygon</SelectItem>
                <SelectItem value="bsc">BSC</SelectItem>
                <SelectItem value="arbitrum">Arbitrum</SelectItem>
                <SelectItem value="optimism">Optimism</SelectItem>
                <SelectItem value="avalanche">Avalanche</SelectItem>
              </SelectContent>
            </Select>
            <Button
              onClick={() => { setResult(null); pipelineMutation.mutate(); }}
              disabled={pipelineMutation.isPending || !address}
              data-testid="button-run-pipeline"
            >
              {pipelineMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Zap className="h-4 w-4 mr-2" />
              )}
              Run Full Pipeline
            </Button>
          </div>

          {(pipelineMutation.isPending || result) && (
            <div className="space-y-3">
              <Progress value={getStageProgress()} className="h-2" />
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {pipelineStages.map((stage) => {
                  const stageResult = result?.stages?.[stage];
                  const isActive = pipelineMutation.isPending && !stageResult;
                  return (
                    <div
                      key={stage}
                      className={`p-2 rounded text-center text-[10px] border ${
                        stageResult?.success
                          ? "border-green-500/30 bg-green-500/10 text-green-400"
                          : stageResult && !stageResult.success
                            ? "border-red-500/30 bg-red-500/10 text-red-400"
                            : isActive
                              ? "border-primary/30 bg-primary/5 text-primary animate-pulse"
                              : "border-border/30 text-muted-foreground"
                      }`}
                    >
                      {stageResult?.success ? (
                        <CheckCircle2 className="h-3 w-3 mx-auto mb-0.5" />
                      ) : stageResult && !stageResult.success ? (
                        <XCircle className="h-3 w-3 mx-auto mb-0.5" />
                      ) : isActive ? (
                        <Loader2 className="h-3 w-3 mx-auto mb-0.5 animate-spin" />
                      ) : null}
                      <p className="font-semibold truncate">{stageLabels[stage]?.split(" ").slice(1).join(" ") || stage}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {result && !result.error && (
            <div className="space-y-3 pt-2 border-t">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-2 rounded bg-secondary/50">
                  <p className="text-lg font-bold text-destructive">{result.findings?.length || 0}</p>
                  <p className="text-[10px] text-muted-foreground">Findings</p>
                </div>
                <div className="p-2 rounded bg-secondary/50">
                  <p className="text-lg font-bold text-green-400">{result.stages?.verify?.exploitable || 0}</p>
                  <p className="text-[10px] text-muted-foreground">Verified</p>
                </div>
                <div className="p-2 rounded bg-secondary/50">
                  <p className="text-lg font-bold text-primary">{result.bountyProgram ? "✅" : "❌"}</p>
                  <p className="text-[10px] text-muted-foreground">Bounty Program</p>
                </div>
                <div className="p-2 rounded bg-secondary/50">
                  <p className="text-lg font-bold">{((result.durationMs || 0) / 1000).toFixed(1)}s</p>
                  <p className="text-[10px] text-muted-foreground">Duration</p>
                </div>
              </div>

              {result.bountyProgram && (
                <div className="p-2.5 rounded bg-green-500/10 border border-green-500/20">
                  <p className="text-xs text-green-400 font-semibold">
                    🏆 {result.bountyProgram.name} — Max: {result.bountyProgram.maxPayout}
                  </p>
                  {result.submission?.submissionUrl && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() => window.open(result.submission.submissionUrl, "_blank")}
                    >
                      <ExternalLink className="h-3 w-3 mr-1" /> Open Submission Page
                    </Button>
                  )}
                </div>
              )}

              {result.submission?.report && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-muted-foreground uppercase">Generated Report</p>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 text-[10px]"
                      onClick={() => {
                        navigator.clipboard.writeText(result.submission.report);
                        toast({ title: "Report copied to clipboard" });
                      }}
                    >
                      <Clipboard className="h-3 w-3 mr-1" /> Copy
                    </Button>
                  </div>
                  <div className="p-3 rounded bg-black/40 border border-border/30 max-h-[200px] overflow-y-auto">
                    <pre className="text-[11px] font-mono text-muted-foreground whitespace-pre-wrap">
                      {result.submission.report.substring(0, 3000)}
                    </pre>
                  </div>
                </div>
              )}

              {result.directContactEmail && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase">Direct Contact Email</p>
                  <div className="p-3 rounded bg-black/40 border border-border/30 max-h-[150px] overflow-y-auto">
                    <pre className="text-[11px] font-mono text-muted-foreground whitespace-pre-wrap">
                      {result.directContactEmail.substring(0, 2000)}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          )}

          {result?.error && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/20">
              <p className="text-sm text-red-400">{result.error}</p>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

// ─── Task 3: System Status Indicator ───────────────────────────

function SystemStatusIndicator() {
  const { data, isLoading } = useQuery<{
    system: Record<string, string>;
    project: Record<string, string>;
    timestamp: string;
  }>({
    queryKey: ["/api/debug/status"],
    refetchInterval: 30000,
  });

  if (isLoading) return null;

  const tools = data?.system || {};
  const project = data?.project || {};

  const isAvailable = (val: string) =>
    val && !val.includes("NOT INSTALLED") && !val.includes("missing");

  return (
    <Card className="border-border/30">
      <CardContent className="p-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <Server className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-[10px] font-semibold text-muted-foreground uppercase">System Status</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(tools).map(([name, value]) => (
              <Badge
                key={name}
                variant="outline"
                className={`text-[9px] font-mono ${
                  isAvailable(value)
                    ? "border-green-500/30 text-green-400 bg-green-500/5"
                    : "border-red-500/30 text-red-400 bg-red-500/5"
                }`}
              >
                {isAvailable(value) ? (
                  <CheckCircle2 className="h-2.5 w-2.5 mr-1" />
                ) : (
                  <XCircle className="h-2.5 w-2.5 mr-1" />
                )}
                {name}
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5 ml-auto">
            {project.vulnerableContracts && (
              <Badge variant="outline" className="text-[9px] font-mono">
                {project.vulnerableContracts} vuln files
              </Badge>
            )}
            {project.drainableTargets && (
              <Badge variant="outline" className="text-[9px] font-mono text-red-400 border-red-500/30">
                {project.drainableTargets} drainable
              </Badge>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── MetaMask Wallet Connection Hook ────────────────────────────
function useWallet() {
  const [address, setAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const connect = async () => {
    if (!(window as any).ethereum) {
      alert("MetaMask not detected. Please install MetaMask.");
      return;
    }
    setConnecting(true);
    try {
      const accounts = await (window as any).ethereum.request({ method: "eth_requestAccounts" });
      if (accounts?.[0]) setAddress(accounts[0]);
    } catch (e) {
      console.error("Wallet connect error:", e);
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = () => setAddress(null);

  useEffect(() => {
    const eth = (window as any).ethereum;
    if (!eth) return;
    eth.on?.("accountsChanged", (accounts: string[]) => setAddress(accounts[0] || null));
    // Check if already connected
    eth.request?.({ method: "eth_accounts" }).then((accounts: string[]) => {
      if (accounts?.[0]) setAddress(accounts[0]);
    });
  }, []);

  return { address, connecting, connect, disconnect };
}

// ─── Real-Time Log Panel ────────────────────────────────────────
function RealTimeLogPanel({ logs }: { logs: Array<{ level: string; message: string; timestamp: number }> }) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const levelColors: Record<string, string> = {
    success: "text-green-400",
    error: "text-red-400",
    warn: "text-yellow-400",
    info: "text-blue-400",
  };

  const levelIcons: Record<string, string> = {
    success: "✅",
    error: "❌",
    warn: "⚠️",
    info: "🔍",
  };

  if (logs.length === 0) return null;

  return (
    <Card className="border-muted">
      <CardHeader className="py-2 px-4">
        <CardTitle className="text-sm flex items-center gap-2">
          <Terminal className="h-4 w-4" />
          Live Execution Log
          <Badge variant="outline" className="text-[10px]">{logs.length} events</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="bg-black/50 rounded-b-lg max-h-64 overflow-y-auto font-mono text-xs p-3 space-y-1">
          {logs.map((log, i) => (
            <div key={i} className={`flex gap-2 ${levelColors[log.level] || "text-gray-400"}`}>
              <span className="text-gray-600 shrink-0">
                {new Date(log.timestamp).toLocaleTimeString()}
              </span>
              <span>{levelIcons[log.level] || "•"}</span>
              <span>{log.message}</span>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Wallet Connect Button ──────────────────────────────────────
function WalletConnectButton({ wallet }: { wallet: ReturnType<typeof useWallet> }) {
  return (
    <div className="flex items-center gap-2">
      {wallet.address ? (
        <>
          <Badge variant="outline" className="font-mono text-[10px] text-green-400 border-green-600">
            🟢 {wallet.address.slice(0, 6)}...{wallet.address.slice(-4)}
          </Badge>
          <Button size="sm" variant="ghost" onClick={wallet.disconnect} className="text-xs h-7 px-2">
            Disconnect
          </Button>
        </>
      ) : (
        <Button size="sm" variant="outline" onClick={wallet.connect} disabled={wallet.connecting} className="text-xs h-7">
          {wallet.connecting ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : "🦊"}
          {wallet.connecting ? "Connecting..." : "Connect Wallet"}
        </Button>
      )}
    </div>
  );
}

export default function Scanner() {
  const [inputMode, setInputMode] = useState<"code" | "address">("code");
  const [contractCode, setContractCode] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [chain, setChain] = useState("ethereum");
  const [scanView, setScanView] = useState<"manual" | "continuous" | "watcher">("manual");
  const [fileScanResult, setFileScanResult] = useState<any>(null);
  const [verificationResults, setVerificationResults] = useState<Record<string, any>>({});
  const [isVerifyingAll, setIsVerifyingAll] = useState(false);
  const [executionLogs, setExecutionLogs] = useState<Array<{ level: string; message: string; timestamp: number }>>([]);
  const wallet = useWallet();
  const { toast } = useToast();

  // Helper to add execution logs
  const addLog = (level: string, message: string) => {
    setExecutionLogs(prev => [...prev, { level, message, timestamp: Date.now() }]);
  };

  const { data: scanHistory, isLoading: historyLoading } = useQuery<ScanJob[]>({
    queryKey: ["/api/scans"],
  });

  const scanMutation = useMutation({
    mutationFn: async () => {
      const body = inputMode === "code"
        ? { contractCode, chain }
        : { contractAddress, chain };
      const res = await apiRequest("POST", "/api/scan", body);
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/scans"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      setVerificationResults({});
      const critCount = data.findings.filter((f: ScanFinding) => f.severity === "Critical").length;
      const source = data.dataSource === "etherscan" ? ` (Source: ${data.contractName || "Etherscan"})` : "";
      toast({
        title: "Scan Complete",
        description: `Found ${data.findings.length} issues (${critCount} critical)${source}`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Scan Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // 1C: Verify all findings for a scan (with logging)
  const verifyAllFindings = async (scanId: string, addr?: string, ch?: string) => {
    setIsVerifyingAll(true);
    setExecutionLogs([]);
    addLog("info", `Starting verification for scan ${scanId.slice(0, 8)}...`);
    addLog("info", `Chain: ${ch || chain} | Target: ${addr || contractAddress || "from scan"}`);
    if (wallet.address) addLog("info", `Connected wallet: ${wallet.address}`);
    addLog("info", "🍴 Forking chain for exploit simulation...");
    try {
      const res = await apiRequest("POST", "/api/verify", {
        scanJobId: scanId,
        contractAddress: addr,
        chain: ch,
      });
      const data = await res.json();
      if (data.results) {
        const newResults: Record<string, any> = {};
        for (const r of data.results) {
          if (r.id) {
            newResults[r.id] = r;
            if (r.verified) {
              addLog("success", `⚡ VERIFIED EXPLOITABLE: ${r.type} (line ${r.line}) — ${r.verificationStatus}`);
            } else if (r.verificationStatus === "COMPILATION_FAILED") {
              addLog("warn", `🔨 Compilation failed for ${r.type} exploit — may need manual review`);
            } else {
              addLog("info", `❌ ${r.type} — ${r.verificationStatus || "not exploitable on fork"}`);
            }
          }
        }
        setVerificationResults(newResults);
        const verifiedCount = data.results.filter((r: any) => r.verified).length;
        addLog(verifiedCount > 0 ? "success" : "info",
          `🏁 Verification complete: ${verifiedCount}/${data.total} confirmed exploitable`);
        toast({
          title: "Verification Complete",
          description: `${verifiedCount}/${data.total} findings verified as exploitable`,
        });
      }
    } catch (err: any) {
      addLog("error", `Verification failed: ${err.message}`);
      toast({ title: "Verification Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsVerifyingAll(false);
    }
  };

  const activeScan = fileScanResult || scanMutation.data;
  const latestScan = activeScan as (ScanJob & { dataSource?: string; contractName?: string }) | undefined;
  const findings = latestScan?.findings || [];
  const criticalCount = findings.filter((f) => f.severity === "Critical").length;
  const highCount = findings.filter((f) => f.severity === "High").length;
  const mediumCount = findings.filter((f) => f.severity === "Medium").length;
  const lowCount = findings.filter((f) => f.severity === "Low" || f.severity === "Info").length;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-page-title">Vulnerability Scanner</h1>
          <p className="text-sm text-muted-foreground">
            Scan smart contracts for flash loan exploitable vulnerabilities — fetches real source code from Etherscan
          </p>
        </div>
        <WalletConnectButton wallet={wallet} />
      </div>

      {/* Task 3: System Status Indicator */}
      <SystemStatusIndicator />

      <div className="flex items-center gap-3 mb-2 flex-wrap">
        <Button
          variant={scanView === "manual" ? "default" : "outline"}
          size="sm"
          onClick={() => setScanView("manual")}
          data-testid="button-manual-scan"
        >
          <Search className="h-3.5 w-3.5 mr-1.5" />
          Manual Scan
        </Button>
        <Button
          variant={scanView === "continuous" ? "default" : "outline"}
          size="sm"
          onClick={() => setScanView("continuous")}
          data-testid="button-continuous-scan"
        >
          <Radio className="h-3.5 w-3.5 mr-1.5" />
          Continuous Scanner
        </Button>
        <Button
          variant={scanView === "watcher" ? "default" : "outline"}
          size="sm"
          onClick={() => setScanView("watcher")}
          data-testid="button-file-watcher"
        >
          <Eye className="h-3.5 w-3.5 mr-1.5" />
          File Watcher
        </Button>
      </div>

      <DebugLogPanel />
      <AutoExploitBanner />

      {/* 1E: Full Pipeline — always visible at the top */}
      <FullPipelinePanel />

      {scanView === "continuous" ? (
        <ContinuousScanPanel />
      ) : scanView === "watcher" ? (
        <FileWatcherPanel />
      ) : (
        <>
          {/* 1A: File Upload Area */}
          <FileUploadArea
            chain={chain}
            onScanResult={(data) => {
              setFileScanResult(data);
              setVerificationResults({});
            }}
          />

          <Card>
            <CardContent className="p-4 space-y-4">
              <Tabs value={inputMode} onValueChange={(v) => setInputMode(v as "code" | "address")}>
                <TabsList>
                  <TabsTrigger value="code" data-testid="tab-code-input">Paste Code</TabsTrigger>
                  <TabsTrigger value="address" data-testid="tab-address-input">Contract Address</TabsTrigger>
                </TabsList>

                <TabsContent value="code" className="mt-3 space-y-3">
                  <Textarea
                    placeholder="Paste Solidity source code here..."
                    className="font-mono text-sm min-h-[240px] resize-y"
                    value={contractCode}
                    onChange={(e) => setContractCode(e.target.value)}
                    data-testid="input-contract-code"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setContractCode(EXAMPLE_CONTRACT)}
                    data-testid="button-load-example"
                  >
                    Load Example Contract
                  </Button>
                </TabsContent>

                <TabsContent value="address" className="mt-3 space-y-3">
                  <Input
                    placeholder="0x..."
                    className="font-mono"
                    value={contractAddress}
                    onChange={(e) => setContractAddress(e.target.value)}
                    data-testid="input-contract-address"
                  />
                  <p className="text-xs text-muted-foreground">
                    Enter a verified contract address. Real source code will be fetched from Etherscan/Polygonscan/BSCScan.
                  </p>
                </TabsContent>
              </Tabs>

              <div className="flex items-center gap-3 flex-wrap">
                <Select value={chain} onValueChange={setChain}>
                  <SelectTrigger className="w-[160px]" data-testid="select-chain">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ethereum">Ethereum</SelectItem>
                    <SelectItem value="polygon">Polygon</SelectItem>
                    <SelectItem value="bsc">BSC</SelectItem>
                    <SelectItem value="arbitrum">Arbitrum</SelectItem>
                    <SelectItem value="optimism">Optimism</SelectItem>
                    <SelectItem value="avalanche">Avalanche</SelectItem>
                  </SelectContent>
                </Select>

                <Button
                  onClick={() => {
                    setFileScanResult(null);
                    setVerificationResults({});
                    scanMutation.mutate();
                  }}
                  disabled={scanMutation.isPending || (!contractCode && !contractAddress)}
                  data-testid="button-scan"
                >
                  {scanMutation.isPending ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4 mr-2" />
                  )}
                  {scanMutation.isPending ? "Scanning..." : "Scan Contract"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {scanMutation.isPending && (
            <Card>
              <CardContent className="p-6 space-y-3">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <div>
                    <p className="text-sm font-medium">
                      {inputMode === "address" ? "Fetching source from Etherscan & scanning..." : "Scanning contract..."}
                    </p>
                    <p className="text-xs text-muted-foreground">Running 40+ vulnerability pattern checks</p>
                  </div>
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </CardContent>
            </Card>
          )}

          {latestScan && !scanMutation.isPending && (
            <>
              {latestScan.dataSource === "etherscan" && (
                <Card className="border-primary/30">
                  <CardContent className="p-3 flex items-center gap-2">
                    <Radio className="h-4 w-4 text-primary" />
                    <span className="text-sm">
                      Real source code fetched from Etherscan
                      {latestScan.contractName && (
                        <span className="font-semibold"> — {latestScan.contractName}</span>
                      )}
                    </span>
                  </CardContent>
                </Card>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Card className={criticalCount > 0 ? "border-destructive/30" : ""}>
                  <CardContent className="p-3 text-center">
                    <p className="text-2xl font-bold text-destructive" data-testid="text-critical-count">{criticalCount}</p>
                    <p className="text-xs text-muted-foreground">Critical</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-3 text-center">
                    <p className="text-2xl font-bold text-chart-3" data-testid="text-high-count">{highCount}</p>
                    <p className="text-xs text-muted-foreground">High</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-3 text-center">
                    <p className="text-2xl font-bold" data-testid="text-medium-count">{mediumCount}</p>
                    <p className="text-xs text-muted-foreground">Medium</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-3 text-center">
                    <p className="text-2xl font-bold text-chart-2" data-testid="text-low-count">{lowCount}</p>
                    <p className="text-xs text-muted-foreground">Low/Info</p>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <CardTitle className="text-sm font-semibold">
                      {latestScan.safeToInteract ? (
                        <span className="flex items-center gap-1.5">
                          <Info className="h-4 w-4 text-chart-2" />
                          No critical issues found
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5">
                          <ShieldAlert className="h-4 w-4 text-destructive" />
                          Critical vulnerabilities detected
                        </span>
                      )}
                    </CardTitle>
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* 1C: Verify All Findings button */}
                      {findings.length > 0 && latestScan.id && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => verifyAllFindings(
                            latestScan.id,
                            latestScan.contractAddress || contractAddress,
                            latestScan.chain || chain
                          )}
                          disabled={isVerifyingAll}
                          data-testid="button-verify-all"
                        >
                          {isVerifyingAll ? (
                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <FlaskConical className="h-3.5 w-3.5 mr-1.5" />
                          )}
                          🧪 Verify All on Fork
                        </Button>
                      )}
                      {criticalCount > 0 && (
                        <Link href="/flash-loans">
                          <Button variant="destructive" size="sm" data-testid="button-send-to-flash-loans">
                            <Flame className="h-3.5 w-3.5 mr-1.5" />
                            Generate Exploits
                            <ArrowRight className="h-3.5 w-3.5 ml-1" />
                          </Button>
                        </Link>
                      )}
                      {criticalCount > 0 && (
                        <Button variant="outline" size="sm" asChild data-testid="button-generate-report">
                          <a href="/reports">
                            <FileText className="h-3.5 w-3.5 mr-1.5" />
                            Generate Report
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {findings.map((finding) => (
                    <FindingCard
                      key={finding.id}
                      finding={finding}
                      scanId={latestScan.id}
                      contractAddress={latestScan.contractAddress || contractAddress}
                      chain={latestScan.chain || chain}
                      verificationResult={verificationResults[finding.id]}
                      onVerify={() => verifyAllFindings(
                        latestScan.id,
                        latestScan.contractAddress || contractAddress,
                        latestScan.chain || chain
                      )}
                      isVerifying={isVerifyingAll}
                    />
                  ))}
                  {findings.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-6">
                      No vulnerabilities detected in this contract
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* 1D: Bounty Submission Panel */}
              {findings.length > 0 && (
                <BountySubmissionPanel
                  findings={findings}
                  contractAddress={latestScan.contractAddress || contractAddress}
                  chain={latestScan.chain || chain}
                />
              )}
            </>
          )}

          {!latestScan && !scanMutation.isPending && (
            <Card>
              <CardContent className="py-12 text-center">
                <Search className="h-10 w-10 mx-auto mb-3 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground">Paste Solidity code or enter a contract address to begin scanning</p>
                <p className="text-xs text-muted-foreground mt-1">Enter any verified contract address — real source code is fetched from Etherscan</p>
              </CardContent>
            </Card>
          )}

          {/* 1B: Saved Contracts Browser */}
          <SavedContractsBrowser />
        </>
      )}

      {/* Real-Time Execution Log Panel */}
      <RealTimeLogPanel logs={executionLogs} />
    </div>
  );
}
