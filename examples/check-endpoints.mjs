const baseUrl = (
  process.env.DOMAIN_TRUST_API_URL || "https://x402-domain-trust.onrender.com"
).replace(/\/+$/, "");
const bearerKey = process.env.DOMAIN_TRUST_BEARER_KEY;

const targetDomain = process.env.TEST_DOMAIN || "example.com";
const batchDomains = process.env.TEST_BATCH_DOMAINS
  ? process.env.TEST_BATCH_DOMAINS.split(",").map((d) => d.trim()).filter(Boolean)
  : [targetDomain, "github.com"];
const targetUrl = process.env.TEST_URL || `https://${targetDomain}`;

const headers = {
  "Content-Type": "application/json",
  ...(bearerKey ? { Authorization: `Bearer ${bearerKey}` } : {}),
};

async function callEndpoint(label, path, options = {}) {
  const url = `${baseUrl}${path}`;
  console.log(`\n=== ${label} ===`);
  console.log(`${options.method || "GET"} ${url}`);

  const res = await fetch(url, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
  });

  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Keep plain text or raw x402 response body when not JSON
  }

  console.log(`Status: ${res.status}`);
  if (res.status === 402 && !bearerKey) {
    console.log(
      "Received 402 Payment Required. Set DOMAIN_TRUST_BEARER_KEY (dt_live_...) or run x402-domain-trust-mcp with EVM_PRIVATE_KEY / SOLANA_PRIVATE_KEY to settle x402 payments."
    );
  }
  console.log(typeof parsed === "string" ? parsed : JSON.stringify(parsed, null, 2));
}

async function main() {
  // 1. Single domain trust audit ($0.01 per paid call)
  await callEndpoint(
    "1. Single Domain Trust (check_domain_trust)",
    `/api/v1/domain-trust?domain=${encodeURIComponent(targetDomain)}`
  );

  // 2. Batch domain trust audit ($0.05 for up to 10 root domains)
  await callEndpoint(
    "2. Batch Domain Trust (batch_check_domain_trust)",
    "/api/v1/domain-trust/batch",
    {
      method: "POST",
      body: JSON.stringify({ domains: batchDomains }),
    }
  );

  // 3. HTTP redirect chain inspection ($0.01 per paid call, up to 10 hops, no JS execution)
  await callEndpoint(
    "3. Redirect Chain Inspection (inspect_url_redirects)",
    `/api/v1/url-inspect?url=${encodeURIComponent(targetUrl)}`
  );
}

main().catch((err) => {
  console.error("Demo script failed:", err);
  process.exit(1);
});
