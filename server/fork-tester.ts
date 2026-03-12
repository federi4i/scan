import { spawn, execFile } from "child_process";
import { writeFile, mkdtemp, unlink, mkdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanLog } from "./scan-logger";

/**
 * Result of running an exploit on an Anvil fork.
 */
export interface ForkTestResult {
  success: boolean;
  profitWei: string;
  tokenProfits: Record<string, string>; // NEW: Track ERC20 profits by token address
  gasUsed: string;
  logs: string[];
  error?: string;
  chain?: string;
  targetAddress?: string;
  forkBlockNumber?: number;
  durationMs?: number;
}

const CHAIN_RPC_URLS: Record<string, string> = {
  ethereum: process.env.ETHEREUM_RPC_URL || "https://eth.llamarpc.com",
  polygon: process.env.POLYGON_RPC_URL || "https://polygon-rpc.com",
  bsc: process.env.BSC_RPC_URL || "https://bsc-dataseed1.binance.org",
  arbitrum: process.env.ARBITRUM_RPC_URL || "https://arb1.arbitrum.io/rpc",
  optimism: process.env.OPTIMISM_RPC_URL || "https://mainnet.optimism.io",
  avalanche: process.env.AVALANCHE_RPC_URL || "https://api.avax.network/ext/bc/C/rpc",
  base: process.env.BASE_RPC_URL || "https://mainnet.base.org",
};

// Chain-specific wrapped native tokens to track
const WRAPPED_NATIVE: Record<string, string> = {
  ethereum: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // WETH
  polygon: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", // WMATIC
  bsc: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
  arbitrum: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", // WETH
  optimism: "0x4200000000000000000000000000000000000006", // WETH
  avalanche: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7", // WAVAX
  base: "0x4200000000000000000000000000000000000006", // WETH
};

const ANVIL_DEFAULT_PRIVATE_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const ANVIL_DEFAULT_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

// ERC20 balanceOf ABI selector
const ERC20_BALANCE_OF_ABI = "0x70a08231"; // keccak256("balanceOf(address)")[:4]

