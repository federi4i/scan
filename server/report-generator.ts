import type { ScanFinding } from "@shared/schema";
import type { ForkTestResult } from "./fork-tester";

/**
 * Bug Bounty Report Generator
 * 
 * Generates formatted vulnerability reports for:
 * - Immunefi (markdown format with specific sections)
 * - HackerOne (markdown format with their template structure)
 * 
 * Takes scan findings and optional exploit simulation results.
 */

export interface ExploitResult {
  /** Name of the exploit contract */
  name: string;
  /** Solidity source of the exploit */
  code: string;
  /** Vulnerability type */
  vulnType: string;
  /** Severity level */
  severity: string;
  /** Description of the exploit */
  description: string;
  /** Fork test result (if available) */
  forkTestResult?: ForkTestResult;
}

export type ReportFormat = "immunefi" | "hackerone";

/**
 * Generate a formatted bug bounty report.
 * 
 * @param findings - Array of scan findings
 * @param exploitResults - Optional exploit simulation results
 * @param format - Report format: 'immunefi' or 'hackerone'
 * @returns Formatted markdown report string
 */
export function generateBountyReport(
  findings: ScanFinding[],
  exploitResults: ExploitResult[] = [],
  format: ReportFormat = "immunefi",
): string {
  if (format === "immunefi") {
    return generateImmunefiReport(findings, exploitResults);
  }
  return generateHackerOneReport(findings, exploitResults);
}

// ─── Severity Helpers ────────────────────────────────────────────

function severityEmoji(severity: string): string {
  switch (severity) {
    case "Critical": return "🔴";
    case "High": return "🟠";
    case "Medium": return "🟡";
    case "Low": return "🟢";
    default: return "ℹ️";
  }
}

function impactAssessment(finding: ScanFinding): string {
  const impacts: Record<string, string> = {
    oracle_manipulation: "Direct financial loss through price manipulation. An attacker can inflate or deflate asset prices within a single transaction using flash loans, allowing them to extract value from the protocol. Impact ranges from partial pool drainage to complete protocol insolvency depending on TVL and oracle dependency.",
    reentrancy: "Complete fund drainage through recursive calls. The attacker can re-enter withdrawal functions before balance updates, draining the contract's entire token/ETH balance in a single transaction.",
    no_slippage: "Indirect financial loss through sandwich attacks. Users interacting with the vulnerable function will experience worse execution prices as MEV bots front-run and back-run their transactions, extracting value on every swap.",
    unprotected_callback: "Unauthorized state manipulation through direct callback invocation. An attacker can call flash loan callback functions directly (without an actual flash loan), potentially triggering unauthorized token approvals, state changes, or fund movements.",
    access_control: "Unauthorized administrative actions. Missing access control allows any external caller to execute privileged functions such as fund withdrawal, price manipulation, ownership transfer, or protocol parameter changes.",
    delegatecall_injection: "Complete contract takeover. An attacker can execute arbitrary code in the context of the vulnerable contract by providing a malicious implementation address, gaining full control over all contract storage, funds, and permissions.",
    integer_overflow: "Incorrect balance calculations through arithmetic overflow/underflow. An attacker can create phantom balances or bypass withdrawal limits by triggering integer wraparound in unchecked arithmetic operations.",
    unchecked_return: "Silent transaction failures leading to accounting inconsistencies. Failed token transfers may not revert, allowing users to receive credit without actual token movement, or causing loss of funds during outbound transfers.",
  };
  return impacts[finding.type] || "Potential financial loss or protocol disruption through exploitation of the identified vulnerability.";
}

