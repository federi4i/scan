import type { ScanFinding } from "@shared/schema";
import { scanSolidityCode, scanSolidityCodeWithStats, type ScanOptions, type ScanResult } from "./scanner";
import { scanLog } from "./scan-logger";

const CHAIN_IDS: Record<string, number> = {
  ethereum: 1,
  polygon: 137,
  bsc: 56,
  arbitrum: 42161,
  optimism: 10,
  avalanche: 43114,
  base: 8453,
};

const ETHERSCAN_V2_BASE = "https://api.etherscan.io/v2/api";

function parseSourceCode(raw: string): string {
  if (!raw || raw === "") return "";

  if (raw.startsWith("{{")) {
    try {
      const parsed = JSON.parse(raw.slice(1, -1));
      const sources = parsed.sources || {};
      return Object.values(sources)
        .map((s: any) => s.content)
        .join("\n\n");
    } catch {
      return raw.slice(1, -1);
    }
  }

  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.sources) {
        return Object.values(parsed.sources)
          .map((s: any) => s.content)
          .join("\n\n");
      }
    } catch {}
  }

  return raw;
}

export interface FetchedContract {
  address: string;
  chain: string;
  contractName: string;
  sourceCode: string;
  compiler: string;
  abi: string;
  fetchedAt: number;
}

