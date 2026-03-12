# Aegis - DeFi Security & Flash Loan Vulnerability Scanner

## Overview
A comprehensive web-based DeFi security platform that combines vulnerability scanning for bug bounties, flash loan opportunity detection, MEV/sandwich attack protection, and educational tools. Built with a React frontend and Express backend, designed for non-expert traders. Uses **real-world data** from live APIs and **on-chain RPC calls**.

## Architecture
- **Frontend**: React + TypeScript + Tailwind CSS + shadcn/ui components
- **Backend**: Express.js (Node.js)
- **Routing**: wouter (client-side)
- **State Management**: TanStack React Query
- **Storage**: In-memory (MemStorage) + file system for vulnerable contracts
- **Wallet**: MetaMask via ethers.js (client-side)
- **On-Chain**: Direct RPC calls to DEX router contracts (getAmountsOut)

## Real-World Data Sources
- **CoinGecko API** - Real-time token prices (16+ tokens)
- **DeFiLlama API** - Cross-DEX price aggregation
- **Etherscan V2 API** - Contract source code (requires API key for best results)
- **Sourcify** - Free contract verification fallback (no key needed)
- **Blockscout** - Free block explorer API fallback (no key needed)
- **PublicNode RPCs** - Free RPC endpoints for Ethereum, Polygon, BSC, Arbitrum
- **DEX Router Contracts** - On-chain getAmountsOut() for real swap prices

## Key Features
1. **Vulnerability Scanner** - Context-aware pattern-matching engine with false-positive reduction. Scans Solidity code for 8+ vulnerability types with whitelisting of known safe contracts (Uniswap, PancakeSwap, Aave, etc.), AMM/Router pattern detection, multi-signal analysis, and automatic severity downgrading. Fetches real contract source from blockchain explorers.
2. **Continuous Scanner + Contract Discovery** - Auto-starts on server boot. Background scanning with live contract discovery across all chains. Starts with 100+ known DeFi contracts, then actively crawls Blockscout APIs on Ethereum, Polygon, Arbitrum, BSC, and Base to discover new verified contracts. Discovery adds ~50 new contracts per cycle. Whitelisted contracts skipped instantly (no source fetch). Batch scans 5 contracts per cycle. Auto-saves vulnerable contracts to `vulnerable_contracts/` folder. Auto-generates flash loan exploit contracts for every vulnerability found and feeds them to the Flash Loan Attacks page.
3. **File Watcher** - Chokidar-based live file watcher that monitors `vulnerable_contracts/` and `contracts/` directories, auto-scans any `.sol` files added/changed in real-time
4. **Arbitrage Profit Machine** - Real on-chain DEX price scanner using getAmountsOut() RPC calls to Uniswap V2, SushiSwap, PancakeSwap, QuickSwap routers. Compares prices across DEXes per chain. Connected wallet can execute real swaps. Auto-scan mode refreshes every 15 seconds. Trade history and P&L tracking.
5. **Wallet Integration** - MetaMask wallet connection on all pages (Dashboard, Opportunities, Flash Loans), chain switching across 7 chains (Ethereum, Polygon, BSC, Arbitrum, Optimism, Avalanche, Base), balance display, real token swap execution through DEX router contracts, ERC20 approval flow, transaction tracking with block explorer links. Flash Loans page supports sending exploit execution transactions via MetaMask to deployed contracts.
6. **MEV Protection** - Educational sandbox showing sandwich attack mechanics with protection toggles
7. **Bug Bounty Reports** - Generate, manage, and export formatted vulnerability disclosure reports
8. **Flash Loan Attacks** - Automatically scans all known DeFi contracts (12+ protocols) for flash loan vulnerabilities and auto-generates Solidity exploit contracts per vulnerability type. Receives auto-generated exploits from continuous scanner in real-time via `/api/auto-exploits` feed.
9. **Settings** - Network selection, trading parameters (slippage, gas, profit thresholds), mode toggle

## File Structure
### Frontend
- `client/src/App.tsx` - Main layout with sidebar, header, routing
- `client/src/components/app-sidebar.tsx` - Navigation sidebar
- `client/src/components/theme-provider.tsx` - Dark/light theme
- `client/src/pages/dashboard.tsx` - Command center overview
- `client/src/pages/scanner.tsx` - Vulnerability scanner UI + continuous scanner controls
- `client/src/pages/opportunities.tsx` - Arbitrage profit machine with wallet integration
- `client/src/pages/protection.tsx` - MEV protection & sandwich simulator
- `client/src/pages/reports.tsx` - Bug bounty report management
- `client/src/pages/flash-loans.tsx` - Flash loan exploit contract generator
- `client/src/pages/settings.tsx` - Configuration panel
- `client/src/hooks/use-wallet.ts` - React hook for MetaMask wallet connection
- `client/src/lib/wallet.ts` - Wallet utilities, DEX router addresses, token addresses, ABIs

