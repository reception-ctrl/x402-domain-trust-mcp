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

const parsedMaxPaymentUsd = Number(process.env.MAX_PAYMENT_USD || "0.10");
const MAX_PAYMENT_USD =
  Number.isFinite(parsedMaxPaymentUsd) && parsedMaxPaymentUsd > 0
    ? parsedMaxPaymentUsd
    : 0.1;
const MAX_PAYMENT_BASE_UNITS = BigInt(Math.round(MAX_PAYMENT_USD * 1_000_000));
const REQUEST_TIMEOUT_MS = 25_000;

async function buildPaymentClient() {
  const evmKey = process.env.EVM_PRIVATE_KEY?.trim();
  const svmKey = process.env.SOLANA_PRIVATE_KEY?.trim();

  if (!evmKey && !svmKey) {
    return {
      fetchFn: fetch,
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
    fetchFn: wrapFetchWithPayment(fetch, client),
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
      // No settlement header present (free trial tier or non-settled response)
    }
  }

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
                "Free daily trial quota exhausted or endpoint requires x402 USDC payment ($0.01-$0.05). Set EVM_PRIVATE_KEY (Base USDC) or SOLANA_PRIVATE_KEY (Solana USDC) in your MCP server environment to enable automatic micropayments.",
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

  const output = settlement ? { data: parsed, x402Settlement: settlement } : parsed;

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
    version: pkg.version || "1.0.2",
  });

  server.tool(
    "check_domain_trust",
    "Audit a single root domain's security posture before an agent visits it, calls its API, sends credentials, or connects a wallet/service. Checks DNSSEC, SPF, DMARC, MX, CAA, TLS/SSL certificate age, phishing/typosquatting signals, and URLhaus blocklists, returning a 0-100 trust score and verdict ($0.01 USDC via x402). Use for one domain at a time; use batch_check_domain_trust for 2-10 domains or inspect_url_redirects to follow shortened/redirecting URLs. Does not execute JavaScript or guarantee a domain is completely safe.",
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
    "Audit 2 to 10 root domains in parallel in one call to screen link lists, API endpoints, or candidate domains before interacting with them. Evaluates DNSSEC, SPF/DMARC, TLS age, phishing/lookalike signals, and malware blocklists with per-domain trust scores and verdicts ($0.05 USDC via x402). Prefer this over repeated single calls to check_domain_trust when checking multiple root domains together; use inspect_url_redirects first if URLs shorten or redirect across domains. Does not execute JavaScript or guarantee safety.",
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
    "Trace and score an HTTP/HTTPS redirect chain (up to 10 hops) without executing JavaScript or browser scripts before navigating to or fetching an unfamiliar or shortened URL. Identifies every intermediate and final domain hop and evaluates security signals along the path ($0.01 USDC via x402). Use whenever a URL may redirect or unshorten before calling check_domain_trust or batch_check_domain_trust on target domains. Does not guarantee destination safety or execute client-side scripts.",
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
  console.error(
    `x402-domain-trust-mcp running on stdio (target: ${API_BASE_URL}, x402 wallet: ${
      walletConfigured ? "enabled" : "free-trial-only"
    })`
  );
}

main().catch((err) => {
  console.error("Fatal error starting x402-domain-trust-mcp:", err);
  process.exit(1);
});