export async function fetchContractSource(
  address: string,
  chain: string = "ethereum"
): Promise<FetchedContract | null> {
  const chainId = CHAIN_IDS[chain];
  if (!chainId) return null;

  const apiKey = process.env.ETHERSCAN_API_KEY || "";

  if (apiKey) {
    try {
      const url = `${ETHERSCAN_V2_BASE}?chainid=${chainId}&module=contract&action=getsourcecode&address=${address}&apikey=${apiKey}`;
      scanLog("info", "Etherscan", `Fetching ${address.slice(0, 10)}... from Etherscan V2 (chain ${chainId})`);
      const res = await fetch(url, {
        headers: { "User-Agent": "Aegis-Scanner/1.0" },
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json();

      if (data.status === "1" && data.result?.length > 0) {
        const result = data.result[0];
        let sourceCode = result.SourceCode || "";
        if (sourceCode) {
          sourceCode = parseSourceCode(sourceCode);
          if (sourceCode) {
            scanLog("success", "Etherscan", `Fetched ${result.ContractName} (${sourceCode.length} chars) from V2`);
            return {
              address,
              chain,
              contractName: result.ContractName || "Unknown",
              sourceCode,
              compiler: result.CompilerVersion || "unknown",
              abi: result.ABI || "[]",
              fetchedAt: Date.now(),
            };
          }
        }
      }
      scanLog("debug", "Etherscan", `V2 response: ${data.message || "no source"}`);
    } catch (error) {
      scanLog("error", "Etherscan", `V2 attempt failed: ${(error as Error).message}`);
    }
  }

  try {
    scanLog("info", "Sourcify", `Trying Sourcify for ${address.slice(0, 10)}... on chain ${chainId}`);
    const sourcifyUrl = `https://sourcify.dev/server/files/any/${chainId}/${address}`;
    const res = await fetch(sourcifyUrl, {
      headers: { "User-Agent": "Aegis-Scanner/1.0" },
      signal: AbortSignal.timeout(15000),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.files && data.files.length > 0) {
        const solFiles = data.files
          .filter((f: any) => f.name?.endsWith(".sol"))
          .map((f: any) => f.content)
          .join("\n\n");

        if (solFiles) {
          const mainFile = data.files.find((f: any) => f.name?.endsWith(".sol"));
          const contractName = mainFile?.name?.replace(".sol", "") || "Unknown";
          scanLog("success", "Sourcify", `Fetched ${contractName} (${solFiles.length} chars)`);
          return {
            address,
            chain,
            contractName,
            sourceCode: solFiles,
            compiler: "unknown",
            abi: "[]",
            fetchedAt: Date.now(),
          };
        }
      }
    }
    scanLog("debug", "Sourcify", `Not found on Sourcify`);
  } catch (error) {
    scanLog("error", "Sourcify", `Attempt failed: ${(error as Error).message}`);
  }

  try {
    scanLog("info", "Blockscout", `Trying Blockscout for ${address.slice(0, 10)}...`);
    const blockscoutApis: Record<string, string> = {
      ethereum: "https://eth.blockscout.com/api/v2",
      polygon: "https://polygon.blockscout.com/api/v2",
      arbitrum: "https://arbitrum.blockscout.com/api/v2",
      optimism: "https://optimism.blockscout.com/api/v2",
      bsc: "https://bsc.blockscout.com/api/v2",
      base: "https://base.blockscout.com/api/v2",
    };

    const bsApi = blockscoutApis[chain];
    if (bsApi) {
      const res = await fetch(`${bsApi}/smart-contracts/${address}`, {
        headers: { "User-Agent": "Aegis-Scanner/1.0" },
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.source_code) {
          let sourceCode = data.source_code;
          if (data.additional_sources) {
            sourceCode += "\n\n" + data.additional_sources
              .map((s: any) => s.source_code)
              .join("\n\n");
          }
          scanLog("success", "Blockscout", `Fetched ${data.name} (${sourceCode.length} chars)`);
          return {
            address,
            chain,
            contractName: data.name || "Unknown",
            sourceCode,
            compiler: data.compiler_version || "unknown",
            abi: JSON.stringify(data.abi || []),
            fetchedAt: Date.now(),
          };
        }
      }
    }
    scanLog("debug", "Blockscout", `Not found`);
  } catch (error) {
    scanLog("error", "Blockscout", `Attempt failed: ${(error as Error).message}`);
  }

  scanLog("warn", "ContractFetch", `All sources exhausted for ${address.slice(0, 10)}...`);
  return null;
}

export async function fetchAndScanContract(
  address: string,
  chain: string = "ethereum",
  scanOpts?: Partial<ScanOptions>
): Promise<{
  contract: FetchedContract | null;
  findings: ScanFinding[];
  suppressedCount: number;
  error?: string;
}> {
  const contract = await fetchContractSource(address, chain);

  if (!contract) {
    return {
      contract: null,
      findings: [],
      suppressedCount: 0,
      error: `Could not fetch verified source code for ${address} on ${chain}. The contract may not be verified on the block explorer.`,
    };
  }

  const knownContract = KNOWN_DEFI_CONTRACTS.find(
    (c) => c.address.toLowerCase() === address.toLowerCase()
  );

  const options: ScanOptions = {
    contractAddress: address,
    contractName: knownContract?.name || contract.contractName || scanOpts?.contractName,
    protocol: knownContract?.protocol || scanOpts?.protocol,
    chain: chain,
    sourceVerified: true,
    enableContextAnalysis: true,
    ...scanOpts,
  };

  const result = scanSolidityCodeWithStats(contract.sourceCode, options);
  return { contract, findings: result.findings, suppressedCount: result.suppressedCount };
}

export const KNOWN_DEFI_CONTRACTS: Array<{
  address: string;
  chain: string;
  name: string;
  protocol: string;
}> = [
  { address: "0x7d2768dE32b0b80b7a3454c06BdAc94A69DDc7A9", chain: "ethereum", name: "Aave V2 Lending Pool", protocol: "Aave" },
  { address: "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2", chain: "ethereum", name: "Aave V3 Pool", protocol: "Aave" },
  { address: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D", chain: "ethereum", name: "Uniswap V2 Router", protocol: "Uniswap" },
  { address: "0xE592427A0AEce92De3Edee1F18E0157C05861564", chain: "ethereum", name: "Uniswap V3 Router", protocol: "Uniswap" },
  { address: "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F", chain: "ethereum", name: "SushiSwap Router", protocol: "SushiSwap" },
  { address: "0xDef1C0ded9bec7F1a1670819833240f027b25EfF", chain: "ethereum", name: "0x Exchange Proxy", protocol: "0x" },
  { address: "0x1111111254EEB25477B68fb85Ed929f73A960582", chain: "ethereum", name: "1inch V5 Router", protocol: "1inch" },
  { address: "0xBA12222222228d8Ba445958a75a0704d566BF2C8", chain: "ethereum", name: "Balancer Vault", protocol: "Balancer" },
  { address: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45", chain: "ethereum", name: "Uniswap Universal Router", protocol: "Uniswap" },
  { address: "0x3d9819210A31b4961b30EF54bE2aeD79B9c9Cd3B", chain: "ethereum", name: "Compound Comptroller", protocol: "Compound" },
  { address: "0x10ED43C718714eb63d5aA57B78B54704E256024E", chain: "bsc", name: "PancakeSwap V2 Router", protocol: "PancakeSwap" },
  { address: "0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff", chain: "polygon", name: "QuickSwap Router", protocol: "QuickSwap" },
];
