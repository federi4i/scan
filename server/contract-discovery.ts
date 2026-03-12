const BLOCKSCOUT_APIS: Record<string, string> = {
  ethereum: "https://eth.blockscout.com/api/v2",
  polygon: "https://polygon.blockscout.com/api/v2",
  arbitrum: "https://arbitrum.blockscout.com/api/v2",
  optimism: "https://optimism.blockscout.com/api/v2",
  bsc: "https://bsc.blockscout.com/api/v2",
  avalanche: "https://glacier-api.avax.network/v2",
  base: "https://base.blockscout.com/api/v2",
};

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

interface DiscoveredContract {
  address: string;
  chain: string;
  name: string;
  source: "blockscout" | "etherscan" | "known";
  discoveredAt: number;
}

interface DiscoveryState {
  isRunning: boolean;
  discoveredContracts: Map<string, DiscoveredContract>;
  totalDiscovered: number;
  chainPages: Record<string, number>;
  chainCursors: Record<string, string>;
  lastDiscoveryTime: number;
  errors: Array<{ chain: string; error: string; timestamp: number }>;
  cycleCount: number;
}

const discoveryState: DiscoveryState = {
  isRunning: false,
  discoveredContracts: new Map(),
  totalDiscovered: 0,
  chainPages: {},
  chainCursors: {},
  lastDiscoveryTime: 0,
  errors: [],
  cycleCount: 0,
};

let discoveryInterval: NodeJS.Timeout | null = null;

const CHAINS_TO_CRAWL = ["ethereum", "polygon", "arbitrum", "bsc", "base"];

