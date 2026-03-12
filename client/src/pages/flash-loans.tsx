import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useWallet } from "@/hooks/use-wallet";
import {
  Flame,
  Copy,
  Check,
  Download,
  AlertTriangle,
  Code,
  Target,
  Loader2,
  ShieldAlert,
  ArrowRight,
  Zap,
  FileCode,
  Crosshair,
  PlayCircle,
  StopCircle,
  Radio,
  Plus,
  Search,
  Shield,
  CheckCircle,
  XCircle,
  Rocket,
  Wallet,
  Fuel,
  Server,
  ExternalLink,
  Terminal,
  Send,
  Link2,
  CircleDot,
  Coins,
  Filter,
  SlidersHorizontal,
  BookOpen,
  Wrench,
  Clock,
  TrendingUp,
  AlertOctagon,
  ChevronDown,
  ChevronUp,
  Info,
  CircleAlert,
  GaugeCircle,
} from "lucide-react";
import { TokenBalanceRow } from "@/components/token-balance-row";

interface ExploitContract {
  name: string;
  code: string;
  vulnType: string;
  severity: string;
  description: string;
  estimatedImpact: string;
  attackVector: string;
  gasEstimate: string;
  stepByStepGuide?: string[];
  prerequisites?: string[];
  profitEstimate?: string;
  difficulty?: "Beginner" | "Intermediate" | "Advanced" | "Expert";
  requiredTools?: string[];
  timeEstimate?: string;
  riskWarnings?: string[];
  falsePositiveScore?: number;
  falsePositiveReasons?: string[];
}

interface DeploymentGas {
  gasLimit: number;
  gasPriceGwei: number;
  costEth: number;
  costUsd: number;
}

interface ExploitPackage {
  exploitName: string;
  vulnType: string;
  severity: string;
  targetAddress: string;
  chain: string;
  deployment: {
    flashLoanProvider: { name: string; address: string; poolAddress: string };
    targetContract: { address: string; name: string };
    tokens: Array<{ symbol: string; address: string; decimals: number }>;
    router: { name: string; address: string };
    chain: { name: string; chainId: number; rpcUrl: string; explorerUrl: string };
    gasEstimate: DeploymentGas;
    flashLoanAmount: { token: string; amount: string; amountFormatted: string; feePercent: number; feeAmount: string };
    constructorArgs: string[];
    deployCommand: string;
    executionCalldata: string;
  };
  readyToDeploy: boolean;
  timestamp: number;
}

interface ContractResult {
  address: string;
  name: string;
  chain: string;
  protocol?: string;
  findingsCount: number;
  exploits: ExploitContract[];
  error?: string;
}