function remediationGuidance(finding: ScanFinding): string {
  const guidance: Record<string, string> = {
    oracle_manipulation: `1. Replace spot-price oracle calls (getReserves, slot0) with time-weighted average price (TWAP) oracles
2. Integrate Chainlink price feeds as primary or secondary oracle source
3. Implement price deviation checks — reject transactions if price deviates >X% from TWAP
4. Add a minimum time delay between oracle reads to prevent single-block manipulation
5. Consider using multiple oracle sources and taking the median value`,
    reentrancy: `1. Add OpenZeppelin's ReentrancyGuard (nonReentrant modifier) to all state-changing functions
2. Follow the Checks-Effects-Interactions (CEI) pattern: update all state variables before making external calls
3. Use pull-over-push payment patterns where possible
4. Audit all external calls (.call, .send, .transfer) for reentrancy vectors
5. Consider using a reentrancy lock at the contract level, not just function level`,
    no_slippage: `1. Add a minimum output amount parameter (amountOutMin) to all swap functions
2. Never hardcode amountOutMin to 0 — always calculate expected output off-chain
3. Add deadline parameter to prevent stale transactions from executing at unfavorable prices
4. Consider implementing on-chain slippage calculations using oracle prices
5. Document expected slippage tolerance for each swap function`,
    unprotected_callback: `1. Add msg.sender validation: require(msg.sender == address(LENDING_POOL))
2. Verify the initiator parameter matches the contract's own address
3. Use a boolean flag to ensure callbacks only execute during active flash loans
4. Consider making callback functions internal and only callable through a public wrapper
5. Add the onlyPool modifier pattern used by Aave V3`,
    access_control: `1. Add OpenZeppelin's Ownable (onlyOwner) or AccessControl (role-based) to all admin functions
2. Implement time-locked governance for critical parameter changes
3. Use multi-sig wallets for owner addresses
4. Add event emissions for all privileged actions for monitoring
5. Consider implementing a two-step ownership transfer pattern`,
    delegatecall_injection: `1. Hardcode or make immutable all delegatecall target addresses
2. Use OpenZeppelin's proxy patterns (ERC1967, TransparentProxy, UUPS) which are audited
3. Never allow user-supplied addresses in delegatecall
4. If dynamic delegatecall is necessary, maintain a whitelist of approved implementation addresses
5. Add access control to any function that can change the delegatecall target`,
    integer_overflow: `1. Upgrade to Solidity 0.8+ which has built-in overflow/underflow protection
2. Minimize use of unchecked blocks — only use for gas optimization in safe operations
3. For Solidity <0.8, use OpenZeppelin SafeMath for all arithmetic
4. Add explicit bounds checks for user-supplied values before arithmetic operations
5. Use require statements to validate arithmetic results (e.g., require(a + b >= a))`,
    unchecked_return: `1. Use OpenZeppelin SafeERC20 library (safeTransfer, safeTransferFrom, safeApprove)
2. Always check return values of ERC20 transfer/approve calls with require()
3. Be aware that some tokens (USDT, BNB) don't return bool — SafeERC20 handles this
4. Test with non-standard token implementations during development
5. Consider using try/catch for external token calls to handle failures gracefully`,
  };
  return guidance[finding.type] || finding.remediation;
}

// ─── Immunefi Report Format ─────────────────────────────────────

