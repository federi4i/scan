import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Coins, ChevronDown, ChevronRight, Loader2 } from "lucide-react";

interface TokenBalanceData {
  contractAddress: string;
  chain: string;
  nativeBalance: string;
  tokens: Array<{ symbol: string; address: string; balance: string; balanceRaw: string; decimals: number }>;
  fetchedAt: number;
}

const NATIVE_SYMBOLS: Record<string, string> = {
  ethereum: "ETH", polygon: "MATIC", bsc: "BNB", arbitrum: "ETH",
  optimism: "ETH", avalanche: "AVAX", base: "ETH",
};

export function TokenBalanceRow({ address, chain }: { address: string; chain: string }) {
  const [expanded, setExpanded] = useState(false);
  const { data, isLoading } = useQuery<TokenBalanceData>({
    queryKey: ["/api/contract-balances", chain, address],
    enabled: expanded,
  });

  const hasTokens = data && (parseFloat(data.nativeBalance) > 0 || data.tokens.length > 0);

  return (
    <div>
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
        data-testid={`button-check-balances-${address.slice(0, 8)}`}
      >
        {expanded ? <ChevronDown className="h-2.5 w-2.5" /> : <ChevronRight className="h-2.5 w-2.5" />}
        <Coins className="h-2.5 w-2.5" />
        Token Balances
      </button>
      {expanded && (
        <div className="mt-1 ml-4">
          {isLoading ? (
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <Loader2 className="h-2.5 w-2.5 animate-spin" /> Fetching balances...
            </div>
          ) : hasTokens ? (
            <div className="flex flex-wrap gap-1.5" data-testid={`panel-token-balances-${address.slice(0, 8)}`}>
              {parseFloat(data!.nativeBalance) > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-primary/10 text-[10px] font-mono border border-primary/20">
                  {parseFloat(data!.nativeBalance).toLocaleString(undefined, { maximumFractionDigits: 4 })} {NATIVE_SYMBOLS[chain] || "ETH"}
                </span>
              )}
              {data!.tokens.map((t) => (
                <span key={t.symbol} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-secondary text-[10px] font-mono border">
                  {parseFloat(t.balance).toLocaleString(undefined, { maximumFractionDigits: 4 })} {t.symbol}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-[10px] text-muted-foreground">No token balances found</span>
          )}
        </div>
      )}
    </div>
  );
}
