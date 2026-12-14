/**
 * Mock personal-agent A2A client for MoveHome.org staging verification.
 *
 *   npm run a2a:staging -- https://<staging-host>
 *
 * Exercises the discovery card and the read-only `search_properties` skill as
 * each personal agent. `create_enquiry` is deliberately never dispatched here:
 * the write path is proven pre-commit against the in-memory stub in a2a.test.ts
 * (ADR-283 NO-SEND fence — no live enquiry from a test run).
 *
 * Exits 0 when every check passes, 1 on any failure, 2 on bad usage.
 */

import {
  PERSONAL_AGENTS,
  a2aCall,
  cardConformanceIssues,
  fetchDiscoveryCard,
  firstDataArtifact,
} from "./a2a-harness.js";

let failures = 0;

function report(label: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}

async function main(): Promise<void> {
  const baseUrl = process.argv[2];
  if (!baseUrl) {
    console.error("usage: node dist/test/a2a-mock-agents.js https://<staging-host>");
    process.exit(2);
  }

  const card = await fetchDiscoveryCard(baseUrl);
  const issues = cardConformanceIssues(card);
  report("/.well-known/raia.json conformance", issues.length === 0, issues.join("; "));

  const endpoint = new URL("/api/a2a", baseUrl).toString();
  for (const agent of PERSONAL_AGENTS) {
    try {
      const res = await a2aCall(endpoint, "search_properties", { limit: 1 }, agent);
      const ok = !res.error && firstDataArtifact(res) !== undefined;
      report(`${agent} → search_properties`, ok, res.error?.message ?? "");
    } catch (err) {
      report(`${agent} → search_properties`, false, String(err));
    }
  }

  console.log("SKIP  create_enquiry — write path is fence-tested offline, never dispatched live");
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err: unknown) => {
  console.error(`harness error: ${String(err)}`);
  process.exit(1);
});