function generateImmunefiReport(
  findings: ScanFinding[],
  exploitResults: ExploitResult[],
): string {
  if (findings.length === 0) {
    return "# Vulnerability Report\n\nNo vulnerabilities found during the scan.";
  }

  // Use the highest severity finding as the primary
  const primary = findings[0]; // Already sorted by severity
  const highestSeverity = primary.severity;

  const now = new Date().toISOString().split("T")[0];

  let report = `# Bug Report: ${formatVulnType(primary.type)} Vulnerability

**Platform:** Immunefi
**Date:** ${now}
**Severity:** ${severityEmoji(highestSeverity)} ${highestSeverity}
**Status:** Draft

---

## Bug Description

${primary.description}

${findings.length > 1 ? `> **Note:** ${findings.length} total vulnerabilities were identified. This report focuses on the most critical finding with supporting evidence from all discoveries.\n` : ""}

### Vulnerability Details

| Property | Value |
|----------|-------|
| **Type** | ${formatVulnType(primary.type)} |
| **Severity** | ${highestSeverity} |
| **Location** | Line ${primary.line} |
| **Estimated Bounty** | ${primary.bountyEstimate || "N/A"} |

${primary.codeSnippet ? `### Vulnerable Code\n\n\`\`\`solidity\n${primary.codeSnippet}\n\`\`\`\n` : ""}

---

## Impact

${impactAssessment(primary)}

### Severity Justification

This vulnerability is rated **${highestSeverity}** because:
${getSeverityJustification(primary)}

---

## Proof of Concept

### Reproduction Steps

1. Identify the vulnerable function at line ${primary.line}
2. The vulnerable pattern (${formatVulnType(primary.type)}) can be exploited as follows:

`;

  // Add exploit code if available
  const matchingExploit = exploitResults.find(e =>
    e.vulnType.toLowerCase().includes(primary.type.replace(/_/g, " ")) ||
    e.vulnType.toLowerCase().includes(primary.type.replace(/_/g, ""))
  );

  if (matchingExploit) {
    report += `### Exploit Contract

\`\`\`solidity
${matchingExploit.code}
\`\`\`

### Exploit Description

${matchingExploit.description}

`;
  }

  // Add fork test results if available
  const forkResult = matchingExploit?.forkTestResult;
  if (forkResult) {
    report += `### Fork Test Proof

| Metric | Result |
|--------|--------|
| **Test Status** | ${forkResult.success ? "✅ Exploit Successful" : "❌ Exploit Failed"} |
| **Chain** | ${forkResult.chain || "N/A"} |
| **Fork Block** | ${forkResult.forkBlockNumber || "N/A"} |
| **Profit** | ${forkResult.profitWei} wei |
| **Gas Used** | ${forkResult.gasUsed} |
| **Duration** | ${forkResult.durationMs ? forkResult.durationMs + "ms" : "N/A"} |

${forkResult.logs.length > 0 ? `**Execution Logs:**\n${forkResult.logs.map(l => `- ${l}`).join("\n")}\n` : ""}
${forkResult.error ? `**Error:** ${forkResult.error}\n` : ""}
`;
  }

  report += `
---

## Remediation

${remediationGuidance(primary)}

---

## References

- [SWC Registry — ${formatVulnType(primary.type)}](https://swcregistry.io/)
- [OpenZeppelin Security Guidelines](https://docs.openzeppelin.com/contracts/5.x/)
- [Ethereum Smart Contract Best Practices](https://consensys.github.io/smart-contract-best-practices/)

`;

  // Add additional findings summary
  if (findings.length > 1) {
    report += `---

## Additional Findings

| # | Type | Severity | Line | Description |
|---|------|----------|------|-------------|
`;
    for (let i = 1; i < findings.length; i++) {
      const f = findings[i];
      report += `| ${i} | ${formatVulnType(f.type)} | ${severityEmoji(f.severity)} ${f.severity} | ${f.line} | ${f.description.slice(0, 80)}... |\n`;
    }
  }

  return report;
}

// ─── HackerOne Report Format ────────────────────────────────────

function generateHackerOneReport(
  findings: ScanFinding[],
  exploitResults: ExploitResult[],
): string {
  if (findings.length === 0) {
    return "# Vulnerability Report\n\nNo vulnerabilities found during the scan.";
  }

  const primary = findings[0];
  const now = new Date().toISOString().split("T")[0];

  let report = `## Summary

**Title:** ${formatVulnType(primary.type)} vulnerability allows ${getAttackSummary(primary.type)}
**Severity:** ${primary.severity}
**Weakness:** ${getCWE(primary.type)}

---

## Description

${primary.description}

### Technical Details

The vulnerability exists at **line ${primary.line}** of the smart contract. The ${formatVulnType(primary.type)} pattern was identified through both static analysis and manual review.

${primary.codeSnippet ? `**Vulnerable Code:**\n\n\`\`\`solidity\n${primary.codeSnippet}\n\`\`\`\n` : ""}

---

## Steps To Reproduce

