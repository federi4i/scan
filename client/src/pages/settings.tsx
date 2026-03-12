import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useTheme } from "@/components/theme-provider";
import {
  Settings as SettingsIcon,
  Globe,
  Shield,
  Zap,
  AlertTriangle,
  Sun,
  Moon,
  Save,
  OctagonX,
  ExternalLink,
  Server,
  Gauge,
} from "lucide-react";
import type { AppConfig } from "@shared/schema";

const networkInfo: Record<string, { name: string; description: string; gasNote: string }> = {
  ethereum: { name: "Ethereum", description: "Main network, highest security", gasNote: "Gas: ~$15-50" },
  polygon: { name: "Polygon", description: "Low fees, fast transactions", gasNote: "Gas: ~$0.01" },
  bsc: { name: "BSC", description: "Binance Smart Chain", gasNote: "Gas: ~$0.10" },
  arbitrum: { name: "Arbitrum", description: "Best for beginners (low cost)", gasNote: "Gas: ~$0.60" },
  optimism: { name: "Optimism", description: "Optimistic rollup L2", gasNote: "Gas: ~$0.50" },
  avalanche: { name: "Avalanche", description: "Fast finality", gasNote: "Gas: ~$0.25" },
};

export default function Settings() {
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();

  const { data: config, isLoading } = useQuery<AppConfig>({
    queryKey: ["/api/settings"],
  });

  const [network, setNetwork] = useState("ethereum");
  const [mode, setMode] = useState("test");
  const [minProfit, setMinProfit] = useState([50]);
  const [maxGas, setMaxGas] = useState([50]);
  const [slippage, setSlippage] = useState([1]);
  const [autoExecute, setAutoExecute] = useState(false);
  const [protection, setProtection] = useState(true);
  const [positionLimit, setPositionLimit] = useState([100]);

  const [synced, setSynced] = useState(false);
  if (config && !synced) {
    setNetwork(config.network);
    setMode(config.mode);
    setMinProfit([config.minProfitUsd]);
    setMaxGas([config.maxGasGwei]);
    setSlippage([config.slippagePercent]);
    setAutoExecute(config.autoExecute);
    setProtection(config.protectionEnabled);
    setPositionLimit([config.positionLimitUsd]);
    setSynced(true);
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PUT", "/api/settings", {
        network,
        mode,
        minProfitUsd: minProfit[0],
        maxGasGwei: maxGas[0],
        slippagePercent: slippage[0],
        autoExecute,
        protectionEnabled: protection,
        positionLimitUsd: positionLimit[0],
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      toast({ title: "Settings Saved", description: "Configuration updated" });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="p-4 md:p-6 space-y-6 max-w-3xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-3xl mx-auto">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-page-title">Settings</h1>
          <p className="text-sm text-muted-foreground">Configure your scanner, trading parameters, and security</p>
        </div>
        <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} data-testid="button-save-settings">
          <Save className="h-4 w-4 mr-2" />
          Save Changes
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-primary" />
            <CardTitle className="text-sm font-semibold">Network & Mode</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wide mb-2 block">Network</label>
            <Select value={network} onValueChange={setNetwork}>
              <SelectTrigger data-testid="select-network">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(networkInfo).map(([key, info]) => (
                  <SelectItem key={key} value={key}>
                    <div className="flex items-center gap-2">
                      <span>{info.name}</span>
                      <span className="text-[10px] text-muted-foreground">{info.gasNote}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {networkInfo[network] && (
              <p className="text-xs text-muted-foreground mt-1.5">{networkInfo[network].description}</p>
            )}
          </div>

          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wide mb-2 block">Mode</label>
            <div className="flex gap-2">
              <Button
                variant={mode === "test" ? "default" : "outline"}
                size="sm"
                onClick={() => setMode("test")}
                data-testid="button-mode-test"
              >
                <Server className="h-3.5 w-3.5 mr-1.5" />
                Test (Testnets)
              </Button>
              <Button
                variant={mode === "live" ? "destructive" : "outline"}
                size="sm"
                onClick={() => setMode("live")}
                data-testid="button-mode-live"
              >
                <Zap className="h-3.5 w-3.5 mr-1.5" />
                Live (Mainnet)
              </Button>
            </div>
            {mode === "live" && (
              <div className="flex items-start gap-2 mt-2 p-2 rounded-md bg-destructive/10 border border-destructive/20">
                <AlertTriangle className="h-3.5 w-3.5 text-destructive mt-0.5 shrink-0" />
                <p className="text-xs text-destructive">
                  Live mode uses real funds. Failed transactions cost gas. Start small and test thoroughly.
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-primary" />
            <CardTitle className="text-sm font-semibold">Trading Parameters</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <div className="flex items-center justify-between gap-1 mb-2">
              <label className="text-xs text-muted-foreground uppercase tracking-wide">Minimum Profit</label>
              <span className="text-sm font-mono font-medium" data-testid="text-min-profit">${minProfit[0]}</span>
            </div>
            <Slider
              value={minProfit}
              onValueChange={setMinProfit}
              min={10}
              max={500}
              step={10}
              data-testid="slider-min-profit"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
              <span>$10</span>
              <span>$500</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-1 mb-2">
              <label className="text-xs text-muted-foreground uppercase tracking-wide">Max Gas Price</label>
              <span className="text-sm font-mono font-medium" data-testid="text-max-gas">{maxGas[0]} gwei</span>
            </div>
            <Slider
              value={maxGas}
              onValueChange={setMaxGas}
              min={5}
              max={200}
              step={5}
              data-testid="slider-max-gas"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
              <span>5 gwei</span>
              <span>200 gwei</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-1 mb-2">
              <label className="text-xs text-muted-foreground uppercase tracking-wide">Slippage Tolerance</label>
              <span className="text-sm font-mono font-medium" data-testid="text-slippage">{slippage[0].toFixed(1)}%</span>
            </div>
            <Slider
              value={slippage}
              onValueChange={setSlippage}
              min={0.1}
              max={5}
              step={0.1}
              data-testid="slider-slippage"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
              <span>0.1%</span>
              <span>5%</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-1 mb-2">
              <label className="text-xs text-muted-foreground uppercase tracking-wide">Position Limit</label>
              <span className="text-sm font-mono font-medium" data-testid="text-position-limit">${positionLimit[0]}</span>
            </div>
            <Slider
              value={positionLimit}
              onValueChange={setPositionLimit}
              min={50}
              max={10000}
              step={50}
              data-testid="slider-position-limit"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
              <span>$50</span>
              <span>$10,000</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 p-3 rounded-md bg-secondary/50">
            <div>
              <p className="text-sm font-medium">Auto-Execute</p>
              <p className="text-xs text-muted-foreground">Automatically execute trades when profitable (requires confirmation for live mode)</p>
            </div>
            <Switch
              checked={autoExecute}
              onCheckedChange={setAutoExecute}
              data-testid="switch-auto-execute"
            />
          </div>

          <div className="flex items-center justify-between gap-3 p-3 rounded-md bg-secondary/50">
            <div>
              <p className="text-sm font-medium">MEV Protection</p>
              <p className="text-xs text-muted-foreground">Shield trades from front-running and sandwich attacks</p>
            </div>
            <Switch
              checked={protection}
              onCheckedChange={setProtection}
              data-testid="switch-mev-protection"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Sun className="h-4 w-4 text-primary" />
            <CardTitle className="text-sm font-semibold">Appearance</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Theme</p>
              <p className="text-xs text-muted-foreground">Toggle between light and dark mode</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant={theme === "light" ? "default" : "outline"}
                size="sm"
                onClick={() => setTheme("light")}
                data-testid="button-theme-light"
              >
                <Sun className="h-3.5 w-3.5 mr-1.5" />
                Light
              </Button>
              <Button
                variant={theme === "dark" ? "default" : "outline"}
                size="sm"
                onClick={() => setTheme("dark")}
                data-testid="button-theme-dark"
              >
                <Moon className="h-3.5 w-3.5 mr-1.5" />
                Dark
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <OctagonX className="h-4 w-4 text-destructive" />
            <CardTitle className="text-sm font-semibold text-destructive">Emergency Stop</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground mb-3">
            Immediately halt all scanning and trading operations. Use in case of unexpected behavior.
          </p>
          <Button variant="destructive" className="w-full" data-testid="button-emergency-stop">
            <OctagonX className="h-4 w-4 mr-2" />
            Emergency Stop All Operations
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">Deployment Guide</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2 text-xs text-muted-foreground">
            <div className="flex items-start gap-2">
              <span className="font-mono font-bold text-foreground shrink-0">1.</span>
              <span>Test contract 10+ times on testnet (Sepolia / Mumbai)</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="font-mono font-bold text-foreground shrink-0">2.</span>
              <span>Verify contract on Etherscan after deployment</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="font-mono font-bold text-foreground shrink-0">3.</span>
              <span>Set reasonable minProfit ($50+) and position limits</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="font-mono font-bold text-foreground shrink-0">4.</span>
              <span>Test emergency withdrawal functionality</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="font-mono font-bold text-foreground shrink-0">5.</span>
              <span>Start live trading with less than $100 capital</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
