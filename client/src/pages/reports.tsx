import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  FileText,
  Plus,
  Copy,
  ExternalLink,
  Clock,
  AlertTriangle,
} from "lucide-react";
import type { BugBountyReport } from "@shared/schema";

function StatusBadge({ status }: { status: string }) {
  const variants: Record<string, string> = {
    draft: "bg-muted text-muted-foreground",
    ready: "bg-primary/15 text-primary",
    submitted: "bg-chart-2/15 text-chart-2",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${variants[status] || variants.draft}`}>
      {status}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  const variants: Record<string, string> = {
    Critical: "bg-destructive/15 text-destructive",
    High: "bg-chart-3/15 text-chart-3",
    Medium: "bg-chart-3/10 text-chart-3/80",
    Low: "bg-chart-2/15 text-chart-2",
    Info: "bg-muted text-muted-foreground",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${variants[severity] || variants.Info}`}>
      {severity}
    </span>
  );
}

function ReportDetail({ report }: { report: BugBountyReport }) {
  const { toast } = useToast();

  const copyReport = () => {
    const text = `# ${report.title}

## Severity: ${report.severity}

## Description
${report.description}

## Proof of Concept
${report.proofOfConcept}

## Impact
${report.impact}

## Remediation
${report.remediation}

## Estimated Bounty
${report.estimatedBounty}

${report.contractAddress ? `## Contract: ${report.contractAddress} (${report.chain})` : ""}
`;
    navigator.clipboard.writeText(text);
    toast({ title: "Copied", description: "Report copied to clipboard" });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <SeverityBadge severity={report.severity} />
        <StatusBadge status={report.status} />
        <Badge variant="outline" className="text-[10px]">{report.chain}</Badge>
      </div>

      <div>
        <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Description</p>
        <p className="text-sm leading-relaxed">{report.description}</p>
      </div>

      <div>
        <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Proof of Concept</p>
        <pre className="text-xs font-mono bg-secondary/50 p-3 rounded-md overflow-x-auto whitespace-pre-wrap">{report.proofOfConcept}</pre>
      </div>

      <div>
        <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Impact</p>
        <p className="text-sm leading-relaxed">{report.impact}</p>
      </div>

      <div>
        <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Remediation</p>
        <p className="text-sm leading-relaxed">{report.remediation}</p>
      </div>

      <div className="flex items-center gap-2 p-3 rounded-md bg-primary/10 border border-primary/20">
        <span className="text-sm text-muted-foreground">Estimated Bounty:</span>
        <span className="text-sm font-bold text-primary">{report.estimatedBounty}</span>
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={copyReport} data-testid="button-copy-report">
          <Copy className="h-3.5 w-3.5 mr-1.5" />
          Copy Report
        </Button>
      </div>
    </div>
  );
}

export default function Reports() {
  const { toast } = useToast();
  const [selectedReport, setSelectedReport] = useState<BugBountyReport | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [newTitle, setNewTitle] = useState("");
  const [newSeverity, setNewSeverity] = useState("Critical");
  const [newDescription, setNewDescription] = useState("");
  const [newPoc, setNewPoc] = useState("");
  const [newImpact, setNewImpact] = useState("");
  const [newRemediation, setNewRemediation] = useState("");
  const [newBounty, setNewBounty] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newChain, setNewChain] = useState("ethereum");

  const { data: reports, isLoading } = useQuery<BugBountyReport[]>({
    queryKey: ["/api/reports"],
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/reports", {
        title: newTitle,
        severity: newSeverity,
        description: newDescription,
        proofOfConcept: newPoc,
        impact: newImpact,
        remediation: newRemediation,
        estimatedBounty: newBounty,
        contractAddress: newAddress,
        chain: newChain,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/reports"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      setShowCreate(false);
      setNewTitle("");
      setNewDescription("");
      setNewPoc("");
      setNewImpact("");
      setNewRemediation("");
      setNewBounty("");
      setNewAddress("");
      toast({ title: "Report Created", description: "Bug bounty report saved" });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-page-title">Bug Bounty Reports</h1>
          <p className="text-sm text-muted-foreground">
            Generate and manage vulnerability disclosure reports for bug bounty programs
          </p>
        </div>
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogTrigger asChild>
            <Button data-testid="button-create-report">
              <Plus className="h-4 w-4 mr-2" />
              New Report
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Create Bug Bounty Report</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div>
                <label className="text-xs text-muted-foreground uppercase tracking-wide mb-1 block">Title</label>
                <Input
                  placeholder="e.g., Flash Loan Oracle Manipulation in getPrice()"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  data-testid="input-report-title"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground uppercase tracking-wide mb-1 block">Severity</label>
                  <Select value={newSeverity} onValueChange={setNewSeverity}>
                    <SelectTrigger data-testid="select-report-severity">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Critical">Critical</SelectItem>
                      <SelectItem value="High">High</SelectItem>
                      <SelectItem value="Medium">Medium</SelectItem>
                      <SelectItem value="Low">Low</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground uppercase tracking-wide mb-1 block">Chain</label>
                  <Select value={newChain} onValueChange={setNewChain}>
                    <SelectTrigger data-testid="select-report-chain">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ethereum">Ethereum</SelectItem>
                      <SelectItem value="polygon">Polygon</SelectItem>
                      <SelectItem value="bsc">BSC</SelectItem>
                      <SelectItem value="arbitrum">Arbitrum</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground uppercase tracking-wide mb-1 block">Contract Address</label>
                <Input
                  placeholder="0x..."
                  className="font-mono"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  data-testid="input-report-address"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground uppercase tracking-wide mb-1 block">Description</label>
                <Textarea
                  placeholder="Explain the vulnerability and how it can be exploited..."
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="min-h-[80px]"
                  data-testid="input-report-description"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground uppercase tracking-wide mb-1 block">Proof of Concept</label>
                <Textarea
                  placeholder="Code or step-by-step instructions to reproduce..."
                  className="font-mono text-sm min-h-[100px]"
                  value={newPoc}
                  onChange={(e) => setNewPoc(e.target.value)}
                  data-testid="input-report-poc"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground uppercase tracking-wide mb-1 block">Impact</label>
                <Textarea
                  placeholder="What could an attacker gain? What's at risk?"
                  value={newImpact}
                  onChange={(e) => setNewImpact(e.target.value)}
                  data-testid="input-report-impact"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground uppercase tracking-wide mb-1 block">Remediation</label>
                <Textarea
                  placeholder="Suggested fixes..."
                  value={newRemediation}
                  onChange={(e) => setNewRemediation(e.target.value)}
                  data-testid="input-report-remediation"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground uppercase tracking-wide mb-1 block">Estimated Bounty</label>
                <Input
                  placeholder="e.g., $50,000 - $250,000"
                  value={newBounty}
                  onChange={(e) => setNewBounty(e.target.value)}
                  data-testid="input-report-bounty"
                />
              </div>
              <Button
                onClick={() => createMutation.mutate()}
                disabled={createMutation.isPending || !newTitle || !newDescription}
                className="w-full"
                data-testid="button-submit-report"
              >
                Create Report
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : selectedReport ? (
        <div className="space-y-4">
          <Button variant="outline" size="sm" onClick={() => setSelectedReport(null)} data-testid="button-back-to-list">
            Back to list
          </Button>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{selectedReport.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <ReportDetail report={selectedReport} />
            </CardContent>
          </Card>
        </div>
      ) : reports && reports.length > 0 ? (
        <div className="space-y-3">
          {reports.map((report) => (
            <Card
              key={report.id}
              className="cursor-pointer transition-colors"
              onClick={() => setSelectedReport(report)}
              data-testid={`card-report-${report.id}`}
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <SeverityBadge severity={report.severity} />
                      <StatusBadge status={report.status} />
                    </div>
                    <p className="text-sm font-semibold">{report.title}</p>
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{report.description}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-primary">{report.estimatedBounty}</p>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      <Clock className="inline h-2.5 w-2.5 mr-0.5" />
                      {new Date(report.timestamp).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-12 text-center">
            <FileText className="h-10 w-10 mx-auto mb-3 text-muted-foreground/30" />
            <p className="text-sm text-muted-foreground">No reports yet</p>
            <p className="text-xs text-muted-foreground mt-1">
              Scan a contract for vulnerabilities to generate your first bug bounty report
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-chart-3 mt-0.5 shrink-0" />
            <div className="text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">Responsible Disclosure</p>
              <p>
                Always follow the bug bounty program's disclosure policy. Never test on mainnet with real funds.
                Keep findings private until they are fixed. Critical flash loan bugs on platforms like Immunefi 
                can pay $50,000 to $1,000,000+.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