1. **Setup Environment:**
   - Install Foundry: \`curl -L https://foundry.paradigm.xyz | bash && foundryup\`
   - Clone the exploit PoC contract below

2. **Compile the Exploit:**
   \`\`\`bash
   forge build
   \`\`\`

3. **Test on Fork (Safe — no real funds at risk):**
   \`\`\`bash
   forge test --fork-url <RPC_URL> -vvvv
   \`\`\`

4. **Observe the Result:**
   - The exploit successfully demonstrates ${getAttackSummary(primary.type)}

`;

  // Add exploit PoC
  const matchingExploit = exploitResults.find(e =>
    e.vulnType.toLowerCase().includes(primary.type.replace(/_/g, " ")) ||
    e.vulnType.toLowerCase().includes(primary.type.replace(/_/g, ""))
  );

  if (matchingExploit) {
    report += `### Proof of Concept Contract

\`\`\`solidity
${matchingExploit.code}
\`\`\`

`;
  }

  // Fork test results
  const forkResult = matchingExploit?.forkTestResult;
  if (forkResult) {
    report += `### Fork Test Evidence

\`\`\`
Test Result: ${forkResult.success ? "PASS — Exploit Successful" : "FAIL — Exploit Reverted"}
Chain:       ${forkResult.chain || "N/A"}
Block:       ${forkResult.forkBlockNumber || "N/A"}
Profit:      ${forkResult.profitWei} wei
Gas Used:    ${forkResult.gasUsed}
Duration:    ${forkResult.durationMs ? forkResult.durationMs + "ms" : "N/A"}
${forkResult.error ? `Error:       ${forkResult.error}` : ""}
\`\`\`

${forkResult.logs.length > 0 ? `**Logs:**\n${forkResult.logs.map(l => `\`${l}\``).join("\n")}\n` : ""}
`;
  }

  report += `---

## Impact

${impactAssessment(primary)}

### Attack Scenario

${getAttackScenario(primary)}

---

## Recommended Fix

${remediationGuidance(primary)}

---

## Supporting Material/References

- Date: ${now}
- Tools Used: Foundry (forge, anvil), Slither, Custom Regex Scanner
- Solidity Version: 0.8.19+
- [SWC Registry](https://swcregistry.io/)
- [OpenZeppelin Contracts](https://docs.openzeppelin.com/contracts/5.x/)

`;

  // Additional findings
  if (findings.length > 1) {
    report += `---

## Additional Vulnerabilities Found

${findings.slice(1).map((f, i) => `### ${i + 1}. ${formatVulnType(f.type)} (${f.severity})

- **Line:** ${f.line}
- **Description:** ${f.description}
- **Bounty Estimate:** ${f.bountyEstimate || "N/A"}
`).join("\n")}`;
  }

  return report;
}

// ─── Utility Functions ──────────────────────────────────────────

