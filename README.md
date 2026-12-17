x402-domain-trust-mcp

[![x402 Domain Trust MCP MCP connector – tool definition quality and endpoint health on Glama](https://glama.ai/mcp/connectors/com.onrender.x402-domain-trust/x402-domain-trust-mcp/badges/score.svg)](https://glama.ai/mcp/connectors/com.onrender.x402-domain-trust/x402-domain-trust-mcp)

Model Context Protocol (MCP) server for Domain & DNS Trust auditing and SSRF-safe HTTP Redirect Chain Inspection, featuring 10 free calls/day per IP with zero configuration, backed by x402 USDC micropayments on Base and Solana or prepaid Bearer API keys.

Free Trial Tier: 10 free calls/day per IP on check_domain_trust and inspect_url_redirects — no wallet, signup, or API key required.

npm Package: x402-domain-trust-mcp

Official MCP Registry: io.github.reception-ctrl/x402-domain-trust

Live x402 Backend API: https://x402-domain-trust.onrender.com

Tools Included

Tool Name

Endpoint

Free Tier

Paid Rate

Description

check_domain_trust

GET /api/v1/domain-trust

10 calls/day per IP

$0.01 USDC

Audits SPF, DMARC, MX, CAA, DNSSEC, TLS, and phishing/typosquatting signals for a single domain.

inspect_url_redirects

GET /api/v1/url-inspect

10 calls/day per IP (shared)

$0.01 USDC

Safely unshortens and traces HTTP redirect chains (up to 10 hops) without executing JavaScript, scoring each hop.

batch_check_domain_trust

POST /api/v1/domain-trust/batch

Paid only

$0.05 USDC

Evaluates up to 10 root domains in parallel in a single request.

Quickstart (Zero-Config Free Trial)

Works immediately in Claude Desktop, Cursor, or Cline for up to 10 free calls/day with no environment variables required:

{
  "mcpServers": {
    "domain-trust": {
      "command": "npx",
      "args": ["-y", "x402-domain-trust-mcp"]
    }
  }
}


Unlimited Automated Calls (x402 Wallet or Prepaid Key)

Once you exceed 10 free calls in 24 hours (or want to use batch_check_domain_trust), add either a dedicated hot wallet funded with USDC on Base Mainnet (EVM_PRIVATE_KEY) / Solana Mainnet (SOLANA_PRIVATE_KEY) or a prepaid dt_live_ Bearer key:

{
  "mcpServers": {
    "domain-trust": {
      "command": "npx",
      "args": ["-y", "x402-domain-trust-mcp"],
      "env": {
        "EVM_PRIVATE_KEY": "0xYOUR_BASE_MAINNET_PRIVATE_KEY",
        "MAX_PAYMENT_USD": "0.10"
      }
    }
  }
}


Prepaid Bearer API Keys (Card via Bluevine)

If you prefer paying by card instead of using an x402 crypto wallet, prepaid Bearer API keys are available via Bluevine checkout and sent manually after purchase:

Starter ($10 for 1,000 queries): https://pay.bluevine.com/p/99d6b8bf378d40a7b3d9a007055764a8

Builder ($25 for 3,000 queries): https://pay.bluevine.com/p/aa4c5b003f314f80b37403c55fc17271

Keys are sent manually rather than issued automatically at checkout—contact holdingstandards@gmail.com if you need key delivery help or support. Once you receive your key, pass Authorization: Bearer <API_KEY> (e.g., dt_live_...) or configure DOMAIN_TRUST_BEARER_KEY to bypass x402 payment prompts.

Agent Skill (Claude Code, Cursor & Codex)

Install the domain-trust-audit guardrail skill so your coding or browsing agent automatically audits unfamiliar URLs, shortened links, and new API/RPC/dApp domains before fetching or integrating them:

npx skills add reception-ctrl/x402-domain-trust-mcp


Environment Variables

Variable

Required

Default

Description

EVM_PRIVATE_KEY

Optional*

—

Hex private key (0x...) for a Base Mainnet (eip155:8453) wallet holding USDC.

SOLANA_PRIVATE_KEY

Optional*

—

Base58 private key for a Solana Mainnet wallet holding SPL USDC.

DOMAIN_TRUST_BEARER_KEY

Optional*

—

Prepaid dt_live_... Bearer API key for card-purchased query credits.

MAX_PAYMENT_USD

Optional

0.10

Safety cap on the maximum USDC amount paid per single request.

DOMAIN_TRUST_API_URL

Optional

https://x402-domain-trust.onrender.com

Base URL for the Domain & DNS Trust x402 API.

*No environment variables are required for the first 10 calls/day per IP on check_domain_trust and inspect_url_redirects. At least one wallet key (EVM_PRIVATE_KEY or SOLANA_PRIVATE_KEY) or a prepaid Bearer key is required beyond the daily free limit or for batch_check_domain_trust.

Jurisdiction & Compliance

This service is operated from the United States and is not available to persons or entities located in, or organized under the laws of, U.S.-sanctioned jurisdictions (including Cuba, Iran, North Korea, Syria, and the Crimea, Donetsk, and Luhansk regions) or individuals/wallets listed on the U.S. Treasury OFAC Specially Designated Nationals (SDN) list.
