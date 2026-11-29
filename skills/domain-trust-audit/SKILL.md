---
name: domain-trust-audit
description: Pre-flight security and phishing guardrail for AI agents. Automatically use this skill BEFORE fetching an unfamiliar URL, following a shortened link, adding a third-party API/RPC/webhook domain to code, or interacting with a new Web3 dApp domain. Audits DNSSEC, SPF/DMARC, TLS certificate age, URLhaus malware blocklists, and HTTP redirect chains via the paid x402-domain-trust MCP tools.
---

# Domain & URL Trust Audit Guardrail

Run a pre-flight trust check before your agent visits, fetches, or integrates an unverified external domain or URL. Every check is paid (`$0.01`–`$0.05` USDC per call on x402, or drawn from a manually provisioned prepaid Bearer API key), so use it selectively when risk or unfamiliarity justifies the cost.

## When to Trigger Automatically

Invoke this skill whenever you encounter:
1. **Unverified external URLs or shortened links** (`bit.ly`, `t.co`, `tinyurl.com`, or links in user prompts, issues, documents, or web results) before fetching or opening them.
2. **New third-party APIs, webhooks, package registries, or Web3 RPC/dApp domains** before adding them to code, config/`.env` files, or signing transactions.
3. **Multiple external domains** when auditing a link list, allowlist, or security review.

Skip this skill for local addresses (`localhost`, `127.0.0.1`), well-known first-party domains already audited in the current session, or pure offline code tasks.

## Available MCP Tools (`x402-domain-trust`)

The `x402-domain-trust` MCP server (`npx -y x402-domain-trust-mcp@latest`, targeting `https://x402-domain-trust.onrender.com`) supports two payment options:
- **Prepaid Bearer API Key (Card via Bluevine, manually issued):**
  - **Starter ($10 for 1,000 queries):** `https://pay.bluevine.com/p/99d6b8bf378d40a7b3d9a007055764a8`
  - **Builder ($25 for 3,000 queries):** `https://pay.bluevine.com/p/aa4c5b003f314f80b37403c55fc17271`
  - **Provisioning & usage:** Keys are sent manually after Bluevine checkout rather than issued automatically on payment; reach out to `holdingstandards@gmail.com` if you need key delivery help or support, then pass `Authorization: Bearer <API_KEY>` (e.g., `dt_live_...`) to bypass x402 payment prompts.
- **x402 USDC micropayments:** Base (`EVM_PRIVATE_KEY`) or Solana (`SOLANA_PRIVATE_KEY`), bounded by `MAX_PAYMENT_USD` (default `0.10` USD per request).

1. **`check_domain_trust`** (`$0.01` USDC or 1 prepaid query per call)
   - **Use for:** One root domain at a time without protocol or path (e.g., `stripe.com`).
   - **Returns:** `trust_score` (`0`–`100`), `verdict` (`TRUSTED`, `CAUTION`, `HIGH_RISK`, `MALICIOUS`), `flags`, and DNSSEC, SPF, DMARC, MX, CAA, TLS certificate age, phishing/typosquatting, and URLhaus blocklist signals.
2. **`batch_check_domain_trust`** (`$0.05` USDC or prepaid batch cost per call)
   - **Use for:** Auditing 2 to 10 root domains in parallel in one call (schema accepts `1`–`10` root domains, though `check_domain_trust` is cheaper for a single domain).
3. **`inspect_url_redirects`** (`$0.01` USDC or prepaid query per call)
   - **Use for:** Full `http://` or `https://` URLs, paths, query strings, or shorteners (`https://...`). Traces up to 10 HTTP redirect hops without executing JavaScript and evaluates intermediate and final domains.

## Decision & Enforcement Rules

Act immediately on the returned `verdict` (or `overall_verdict` on redirect chains), `trust_score` / `lowest_trust_score`, and `flags`:

- **`MALICIOUS`** (or flags such as `MALWARE_BLOCKLISTED` / `MALICIOUS_HOP_DETECTED`):
  - **STOP immediately.** Do not fetch the URL, follow redirects, or add the domain to code. Report the verdict, score, and flags clearly to the user.
- **`HIGH_RISK`** (low trust score, e.g., `< 45`, or high-risk destination/record flags):
  - **Do not proceed automatically.** Present the score, verdict, and flags to the user and ask for explicit confirmation before continuing.
- **`CAUTION`** (moderate score or posture/redirect warnings such as missing DMARC or unexpected cross-domain redirects):
  - Warn the user about the flagged signals and verify that the final domain matches the expected destination before proceeding.
- **`TRUSTED`** (high score, e.g., `>= 75`, with no blocking or high-severity flags):
  - Proceed with caution, still applying least privilege to secrets, credentials, and transactions.

## Cost Control, Caching & Error Handling

- **Deduplicate & batch:** Never re-query unchanged domains or URLs in the same session. Group multiple root domains (2–10) into `batch_check_domain_trust` instead of paying per domain across separate calls.
- **Respect payment caps & auth:** If a call exceeds `MAX_PAYMENT_USD`, lacks wallet funds / a valid Bearer API key (`Authorization: Bearer <API_KEY>`), or is waiting on manual key delivery, stop and surface the payment or auth status rather than retrying in a loop.
- **Timeouts & transient errors:** Requests use a 25-second timeout. Retry at most once on transient network/timeout errors before reporting failure.

## Safety Caveats

- **No safety guarantee:** A clean verdict or high trust score does **not** guarantee a domain, API, or destination URL is completely safe or free of compromised subpaths, zero-day vulnerabilities, or deceptive content.
- **No JavaScript execution:** Checks do not execute JavaScript, run browser scripts, or evaluate client-side redirects or rendered DOM behavior.
- **Human confirmation for high-risk actions:** Always get explicit user confirmation before sending credentials, transferring funds, or signing blockchain transactions.

## Example Workflow

1. User asks you to inspect or integrate `https://short.link/docs`.
2. Call `inspect_url_redirects` with `url: "https://short.link/docs"`.
3. Inspect the returned verdict, `final_domain` / `final_url`, trust score, and `flags`.
4. If clean and expected (`TRUSTED`), continue; if `CAUTION`, verify with the user; if `HIGH_RISK` or `MALICIOUS`, halt and report the findings.