#!/usr/bin/env node
import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { x402Client, wrapFetchWithPayment, x402HTTPClient } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { ExactSvmScheme } from "@x402/svm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { base58 } from "@scure/base";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { version?: string };

const API_BASE_URL = (
  process.env.DOMAIN_TRUST_API_URL || "https://x402-domain-trust.onrender.com"
).replace(/\/+$/, "");

const BEARER_KEY = process.env.DOMAIN_TRUST_BEARER_KEY?.trim() || "";

const parsedMaxPaymentUsd = Number(process.env.MAX_PAYMENT_USD || "0.10");
const MAX_PAYMENT_USD =
  Number.isFinite(parsedMaxPaymentUsd) && parsedMaxPaymentUsd > 0
    ? parsedMaxPaymentUsd
    : 0.1;
const MAX_PAYMENT_BASE_UNITS = BigInt(Math.round(MAX_PAYMENT_USD * 1_000_000));
const REQUEST_TIMEOUT_MS = 25_000;

function withAuthHeaders(init?: RequestInit): RequestInit {
  if (!BEARER_KEY) return init || {};
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${BEARER_KEY}`);
  return { ...init, headers };
}

async function buildPaymentClient() {
  const evmKey = process.env.EVM_PRIVATE_KEY?.trim();
  const svmKey = process.env.SOLANA_PRIVATE_KEY?.trim();

  const baseFetch: typeof fetch = (input, init) =>
    fetch(input, withAuthHeaders(init));

  if (!evmKey && !svmKey) {
    return {
      fetchFn: baseFetch,
      httpClient: null as x402HTTPClient | null,
      walletConfigured: false,
    };
  }

  const client = new x402Client();

  client.registerPolicy((_version, requirements) =>
    requirements.filter((req) => BigInt(req.amount) <= MAX_PAYMENT_BASE_UNITS)
  );

  if (evmKey) {
    const normalizedEvmKey = (
      evmKey.startsWith("0x") ? evmKey : `0x${evmKey}`
    ) as `0x${string}`;
    const evmSigner = privateKeyToAccount(normalizedEvmKey);
    client.register("eip155:*", new ExactEvmScheme(evmSigner));
  }

  if (svmKey) {
    const svmSigner = await createKeyPairSignerFromBytes(base58.decode(svmKey));
    client.register("solana:*", new ExactSvmScheme(svmSigner));
  }

  return {
    fetchFn: wrapFetchWithPayment(baseFetch, client),
    httpClient: new x402HTTPClient(client),
    walletConfigured: true,
  };
}

function formatApiResponse(
  res: Response,
  bodyText: string,
  httpClient: x402HTTPClient | null,
  walletConfigured: boolean
) {
  let parsed: unknown = bodyText;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    // Keep raw text if response is non-JSON
  }

  let settlement: unknown = null;
  if (httpClient) {
    try {
      settlement = httpClient.getPaymentSettleResponse((name) =>
        res.headers.get(name)
      );
    } catch {
      // No settlement header present (free trial tier or Bearer key response)
    }
  }

  const freeLimit = res.headers.get("X-Free-Tier-Limit");
  const freeRemaining = res.headers.get("X-Free-Tier-Remaining");
  const freeReset = res.headers.get("X-Free-Tier-Reset");

  if (res.status === 402 && !walletConfigured) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              error: "Payment Required (HTTP 402)",
              message:
                "Free daily trial quota (10 calls/day per IP) exhausted or endpoint requires payment ($0.01-$0.05). Set EVM_PRIVATE_KEY (Base USDC) or SOLANA_PRIVATE_KEY (Solana USDC) for automatic x402 micropayments, or set DOMAIN_TRUST_BEARER_KEY with a prepaid card-billed key (Starter $10/1,000 queries: https://pay.bluevine.com/p/99d6b8bf378d40a7b3d9a007055764a8 | Builder $25/3,000 queries: https://pay.bluevine.com/p/aa4c5b003f314f80b37403c55fc17271).",
              paymentRequirements: parsed,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (!res.ok) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              error: `Upstream API returned HTTP ${res.status}`,
              details: parsed,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  const output: Record<string, unknown> =
    typeof parsed === "object" && parsed !== null
      ? { ...(parsed as Record<string, unknown>) }
      : { result: parsed };

  if (settlement) {
    output.x402Settlement = settlement;
  } else if (freeRemaining !== null) {
    output.freeTier = {
      limit: freeLimit ? Number(freeLimit) : 10,
      remaining: Number(freeRemaining),
      ...(freeReset ? { reset: freeReset } : {}),
    };
  }

  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(output, null, 2),
      },
    ],
  };
}

async function main() {
  const { fetchFn, httpClient, walletConfigured } = await buildPaymentClient();

  const server = new McpServer({
    name: "x402-domain-trust-mcp",
    version: pkg.version || "1.0.5",
  });

  server.tool(
    "check_domain_trust",
    "Audit a single root domain's security posture before an agent visits it, calls its API, sends credentials, or connects a wallet/service. Checks DNSSEC, SPF, DMARC, MX, CAA, TLS/SSL certificate age, phishing/typosquatting signals, and URLhaus blocklists, returning a 0-100 trust score and verdict. Includes 10 free calls/day per IP with no wallet or API key required, rolling over to $0.01 USDC via x402 or a prepaid Bearer key. Use for one domain at a time; use batch_check_domain_trust for 2-10 domains or inspect_url_redirects to follow shortened/redirecting URLs. Does not execute JavaScript or guarantee a domain is completely safe.",
    {
      domain: z
        .string()
        .trim()
        .min(1)
        .describe("Root domain to audit without protocol or path (e.g., 'stripe.com')."),
    },
    async ({ domain }) => {
      const endpoint = `${API_BASE_URL}/api/v1/domain-trust?domain=${encodeURIComponent(
        domain
      )}`;
      const res = await fetchFn(endpoint, {
        method: "GET",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      return formatApiResponse(res, text, httpClient, walletConfigured);
    }
  );

  server.tool(
    "batch_check_domain_trust",
    "Audit 2 to 10 root domains in parallel in one call to screen link lists, API endpoints, or candidate domains before interacting with them. Evaluates DNSSEC, SPF/DMARC, TLS age, phishing/lookalike signals, and malware blocklists with per-domain trust scores and verdicts ($0.05 USDC via x402 or prepaid Bearer key). Prefer this over repeated single calls to check_domain_trust when checking multiple root domains together; use inspect_url_redirects first if URLs shorten or redirect across domains. Does not execute JavaScript or guarantee safety.",
    {
      domains: z
        .array(z.string().trim().min(1))
        .min(1)
        .max(10)
        .describe("List of 1 to 10 root domains to audit in parallel (e.g., ['stripe.com', 'github.com'])."),
    },
    async ({ domains }) => {
      const endpoint = `${API_BASE_URL}/api/v1/domain-trust/batch`;
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domains }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      return formatApiResponse(res, text, httpClient, walletConfigured);
    }
  );

  server.tool(
    "inspect_url_redirects",
    "Trace and score an HTTP/HTTPS redirect chain (up to 10 hops) without executing JavaScript or browser scripts before navigating to or fetching an unfamiliar or shortened URL. Identifies every intermediate and final domain hop and evaluates security signals along the path. Includes 10 free calls/day per IP (shared with check_domain_trust) with no wallet or API key required, rolling over to $0.01 USDC via x402 or a prepaid Bearer key. Use whenever a URL may redirect or unshorten before calling check_domain_trust or batch_check_domain_trust on target domains. Does not guarantee destination safety or execute client-side scripts.",
    {
      url: z
        .string()
        .trim()
        .url()
        .describe("Full HTTP/HTTPS URL to trace (e.g., 'https://bit.ly/3example')."),
    },
    async ({ url: targetUrl }) => {
      const endpoint = `${API_BASE_URL}/api/v1/url-inspect?url=${encodeURIComponent(
        targetUrl
      )}`;
      const res = await fetchFn(endpoint, {
        method: "GET",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      return formatApiResponse(res, text, httpClient, walletConfigured);
    }
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  const authMode = BEARER_KEY
    ? "bearer-key"
    : walletConfigured
      ? "x402-wallet"
      : "free-trial-only";
  console.error(
    `x402-domain-trust-mcp v${pkg.version || "1.0.5"} running on stdio (target: ${API_BASE_URL}, auth: ${authMode})`
  );
}

main().catch((err) => {
  console.error("Fatal error starting x402-domain-trust-mcp:", err);
  process.exit(1);
});