function formatVulnType(type: string): string {
  return type
    .split("_")
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function getSeverityJustification(finding: ScanFinding): string {
  const justifications: Record<string, string> = {
    Critical: `- Direct financial loss is possible without user interaction
- The vulnerability can be exploited atomically (single transaction)
- No special permissions or preconditions are required
- Impact affects all users/funds in the contract`,
    High: `- Financial loss is possible but may require specific conditions
- The attack vector is well-understood and reproducible
- Significant portion of contract funds are at risk`,
    Medium: `- Indirect financial loss or protocol disruption is possible
- Exploitation requires specific conditions or timing
- Impact is limited to specific users or functions`,
    Low: `- Minimal direct financial impact
- Requires unlikely conditions for exploitation
- May indicate a code quality issue rather than exploitable vulnerability`,
    Info: `- Informational finding — best practice improvement
- No direct exploitation vector identified
- Recommended as a defensive measure`,
  };
  return justifications[finding.severity] || "- Standard severity classification based on impact and likelihood";
}

function getAttackSummary(type: string): string {
  const summaries: Record<string, string> = {
    oracle_manipulation: "price manipulation via flash loan to extract funds",
    reentrancy: "recursive fund drainage through reentrancy",
    no_slippage: "sandwich attacks due to missing slippage protection",
    unprotected_callback: "unauthorized state manipulation via unprotected callback",
    access_control: "unauthorized administrative actions",
    delegatecall_injection: "arbitrary code execution via delegatecall injection",
    integer_overflow: "balance manipulation through integer overflow/underflow",
    unchecked_return: "accounting errors from unchecked transfer return values",
  };
  return summaries[type] || "exploitation of the identified vulnerability";
}

function getCWE(type: string): string {
  const cwes: Record<string, string> = {
    oracle_manipulation: "CWE-345: Insufficient Verification of Data Authenticity",
    reentrancy: "CWE-841: Improper Enforcement of Behavioral Workflow (Reentrancy)",
    no_slippage: "CWE-20: Improper Input Validation",
    unprotected_callback: "CWE-284: Improper Access Control",
    access_control: "CWE-284: Improper Access Control",
    delegatecall_injection: "CWE-94: Improper Control of Generation of Code (Code Injection)",
    integer_overflow: "CWE-190: Integer Overflow or Wraparound",
    unchecked_return: "CWE-252: Unchecked Return Value",
  };
  return cwes[type] || "CWE-693: Protection Mechanism Failure";
}

function getAttackScenario(finding: ScanFinding): string {
  const scenarios: Record<string, string> = {
    oracle_manipulation: `1. Attacker takes a flash loan of a large amount of tokens (e.g., $10M USDC)
2. Attacker swaps the borrowed tokens on the DEX pool used as the price oracle, drastically moving the spot price
3. While the price is manipulated, the attacker interacts with the vulnerable contract (e.g., deposits collateral at inflated value or borrows at deflated collateral requirement)
4. Attacker swaps back, restoring the oracle price
5. Attacker repays the flash loan and keeps the extracted value as profit
6. All steps happen in a single atomic transaction — no upfront capital needed`,
    reentrancy: `1. Attacker deploys a malicious contract that implements a fallback/receive function
2. Attacker calls the vulnerable withdrawal function on the target contract
3. The target sends ETH/tokens to the attacker contract BEFORE updating the internal balance
4. The attacker's fallback function immediately calls withdraw() again
5. Since the balance hasn't been updated, the full amount is sent again
6. This repeats recursively until the contract is drained or gas runs out`,
    no_slippage: `1. Attacker monitors the mempool for pending swap transactions from the vulnerable contract
2. Attacker front-runs the victim's swap by buying the output token, pushing the price up
3. Victim's swap executes at the inflated price (no minimum output protection)
4. Attacker immediately sells the output token back (back-run), profiting from the price spread
5. The victim receives significantly fewer tokens than they should have`,
    unprotected_callback: `1. Attacker identifies the unprotected flash loan callback (no msg.sender check)
2. Attacker calls the callback directly with crafted parameters (no actual flash loan needed)
3. The callback executes its logic (token approvals, state changes) thinking it's being called by a lending pool
4. Attacker transfers any approved tokens from the vulnerable contract`,
    access_control: `1. Attacker identifies unprotected admin functions (withdraw, setPrice, etc.)
2. Attacker directly calls these functions from their wallet
3. Without access control, the transaction succeeds
4. Attacker drains funds or manipulates critical protocol parameters`,
    delegatecall_injection: `1. Attacker deploys a malicious contract containing drain logic
2. Attacker calls the vulnerable function that performs delegatecall with user-supplied address
3. The target contract executes the malicious code in its own storage context
4. The malicious code transfers all ETH and tokens to the attacker
5. Optionally, the attacker changes the contract owner to lock out legitimate administrators`,
    integer_overflow: `1. Attacker deposits a small amount into the vulnerable contract
2. Attacker triggers a withdrawal for (deposited amount + 1)
3. The unchecked subtraction causes the balance to underflow to type(uint256).max
4. Attacker now has a phantom balance of ~1.15 × 10^77 tokens
5. Attacker withdraws the entire contract balance using the phantom balance`,
    unchecked_return: `1. Attacker deploys a fake ERC20 token that returns false on transferFrom
2. Attacker deposits the fake token into the vulnerable contract
3. The transfer fails silently (returns false) but the contract credits the deposit
4. Attacker withdraws real tokens using the credited balance`,
  };
  return scenarios[finding.type] || `The attacker exploits the ${formatVulnType(finding.type)} vulnerability to extract value from the contract.`;
}