### Backend
- `server/routes.ts` - All API endpoints including arbitrage scanner
- `server/storage.ts` - In-memory data storage with seed data
- `server/scanner.ts` - Solidity vulnerability pattern-matching engine
- `server/etherscan.ts` - Real contract source fetching (Etherscan V2 + Sourcify + Blockscout)
- `server/live-prices.ts` - Live price fetching from CoinGecko + DeFiLlama
- `server/arbitrage-engine.ts` - On-chain arbitrage scanner using DEX router getAmountsOut() RPC calls
- `server/continuous-scanner.ts` - Background contract scanning with discovery integration
- `server/contract-discovery.ts` - Multi-chain contract discovery via Blockscout APIs (Ethereum, Polygon, Arbitrum, BSC, Base)
- `server/exploit-generator.ts` - Flash loan exploit contract generator
- `server/exploit-deployer.ts` - Builds deployment packages with live gas
- `server/scan-logger.ts` - Centralized scan debug log system (in-memory ring buffer, 500 entries max)
- `server/token-balances.ts` - On-chain ERC20 token balance fetcher via balanceOf() RPC calls
- `server/opportunities.ts` - Fallback opportunity generator
- `server/file-watcher.ts` - Chokidar-based live file watcher

### Shared
- `shared/schema.ts` - All TypeScript types, Zod schemas

### Data Storage
- `vulnerable_contracts/` - Auto-saved Solidity files with vulnerability annotations
- `drainable_targets/` - Auto-saved contracts with confirmed positive on-chain liquidity + exploit code (from continuous scanner)

## API Endpoints
- `POST /api/scan` - Scan Solidity code
- `GET /api/scans` - List scan history
- `GET /api/opportunities` - Get live opportunities with API price data
- `POST /api/execute` - Simulate trade execution
- `GET /api/arbitrage/scan` - Scan for on-chain arbitrage via DEX router RPC calls
- `GET /api/arbitrage/opportunities` - Get cached arbitrage results
- `POST /api/arbitrage/record-trade` - Record a live trade execution
- `GET /api/arbitrage/history` - Get trade execution history
- `GET /api/arbitrage/stats` - Get arbitrage P&L statistics
- `GET /api/reports` / `POST /api/reports` - Bug bounty reports CRUD
- `GET /api/settings` / `PUT /api/settings` - Configuration
- `GET /api/stats` - Dashboard statistics
- `POST /api/continuous-scan/start` - Start continuous scanning
- `POST /api/continuous-scan/stop` - Stop continuous scanning
- `POST /api/generate-exploits` - Generate exploit contracts
- `POST /api/auto-scan-exploits` - Auto-scan all known contracts
- `POST /api/file-watcher/start` - Start file watcher
- `POST /api/file-watcher/stop` - Stop file watcher
- `GET /api/scan-logs` - Get debug log entries (supports ?sinceId=N&limit=N)
- `POST /api/scan-logs/clear` - Clear debug logs
- `GET /api/auto-exploits` - Get auto-generated exploits from continuous scanner
- `GET /api/contract-balances/:chain/:address` - Fetch on-chain token balances for a contract
- `GET /api/drainable-targets` - List all saved drainable target files
- `GET /api/drainable-targets/:filename` - Get content of a drainable target file

## Environment Variables (Optional)
- `ETHERSCAN_API_KEY` - For Etherscan V2 API
- `SESSION_SECRET` - Session encryption

## Theme
- Dark-first design with cyber/security aesthetic
- Primary: Green (#22c55e range) for success/profit indicators
- Fonts: Inter (UI), JetBrains Mono (code/data)
- Supports light/dark mode toggle

## Wallet Integration
- MetaMask browser extension required for live trading
- Supports Ethereum, Polygon, BSC, Arbitrum chain switching
- ERC20 token approval + DEX router swap execution
- Real gas costs, real token balances, real transaction hashes
- Block explorer links for all transactions
- Trade confirmation dialog with risk warnings
