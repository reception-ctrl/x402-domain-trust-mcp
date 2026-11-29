# Examples for `x402-domain-trust-mcp`

These examples show how the three backend endpoints behind `x402-domain-trust-mcp` work:

- **Single domain trust audit:** `GET /api/v1/domain-trust?domain=...` (`$0.01` per paid call)
- **Batch domain trust audit:** `POST /api/v1/domain-trust/batch` (`$0.05` for up to 10 root domains)
- **Redirect chain inspection:** `GET /api/v1/url-inspect?url=...` (`$0.01` per paid call, up to 10 HTTP hops without executing JavaScript)

## Running the Script
bash
export DOMAIN_TRUST_API_URL="https://x402-domain-trust.onrender.com"
export DOMAIN_TRUST_BEARER_KEY="dt_live_your_key_here"
export TEST_DOMAIN="example.com"
node examples/check-endpoints.mjs
For x402 USDC micropayments instead of a prepaid Bearer key, configure `x402-domain-trust-mcp` in your MCP client with `EVM_PRIVATE_KEY` or `SOLANA_PRIVATE_KEY` and a `MAX_PAYMENT_USD` cap.

## Notes & Safety

- **Never commit secrets:** Do not paste private keys (`EVM_PRIVATE_KEY`, `SOLANA_PRIVATE_KEY`) or live `dt_live_` Bearer tokens into tracked files.
- **Pricing & fulfillment:** Paid calls incur per-request rates unless covered by a prepaid Bearer API key (Starter at `$10` for `1,000` queries or Builder at `$25` for `3,000` queries via Bluevine, fulfilled manually through `holdingstandards@gmail.com`).
- **Signals, not guarantees:** Redirect inspection follows HTTP hops without executing JavaScript, and trust scores or verdicts are risk indicators rather than safety guarantees.
