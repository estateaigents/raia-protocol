/**
 * Shared helpers for the MoveHome.org A2A staging harness.
 *
 * Read-only by design (ADR-283 NO-SEND fence): every helper issues a discovery
 * fetch or a read-only skill call. Nothing here may dispatch an enquiry — the
 * write path is exercised only against the in-memory stub in a2a.test.ts.
 */

/** Personal agents whose A2A clients must interoperate with a RAIA node. */
export const PERSONAL_AGENTS = [
  "OpenAI Skydive",
  "Google Gemini Agent",
  "Meta Muse",
  "Claude Cowork",
] as const;

/** Fields the discovery-card contract (../schemas/agent.json) requires. */
export const REQUIRED_CARD_FIELDS = [
  "raia_id",
  "name",
  "jurisdiction",
  "markets",
  "mcp_endpoint",
  "enquiry_endpoint",
  "verified",
] as const;

/** Enquiry states that sit before the mandatory human gate (SPEC §6). */
export const PRE_COMMIT_STATES = ["IDENTIFIED", "DATA_GATHERING"] as const;

/** One line per conformance failure; an empty array means the card conforms. */
export function cardConformanceIssues(card: Record<string, unknown>): string[] {
  const issues: string[] = [];
  for (const field of REQUIRED_CARD_FIELDS) {
    if (!(field in card)) issues.push(`missing required field "${field}"`);
  }
  const id = card.raia_id;
  if (typeof id !== "string" || !/^org-[a-z]{2}-[a-z0-9]+$/.test(id)) {
    issues.push(`raia_id must match ^org-[a-z]{2}-[a-z0-9]+$ (got ${JSON.stringify(id)})`);
  }
  if ("agent_id" in card) issues.push(`card uses "agent_id"; the contract key is "raia_id"`);
  return issues;
}

export type A2AResponse = {
  jsonrpc?: string;
  id?: unknown;
  result?: {
    status?: { state?: string };
    artifacts?: Array<{
      name?: string;
      parts?: Array<{ kind?: string; data?: unknown }>;
    }>;
  };
  error?: { code?: number; message?: string };
};

/** JSON-RPC 2.0 `message/send` carrying one DataPart `{ skill, params }`. */
export async function a2aCall(
  endpoint: string,
  skill: string,
  params: Record<string, unknown>,
  agentName = "raia-harness"
): Promise<A2AResponse> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": `raia-a2a-harness/0.2 (${agentName})`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "message/send",
      params: {
        message: {
          role: "user",
          messageId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          parts: [{ kind: "data", data: { skill, params } }],
        },
      },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`A2A ${endpoint} returned HTTP ${res.status}`);
  return (await res.json()) as A2AResponse;
}

/** Payload of the first data artifact in a completed A2A task, if any. */
export function firstDataArtifact(response: A2AResponse): unknown {
  for (const artifact of response.result?.artifacts ?? []) {
    for (const part of artifact.parts ?? []) {
      if (part.kind === "data") return part.data;
    }
  }
  return undefined;
}

/** Fetch `/.well-known/raia.json` from a node's base URL. */
export async function fetchDiscoveryCard(baseUrl: string): Promise<Record<string, unknown>> {
  const url = new URL("/.well-known/raia.json", baseUrl).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}
