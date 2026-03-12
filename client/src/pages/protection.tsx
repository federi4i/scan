import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ShieldCheck,
  ShieldOff,
  Eye,
  EyeOff,
  ArrowDown,
  ArrowUp,
  Zap,
  Lock,
  Unlock,
  Play,
  RotateCcw,
  Info,
} from "lucide-react";

function StepCard({ step, title, description, amount, isActive }: {
  step: number;
  title: string;
  description: string;
  amount: string;
  isActive: boolean;
}) {
  return (
    <div
      className={`p-4 rounded-md border transition-all duration-500 ${
        isActive
          ? "bg-primary/10 border-primary/30"
          : "bg-secondary/30 border-border"
      }`}
      data-testid={`card-simulation-step-${step}`}
    >
      <div className="flex items-center gap-2 mb-2">
        <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
          isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
        }`}>
          {step}
        </span>
        <span className="text-sm font-semibold">{title}</span>
        {isActive && <Badge className="text-[10px]">Active</Badge>}
      </div>
      <p className="text-xs text-muted-foreground mb-1">{description}</p>
      <p className="text-sm font-mono font-medium">{amount}</p>
    </div>
  );
}

export default function Protection() {
  const [protectionEnabled, setProtectionEnabled] = useState(true);
  const [slippage, setSlippage] = useState([1]);
  const [activeStep, setActiveStep] = useState(0);
  const [simRunning, setSimRunning] = useState(false);

  const runSimulation = () => {
    setSimRunning(true);
    setActiveStep(1);
    setTimeout(() => setActiveStep(2), 1500);
    setTimeout(() => setActiveStep(3), 3000);
    setTimeout(() => {
      setSimRunning(false);
    }, 4500);
  };

  const resetSimulation = () => {
    setActiveStep(0);
    setSimRunning(false);
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight" data-testid="text-page-title">MEV Protection</h1>
        <p className="text-sm text-muted-foreground">
          Shield your trades from front-running, sandwich attacks, and other MEV extraction
        </p>
      </div>

      <Tabs defaultValue="protection">
        <TabsList>
          <TabsTrigger value="protection" data-testid="tab-protection">Protection Shield</TabsTrigger>
          <TabsTrigger value="simulator" data-testid="tab-simulator">Sandwich Simulator</TabsTrigger>
        </TabsList>

        <TabsContent value="protection" className="mt-4 space-y-4">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {protectionEnabled ? (
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/15">
                      <ShieldCheck className="h-5 w-5 text-primary" />
                    </div>
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-destructive/15">
                      <ShieldOff className="h-5 w-5 text-destructive" />
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-semibold">
                      MEV Protection {protectionEnabled ? "Active" : "Disabled"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {protectionEnabled
                        ? "Your trades are shielded from MEV bots"
                        : "Your trades are exposed to front-running"}
                    </p>
                  </div>
                </div>
                <Switch
                  checked={protectionEnabled}
                  onCheckedChange={setProtectionEnabled}
                  data-testid="switch-protection"
                />
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card data-testid="card-frontrun-status">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-2">
                  {protectionEnabled ? (
                    <Lock className="h-4 w-4 text-primary" />
                  ) : (
                    <Unlock className="h-4 w-4 text-destructive" />
                  )}
                  <span className="text-sm font-medium">Front-Running</span>
                </div>
                <Badge variant={protectionEnabled ? "default" : "destructive"}>
                  {protectionEnabled ? "Blocked" : "Exposed"}
                </Badge>
              </CardContent>
            </Card>

            <Card data-testid="card-sandwich-status">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-2">
                  {protectionEnabled ? (
                    <Lock className="h-4 w-4 text-primary" />
                  ) : (
                    <Unlock className="h-4 w-4 text-destructive" />
                  )}
                  <span className="text-sm font-medium">Sandwich Attacks</span>
                </div>
                <Badge variant={protectionEnabled ? "default" : "destructive"}>
                  {protectionEnabled ? "Blocked" : "Exposed"}
                </Badge>
              </CardContent>
            </Card>

            <Card data-testid="card-backrun-status">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-2">
                  {protectionEnabled ? (
                    <Lock className="h-4 w-4 text-primary" />
                  ) : (
                    <Unlock className="h-4 w-4 text-destructive" />
                  )}
                  <span className="text-sm font-medium">Back-Running</span>
                </div>
                <Badge variant={protectionEnabled ? "default" : "destructive"}>
                  {protectionEnabled ? "Blocked" : "Exposed"}
                </Badge>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">Slippage Tolerance</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">0.1%</span>
                <Slider
                  value={slippage}
                  onValueChange={setSlippage}
                  min={0.1}
                  max={5}
                  step={0.1}
                  className="flex-1 mx-4"
                  data-testid="slider-slippage"
                />
                <span className="text-xs text-muted-foreground">5%</span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-sm text-muted-foreground">Current slippage tolerance:</span>
                <span className="text-sm font-bold font-mono" data-testid="text-slippage-value">{slippage[0].toFixed(1)}%</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">Protection Methods</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex items-start gap-3 p-3 rounded-md bg-secondary/50">
                  <EyeOff className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">Private Mempool</p>
                    <p className="text-xs text-muted-foreground">Bypasses public transaction pool so bots can't see your trades. 95% protection rate.</p>
                  </div>
                  <Badge variant="outline" className="shrink-0 text-[10px]">95%</Badge>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-md bg-secondary/50">
                  <Zap className="h-4 w-4 text-chart-3 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">Slippage Limits</p>
                    <p className="text-xs text-muted-foreground">Caps maximum price impact to prevent sandwich attacks from being profitable.</p>
                  </div>
                  <Badge variant="outline" className="shrink-0 text-[10px]">90%</Badge>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-md bg-secondary/50">
                  <Eye className="h-4 w-4 text-chart-2 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">MEV-Share</p>
                    <p className="text-xs text-muted-foreground">Opt-in profit sharing with searchers. You get rebates instead of being exploited.</p>
                  </div>
                  <Badge variant="outline" className="shrink-0 text-[10px]">70%</Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          {protectionEnabled && (
            <Card className="border-primary/20">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-sm">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  <span>Estimated savings on your next trade: </span>
                  <span className="font-bold text-primary" data-testid="text-estimated-savings">$12.40</span>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="simulator" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-chart-2" />
                <CardTitle className="text-sm font-semibold">Sandwich Attack Simulator</CardTitle>
              </div>
              <p className="text-xs text-muted-foreground">
                Learn how sandwich attacks work without risking any funds. This is purely educational.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-3 rounded-md bg-secondary/50">
                <p className="text-sm font-medium mb-1">Target Transaction</p>
                <p className="text-xs text-muted-foreground font-mono">Swap 10 ETH → USDC on Uniswap V3</p>
              </div>

              <div className="space-y-3">
                <StepCard
                  step={1}
                  title="Front-Run (Attacker buys first)"
                  description="The attacker sees your pending swap and buys the same token before you, pushing the price up."
                  amount="Buy 5 ETH @ $3,200 → $16,000"
                  isActive={activeStep >= 1}
                />
                <div className="flex justify-center">
                  <ArrowDown className={`h-5 w-5 transition-colors ${activeStep >= 2 ? "text-primary" : "text-muted-foreground/30"}`} />
                </div>
                <StepCard
                  step={2}
                  title="Your Trade Executes (at worse price)"
                  description="Your swap executes at the now-inflated price, giving you fewer tokens than expected."
                  amount="Price moves: $3,200 → $3,250 (you lose ~$50)"
                  isActive={activeStep >= 2}
                />
                <div className="flex justify-center">
                  <ArrowDown className={`h-5 w-5 transition-colors ${activeStep >= 3 ? "text-primary" : "text-muted-foreground/30"}`} />
                </div>
                <StepCard
                  step={3}
                  title="Back-Run (Attacker sells after)"
                  description="The attacker sells at the higher price, pocketing the difference as profit."
                  amount="Sell 5 ETH @ $3,250 → $16,250 | Profit: ~$150"
                  isActive={activeStep >= 3}
                />
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={runSimulation}
                  disabled={simRunning}
                  data-testid="button-run-simulation"
                >
                  <Play className="h-4 w-4 mr-2" />
                  {simRunning ? "Running..." : "Run Simulation"}
                </Button>
                <Button
                  variant="outline"
                  onClick={resetSimulation}
                  data-testid="button-reset-simulation"
                >
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Reset
                </Button>
              </div>

              {activeStep >= 3 && (
                <Card className="border-destructive/30">
                  <CardContent className="p-4">
                    <div className="flex items-start gap-2">
                      <ArrowUp className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-destructive">Attack Result</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          The attacker extracted ~$150 from your trade. With MEV protection enabled, 
                          this attack would be blocked because your transaction goes through a private mempool.
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