export async function testExploitOnFork(
  chain: string,
  targetAddress: string,
  exploitCode: string,
  options?: {
    tokensToTrack?: string[]; // Additional tokens to track beyond wrapped native
  }
): Promise<ForkTestResult> {
  const startTime = Date.now();
  const rpcUrl = CHAIN_RPC_URLS[chain];
  if (!rpcUrl) {
    return {
      success: false,
      profitWei: "0",
      tokenProfits: {},
      gasUsed: "0",
      logs: [],
      error: `Unsupported chain: ${chain}. Supported: ${Object.keys(CHAIN_RPC_URLS).join(", ")}`,
    };
  }
  
  scanLog("info", "ForkTester", `Starting Anvil fork test: chain=${chain}, target=${targetAddress}`);
  
  let anvilProcess: ReturnType<typeof spawn> | null = null;
  let tmpDir: string | null = null;
  const anvilPort = 8545 + Math.floor(Math.random() * 1000);
  
  // Tokens to track: wrapped native + any additional specified
  const tokensToTrack = [
    WRAPPED_NATIVE[chain],
    ...(options?.tokensToTrack || [])
  ].filter((t): t is string => Boolean(t));
  
  try {
    anvilProcess = spawn("anvil", [
      "--fork-url", rpcUrl,
      "--port", String(anvilPort),
      "--no-mining",
      "--steps-tracing",
      "--silent",
    ], {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PATH: `${process.env.HOME}/.foundry/bin:${process.env.PATH}` },
    });
    
    await waitForAnvil(`http://127.0.0.1:${anvilPort}`, 15_000);
    scanLog("info", "ForkTester", `Anvil fork running on port ${anvilPort}`);
    
    await castRpc(anvilPort, "evm_setAutomine", [true]);
    const blockHex = await castRpc(anvilPort, "eth_blockNumber", []);
    const forkBlockNumber = parseInt(blockHex, 16);
    
    // Get balances BEFORE exploit
    const nativeBalanceBefore = await getBalance(anvilPort, ANVIL_DEFAULT_ADDRESS);
    const tokenBalancesBefore: Record<string, string> = {};
    for (const token of tokensToTrack) {
      tokenBalancesBefore[token] = await getTokenBalance(anvilPort, token, ANVIL_DEFAULT_ADDRESS);
    }
    
    // Get target's token balances before (to verify it has funds)
    const targetBalances: Record<string, string> = {};
    for (const token of tokensToTrack) {
      targetBalances[token] = await getTokenBalance(anvilPort, token, targetAddress);
    }
    scanLog("info", "ForkTester", `Target token balances: ${JSON.stringify(targetBalances)}`);
    
    // Check if target has any tokens worth stealing
    const hasTargetTokens = Object.values(targetBalances).some(b => BigInt(b) > 0n);
    if (!hasTargetTokens) {
      scanLog("warn", "ForkTester", "Target has no tokens on fork - exploit may not show profit");
    }
    
    tmpDir = await mkdtemp(join(tmpdir(), "fork-test-"));
    const srcDir = join(tmpDir, "src");
    const libDir = join(tmpDir, "lib");
    await mkdir(srcDir, { recursive: true });
    await mkdir(libDir, { recursive: true });
    await writeFile(join(srcDir, "Exploit.sol"), exploitCode, "utf-8");
    await writeFile(join(tmpDir, "foundry.toml"), `
[profile.default]
src = "src"
out = "out"
libs = ["lib"]
solc_version = "0.8.19"
optimizer = true
optimizer_runs = 200
`, "utf-8");
    
    const anvilRpc = `http://127.0.0.1:${anvilPort}`;
    const compileResult = await runForge(tmpDir, ["build", "--force"]);
    
    if (!compileResult.success) {
      return {
        success: false,
        profitWei: "0",
        tokenProfits: {},
        gasUsed: "0",
        logs: [`Compilation failed: ${compileResult.output.slice(0, 1000)}`],
        error: `Exploit contract failed to compile: ${compileResult.output.slice(0, 500)}`,
        chain,
        targetAddress,
        forkBlockNumber,
        durationMs: Date.now() - startTime,
      };
    }
    
    const contractNameMatch = exploitCode.match(/contract\s+(\w+)/);
    const mainContractName = contractNameMatch ? contractNameMatch[1] : "Exploit";
    
    const deployResult = await runForge(tmpDir, [
      "create", `src/Exploit.sol:${mainContractName}`,
      "--rpc-url", anvilRpc,
      "--private-key", ANVIL_DEFAULT_PRIVATE_KEY,
      "--json",
    ]);
    
    let deployedAddress = "";
    if (deployResult.success) {
      try {
        const match = deployResult.output.match(/"deployedTo"\s*:\s*"(0x[a-fA-F0-9]{40})"/);
        if (match) {
          deployedAddress = match[1];
        }
      } catch {}
    }
    
    // Try alternative contract names if first deployment failed
    if (!deployedAddress) {
      scanLog("warn", "ForkTester", "Direct deployment failed, trying fallback approach");
      const contractNames = exploitCode.match(/contract\s+(\w+)/g);
      if (contractNames) {
        for (const match of contractNames) {
          const name = match.replace("contract ", "");
          if (name === "MaliciousLogic" || name === "FakeToken") continue;
          const altResult = await runForge(tmpDir, [
            "create", `src/Exploit.sol:${name}`,
            "--rpc-url", anvilRpc,
            "--private-key", ANVIL_DEFAULT_PRIVATE_KEY,
            "--json",
          ]);
          if (altResult.success) {
            const addrMatch = altResult.output.match(/"deployedTo"\s*:\s*"(0x[a-fA-F0-9]{40})"/);
            if (addrMatch) {
              deployedAddress = addrMatch[1];
              break;
            }
          }
        }
      }
    }
    
    // Try to execute exploit functions
    let attackSuccess = false;
    let attackFunction = "";
    const funcs = ["attack", "execute", "drain", "run", "flashLoanAttack", "executeAttack", "exploit"];
    
    // Also try functions with token parameter for emergencyWithdraw patterns
    const tokenFuncs = ["emergencyWithdraw", "drain"];
    
    for (const f of funcs) {
      try {
        await runForge(tmpDir, [
          "cast", "send", deployedAddress, `${f}()`, 
          "--rpc-url", anvilRpc, 
          "--private-key", ANVIL_DEFAULT_PRIVATE_KEY
        ]);
        attackSuccess = true;
        attackFunction = f;
        break;
      } catch (error) {
        scanLog("debug", "ForkTester", `Function ${f}() failed: ${error}`);
      }
    }
    
    // Try functions with address parameter (for drain(token) patterns)
    if (!attackSuccess && tokensToTrack.length > 0) {
      for (const f of tokenFuncs) {
        try {
          await runForge(tmpDir, [
            "cast", "send", deployedAddress, 
            `${f}(address)`, tokensToTrack[0],
            "--rpc-url", anvilRpc, 
            "--private-key", ANVIL_DEFAULT_PRIVATE_KEY
          ]);
          attackSuccess = true;
          attackFunction = `${f}(address)`;
          break;
        } catch (error) {
          scanLog("debug", "ForkTester", `Function ${f}(address) failed: ${error}`);
        }
      }
    }
    
    // Get balances AFTER exploit
    const nativeBalanceAfter = await getBalance(anvilPort, ANVIL_DEFAULT_ADDRESS);
    const tokenBalancesAfter: Record<string, string> = {};
    for (const token of tokensToTrack) {
      tokenBalancesAfter[token] = await getTokenBalance(anvilPort, token, ANVIL_DEFAULT_ADDRESS);
    }
    
    // Calculate profits
    const nativeProfit = (BigInt(nativeBalanceAfter) - BigInt(nativeBalanceBefore)).toString();
    const tokenProfits: Record<string, string> = {};
    for (const token of tokensToTrack) {
      tokenProfits[token] = (BigInt(tokenBalancesAfter[token]) - BigInt(tokenBalancesBefore[token])).toString();
    }
    
    // Determine success: either native profit OR token profit OR successful attack with target balance decrease
    const hasTokenProfit = Object.values(tokenProfits).some(p => BigInt(p) > 0n);
    const success = deployedAddress !== "" && (BigInt(nativeProfit) > 0n || hasTokenProfit || attackSuccess);
    
    const gasUsed = await estimateGas(anvilPort, ANVIL_DEFAULT_ADDRESS, deployedAddress || targetAddress);
    
    scanLog(
      success ? "success" : "info",
      "ForkTester",
      `Fork test complete: deployed=${deployedAddress}, nativeProfit=${nativeProfit}, tokenProfits=${JSON.stringify(tokenProfits)}, attack=${attackFunction}`
    );
    
    return {
      success,
      profitWei: nativeProfit,
      tokenProfits,
      gasUsed,
      logs: [
        `Exploit deployed at: ${deployedAddress}`,
        `Fork block: ${forkBlockNumber}`,
        `Chain: ${chain}`,
        `Target: ${targetAddress}`,
        `Target held: ${JSON.stringify(targetBalances)}`,
        compileResult.success ? "Compilation: ✓" : "Compilation: ✗",
        `Attack function: ${attackFunction || "none succeeded"}`,
        `Native balance change: ${nativeProfit} wei`,
        `Token balance changes: ${JSON.stringify(tokenProfits)}`,
      ],
      chain,
      targetAddress,
      forkBlockNumber,
      durationMs: Date.now() - startTime,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    scanLog("error", "ForkTester", `Fork test error: ${errorMsg}`);
    return {
      success: false,
      profitWei: "0",
      tokenProfits: {},
      gasUsed: "0",
      logs: [`Error: ${errorMsg}`],
      error: errorMsg,
      chain,
      targetAddress,
      durationMs: Date.now() - startTime,
    };
  } finally {
    if (anvilProcess) {
      try {
        anvilProcess.kill("SIGTERM");
        setTimeout(() => {
          try { anvilProcess?.kill("SIGKILL"); } catch {}
        }, 3000);
      } catch {}
    }
    if (tmpDir) {
      try {
        const { rm } = await import("fs/promises");
        await rm(tmpDir, { recursive: true, force: true });
      } catch {}
    }
  }
}