function SeverityBadge({ severity }: { severity: string }) {
  const variants: Record<string, string> = {
    Critical: "bg-destructive/15 text-destructive border-destructive/30",
    High: "bg-chart-3/15 text-chart-3 border-chart-3/30",
    Medium: "bg-chart-3/10 text-chart-3/80 border-chart-3/20",
    Low: "bg-chart-2/15 text-chart-2 border-chart-2/30",
    Info: "bg-muted text-muted-foreground border-border",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${variants[severity] || variants.Info}`}>
      {severity}
    </span>
  );
}

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };
  return (
    <Button size="sm" variant="outline" onClick={handleCopy} data-testid={`button-copy-${label || "code"}`}>
      {copied ? <Check className="h-3.5 w-3.5 mr-1.5" /> : <Copy className="h-3.5 w-3.5 mr-1.5" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

function DownloadButton({ code, filename }: { code: string; filename: string }) {
  const handleDownload = () => {
    const blob = new Blob([code], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Button size="sm" variant="outline" onClick={handleDownload} data-testid={`button-download-${filename}`}>
      <Download className="h-3.5 w-3.5 mr-1.5" />
      Download .sol
    </Button>
  );
}

function AttackFlowDiagram({ attackVector }: { attackVector: string }) {
  const steps = attackVector.split("→").map((s) => s.trim());
  return (
    <div className="flex items-center gap-1 flex-wrap">
      {steps.map((step, i) => (
        <div key={i} className="flex items-center gap-1">
          <span className="inline-flex items-center px-2 py-1 rounded bg-secondary text-[11px] font-mono">{step}</span>
          {i < steps.length - 1 && <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />}
        </div>
      ))}
    </div>
  );
}

function DeploymentPanel({ pkg, wallet }: { pkg: ExploitPackage; wallet: ReturnType<typeof useWallet> }) {
  const d = pkg.deployment;
  const { toast } = useToast();
  const [deployedAddress, setDeployedAddress] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txStatus, setTxStatus] = useState<"pending" | "success" | "reverted" | null>(null);

  const sendExecuteTransaction = useCallback(async () => {
    if (!wallet.isConnected || !window.ethereum || !deployedAddress) return;
    setIsSending(true);
    setTxHash(null);
    setTxStatus(null);

    try {
      const { BrowserProvider, Contract, parseUnits } = await import("ethers");
      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();

      const targetChainId = d.chain.chainId;
      if (wallet.chainId !== targetChainId) {
        toast({ title: "Switching Chain", description: `Switching to ${d.chain.name}...` });
        const switched = await wallet.switchChain(d.chain.name);
        if (!switched) throw new Error(`Failed to switch to ${d.chain.name}`);
        await new Promise((r) => setTimeout(r, 2000));
      }

      const exploitABI = [
        "function executeAttack(uint256 amount) external",
        "function execute() external",
        "function attack() external",
        "function run(uint256 amount) external",
      ];

      const contract = new Contract(deployedAddress, exploitABI, signer);

      toast({ title: "Sending Transaction", description: "Confirm in your wallet..." });

      let tx;
      const flashAmount = d.flashLoanAmount.amount;
      try {
        tx = await contract.executeAttack(BigInt(flashAmount));
      } catch {
        try {
          tx = await contract.execute();
        } catch {
          try {
            tx = await contract.attack();
          } catch {
            tx = await contract.run(BigInt(flashAmount));
          }
        }
      }

      setTxHash(tx.hash);
      setTxStatus("pending");
      toast({ title: "Transaction Sent", description: `Hash: ${tx.hash.slice(0, 18)}...` });

      const receipt = await tx.wait();
      const success = receipt.status === 1;
      setTxStatus(success ? "success" : "reverted");

      if (success) {
        toast({ title: "Transaction Confirmed", description: `Exploit executed in block ${receipt.blockNumber}` });
      } else {
        toast({ title: "Transaction Reverted", description: "The exploit reverted on-chain", variant: "destructive" });
      }
    } catch (err: any) {
      const msg = err.code === "ACTION_REJECTED"
        ? "Transaction rejected by user"
        : err.reason || err.shortMessage || err.message || "Unknown error";
      toast({ title: "Transaction Failed", description: msg, variant: "destructive" });
      setTxStatus(null);
    } finally {
      setIsSending(false);
    }
  }, [wallet, deployedAddress, d, toast]);

  return (
    <div className="space-y-3 p-4 rounded-md bg-card border border-primary/20" data-testid="panel-deployment">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1.5">
        <Rocket className="h-3 w-3" /> Deployment Package — Live Data
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-2">
          <div className="p-2.5 rounded bg-secondary/50 space-y-1">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase">Flash Loan Provider</p>
            <p className="text-xs font-mono font-medium">{d.flashLoanProvider.name}</p>
            <p className="text-[10px] text-muted-foreground font-mono break-all">{d.flashLoanProvider.poolAddress}</p>
          </div>
          <div className="p-2.5 rounded bg-secondary/50 space-y-1">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase">Flash Loan Amount</p>
            <p className="text-xs font-mono font-medium">{d.flashLoanAmount.amountFormatted}</p>
            <p className="text-[10px] text-muted-foreground">Fee: {d.flashLoanAmount.feePercent}%</p>
          </div>
          <div className="p-2.5 rounded bg-secondary/50 space-y-1">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase">DEX Router</p>
            <p className="text-xs font-mono font-medium">{d.router.name}</p>
            <p className="text-[10px] text-muted-foreground font-mono break-all">{d.router.address}</p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="p-2.5 rounded bg-secondary/50 space-y-1">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
              <Fuel className="h-3 w-3" /> Gas Estimate (Live)
            </p>
            <p className="text-xs font-mono font-medium">{d.gasEstimate.gasPriceGwei} Gwei</p>
            <p className="text-[10px] text-muted-foreground">
              {d.gasEstimate.gasLimit.toLocaleString()} gas limit · ~{d.gasEstimate.costEth} ETH · ~${d.gasEstimate.costUsd.toFixed(2)}
            </p>
          </div>
          <div className="p-2.5 rounded bg-secondary/50 space-y-1">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
              <Server className="h-3 w-3" /> Chain
            </p>
            <p className="text-xs font-mono font-medium">{d.chain.name} (Chain ID: {d.chain.chainId})</p>
            <a href={d.chain.explorerUrl} target="_blank" rel="noopener noreferrer" className="text-[10px] text-primary hover:underline inline-flex items-center gap-1">
              Explorer <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
          <div className="p-2.5 rounded bg-secondary/50 space-y-1">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase">Tokens Available</p>
            <div className="flex flex-wrap gap-1">
              {d.tokens.map((t) => (
                <span key={t.symbol} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-background border">{t.symbol}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
          <Terminal className="h-3 w-3" /> Deploy Command (Foundry)
        </p>
        <div className="relative">
          <pre className="p-3 rounded bg-background border text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
            {d.deployCommand}
          </pre>
          <div className="absolute top-1 right-1">
            <CopyButton text={d.deployCommand} label="deploy-cmd" />
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
          <Terminal className="h-3 w-3" /> Execute Attack Command
        </p>
        <div className="relative">
          <pre className="p-3 rounded bg-background border text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
            {d.executionCalldata}
          </pre>
          <div className="absolute top-1 right-1">
            <CopyButton text={d.executionCalldata} label="exec-cmd" />
          </div>
        </div>
      </div>

      <div className="space-y-3 pt-1">
        {wallet.isConnected ? (
          <div className="space-y-2">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
              <Send className="h-3 w-3" /> Execute via Wallet
            </p>
            <div className="flex items-center gap-2">
              <Input
                placeholder="Deployed contract address (0x...)"
                value={deployedAddress}
                onChange={(e) => setDeployedAddress(e.target.value)}
                className="text-xs font-mono h-8 flex-1"
                data-testid="input-deployed-address"
              />
              <Button
                size="sm"
                variant="destructive"
                onClick={sendExecuteTransaction}
                disabled={isSending || !deployedAddress || !/^0x[a-fA-F0-9]{40}$/.test(deployedAddress)}
                data-testid="button-send-transaction"
              >
                {isSending ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5 mr-1.5" />
                )}
                {isSending ? "Sending..." : "Send Transaction"}
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Deploy with Foundry first, then paste the deployed address above to execute the attack via MetaMask
            </p>
            {txHash && (
              <div className={`p-2.5 rounded border ${txStatus === "success" ? "border-primary/30 bg-primary/5" : txStatus === "reverted" ? "border-destructive/30 bg-destructive/5" : "border-chart-3/30 bg-chart-3/5"}`}>
                <div className="flex items-center gap-2">
                  {txStatus === "pending" && <Loader2 className="h-3 w-3 animate-spin text-chart-3" />}
                  {txStatus === "success" && <CheckCircle className="h-3 w-3 text-primary" />}
                  {txStatus === "reverted" && <XCircle className="h-3 w-3 text-destructive" />}
                  <p className="text-[11px] font-mono break-all" data-testid="text-tx-hash">{txHash}</p>
                </div>
                <a
                  href={`${d.chain.explorerUrl}/tx/${txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] text-primary hover:underline inline-flex items-center gap-1 mt-1"
                >
                  View on Explorer <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="destructive"
              disabled
              data-testid="button-send-transaction"
            >
              <Send className="h-3.5 w-3.5 mr-1.5" />
              Send Transaction
            </Button>
            <span className="text-[10px] text-muted-foreground flex items-center gap-1">
              <Wallet className="h-3 w-3" />
              Connect wallet above to execute transactions
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function ExploitCard({ exploit, index, contractName, contractAddress, chain, wallet }: { exploit: ExploitContract; index: number; contractName?: string; contractAddress?: string; chain?: string; wallet: ReturnType<typeof useWallet> }) {
  const { toast } = useToast();
  const [showCode, setShowCode] = useState(false);
  const [exploitPkg, setExploitPkg] = useState<ExploitPackage | null>(null);
  const [isBuilding, setIsBuilding] = useState(false);

  const vulnTypeKey = exploit.vulnType.toLowerCase().includes("oracle") ? "oracle_manipulation"
    : exploit.vulnType.toLowerCase().includes("reentrancy") ? "reentrancy"
    : exploit.vulnType.toLowerCase().includes("sandwich") || exploit.vulnType.toLowerCase().includes("slippage") ? "no_slippage"
    : exploit.vulnType.toLowerCase().includes("callback") ? "unprotected_callback"
    : exploit.vulnType.toLowerCase().includes("access") ? "access_control"
    : exploit.vulnType.toLowerCase().includes("delegatecall") ? "delegatecall_injection"
    : exploit.vulnType.toLowerCase().includes("overflow") || exploit.vulnType.toLowerCase().includes("integer") ? "integer_overflow"
    : exploit.vulnType.toLowerCase().includes("unchecked") || exploit.vulnType.toLowerCase().includes("silent") ? "unchecked_return"
    : "oracle_manipulation";

  const handleAutoExploit = async () => {
    setIsBuilding(true);
    try {
      const res = await apiRequest("POST", "/api/build-exploit-package", {
        exploitName: exploit.name,
        vulnType: vulnTypeKey,
        severity: exploit.severity,
        targetAddress: contractAddress || "0x0000000000000000000000000000000000000000",
        chain: chain || "ethereum",
        exploitCode: exploit.code,
      });
      const pkg = await res.json() as ExploitPackage;
      setExploitPkg(pkg);
      toast({
        title: "Exploit Package Ready",
        description: `Live gas: ${pkg.deployment.gasEstimate.gasPriceGwei} Gwei · Cost: $${pkg.deployment.gasEstimate.costUsd.toFixed(2)} · Flash loan: ${pkg.deployment.flashLoanAmount.amountFormatted}`,
      });
    } catch (err: any) {
      toast({ title: "Build Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsBuilding(false);
    }
  };

  const [showGuide, setShowGuide] = useState(false);
  const fpScore = exploit.falsePositiveScore ?? 50;
  const fpColor = fpScore >= 70 ? "text-primary" : fpScore >= 40 ? "text-chart-3" : "text-destructive";
  const fpBg = fpScore >= 70 ? "bg-primary/10 border-primary/20" : fpScore >= 40 ? "bg-chart-3/10 border-chart-3/20" : "bg-destructive/10 border-destructive/20";
  const fpLabel = fpScore >= 70 ? "Likely Exploitable" : fpScore >= 40 ? "Needs Verification" : "Likely False Positive";
  const difficultyColor = exploit.difficulty === "Beginner" ? "text-primary" : exploit.difficulty === "Intermediate" ? "text-chart-3" : exploit.difficulty === "Advanced" ? "text-orange-500" : "text-destructive";

  return (
    <Card className="border-destructive/20" data-testid={`card-exploit-${index}`}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Flame className="h-4 w-4 text-destructive" />
              <CardTitle className="text-sm font-bold font-mono">{exploit.name}</CardTitle>
              <SeverityBadge severity={exploit.severity} />
              {exploit.difficulty && (
                <Badge variant="outline" className={`text-[10px] ${difficultyColor}`} data-testid={`badge-difficulty-${index}`}>
                  {exploit.difficulty}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {exploit.vulnType}{contractName ? ` — ${contractName}` : ""}
            </p>
            {contractAddress && (
              <>
                <p className="text-[11px] text-muted-foreground font-mono flex items-center gap-1" data-testid={`text-target-address-${index}`}>
                  <Target className="h-3 w-3 shrink-0" />
                  Target: <span className="text-foreground">{contractAddress}</span>
                  {chain && <span className="text-muted-foreground">· {chain}</span>}
                </p>
                <TokenBalanceRow address={contractAddress} chain={chain || "ethereum"} />
              </>
            )}
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <Badge variant="outline" className="text-[10px] font-mono">{exploit.gasEstimate}</Badge>
            {exploit.timeEstimate && (
              <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                <Clock className="h-2.5 w-2.5" /> {exploit.timeEstimate}
              </span>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className={`p-3 rounded-md border ${fpBg}`} data-testid={`panel-fp-score-${index}`}>
          <div className="flex items-center justify-between mb-1.5">
            <p className={`text-xs font-semibold flex items-center gap-1.5 ${fpColor}`}>
              <GaugeCircle className="h-3.5 w-3.5" /> Confidence Score: {fpScore}%
            </p>
            <Badge variant="outline" className={`text-[10px] ${fpColor}`}>{fpLabel}</Badge>
          </div>
          <div className="w-full bg-secondary rounded-full h-1.5 mb-2">
            <div className={`h-1.5 rounded-full ${fpScore >= 70 ? "bg-primary" : fpScore >= 40 ? "bg-chart-3" : "bg-destructive"}`} style={{ width: `${fpScore}%` }} />
          </div>
          {exploit.falsePositiveReasons && exploit.falsePositiveReasons.length > 0 && (
            <div className="space-y-1">
              {exploit.falsePositiveReasons.map((reason, i) => (
                <p key={i} className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                  <Info className="h-3 w-3 shrink-0 mt-0.5" /> {reason}
                </p>
              ))}
            </div>
          )}
        </div>

        <p className="text-sm text-muted-foreground leading-relaxed">{exploit.description}</p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {exploit.profitEstimate && (
            <div className="p-2.5 rounded bg-primary/5 border border-primary/20">
              <p className="text-[10px] font-semibold text-primary uppercase flex items-center gap-1">
                <TrendingUp className="h-3 w-3" /> Profit Estimate
              </p>
              <p className="text-[11px] mt-1">{exploit.profitEstimate}</p>
            </div>
          )}
          <div className="p-2.5 rounded bg-destructive/5 border border-destructive/20">
            <p className="text-[10px] font-semibold text-destructive uppercase flex items-center gap-1">
              <Target className="h-3 w-3" /> Impact
            </p>
            <p className="text-[11px] mt-1">{exploit.estimatedImpact}</p>
          </div>
          {exploit.requiredTools && (
            <div className="p-2.5 rounded bg-secondary/50 border border-border">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
                <Wrench className="h-3 w-3" /> Tools Needed
              </p>
              <div className="flex flex-wrap gap-1 mt-1">
                {exploit.requiredTools.map((tool, i) => (
                  <span key={i} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-background border">{tool}</span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
            <Crosshair className="h-3 w-3" /> Attack Flow
          </p>
          <AttackFlowDiagram attackVector={exploit.attackVector} />
        </div>

        {exploit.prerequisites && exploit.prerequisites.length > 0 && (
          <div className="p-3 rounded-md bg-secondary/30 border border-border">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5 mb-2">
              <CheckCircle className="h-3 w-3" /> Prerequisites (What You Need)
            </p>
            <div className="space-y-1.5">
              {exploit.prerequisites.map((req, i) => (
                <p key={i} className="text-[11px] flex items-start gap-2">
                  <span className="text-muted-foreground font-mono shrink-0">{i + 1}.</span>
                  <span>{req}</span>
                </p>
              ))}
            </div>
          </div>
        )}

        {exploit.stepByStepGuide && exploit.stepByStepGuide.length > 0 && (
          <div className="space-y-2">
            <Button
              size="sm"
              variant={showGuide ? "default" : "outline"}
              onClick={() => setShowGuide(!showGuide)}
              className="w-full justify-between"
              data-testid={`button-toggle-guide-${index}`}
            >
              <span className="flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5" />
                Step-by-Step Guide (For Beginners)
              </span>
              {showGuide ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>
            {showGuide && (
              <div className="p-4 rounded-md bg-card border border-primary/20 space-y-3" data-testid={`panel-guide-${index}`}>
                {exploit.stepByStepGuide.map((step, i) => {
                  const [title, ...rest] = step.split(": ");
                  const body = rest.join(": ");
                  return (
                    <div key={i} className="flex gap-3">
                      <div className="flex flex-col items-center shrink-0">
                        <div className="w-6 h-6 rounded-full bg-primary/10 border border-primary/30 flex items-center justify-center text-[11px] font-bold text-primary">
                          {i + 1}
                        </div>
                        {i < exploit.stepByStepGuide!.length - 1 && (
                          <div className="w-px flex-1 bg-primary/20 mt-1" />
                        )}
                      </div>
                      <div className="pb-3">
                        <p className="text-xs font-semibold text-foreground">{title}</p>
                        {body && <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">{body}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {exploit.riskWarnings && exploit.riskWarnings.length > 0 && (
          <div className="p-3 rounded-md bg-chart-3/5 border border-chart-3/20">
            <p className="text-xs font-semibold text-chart-3 uppercase flex items-center gap-1.5 mb-2">
              <AlertOctagon className="h-3 w-3" /> Risk Warnings
            </p>
            <div className="space-y-1.5">
              {exploit.riskWarnings.map((warning, i) => (
                <p key={i} className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                  <CircleAlert className="h-3 w-3 text-chart-3 shrink-0 mt-0.5" /> {warning}
                </p>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            variant="destructive"
            onClick={handleAutoExploit}
            disabled={isBuilding || !!exploitPkg}
            data-testid={`button-auto-exploit-${index}`}
          >
            {isBuilding ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : exploitPkg ? (
              <Check className="h-3.5 w-3.5 mr-1.5" />
            ) : (
              <Rocket className="h-3.5 w-3.5 mr-1.5" />
            )}
            {isBuilding ? "Building..." : exploitPkg ? "Package Ready" : "Auto Exploit"}
          </Button>
          <Button
            size="sm"
            variant={showCode ? "default" : "outline"}
            onClick={() => setShowCode(!showCode)}
            data-testid={`button-toggle-code-${index}`}
          >
            <Code className="h-3.5 w-3.5 mr-1.5" />
            {showCode ? "Hide Contract" : "View Contract"}
          </Button>
          {showCode && (
            <>
              <CopyButton text={exploit.code} label={`exploit-${index}`} />
              <DownloadButton code={exploit.code} filename={`${exploit.name}.sol`} />
            </>
          )}
        </div>

        {exploitPkg && <DeploymentPanel pkg={exploitPkg} wallet={wallet} />}

        {showCode && (
          <pre className="p-4 rounded-md bg-card border border-border overflow-x-auto max-h-[500px] overflow-y-auto">
            <code className="text-xs font-mono leading-relaxed whitespace-pre" data-testid={`code-exploit-${index}`}>
              {exploit.code}
            </code>
          </pre>
        )}
      </CardContent>
    </Card>
  );
}

function ContractResultRow({ result, expanded, onToggle, wallet }: { result: ContractResult; expanded?: boolean; onToggle?: () => void; wallet?: any }) {
  const hasExploits = result.exploits.length > 0;
  const rowRef = useRef<HTMLDivElement>(null);

  return (
    <div ref={rowRef} data-testid={`row-contract-${result.address.substring(0, 8)}`}>
      <div
        className={`flex items-center gap-3 p-2.5 rounded-md border cursor-pointer transition-colors ${hasExploits ? "border-destructive/30 bg-destructive/5 hover:bg-destructive/10" : "border-border bg-muted/30 hover:bg-muted/50"}`}
        onClick={() => hasExploits && onToggle?.()}
      >
        {hasExploits ? (
          <ShieldAlert className="h-4 w-4 text-destructive shrink-0" />
        ) : result.error ? (
          <XCircle className="h-4 w-4 text-muted-foreground/50 shrink-0" />
        ) : (
          <CheckCircle className="h-4 w-4 text-chart-2 shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{result.name}</p>
          <p className="text-[11px] text-muted-foreground font-mono truncate">
            {result.address.substring(0, 10)}...{result.address.substring(38)} · {result.chain}
            {result.protocol ? ` · ${result.protocol}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {hasExploits ? (
            <>
              <Badge variant="destructive" className="text-[10px]">
                {result.findingsCount} vulns
              </Badge>
              <Badge variant="outline" className="text-[10px] border-destructive/30 text-destructive">
                {result.exploits.length} exploit{result.exploits.length !== 1 ? "s" : ""}
              </Badge>
              <Code className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${expanded ? "rotate-90" : ""}`} />
            </>
          ) : result.error ? (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">skipped</Badge>
          ) : (
            <Badge variant="outline" className="text-[10px] text-chart-2 border-chart-2/30">secure</Badge>
          )}
        </div>
      </div>
      {expanded && hasExploits && (
        <div className="mt-2 ml-4 space-y-3 border-l-2 border-destructive/20 pl-3">
          {result.exploits.map((exploit, i) => (
            <ExploitCard
              key={`${result.address}-${exploit.vulnType}-${i}`}
              exploit={exploit}
              index={i}
              contractName={result.name}
              contractAddress={result.address}
              chain={result.chain}
              wallet={wallet}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function AutoExploitFeed({ onResults }: { onResults: (results: ContractResult[]) => void }) {
  const [loadedIds, setLoadedIds] = useState<Set<string>>(new Set());

  const { data } = useQuery<{
    exploits: Array<{
      address: string;
      name: string;
      chain: string;
      findings: number;
      exploits: ExploitContract[];
      timestamp: number;
    }>;
    total: number;
  }>({
    queryKey: ["/api/auto-exploits"],
    refetchInterval: 15000,
  });

  useEffect(() => {
    if (!data?.exploits || data.exploits.length === 0) return;
    const newResults: ContractResult[] = [];
    for (const e of data.exploits) {
      const key = `${e.address}:${e.chain}`;
      if (!loadedIds.has(key)) {
        newResults.push({
          address: e.address,
          name: e.name,
          chain: e.chain,
          findingsCount: e.findings,
          exploits: e.exploits,
        });
        loadedIds.add(key);
      }
    }
    if (newResults.length > 0) {
      setLoadedIds(new Set(loadedIds));
      onResults(newResults);
    }
  }, [data]);

  if (!data || data.total === 0) return null;

  const totalExploits = data.exploits.reduce((sum, e) => sum + e.exploits.length, 0);

  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardContent className="p-3 flex items-center gap-3">
        <Zap className="h-5 w-5 text-primary animate-pulse shrink-0" />
        <div>
          <p className="text-sm font-semibold" data-testid="text-auto-feed-count">
            {totalExploits} exploit{totalExploits !== 1 ? "s" : ""} auto-generated from continuous scanner
          </p>
          <p className="text-[11px] text-muted-foreground">
            {data.total} vulnerable contract{data.total !== 1 ? "s" : ""} detected — exploits loaded automatically below
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export default function FlashLoans() {
  const { toast } = useToast();
  const wallet = useWallet();
  const [isAutoScanning, setIsAutoScanning] = useState(false);
  const [scanResults, setScanResults] = useState<ContractResult[]>([]);
  const [currentContract, setCurrentContract] = useState<string>("");
  const [scanProgress, setScanProgress] = useState(0);
  const [totalContracts, setTotalContracts] = useState(0);
  const [customAddress, setCustomAddress] = useState("");
  const [customChain, setCustomChain] = useState("ethereum");
  const abortRef = useRef(false);
  const [filterAttackType, setFilterAttackType] = useState<string>("all");
  const [filterSeverity, setFilterSeverity] = useState<string>("all");
  const [filterChain, setFilterChain] = useState<string>("all");
  const [filterHasBalance, setFilterHasBalance] = useState<string>("all");
  const [contractBalances, setContractBalances] = useState<Record<string, { native: number; hasTokens: boolean; total: number }>>({});
  const balanceFetchedRef = useRef<Set<string>>(new Set());
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  const allExploits = scanResults.flatMap((r) =>
    r.exploits.map((e) => ({ ...e, contractName: r.name, contractAddress: r.address, chain: r.chain }))
  );
  const vulnerableCount = scanResults.filter((r) => r.exploits.length > 0).length;

  const attackTypes = Array.from(new Set(allExploits.map((e) => e.vulnType))).sort();
  const severities = ["Critical", "High", "Medium", "Low"].filter((s) => allExploits.some((e) => e.severity === s));
  const chains = Array.from(new Set(allExploits.map((e) => e.chain).filter(Boolean))).sort();

  useEffect(() => {
    const contractsToFetch = scanResults
      .filter((r) => r.exploits.length > 0)
      .map((r) => ({ address: r.address, chain: r.chain }))
      .filter(({ address, chain }) => !balanceFetchedRef.current.has(`${chain}:${address}`));

    if (contractsToFetch.length === 0) return;

    for (const { address, chain } of contractsToFetch) {
      const key = `${chain}:${address}`;
      balanceFetchedRef.current.add(key);
      fetch(`/api/contract-balances/${chain}/${address}`)
        .then((r) => r.json())
        .then((data) => {
          const nativeVal = parseFloat(data.nativeBalance) || 0;
          const tokenCount = data.tokens?.length || 0;
          setContractBalances((prev) => ({
            ...prev,
            [key]: { native: nativeVal, hasTokens: nativeVal > 0 || tokenCount > 0, total: nativeVal + tokenCount },
          }));
        })
        .catch(() => {});
    }
  }, [scanResults]);

  const filteredExploits = allExploits.filter((e) => {
    if (filterAttackType !== "all" && e.vulnType !== filterAttackType) return false;
    if (filterSeverity !== "all" && e.severity !== filterSeverity) return false;
    if (filterChain !== "all" && e.chain !== filterChain) return false;
    if (filterHasBalance !== "all" && e.contractAddress) {
      const balKey = `${e.chain}:${e.contractAddress}`;
      const bal = contractBalances[balKey];
      if (filterHasBalance === "with-balance" && (!bal || !bal.hasTokens)) return false;
      if (filterHasBalance === "empty" && bal?.hasTokens) return false;
    }
    return true;
  });

  const activeFilterCount = [filterAttackType, filterSeverity, filterChain, filterHasBalance].filter((f) => f !== "all").length;

  const toggleRow = useCallback((key: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const clearFilters = () => {
    setFilterAttackType("all");
    setFilterSeverity("all");
    setFilterChain("all");
    setFilterHasBalance("all");
  };

  const filteredScanResults = scanResults.map((r) => {
    if (activeFilterCount === 0) return r;
    const filtered = r.exploits.filter((e) => {
      if (filterAttackType !== "all" && e.vulnType !== filterAttackType) return false;
      if (filterSeverity !== "all" && e.severity !== filterSeverity) return false;
      if (filterChain !== "all" && r.chain !== filterChain) return false;
      if (filterHasBalance !== "all") {
        const balKey = `${r.chain}:${r.address}`;
        const bal = contractBalances[balKey];
        if (filterHasBalance === "with-balance" && (!bal || !bal.hasTokens)) return false;
        if (filterHasBalance === "empty" && bal?.hasTokens) return false;
      }
      return true;
    });
    return { ...r, exploits: filtered, findingsCount: filtered.length > 0 ? r.findingsCount : 0 };
  }).filter((r) => {
    if (activeFilterCount === 0) return true;
    if (filterChain !== "all" && r.chain !== filterChain) return false;
    if (filterHasBalance !== "all") {
      const balKey = `${r.chain}:${r.address}`;
      const bal = contractBalances[balKey];
      if (filterHasBalance === "with-balance" && (!bal || !bal.hasTokens)) return false;
      if (filterHasBalance === "empty" && bal?.hasTokens) return false;
    }
    return r.exploits.length > 0 || activeFilterCount === 0;
  });

  const startAutoScan = useCallback(async () => {
    setIsAutoScanning(true);
    abortRef.current = false;
    setScanResults([]);
    setScanProgress(0);
    setCurrentContract("Fetching contract list...");

    try {
      const res = await apiRequest("POST", "/api/auto-scan-exploits", {});
      const data = await res.json();

      if (abortRef.current) return;

      const results: ContractResult[] = data.results || [];
      setTotalContracts(data.summary?.totalContracts || results.length);

      for (let i = 0; i < results.length; i++) {
        if (abortRef.current) break;
        setCurrentContract(results[i].name);
        setScanProgress(i + 1);
        setScanResults((prev) => [...prev, results[i]]);
        await new Promise((r) => setTimeout(r, 150));
      }

      if (!abortRef.current) {
        const total = data.summary?.totalExploits || 0;
        const vulnCount = data.summary?.vulnerableContracts || 0;
        toast({
          title: "Auto-Scan Complete",
          description: `Scanned ${results.length} contracts — found ${total} exploits across ${vulnCount} vulnerable contracts`,
        });
      }
    } catch (err: any) {
      toast({ title: "Scan Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsAutoScanning(false);
      setCurrentContract("");
    }
  }, [toast]);

  const stopAutoScan = () => {
    abortRef.current = true;
    setIsAutoScanning(false);
    setCurrentContract("");
  };

  const scanSingleMutation = useMutation({
    mutationFn: async ({ address, chain }: { address: string; chain: string }) => {
      const res = await apiRequest("POST", "/api/scan-single-exploit", { address, chain });
      return res.json() as Promise<ContractResult>;
    },
    onSuccess: (data) => {
      setScanResults((prev) => {
        const existing = prev.findIndex((r) => r.address.toLowerCase() === data.address.toLowerCase());
        if (existing >= 0) {
          const updated = [...prev];
          updated[existing] = data;
          return updated;
        }
        return [data, ...prev];
      });
      if (data.exploits.length > 0) {
        const rowKey = `${data.chain || customChain}:${data.address}`;
        setExpandedRows((prev) => new Set(prev).add(rowKey));
        toast({
          title: `Exploits Found: ${data.name || data.address}`,
          description: `${data.exploits.length} attack contracts generated from ${data.findingsCount} vulnerabilities`,
        });
      } else {
        toast({
          title: "No Exploits Found",
          description: data.error || "Contract appears secure against flash loan attacks",
        });
      }
    },
    onError: (error: Error) => {
      toast({ title: "Scan Failed", description: error.message, variant: "destructive" });
    },
  });

  const handleAddCustom = () => {
    const addr = customAddress.trim();
    if (!addr || !addr.startsWith("0x")) return;
    scanSingleMutation.mutate({ address: addr, chain: customChain });
    setCustomAddress("");
  };

  const handleDownloadAll = () => {
    if (allExploits.length === 0) return;
    const allCode = allExploits
      .map((e) => `// =============================================\n// ${e.name} — ${e.vulnType} (${e.severity})\n// Contract: ${e.contractName} (${e.contractAddress})\n// =============================================\n\n${e.code}`)
      .join("\n\n\n");
    const blob = new Blob([allCode], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "flash_loan_exploits_all.sol";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2" data-testid="text-page-title">
          <Flame className="h-6 w-6 text-destructive" />
          Flash Loan Attacks
        </h1>
        <p className="text-sm text-muted-foreground">
          Automatically scan all known DeFi contracts for flash loan vulnerabilities and generate exploit contracts
        </p>
      </div>

      {!wallet.isConnected ? (
        <Card className="border-primary/20 bg-gradient-to-r from-primary/5 to-transparent">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
                  <Wallet className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Connect Your Wallet</p>
                  <p className="text-xs text-muted-foreground">
                    Link MetaMask to send exploit transactions on-chain
                  </p>
                </div>
              </div>
              <Button
                onClick={wallet.connect}
                disabled={wallet.isConnecting}
                className="gap-2"
                data-testid="button-connect-wallet"
              >
                {wallet.isConnecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Link2 className="h-4 w-4" />
                )}
                {wallet.isConnecting ? "Connecting..." : "Connect MetaMask"}
              </Button>
            </div>
            {wallet.error && (
              <p className="text-xs text-destructive mt-2" data-testid="text-wallet-error">{wallet.error}</p>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-primary/30">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-full bg-primary/15 flex items-center justify-center border border-primary/30">
                  <Wallet className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold font-mono" data-testid="text-wallet-address">
                      {wallet.address!.slice(0, 6)}...{wallet.address!.slice(-4)}
                    </p>
                    <Badge variant="outline" className="text-[10px] gap-1" data-testid="badge-chain">
                      <CircleDot className="h-2 w-2 text-primary" />
                      {wallet.chainName?.toUpperCase() || `Chain ${wallet.chainId}`}
                    </Badge>
                  </div>
                  <span className="text-sm font-mono font-semibold text-primary" data-testid="text-wallet-balance">
                    {wallet.balance || "..."} {wallet.nativeSymbol}
                  </span>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={wallet.disconnect} data-testid="button-disconnect-wallet">
                Disconnect
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <Radio className={`h-4 w-4 ${isAutoScanning ? "text-destructive animate-pulse" : "text-muted-foreground"}`} />
            Auto-Scanner
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3 flex-wrap">
            {!isAutoScanning ? (
              <Button onClick={startAutoScan} data-testid="button-start-auto-scan">
                <PlayCircle className="h-4 w-4 mr-2" />
                Scan All Contracts
              </Button>
            ) : (
              <Button variant="destructive" onClick={stopAutoScan} data-testid="button-stop-auto-scan">
                <StopCircle className="h-4 w-4 mr-2" />
                Stop Scanning
              </Button>
            )}
            {scanResults.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>{scanResults.length} scanned</span>
                <span>·</span>
                <span className="text-destructive font-medium">{vulnerableCount} vulnerable</span>
                <span>·</span>
                <span className="font-medium">{allExploits.length} exploits</span>
              </div>
            )}
          </div>

          {isAutoScanning && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Scanning: <span className="font-medium text-foreground">{currentContract}</span>
                </span>
                <span className="text-muted-foreground font-mono">
                  {scanProgress}/{totalContracts || "..."}
                </span>
              </div>
              <Progress value={totalContracts ? (scanProgress / totalContracts) * 100 : 0} className="h-1.5" />
            </div>
          )}

          <div className="border-t pt-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
              <Plus className="h-3 w-3" />
              Add Custom Contract
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <Input
                value={customAddress}
                onChange={(e) => setCustomAddress(e.target.value)}
                placeholder="0x contract address..."
                className="flex-1 min-w-[250px] font-mono text-sm"
                data-testid="input-custom-address"
              />
              <Select value={customChain} onValueChange={setCustomChain}>
                <SelectTrigger className="w-[130px]" data-testid="select-custom-chain">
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
                onClick={handleAddCustom}
                disabled={!customAddress.trim().startsWith("0x") || scanSingleMutation.isPending}
                variant="outline"
                data-testid="button-scan-custom"
              >
                {scanSingleMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Search className="h-4 w-4 mr-2" />
                )}
                Scan & Generate
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <AutoExploitFeed onResults={(results) => {
        for (const r of results) {
          const existing = scanResults.findIndex(
            (s) => s.address.toLowerCase() === r.address.toLowerCase() && s.chain === r.chain
          );
          if (existing < 0) {
            setScanResults((prev) => [r, ...prev]);
          }
        }
      }} />

      {allExploits.length > 0 && (
        <Card data-testid="panel-filters">
          <CardContent className="p-3">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground shrink-0">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filters
              </div>

              <Select value={filterAttackType} onValueChange={setFilterAttackType}>
                <SelectTrigger className="h-7 w-auto min-w-[140px] text-xs" data-testid="select-filter-attack-type">
                  <SelectValue placeholder="Attack Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Attack Types</SelectItem>
                  {attackTypes.map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={filterSeverity} onValueChange={setFilterSeverity}>
                <SelectTrigger className="h-7 w-auto min-w-[110px] text-xs" data-testid="select-filter-severity">
                  <SelectValue placeholder="Severity" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Severities</SelectItem>
                  {severities.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={filterChain} onValueChange={setFilterChain}>
                <SelectTrigger className="h-7 w-auto min-w-[110px] text-xs" data-testid="select-filter-chain">
                  <SelectValue placeholder="Chain" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Chains</SelectItem>
                  {chains.map((c) => (
                    <SelectItem key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={filterHasBalance} onValueChange={setFilterHasBalance}>
                <SelectTrigger className="h-7 w-auto min-w-[130px] text-xs" data-testid="select-filter-balance">
                  <SelectValue placeholder="Token Balance" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any Balance</SelectItem>
                  <SelectItem value="with-balance">Has Tokens</SelectItem>
                  <SelectItem value="empty">Empty Contracts</SelectItem>
                </SelectContent>
              </Select>

              {activeFilterCount > 0 && (
                <Button variant="ghost" size="sm" className="h-7 text-xs gap-1 text-muted-foreground" onClick={clearFilters} data-testid="button-clear-filters">
                  <XCircle className="h-3 w-3" />
                  Clear ({activeFilterCount})
                </Button>
              )}

              <div className="ml-auto text-[11px] text-muted-foreground" data-testid="text-filter-count">
                {filteredExploits.length}/{allExploits.length} exploits
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col min-h-[400px] max-h-[calc(100vh-360px)] overflow-y-auto space-y-4 scroll-smooth" data-testid="panel-results-container">
        {scanResults.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Shield className="h-4 w-4" />
                  Scan Results ({filteredScanResults.length}{activeFilterCount > 0 ? `/${scanResults.length}` : ""})
                  {vulnerableCount > 0 && (
                    <Badge variant="destructive" className="text-[10px] ml-1">
                      {vulnerableCount} vulnerable
                    </Badge>
                  )}
                </CardTitle>
                <div className="flex items-center gap-2">
                  {allExploits.length > 0 && (
                    <Button size="sm" variant="outline" onClick={handleDownloadAll} data-testid="button-download-all">
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                      Download All ({allExploits.length})
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {filteredScanResults.map((result) => {
                const rowKey = `${result.chain}:${result.address}`;
                return (
                  <ContractResultRow
                    key={rowKey}
                    result={result}
                    expanded={expandedRows.has(rowKey)}
                    onToggle={() => toggleRow(rowKey)}
                    wallet={wallet}
                  />
                );
              })}
              {filteredScanResults.length === 0 && scanResults.length > 0 && (
                <div className="py-6 text-center">
                  <Filter className="h-6 w-6 mx-auto mb-2 text-muted-foreground/30" />
                  <p className="text-xs text-muted-foreground">No results match current filters</p>
                  <Button variant="ghost" size="sm" className="mt-2 text-xs" onClick={clearFilters} data-testid="button-clear-filters-empty">
                    Clear Filters
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {scanResults.length > 0 && allExploits.length === 0 && !isAutoScanning && (
          <Card>
            <CardContent className="py-12 text-center">
              <Shield className="h-10 w-10 mx-auto mb-3 text-chart-2/50" />
              <p className="text-sm font-medium">All Contracts Secure</p>
              <p className="text-xs text-muted-foreground mt-1">
                No flash loan attack vectors found in the scanned contracts
              </p>
            </CardContent>
          </Card>
        )}

        {scanResults.length === 0 && !isAutoScanning && (
          <div className="flex-1 flex items-center justify-center text-center py-8">
            <div>
              <Flame className="h-8 w-8 mx-auto mb-2 text-muted-foreground/30" />
              <p className="text-sm text-muted-foreground">Results will appear here</p>
              <p className="text-xs text-muted-foreground/60 mt-1">Start a scan or wait for the continuous scanner to find exploits</p>
            </div>
          </div>
        )}
      </div>

      <Card className="border-chart-3/30">
        <CardContent className="p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-chart-3 mt-0.5 shrink-0" />
            <div className="text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">Educational & Bug Bounty Use Only</p>
              <p>
                These exploit contracts are generated for security research, bug bounty submissions, and educational
                purposes. Using them maliciously against contracts you don't own is illegal and unethical.
                Always follow responsible disclosure practices and submit findings through official bug bounty programs
                (Immunefi, HackerOne, Code4rena, Sherlock).
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
