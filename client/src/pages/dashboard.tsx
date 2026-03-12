import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import {
  Shield,
  Search,
  Zap,
  ShieldCheck,
  Wallet,
  Star,
  Activity,
  AlertTriangle,
  TrendingUp,
  Clock,
  Loader2,
} from "lucide-react";
import { useWallet } from "@/hooks/use-wallet";
import type { DashboardStats, Opportunity } from "@shared/schema";

function SeverityDot({ level }: { level: string }) {
  const colors: Record<string, string> = {
    scan: "bg-chart-2",
    opportunity: "bg-chart-1",
    execution: "bg-chart-3",
    report: "bg-chart-5",
  };
  return <span className={`inline-block h-2 w-2 rounded-full ${colors[level] || "bg-muted-foreground"}`} />;
}

export default function Dashboard() {
  const wallet = useWallet();

  const { data: stats, isLoading: statsLoading } = useQuery<DashboardStats>({
    queryKey: ["/api/stats"],
    refetchInterval: 10000,
  });

  const { data: oppsData, isLoading: oppsLoading } = useQuery<{ opportunities: Opportunity[]; dataSource: string }>({
    queryKey: ["/api/opportunities"],
    refetchInterval: 10000,
  });

  const opportunities = oppsData?.opportunities;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight" data-testid="text-page-title">Command Center</h1>
        <p className="text-sm text-muted-foreground">Monitor vulnerabilities, opportunities, and protection status</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card data-testid="card-wallet-status">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className={`flex h-10 w-10 items-center justify-center rounded-md ${wallet.address ? "bg-primary/10" : "bg-secondary"}`}>
                <Wallet className={`h-5 w-5 ${wallet.address ? "text-primary" : "text-muted-foreground"}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Wallet Status</p>
                {wallet.address ? (
                  <div>
                    <p className="text-sm font-medium font-mono truncate" data-testid="text-wallet-address">
                      {wallet.address.slice(0, 6)}...{wallet.address.slice(-4)}
                    </p>
                    {wallet.balance && (
                      <p className="text-xs text-muted-foreground font-mono">
                        {parseFloat(wallet.balance).toFixed(4)} {wallet.nativeSymbol}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm font-medium" data-testid="text-wallet-address">
                    {wallet.isConnecting ? "Connecting..." : "Not Connected"}
                  </p>
                )}
              </div>
              {wallet.address ? (
                <Badge data-testid="badge-wallet-mode" className="bg-primary/15 text-primary border-primary/30">Live</Badge>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={wallet.connect}
                  disabled={wallet.isConnecting}
                  data-testid="button-connect-wallet"
                >
                  {wallet.isConnecting && <Loader2 className="h-3 w-3 mr-1.5 animate-spin" />}
                  Connect
                </Button>
              )}
            </div>
            {wallet.error && (
              <p className="text-xs text-destructive mt-2">{wallet.error}</p>
            )}
          </CardContent>
        </Card>

        <Card data-testid="card-safety-score">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
                <Shield className="h-5 w-5 text-primary" />
              </div>
              <div className="flex-1">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Safety Score</p>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className={`h-3.5 w-3.5 ${s <= 4 ? "text-primary fill-primary" : "text-muted-foreground"}`} />
                  ))}
                  <span className="text-sm font-bold ml-1" data-testid="text-safety-score">92/100</span>
                </div>
              </div>
              <Badge data-testid="badge-protection-status">Active</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statsLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-4">
                <Skeleton className="h-4 w-24 mb-2" />
                <Skeleton className="h-8 w-16" />
              </CardContent>
            </Card>
          ))
        ) : (
          <>
            <Card data-testid="card-stat-scans">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Total Scans</p>
                  <Search className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                <p className="text-2xl font-bold mt-1" data-testid="text-total-scans">{stats?.totalScans ?? 0}</p>
              </CardContent>
            </Card>
            <Card data-testid="card-stat-vulns">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Vulns Found</p>
                  <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
                </div>
                <p className="text-2xl font-bold mt-1" data-testid="text-vulns-found">{stats?.vulnerabilitiesFound ?? 0}</p>
              </CardContent>
            </Card>
            <Card data-testid="card-stat-opps">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Opportunities</p>
                  <TrendingUp className="h-3.5 w-3.5 text-primary" />
                </div>
                <p className="text-2xl font-bold mt-1" data-testid="text-opps-detected">{stats?.opportunitiesDetected ?? 0}</p>
              </CardContent>
            </Card>
            <Card data-testid="card-stat-savings">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Est. Savings</p>
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                </div>
                <p className="text-2xl font-bold mt-1" data-testid="text-est-savings">${stats?.estimatedSavings?.toFixed(0) ?? "0"}</p>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <a href="/scanner" className="block" data-testid="link-quick-scan">
          <div className="w-full py-4 flex flex-col items-center gap-1.5 rounded-md bg-primary text-primary-foreground hover-elevate active-elevate-2 cursor-pointer">
            <Search className="h-5 w-5" />
            <span className="font-semibold text-sm">Scan Contract</span>
            <span className="text-[11px] opacity-80">Find vulnerabilities</span>
          </div>
        </a>
        <a href="/opportunities" className="block" data-testid="link-quick-arbitrage">
          <div className="w-full py-4 flex flex-col items-center gap-1.5 rounded-md bg-secondary text-secondary-foreground hover-elevate active-elevate-2 cursor-pointer">
            <Zap className="h-5 w-5" />
            <span className="font-semibold text-sm">Find Arbitrage</span>
            <span className="text-[11px] opacity-80">Detect opportunities</span>
          </div>
        </a>
        <a href="/protection" className="block" data-testid="link-quick-protect">
          <div className="w-full py-4 flex flex-col items-center gap-1.5 rounded-md bg-secondary text-secondary-foreground hover-elevate active-elevate-2 cursor-pointer">
            <ShieldCheck className="h-5 w-5" />
            <span className="font-semibold text-sm">Protect Trade</span>
            <span className="text-[11px] opacity-80">MEV shield</span>
          </div>
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-1">
                <CardTitle className="text-sm font-semibold">Live Opportunities</CardTitle>
                <Badge variant="outline" className="text-[10px]">
                  {oppsData?.dataSource === "live" ? "Live Data" : "Auto-Refresh: 10s"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {oppsLoading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))
              ) : opportunities && opportunities.length > 0 ? (
                opportunities.slice(0, 5).map((opp) => (
                  <div
                    key={opp.id}
                    className="flex items-center gap-3 p-3 rounded-md bg-secondary/50"
                    data-testid={`card-opportunity-${opp.id}`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold font-mono">{opp.tokenPair}</span>
                        <Badge variant="outline" className="text-[10px]">{opp.chain}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {opp.dexBuy} → {opp.dexSell} | Spread: {opp.profitPercent.toFixed(2)}%
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-primary" data-testid={`text-profit-${opp.id}`}>
                        +${opp.netProfit.toFixed(2)}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        Risk: {opp.riskScore}/100
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Zap className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">No opportunities detected yet</p>
                  <p className="text-xs mt-1">Scanner is monitoring DEX prices</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">Risk Meters</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-xs text-muted-foreground">MEV Exposure</span>
                  <span className="text-xs font-mono font-medium" data-testid="text-mev-exposure">30%</span>
                </div>
                <Progress value={30} className="h-2" />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-xs text-muted-foreground">Gas Cost</span>
                  <span className="text-xs font-mono font-medium" data-testid="text-gas-cost">$12.40</span>
                </div>
                <Progress value={65} className="h-2" />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-xs text-muted-foreground">Slippage</span>
                  <span className="text-xs font-mono font-medium" data-testid="text-slippage">0.5%</span>
                </div>
                <Progress value={15} className="h-2" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">Recent Activity</CardTitle>
            </CardHeader>
            <CardContent>
              {statsLoading ? (
                <Skeleton className="h-32 w-full" />
              ) : stats?.recentActivity && stats.recentActivity.length > 0 ? (
                <div className="space-y-2.5">
                  {stats.recentActivity.slice(0, 5).map((activity) => (
                    <div key={activity.id} className="flex items-start gap-2">
                      <SeverityDot level={activity.type} />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs leading-snug">{activity.message}</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          <Clock className="inline h-2.5 w-2.5 mr-0.5" />
                          {new Date(activity.timestamp).toLocaleTimeString()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground text-center py-4">No recent activity</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
