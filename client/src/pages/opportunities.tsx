import { useState, useCallback, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Zap,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Play,
  Loader2,
  RefreshCw,
  Filter,
  ArrowRightLeft,
  Radio,
  Clock,
  Wallet,
  Link2,
  Unlink,
  ShieldAlert,
  ExternalLink,
  Copy,
  Check,
  Activity,
  DollarSign,
  Fuel,
  Target,
  BarChart3,
  History,
  Power,
  Pause,
  Settings2,
  CircleDot,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { useWallet, getExplorerUrl, getNativeSymbol } from "@/hooks/use-wallet";
import {
  UNISWAP_V2_ROUTER_ABI,
  ERC20_ABI,
  getDexRouter,
  getTokenAddress,
  parseTokenPair,
} from "@/lib/wallet";

interface ArbitrageOpp {
  id: string;
  chain: string;
  tokenPair: string;
  buyDex: string;
  sellDex: string;
  buyRouter: string;
  sellRouter: string;
  tokenInAddress: string;
  tokenOutAddress: string;
  buyPrice: number;
  sellPrice: number;
  spreadPercent: number;
  inputAmount: number;
  estimatedProfit: number;
  gasCostUsd: number;
  netProfit: number;
  riskScore: number;
  timestamp: number;
  onChain: boolean;
}

interface ArbitrageResponse {
  opportunities: ArbitrageOpp[];
  count: number;
  timestamp: number;
  onChain: boolean;
}

interface ArbitrageStats {
  totalScans: number;
  totalTrades: number;
  totalProfit: number;
  totalGasSpent: number;
  netProfit: number;
  successRate: number;
  recentTrades: any[];
  currentOpportunities: number;
}

function RiskIndicator({ score }: { score: number }) {
  const color = score < 40 ? "text-primary" : score < 65 ? "text-chart-3" : "text-destructive";
  const label = score < 40 ? "Low" : score < 65 ? "Med" : "High";
  return (
    <div className="flex items-center gap-1.5">
      <Progress value={score} className="h-1.5 w-14" />
      <span className={`text-[10px] font-semibold ${color}`}>{label}</span>
    </div>
  );
}

function ChainBadge({ chain }: { chain: string }) {
  const colors: Record<string, string> = {
    ethereum: "bg-blue-500/15 text-blue-400",
    polygon: "bg-purple-500/15 text-purple-400",
    bsc: "bg-yellow-500/15 text-yellow-400",
    arbitrum: "bg-sky-500/15 text-sky-400",
  };
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${colors[chain] || "bg-muted text-muted-foreground"}`}>
      {chain}
    </span>
  );
}

function StatCard({ icon: Icon, label, value, subValue, color }: {
  icon: any;
  label: string;
  value: string;
  subValue?: string;
  color?: string;
}) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border border-border/50">
      <div className={`h-9 w-9 rounded-md flex items-center justify-center ${color || "bg-primary/10"}`}>
        <Icon className={`h-4.5 w-4.5 ${color ? "text-white" : "text-primary"}`} />
      </div>
      <div>
        <p className="text-lg font-bold font-mono leading-tight" data-testid={`stat-${label.toLowerCase().replace(/\s/g, "-")}`}>{value}</p>
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{label}</p>
        {subValue && <p className="text-[10px] text-muted-foreground">{subValue}</p>}
      </div>
    </div>
  );
}

function WalletPanel({ wallet }: { wallet: ReturnType<typeof useWallet> }) {
  const [copied, setCopied] = useState(false);

  const copyAddress = useCallback(() => {
    if (wallet.address) {
      navigator.clipboard.writeText(wallet.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [wallet.address]);

  const shortenAddr = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;

  if (!wallet.isConnected) {
    return (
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
                  Link MetaMask to execute live trades with real assets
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
    );
  }

  return (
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
                  {shortenAddr(wallet.address!)}
                </p>
                <button onClick={copyAddress} className="text-muted-foreground hover:text-foreground transition-colors">
                  {copied ? <Check className="h-3 w-3 text-primary" /> : <Copy className="h-3 w-3" />}
                </button>
                <Badge variant="outline" className="text-[10px] gap-1" data-testid="badge-chain">
                  <CircleDot className="h-2 w-2 text-primary" />
                  {wallet.chainName?.toUpperCase() || `Chain ${wallet.chainId}`}
                </Badge>
              </div>
              <div className="flex items-center gap-3 mt-0.5">
                <span className="text-sm font-mono font-semibold text-primary" data-testid="text-wallet-balance">
                  {wallet.balance || "..."} {wallet.nativeSymbol}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={wallet.refreshBalance} data-testid="button-refresh-balance">
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="outline" onClick={wallet.disconnect} className="gap-1.5" data-testid="button-disconnect-wallet">
              <Unlink className="h-3.5 w-3.5" />
              Disconnect
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function TradeConfirmDialog({
  opportunity,
  onClose,
  onConfirm,
  isPending,
}: {
  opportunity: ArbitrageOpp;
  onClose: () => void;
  onConfirm: () => void;
  isPending: boolean;
}) {
  const [acknowledged, setAcknowledged] = useState(false);

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4" data-testid="dialog-trade-confirm">
      <Card className="w-full max-w-lg border-destructive/40 shadow-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Confirm Live Swap Execution
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 text-xs space-y-1.5">
            <p className="font-bold text-destructive text-sm">REAL MONEY AT RISK</p>
            <p>This executes a single-leg swap on the buy-side DEX using your wallet. You will swap {opportunity.tokenPair.split("-")[0]} for {opportunity.tokenPair.split("-")[1]}. This is NOT an atomic arbitrage — you must manually execute the sell leg separately.</p>
            <p>DEX trading is extremely competitive. MEV bots can front-run or sandwich your transaction. Your trade may fail or result in a net loss after gas and slippage (0.5% max).</p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="p-2 rounded bg-muted/50">
              <span className="text-[10px] text-muted-foreground uppercase">Pair</span>
              <p className="font-mono font-bold">{opportunity.tokenPair}</p>
            </div>
            <div className="p-2 rounded bg-muted/50">
              <span className="text-[10px] text-muted-foreground uppercase">Chain</span>
              <p className="font-bold uppercase">{opportunity.chain}</p>
            </div>
            <div className="p-2 rounded bg-muted/50">
              <span className="text-[10px] text-muted-foreground uppercase">Buy on</span>
              <p className="font-mono">{opportunity.buyDex}</p>
            </div>
            <div className="p-2 rounded bg-muted/50">
              <span className="text-[10px] text-muted-foreground uppercase">Sell on</span>
              <p className="font-mono">{opportunity.sellDex}</p>
            </div>
            <div className="p-2 rounded bg-muted/50">
              <span className="text-[10px] text-muted-foreground uppercase">Input</span>
              <p className="font-mono">${opportunity.inputAmount.toLocaleString()}</p>
            </div>
            <div className="p-2 rounded bg-primary/10">
              <span className="text-[10px] text-muted-foreground uppercase">Est. Profit</span>
              <p className="font-mono font-bold text-primary">+${opportunity.netProfit.toFixed(2)}</p>
            </div>
          </div>

          <label className="flex items-start gap-3 cursor-pointer p-2 rounded bg-muted/30 border">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="mt-0.5"
              data-testid="checkbox-acknowledge-risk"
            />
            <span className="text-xs text-muted-foreground leading-relaxed">
              I understand this is a real transaction with real financial risk. I accept full responsibility for any losses including gas fees, slippage, and failed transactions.
            </span>
          </label>

          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose} disabled={isPending} data-testid="button-cancel-trade">
              Cancel
            </Button>
            <Button variant="destructive" className="flex-1 gap-2" onClick={onConfirm} disabled={!acknowledged || isPending} data-testid="button-confirm-trade">
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              {isPending ? "Executing..." : "Execute Swap"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function TradeHistoryPanel({ trades }: { trades: any[] }) {
  if (trades.length === 0) {
    return (
      <div className="text-center py-6 text-muted-foreground text-sm">
        <History className="h-8 w-8 mx-auto mb-2 opacity-30" />
        <p>No trades executed yet</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 max-h-[300px] overflow-y-auto">
      {trades.map((trade: any) => (
        <div key={trade.id} className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-muted/30 border border-border/50 text-xs">
          <div className="flex items-center gap-2">
            {trade.status === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 text-destructive shrink-0" />
            )}
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold">{trade.tokenPair}</span>
                <ChainBadge chain={trade.chain} />
              </div>
              <span className="text-muted-foreground">
                {trade.dexBuy} → {trade.dexSell}
              </span>
            </div>
          </div>
          <div className="text-right">
            <p className={`font-mono font-bold ${trade.profit >= 0 ? "text-primary" : "text-destructive"}`}>
              {trade.profit >= 0 ? "+" : ""}${trade.profit.toFixed(2)}
            </p>
            {trade.txHash && (
              <a
                href={getExplorerUrl(trade.chain, trade.txHash)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline flex items-center gap-0.5 justify-end"
              >
                TX <ExternalLink className="h-2.5 w-2.5" />
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Opportunities() {
  const [activeTab, setActiveTab] = useState<"scanner" | "history">("scanner");
  const [chainFilter, setChainFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"profit" | "risk" | "spread">("profit");
  const [tradeTarget, setTradeTarget] = useState<ArbitrageOpp | null>(null);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [txResults, setTxResults] = useState<Record<string, { hash: string; status: string }>>({});
  const [autoScan, setAutoScan] = useState(false);
  const autoScanRef = useRef(false);
  const { toast } = useToast();
  const wallet = useWallet();

  const scanMutation = useMutation({
    mutationFn: async () => {
      const chainsParam = chainFilter === "all" ? "" : `?chains=${chainFilter}`;
      const res = await fetch(`/api/arbitrage/scan${chainsParam}`);
      if (!res.ok) throw new Error("Scan failed");
      return res.json() as Promise<ArbitrageResponse>;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/arbitrage/opportunities"], data);
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage/stats"] });
    },
    onError: (error: Error) => {
      toast({ title: "Scan Failed", description: error.message, variant: "destructive" });
    },
  });

  const apiScanMutation = useMutation({
    mutationFn: async () => {
      const chainsParam = chainFilter === "all" ? "" : `?chains=${chainFilter}`;
      const res = await fetch(`/api/arbitrage/scan${chainsParam}`);
      if (!res.ok) throw new Error("Scan failed");
      return res.json() as Promise<ArbitrageResponse>;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/arbitrage/opportunities"], data);
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage/stats"] });
    },
  });

  const { data: oppData } = useQuery<ArbitrageResponse>({
    queryKey: ["/api/arbitrage/opportunities"],
  });

  const { data: stats } = useQuery<ArbitrageStats>({
    queryKey: ["/api/arbitrage/stats"],
    refetchInterval: 5000,
  });

  useEffect(() => {
    autoScanRef.current = autoScan;
  }, [autoScan]);

  useEffect(() => {
    if (!autoScan) return;
    const interval = setInterval(() => {
      if (autoScanRef.current && !apiScanMutation.isPending) {
        apiScanMutation.mutate();
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [autoScan]);

  const executeLiveTrade = useCallback(async () => {
    if (!tradeTarget || !wallet.isConnected || !window.ethereum) return;

    const opp = tradeTarget;
    setExecutingId(opp.id);

    try {
      const { BrowserProvider, Contract, parseUnits, formatUnits } = await import("ethers");
      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const walletAddr = await signer.getAddress();

      if (wallet.chainName !== opp.chain) {
        toast({ title: "Switching Chain", description: `Switching to ${opp.chain}...` });
        const switched = await wallet.switchChain(opp.chain);
        if (!switched) throw new Error(`Failed to switch to ${opp.chain}`);
        await new Promise((r) => setTimeout(r, 2000));
      }

      const [tokenInSymbol, tokenOutSymbol] = parseTokenPair(opp.tokenPair);
      const tokenInAddr = opp.tokenInAddress || getTokenAddress(opp.chain, tokenInSymbol);
      const tokenOutAddr = opp.tokenOutAddress || getTokenAddress(opp.chain, tokenOutSymbol);
      const routerAddr = opp.buyRouter || getDexRouter(opp.chain, opp.buyDex);

      if (!tokenInAddr || !tokenOutAddr || !routerAddr) {
        throw new Error(`Cannot resolve contract addresses for ${opp.tokenPair} on ${opp.buyDex} (${opp.chain})`);
      }

      const tokenIn = new Contract(tokenInAddr, ERC20_ABI, signer);
      let decimals: number;
      try {
        decimals = Number(await tokenIn.decimals());
      } catch {
        decimals = 18;
      }

      const tradeAmount = Math.min(opp.inputAmount, 100);
      const amountIn = parseUnits(tradeAmount.toString(), decimals);

      const balance = await tokenIn.balanceOf(walletAddr);
      if (balance < amountIn) {
        const balHuman = formatUnits(balance, decimals);
        throw new Error(`Insufficient ${tokenInSymbol} balance. Have: ${balHuman}, Need: ${tradeAmount}`);
      }

      const allowance = await tokenIn.allowance(walletAddr, routerAddr);
      if (allowance < amountIn) {
        toast({ title: "Approval Required", description: `Approving ${tokenInSymbol} for ${opp.buyDex}...` });
        const approveTx = await tokenIn.approve(routerAddr, amountIn * BigInt(100));
        await approveTx.wait();
        toast({ title: "Approved", description: `${tokenInSymbol} approved for trading` });
      }

      const router = new Contract(routerAddr, UNISWAP_V2_ROUTER_ABI, signer);
      const deadline = Math.floor(Date.now() / 1000) + 300;

      const slippageBps = 50;
      let amountsOut: bigint[];
      try {
        amountsOut = await router.getAmountsOut(amountIn, [tokenInAddr, tokenOutAddr]);
      } catch {
        throw new Error("Failed to get fresh quote — liquidity may have changed");
      }
      const expectedOut = amountsOut[1];
      const amountOutMin = expectedOut - (expectedOut * BigInt(slippageBps) / BigInt(10000));

      toast({ title: "Executing Swap", description: `Swapping on ${opp.buyDex} with ${slippageBps / 100}% slippage protection...` });

      const tx = await router.swapExactTokensForTokens(
        amountIn,
        amountOutMin,
        [tokenInAddr, tokenOutAddr],
        walletAddr,
        deadline
      );

      setTxResults((prev) => ({ ...prev, [opp.id]: { hash: tx.hash, status: "pending" } }));
      toast({ title: "Transaction Sent", description: `Hash: ${tx.hash.slice(0, 14)}...` });

      const receipt = await tx.wait();
      const success = receipt.status === 1;

      setTxResults((prev) => ({
        ...prev,
        [opp.id]: { hash: tx.hash, status: success ? "success" : "reverted" },
      }));

      await apiRequest("POST", "/api/arbitrage/record-trade", {
        opportunityId: opp.id,
        txHash: tx.hash,
        status: success ? "success" : "reverted",
        chain: opp.chain,
        tokenPair: opp.tokenPair,
        dexBuy: opp.buyDex,
        dexSell: opp.sellDex,
        amountIn: tradeAmount,
        amountOut: success ? tradeAmount * (1 + opp.spreadPercent / 100) : 0,
        profit: success ? opp.estimatedProfit : 0,
        gasCost: opp.gasCostUsd,
        blockNumber: receipt.blockNumber,
        walletAddress: walletAddr,
      });

      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage/stats"] });

      if (success) {
        toast({ title: "Trade Executed!", description: `Swap confirmed in block ${receipt.blockNumber}` });
      } else {
        toast({ title: "Transaction Reverted", description: "Swap reverted on-chain. Gas was spent but no tokens lost.", variant: "destructive" });
      }

      wallet.refreshBalance();
    } catch (err: any) {
      const msg = err.code === "ACTION_REJECTED"
        ? "Transaction rejected by user"
        : err.reason || err.shortMessage || err.message || "Unknown error";
      toast({ title: "Trade Failed", description: msg, variant: "destructive" });

      if (tradeTarget) {
        await apiRequest("POST", "/api/arbitrage/record-trade", {
          opportunityId: opp.id,
          txHash: "",
          status: "failed",
          chain: opp.chain,
          tokenPair: opp.tokenPair,
          dexBuy: opp.buyDex,
          dexSell: opp.sellDex,
          amountIn: 0,
          amountOut: 0,
          profit: 0,
          gasCost: 0,
          walletAddress: wallet.address || "",
        }).catch(() => {});
        queryClient.invalidateQueries({ queryKey: ["/api/arbitrage/stats"] });
      }
    } finally {
      setExecutingId(null);
      setTradeTarget(null);
    }
  }, [tradeTarget, wallet, toast]);

  const opportunities = oppData?.opportunities || [];
  const filtered = opportunities
    .filter((o) => chainFilter === "all" || o.chain === chainFilter)
    .sort((a, b) => {
      if (sortBy === "profit") return b.netProfit - a.netProfit;
      if (sortBy === "risk") return a.riskScore - b.riskScore;
      return b.spreadPercent - a.spreadPercent;
    });

  const isScanning = scanMutation.isPending || apiScanMutation.isPending;

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-6xl mx-auto">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2" data-testid="text-page-title">
            <Target className="h-6 w-6 text-primary" />
            Arbitrage Profit Machine
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            On-chain DEX price scanning with real wallet execution
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={activeTab === "scanner" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("scanner")}
            data-testid="tab-scanner"
          >
            <Target className="h-3.5 w-3.5 mr-1.5" />
            Scanner
          </Button>
          <Button
            variant={activeTab === "history" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("history")}
            data-testid="tab-history"
          >
            <History className="h-3.5 w-3.5 mr-1.5" />
            Trade History
          </Button>
        </div>
      </div>

      <WalletPanel wallet={wallet} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          icon={BarChart3}
          label="Opportunities"
          value={String(opportunities.length)}
          subValue={`${filtered.length} filtered`}
        />
        <StatCard
          icon={Activity}
          label="Total Trades"
          value={String(stats?.totalTrades || 0)}
          subValue={`${stats?.successRate || 0}% success`}
        />
        <StatCard
          icon={DollarSign}
          label="Net Profit"
          value={`$${(stats?.netProfit || 0).toFixed(2)}`}
          color={stats?.netProfit && stats.netProfit > 0 ? "bg-primary/20" : "bg-destructive/20"}
        />
        <StatCard
          icon={Fuel}
          label="Gas Spent"
          value={`$${(stats?.totalGasSpent || 0).toFixed(2)}`}
        />
      </div>

      {activeTab === "scanner" ? (
        <>
          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    onClick={() => scanMutation.mutate()}
                    disabled={isScanning}
                    className="gap-2"
                    data-testid="button-scan-arbitrage"
                  >
                    {isScanning ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Zap className="h-4 w-4" />
                    )}
                    {isScanning ? "Scanning DEXes..." : "Scan On-Chain Prices"}
                  </Button>
                  <Button
                    variant={autoScan ? "destructive" : "outline"}
                    size="sm"
                    onClick={() => {
                      setAutoScan(!autoScan);
                      if (!autoScan) {
                        scanMutation.mutate();
                        toast({ title: "Auto-Scan Enabled", description: "Scanning every 15 seconds" });
                      } else {
                        toast({ title: "Auto-Scan Disabled" });
                      }
                    }}
                    className="gap-1.5"
                    data-testid="button-auto-scan"
                  >
                    {autoScan ? <Pause className="h-3.5 w-3.5" /> : <Power className="h-3.5 w-3.5" />}
                    {autoScan ? "Stop Auto" : "Auto-Scan"}
                  </Button>
                  {autoScan && (
                    <Badge className="bg-primary/15 text-primary text-[10px] animate-pulse">
                      <Radio className="h-2.5 w-2.5 mr-1" />
                      Live Scanning
                    </Badge>
                  )}
                  {wallet.isConnected && (
                    <Badge variant="outline" className="text-[10px] gap-1" data-testid="badge-wallet-ready">
                      <CheckCircle2 className="h-2.5 w-2.5 text-primary" />
                      Wallet Ready
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={chainFilter} onValueChange={setChainFilter}>
                    <SelectTrigger className="w-[130px]" data-testid="select-chain-filter">
                      <Filter className="h-3 w-3 mr-1" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Chains</SelectItem>
                      <SelectItem value="ethereum">Ethereum</SelectItem>
                      <SelectItem value="polygon">Polygon</SelectItem>
                      <SelectItem value="bsc">BSC</SelectItem>
                      <SelectItem value="arbitrum">Arbitrum</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
                    <SelectTrigger className="w-[130px]" data-testid="select-sort">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="profit">Top Profit</SelectItem>
                      <SelectItem value="spread">Top Spread</SelectItem>
                      <SelectItem value="risk">Lowest Risk</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {oppData?.onChain && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Radio className="h-3 w-3 text-primary" />
                  <span className="font-medium text-foreground">On-Chain Prices</span>
                  <span>via DEX router getAmountsOut()</span>
                  {oppData?.timestamp && (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(oppData.timestamp).toLocaleTimeString()}
                    </span>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="space-y-3">
            {isScanning && opportunities.length === 0 ? (
              Array.from({ length: 4 }).map((_, i) => (
                <Card key={i}>
                  <CardContent className="p-4">
                    <Skeleton className="h-24 w-full" />
                  </CardContent>
                </Card>
              ))
            ) : filtered.length > 0 ? (
              filtered.map((opp) => {
                const txResult = txResults[opp.id];
                return (
                  <Card key={opp.id} className="hover:border-primary/30 transition-colors" data-testid={`card-opportunity-${opp.id}`}>
                    <CardContent className="p-4">
                      <div className="flex items-start gap-4 flex-wrap">
                        <div className="flex-1 min-w-[220px] space-y-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-base font-bold font-mono">{opp.tokenPair}</span>
                            <ChainBadge chain={opp.chain} />
                            {opp.onChain && (
                              <Badge variant="outline" className="text-[9px] gap-0.5 border-primary/30">
                                <CircleDot className="h-2 w-2 text-primary" />
                                On-Chain
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <span className="font-mono text-xs">{opp.buyDex}</span>
                            <ArrowRightLeft className="h-3 w-3 text-primary" />
                            <span className="font-mono text-xs">{opp.sellDex}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-x-3 gap-y-1 text-xs">
                            <div>
                              <span className="text-muted-foreground">Buy:</span>
                              <span className="font-mono ml-1">{opp.buyPrice.toFixed(6)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Sell:</span>
                              <span className="font-mono ml-1">{opp.sellPrice.toFixed(6)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Spread:</span>
                              <span className="font-mono ml-1 text-primary font-semibold">{opp.spreadPercent}%</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Capital:</span>
                              <span className="font-mono ml-1">${opp.inputAmount.toLocaleString()}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Gas:</span>
                              <span className="font-mono ml-1">${opp.gasCostUsd}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Risk:</span>
                              <RiskIndicator score={opp.riskScore} />
                            </div>
                          </div>

                          {txResult && (
                            <div className={`mt-1 p-2 rounded-lg text-xs border ${txResult.status === "success" ? "border-primary/30 bg-primary/5" : txResult.status === "pending" ? "border-chart-3/30 bg-chart-3/5" : "border-destructive/30 bg-destructive/5"}`}>
                              <div className="flex items-center justify-between">
                                <span className="font-semibold flex items-center gap-1">
                                  {txResult.status === "success" ? <CheckCircle2 className="h-3 w-3 text-primary" /> : txResult.status === "pending" ? <Loader2 className="h-3 w-3 animate-spin" /> : <XCircle className="h-3 w-3 text-destructive" />}
                                  {txResult.status === "success" ? "Executed" : txResult.status === "pending" ? "Pending..." : "Failed"}
                                </span>
                                {txResult.hash && (
                                  <a href={getExplorerUrl(opp.chain, txResult.hash)} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline flex items-center gap-0.5" data-testid={`link-tx-${opp.id}`}>
                                    Explorer <ExternalLink className="h-2.5 w-2.5" />
                                  </a>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <div className="text-right">
                            <p className="text-[10px] text-muted-foreground uppercase">Net Profit</p>
                            <p className="text-2xl font-bold text-primary font-mono" data-testid={`text-net-profit-${opp.id}`}>
                              +${opp.netProfit.toFixed(2)}
                            </p>
                          </div>
                          <div className="flex gap-1.5">
                            {wallet.isConnected && (
                              <Button
                                size="sm"
                                onClick={() => setTradeTarget(opp)}
                                disabled={!!executingId}
                                className="gap-1.5"
                                data-testid={`button-live-trade-${opp.id}`}
                              >
                                {executingId === opp.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Zap className="h-3.5 w-3.5" />
                                )}
                                Execute
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            ) : (
              <Card>
                <CardContent className="py-16 text-center">
                  <Target className="h-12 w-12 mx-auto mb-3 text-muted-foreground/20" />
                  <p className="text-sm font-medium text-muted-foreground">
                    {opportunities.length === 0 ? "Click 'Scan On-Chain Prices' to find arbitrage" : "No opportunities match your filters"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Reads real prices from DEX router contracts across multiple chains
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
        </>
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <History className="h-4 w-4" />
              Trade Execution History
            </CardTitle>
          </CardHeader>
          <CardContent>
            <TradeHistoryPanel trades={stats?.recentTrades || []} />
          </CardContent>
        </Card>
      )}

      <Card className="border-destructive/30">
        <CardContent className="p-4">
          <div className="flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
            <div className="text-xs text-muted-foreground space-y-1.5">
              <p className="font-semibold text-destructive">High Risk Warning</p>
              <p>
                Live trades execute real on-chain transactions using your connected wallet.
                You are responsible for all gas fees and potential losses.
                Arbitrage is extremely competitive — MEV bots and Flashbots searchers capture
                profitable opportunities within milliseconds. Your transaction may be front-run,
                sandwich attacked, or fail due to price movement between scanning and execution.
              </p>
              <p>
                Prices shown are read directly from DEX router contracts via getAmountsOut().
                However, the price you see may differ from the price you get due to slippage, gas priority, and block timing.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {tradeTarget && (
        <TradeConfirmDialog
          opportunity={tradeTarget}
          onClose={() => setTradeTarget(null)}
          onConfirm={executeLiveTrade}
          isPending={!!executingId}
        />
      )}
    </div>
  );
}