const EXPANDED_KNOWN_CONTRACTS: Array<{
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

  { address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", chain: "ethereum", name: "WETH", protocol: "Wrapped" },
  { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", chain: "ethereum", name: "USDC", protocol: "Circle" },
  { address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", chain: "ethereum", name: "USDT", protocol: "Tether" },
  { address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", chain: "ethereum", name: "DAI", protocol: "MakerDAO" },
  { address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", chain: "ethereum", name: "WBTC", protocol: "BitGo" },
  { address: "0x514910771AF9Ca656af840dff83E8264EcF986CA", chain: "ethereum", name: "LINK", protocol: "Chainlink" },
  { address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", chain: "ethereum", name: "UNI Token", protocol: "Uniswap" },
  { address: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", chain: "ethereum", name: "AAVE Token", protocol: "Aave" },

  { address: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f", chain: "ethereum", name: "Uniswap V2 Factory", protocol: "Uniswap" },
  { address: "0x1F98431c8aD98523631AE4a59f267346ea31F984", chain: "ethereum", name: "Uniswap V3 Factory", protocol: "Uniswap" },
  { address: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88", chain: "ethereum", name: "Uniswap V3 NFT Position Manager", protocol: "Uniswap" },
  { address: "0xC0AEe478e3658e2610c5F7A4A2E1777cE9e4f2Ac", chain: "ethereum", name: "SushiSwap Factory", protocol: "SushiSwap" },
  { address: "0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8", chain: "ethereum", name: "Binance 7 Hot Wallet", protocol: "Binance" },

  { address: "0xcDAF240C90F989847c56aC9Dee4bB375a41b7A05", chain: "ethereum", name: "Curve Stableswap Factory", protocol: "Curve" },
  { address: "0xD51a44d3FaE010294C616388b506AcdA1bfAAE46", chain: "ethereum", name: "Curve Tricrypto2", protocol: "Curve" },
  { address: "0xbEbc44782C7dB0a1A60Cb6fe97d0b483032FF1C7", chain: "ethereum", name: "Curve 3pool", protocol: "Curve" },
  { address: "0xDC24316b9AE028F1497c275EB9192a3Ea0f67022", chain: "ethereum", name: "Curve stETH Pool", protocol: "Curve" },

  { address: "0x9008D19f58AAbD9eD0D60971565AA8510560ab41", chain: "ethereum", name: "CoW Protocol Settlement", protocol: "CoW" },
  { address: "0xE66B31678d6C16E9ebf358268a790B763C133750", chain: "ethereum", name: "0x Staking Proxy", protocol: "0x" },

  { address: "0x5f3b5DfEb7B28CDbD7FAba78963EE202a494e2A2", chain: "ethereum", name: "Curve veCRV", protocol: "Curve" },
  { address: "0x8dAE6Cb04688C62d939ed9B68d32Bc62e49970b1", chain: "ethereum", name: "Curve crvUSD Controller", protocol: "Curve" },

  { address: "0xC13e21B648A5Ee794902342038FF3aDAB66BE987", chain: "ethereum", name: "MakerDAO DSChief", protocol: "MakerDAO" },
  { address: "0x35D1b3F3D7966A1DFe207aa4514C12a259A0492B", chain: "ethereum", name: "MakerDAO Vat", protocol: "MakerDAO" },
  { address: "0x9759A6Ac90977b93B58547b4A71c78317f391A28", chain: "ethereum", name: "MakerDAO DaiJoin", protocol: "MakerDAO" },

  { address: "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD", chain: "ethereum", name: "Uniswap Universal Router V2", protocol: "Uniswap" },
  { address: "0xEf1c6E67703c7BD7107eed8303Fbe6EC2554BF6B", chain: "ethereum", name: "Uniswap Universal Router V1", protocol: "Uniswap" },

  { address: "0xc3D688B66703497DAA19211EEdff47f25384cdc3", chain: "ethereum", name: "Compound V3 cUSDCv3", protocol: "Compound" },
  { address: "0xA17581A9E3356d9A858b789D68B4d866e593aE94", chain: "ethereum", name: "Compound V3 cWETHv3", protocol: "Compound" },

  { address: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", chain: "ethereum", name: "Lido stETH", protocol: "Lido" },
  { address: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", chain: "ethereum", name: "Lido wstETH", protocol: "Lido" },

  { address: "0xCBCdF9626bC03E24f779434178A73a0B4bad62eD", chain: "ethereum", name: "Frax wfrxETH", protocol: "Frax" },
  { address: "0x5E8422345238F34275888049021821E8E08CAa1f", chain: "ethereum", name: "Frax frxETH", protocol: "Frax" },
  { address: "0xac3E018457B222d93114458476f3E3416Abbe38F", chain: "ethereum", name: "Frax sfrxETH", protocol: "Frax" },

  { address: "0xBe9895146f7AF43049ca1c1AE358B0541Ea49704", chain: "ethereum", name: "Coinbase cbETH", protocol: "Coinbase" },
  { address: "0xf951E335afb289353dc249e82926178EaC7DEd78", chain: "ethereum", name: "SwETH", protocol: "Swell" },
  { address: "0xA35b1B31Ce002FBF2058D22F30f95D405200A15b", chain: "ethereum", name: "EtherFi eETH", protocol: "EtherFi" },

  { address: "0x7Be8076f4EA4A4AD08075C2508e481d6C946D12b", chain: "ethereum", name: "OpenSea Wyvern Exchange", protocol: "OpenSea" },
  { address: "0x00000000006c3852cbEf3e08E8dF289169EdE581", chain: "ethereum", name: "Seaport 1.1", protocol: "OpenSea" },
  { address: "0x00000000000001ad428e4906aE43D8F9852d0dD6", chain: "ethereum", name: "Seaport 1.5", protocol: "OpenSea" },
  { address: "0x59728544B08AB483533076417FbBB2fD0B17CE3a", chain: "ethereum", name: "LooksRare Exchange", protocol: "LooksRare" },
  { address: "0x74312363e45DCaBA76c59ec49a7Aa8A65a67EeD3", chain: "ethereum", name: "X2Y2 Exchange", protocol: "X2Y2" },
  { address: "0x000000000000Ad05Ccc4F10045630fb830B95127", chain: "ethereum", name: "Blur Exchange", protocol: "Blur" },

  { address: "0xDEF171Fe48CF0115B1d80b88dc8eAB59176FEe57", chain: "ethereum", name: "Paraswap Augustus V5", protocol: "Paraswap" },
  { address: "0x881D40237659C251811CEC9c364ef91dC08D300C", chain: "ethereum", name: "MetaMask Swap Router", protocol: "MetaMask" },

  { address: "0xA0c68C638235ee32657e8f720a23ceC1bFc77C77", chain: "polygon", name: "Polygon Bridge", protocol: "Polygon" },
  { address: "0x1a8AA8FC71CA69Eb27Cab78d7Ae292F1f283870A", chain: "polygon", name: "Aave V3 Pool Polygon", protocol: "Aave" },
  { address: "0xf5b509bB0909a69B1c207E495f687a596C168E12", chain: "polygon", name: "QuickSwap V3 Router", protocol: "QuickSwap" },
  { address: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506", chain: "polygon", name: "SushiSwap Router Polygon", protocol: "SushiSwap" },
  { address: "0xE592427A0AEce92De3Edee1F18E0157C05861564", chain: "polygon", name: "Uniswap V3 Router Polygon", protocol: "Uniswap" },
  { address: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174", chain: "polygon", name: "USDC.e Polygon", protocol: "Circle" },
  { address: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", chain: "polygon", name: "WMATIC", protocol: "Polygon" },
  { address: "0x45dDa9cb7c25131DF268515131f647d726f50608", chain: "polygon", name: "Aave V3 Pool Proxy Polygon", protocol: "Aave" },
  { address: "0xDEF171Fe48CF0115B1d80b88dc8eAB59176FEe57", chain: "polygon", name: "Paraswap Augustus Polygon", protocol: "Paraswap" },
  { address: "0x1111111254EEB25477B68fb85Ed929f73A960582", chain: "polygon", name: "1inch V5 Router Polygon", protocol: "1inch" },

  { address: "0x13f4EA83D0bd40E75C8222255bc855a974568Dd4", chain: "bsc", name: "PancakeSwap V3 Router", protocol: "PancakeSwap" },
  { address: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865", chain: "bsc", name: "PancakeSwap V3 Factory", protocol: "PancakeSwap" },
  { address: "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73", chain: "bsc", name: "PancakeSwap V2 Factory", protocol: "PancakeSwap" },
  { address: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506", chain: "bsc", name: "SushiSwap Router BSC", protocol: "SushiSwap" },
  { address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", chain: "bsc", name: "WBNB", protocol: "BNB" },
  { address: "0x55d398326f99059fF775485246999027B3197955", chain: "bsc", name: "BSC-USD (USDT)", protocol: "Tether" },
  { address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", chain: "bsc", name: "USDC BSC", protocol: "Circle" },
  { address: "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56", chain: "bsc", name: "BUSD", protocol: "Binance" },
  { address: "0x1111111254EEB25477B68fb85Ed929f73A960582", chain: "bsc", name: "1inch V5 Router BSC", protocol: "1inch" },
  { address: "0x0fedfBc02C9C52AeF20732E55ceC1Cfa3007b3e1", chain: "bsc", name: "Venus vUSDC", protocol: "Venus" },
  { address: "0xfD36E2c2a6789Db23113685031d7F16329158384", chain: "bsc", name: "Venus Comptroller", protocol: "Venus" },
  { address: "0x58F876857a02D6762E0101bb5C46A8c1ED44Dc16", chain: "bsc", name: "PancakeSwap WBNB-BUSD LP", protocol: "PancakeSwap" },

  { address: "0xE592427A0AEce92De3Edee1F18E0157C05861564", chain: "arbitrum", name: "Uniswap V3 Router Arbitrum", protocol: "Uniswap" },
  { address: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506", chain: "arbitrum", name: "SushiSwap Router Arbitrum", protocol: "SushiSwap" },
  { address: "0x794a61358D6845594F94dc1DB02A252b5b4814aD", chain: "arbitrum", name: "Aave V3 Pool Arbitrum", protocol: "Aave" },
  { address: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", chain: "arbitrum", name: "WETH Arbitrum", protocol: "Wrapped" },
  { address: "0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8", chain: "arbitrum", name: "USDC.e Arbitrum", protocol: "Circle" },
  { address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", chain: "arbitrum", name: "USDC Native Arbitrum", protocol: "Circle" },
  { address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", chain: "arbitrum", name: "USDT Arbitrum", protocol: "Tether" },
  { address: "0x1111111254EEB25477B68fb85Ed929f73A960582", chain: "arbitrum", name: "1inch V5 Router Arbitrum", protocol: "1inch" },
  { address: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88", chain: "arbitrum", name: "Uniswap V3 NFT Arbitrum", protocol: "Uniswap" },
  { address: "0x5979D7b546E38E9Ab73ab9DCED944eC97e6d7167", chain: "arbitrum", name: "wstETH Arbitrum", protocol: "Lido" },
  { address: "0xc873fEcbd354f5A56E00E710B90EF4201db2448d", chain: "arbitrum", name: "Camelot Router", protocol: "Camelot" },
  { address: "0x6BDED42c6DA8FBf0d2bA55B2fa120C5e0c8D7891", chain: "arbitrum", name: "Camelot Factory", protocol: "Camelot" },
  { address: "0xB27308f9F90D607463bb33eA1BeBb41C27CE5AB6", chain: "arbitrum", name: "Uniswap V3 Quoter Arbitrum", protocol: "Uniswap" },
  { address: "0xbfd8137f7d1516D3ea5cA83523914859ec47F573", chain: "arbitrum", name: "GMX Router", protocol: "GMX" },
  { address: "0x489ee077994B6658eAfA855C308275EAd8097C4A", chain: "arbitrum", name: "GMX Vault", protocol: "GMX" },
  { address: "0x4277f8F2c384827B5273592FF7CeBd9f2C1ac258", chain: "arbitrum", name: "GMX GLP Manager", protocol: "GMX" },
  { address: "0xfc5A1A6EB076a2C7aD06eD22C90d7E710E35ad0a", chain: "arbitrum", name: "GMX Token", protocol: "GMX" },

  { address: "0x2F6F07CDcf3588944Bf4C42aC74ff24bF56e7590", chain: "base", name: "Aerodrome Router", protocol: "Aerodrome" },
  { address: "0x420DD381b31aEf6683db6B902084cB0FFECe40Da", chain: "base", name: "Aerodrome Factory", protocol: "Aerodrome" },
  { address: "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24", chain: "base", name: "Uniswap V2 Router Base", protocol: "Uniswap" },
  { address: "0x2626664c2603336E57B271c5C0b26F421741e481", chain: "base", name: "Uniswap V3 Router Base", protocol: "Uniswap" },
  { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", chain: "base", name: "USDC Base", protocol: "Circle" },
  { address: "0x4200000000000000000000000000000000000006", chain: "base", name: "WETH Base", protocol: "Base" },
  { address: "0xA17581A9E3356d9A858b789D68B4d866e593aE94", chain: "base", name: "Aave V3 Pool Base", protocol: "Aave" },
];

async function discoverFromBlockscout(chain: string): Promise<DiscoveredContract[]> {
  const baseUrl = BLOCKSCOUT_APIS[chain];
  if (!baseUrl) return [];

  const cursor = discoveryState.chainCursors[chain] || "";
  let url = `${baseUrl}/smart-contracts?filter=solidity`;
  if (cursor) {
    url += `&${cursor}`;
  }

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Aegis-Scanner/1.0" },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("json")) {
      throw new Error("Non-JSON response");
    }

    const data = await res.json();
    const items = data.items || [];
    const contracts: DiscoveredContract[] = [];

    for (const item of items) {
      const address = item.address?.hash;
      if (!address) continue;

      const key = `${chain}:${address.toLowerCase()}`;
      if (discoveryState.discoveredContracts.has(key)) continue;

      const contract: DiscoveredContract = {
        address,
        chain,
        name: item.name || item.address?.name || `Contract_${address.substring(0, 8)}`,
        source: "blockscout",
        discoveredAt: Date.now(),
      };
      contracts.push(contract);
      discoveryState.discoveredContracts.set(key, contract);
    }

    if (data.next_page_params) {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(data.next_page_params)) {
        params.set(k, String(v));
      }
      discoveryState.chainCursors[chain] = params.toString();
    } else {
      discoveryState.chainCursors[chain] = "";
    }

    console.log(`[Discovery] Blockscout ${chain}: discovered ${contracts.length} new contracts (page had ${items.length} items)`);
    return contracts;
  } catch (error: any) {
    const msg = error.message || "Unknown error";
    if (!msg.includes("Non-JSON")) {
      console.error(`[Discovery] Blockscout ${chain} error: ${msg}`);
      discoveryState.errors.push({ chain, error: msg, timestamp: Date.now() });
      if (discoveryState.errors.length > 50) discoveryState.errors = discoveryState.errors.slice(-50);
    }
    return [];
  }
}

async function discoverFromEtherscan(chain: string, startBlock: string = "latest"): Promise<DiscoveredContract[]> {
  const chainId = CHAIN_IDS[chain];
  const apiKey = process.env.ETHERSCAN_API_KEY;
  if (!chainId || !apiKey) return [];

  try {
    const url = `${ETHERSCAN_V2_BASE}?chainid=${chainId}&module=contract&action=listcontracts&page=1&offset=20&apikey=${apiKey}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Aegis-Scanner/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();

    if (data.status !== "1" || !data.result) return [];

    const contracts: DiscoveredContract[] = [];
    for (const item of data.result) {
      const address = item.Address || item.ContractAddress;
      if (!address) continue;

      const key = `${chain}:${address.toLowerCase()}`;
      if (discoveryState.discoveredContracts.has(key)) continue;

      const contract: DiscoveredContract = {
        address,
        chain,
        name: item.ContractName || `Contract_${address.substring(0, 8)}`,
        source: "etherscan",
        discoveredAt: Date.now(),
      };
      contracts.push(contract);
      discoveryState.discoveredContracts.set(key, contract);
    }

    console.log(`[Discovery] Etherscan ${chain}: discovered ${contracts.length} new contracts`);
    return contracts;
  } catch (error: any) {
    return [];
  }
}

let currentChainIndex = 0;

async function runDiscoveryCycle(): Promise<DiscoveredContract[]> {
  const chain = CHAINS_TO_CRAWL[currentChainIndex];
  currentChainIndex = (currentChainIndex + 1) % CHAINS_TO_CRAWL.length;

  discoveryState.cycleCount++;
  discoveryState.lastDiscoveryTime = Date.now();

  let discovered: DiscoveredContract[] = [];

  const blockscoutResults = await discoverFromBlockscout(chain);
  discovered = discovered.concat(blockscoutResults);

  if (discovered.length === 0 && process.env.ETHERSCAN_API_KEY) {
    const etherscanResults = await discoverFromEtherscan(chain);
    discovered = discovered.concat(etherscanResults);
  }

  discoveryState.totalDiscovered += discovered.length;

  return discovered;
}

export function seedKnownContracts(): Array<{ address: string; chain: string; name: string }> {
  const contracts: Array<{ address: string; chain: string; name: string }> = [];

  for (const c of EXPANDED_KNOWN_CONTRACTS) {
    const key = `${c.chain}:${c.address.toLowerCase()}`;
    if (!discoveryState.discoveredContracts.has(key)) {
      discoveryState.discoveredContracts.set(key, {
        address: c.address,
        chain: c.chain,
        name: c.name,
        source: "known",
        discoveredAt: Date.now(),
      });
    }
    contracts.push({ address: c.address, chain: c.chain, name: c.name });
  }

  discoveryState.totalDiscovered = discoveryState.discoveredContracts.size;
  return contracts;
}

let onContractsDiscovered: ((contracts: DiscoveredContract[]) => void) | null = null;

export function onDiscovery(callback: (contracts: DiscoveredContract[]) => void) {
  onContractsDiscovered = callback;
}

export function startDiscovery(intervalMs: number = 20000): void {
  if (discoveryState.isRunning) return;

  discoveryState.isRunning = true;
  console.log(`[Discovery] Starting contract discovery across ${CHAINS_TO_CRAWL.length} chains every ${intervalMs / 1000}s`);

  const cycle = async () => {
    if (!discoveryState.isRunning) return;
    try {
      const discovered = await runDiscoveryCycle();
      if (discovered.length > 0 && onContractsDiscovered) {
        onContractsDiscovered(discovered);
      }
    } catch (error) {
      console.error("[Discovery] Cycle error:", error);
    }
  };

  cycle();
  discoveryInterval = setInterval(cycle, intervalMs);
}

export function stopDiscovery(): void {
  discoveryState.isRunning = false;
  if (discoveryInterval) {
    clearInterval(discoveryInterval);
    discoveryInterval = null;
  }
  console.log("[Discovery] Stopped");
}

export function getDiscoveryStatus() {
  const chainBreakdown: Record<string, number> = {};
  for (const [key] of discoveryState.discoveredContracts) {
    const chain = key.split(":")[0];
    chainBreakdown[chain] = (chainBreakdown[chain] || 0) + 1;
  }

  return {
    isRunning: discoveryState.isRunning,
    totalDiscovered: discoveryState.discoveredContracts.size,
    chainBreakdown,
    cycleCount: discoveryState.cycleCount,
    lastDiscoveryTime: discoveryState.lastDiscoveryTime,
    chainsMonitored: CHAINS_TO_CRAWL,
    recentErrors: discoveryState.errors.slice(-5),
  };
}

export { EXPANDED_KNOWN_CONTRACTS };