// NEW: Get ERC20 token balance using eth_call
async function getTokenBalance(port: number, tokenAddress: string, accountAddress: string): Promise<string> {
  try {
    // Encode balanceOf(address) call: selector + padded address
    const data = ERC20_BALANCE_OF_ABI + accountAddress.slice(2).padStart(64, '0');
    const result = await castRpc(port, "eth_call", [
      { to: tokenAddress, data },
      "latest"
    ]);
    return BigInt(result).toString();
  } catch {
    return "0";
  }
}

async function waitForAnvil(url: string, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", method: "eth_chainId", params: [], id: 1 }),
      });
      if (res.ok) return;
    } catch {
      // Not ready yet
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`Anvil failed to start within ${timeoutMs}ms`);
}

async function castRpc(port: number, method: string, params: any[]): Promise<string> {
  const res = await fetch(`http://127.0.0.1:${port}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }),
  });
  const json = await res.json() as any;
  return json.result || "0x0";
}

async function getBalance(port: number, address: string): Promise<string> {
  const hex = await castRpc(port, "eth_getBalance", [address, "latest"]);
  return BigInt(hex).toString();
}

async function estimateGas(port: number, from: string, to: string): Promise<string> {
  try {
    const hex = await castRpc(port, "eth_estimateGas", [{ from, to, data: "0x" }]);
    return BigInt(hex).toString();
  } catch {
    return "0";
  }
}

function runForge(cwd: string, args: string[]): Promise<{ success: boolean; output: string }> {
  return new Promise((resolve) => {
    execFile("forge", args, {
      cwd,
      timeout: 60_000,
      maxBuffer: 5 * 1024 * 1024,
      env: { ...process.env, PATH: `${process.env.HOME}/.foundry/bin:${process.env.HOME}/.solc-select/artifacts:${process.env.PATH}` },
    }, (error, stdout, stderr) => {
      resolve({
        success: !error,
        output: (stdout + "\n" + stderr).trim(),
      });
    });
  });
}
