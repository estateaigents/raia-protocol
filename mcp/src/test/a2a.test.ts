/**
 * A2A protocol test suite for RAIA nodes (MoveHome.org staging + the reference
 * MCP server). Offline and deterministic by default; the live staging leg runs
 * only when RAIA_A2A_STAGING_URL is set:
 *
 *   RAIA_A2A_STAGING_URL=https://<staging-host> npm test
 *
 * Live leg is read-only: it fetches the discovery card and calls
 * `search_properties`. Enquiries are never dispatched from a test run
 * (ADR-283 NO-SEND fence) — the write path is proven against the stub below.
 *
 * Run via `npm test`, which passes --test-force-exit: the MCP SDK's in-memory
 * transport leaves a handle open after close() and the runner would otherwise
 * hang after the last test.
 */

import { test } from "node:test";
import assert from "node:assert";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createRaiaServer } from "../index.js";
import { StubRegistryAdapter } from "../registry.js";
import {
  PERSONAL_AGENTS,
  PRE_COMMIT_STATES,
  a2aCall,
  cardConformanceIssues,
  fetchDiscoveryCard,
  firstDataArtifact,
} from "./a2a-harness.js";

const PROPERTY_ID = "prop-gb-rlf-000031";
const BUYER_AGENT_ID = "org-gb-rlf";
const CONFORMANT_CARD = {
  raia_id: "org-gb-rlf",
  name: "Rent London Flat",
  jurisdiction: "GB",
  markets: ["RESIDENTIAL_LETTINGS"],
  mcp_endpoint: "https://app.estateaigents.com/mcp",
  enquiry_endpoint: "https://app.estateaigents.com/api/raia/enquiry",
  verified: true,
};

async function connect(): Promise<{ client: Client; close: () => Promise<void> }> {
  const server = createRaiaServer(new StubRegistryAdapter());
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "a2a-harness", version: "1.0.0" }, { capabilities: {} });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

function textOf(result: unknown): string {
  const content = (result as { content?: Array<{ text?: string }> }).content;
  return content?.[0]?.text ?? "";
}

test("discovery card: conformant card passes, MoveHome 0.3.0-shaped card is flagged", () => {
  assert.deepStrictEqual(cardConformanceIssues(CONFORMANT_CARD), []);

  const movehomeShaped = {
    schema_version: "0.3.0",
    agent_id: "org-gb-movehome",
    name: "Move Home Organisation CIC",
    a2a_endpoint: "https://movehome.org/api/a2a",
    mcp_endpoint: "https://movehome.org/api/mcp",
    a2a_agent_card_url: "/.well-known/agent-card.json",
  };
  const issues = cardConformanceIssues(movehomeShaped);
  for (const field of ["raia_id", "jurisdiction", "markets", "enquiry_endpoint", "verified"]) {
    assert.ok(
      issues.some((issue) => issue.includes(field)),
      `expected a conformance issue naming "${field}", got: ${issues.join("; ")}`
    );
  }
  assert.ok(issues.some((issue) => issue.includes("agent_id")));
});

test("each personal agent searches and requests a viewing that stays pre-commit (NO-SEND)", async () => {
  for (const agentName of PERSONAL_AGENTS) {
    const { client, close } = await connect();
    try {
      const search = await client.callTool({
        name: "raia_search",
        arguments: { un_locode: "GBLON", transaction_type: "LETTINGS" },
      });
      assert.ok(textOf(search).length > 0, `${agentName}: raia_search returned no content`);

      const viewing = await client.callTool({
        name: "raia_request_viewing",
        arguments: {
          property_raia_id: PROPERTY_ID,
          buyer_agent_raia_id: BUYER_AGENT_ID,
          proposed_slots: [
            { start: "2026-12-20T10:00:00.000Z", end: "2026-12-20T10:30:00.000Z" },
          ],
          viewing_type: "IN_PERSON",
        },
      });
      assert.ok(!viewing.isError, `${agentName}: viewing request failed — ${textOf(viewing)}`);

      const payload = JSON.parse(textOf(viewing)) as { state?: string; enquiry_endpoint?: string };
      assert.ok(
        (PRE_COMMIT_STATES as readonly string[]).includes(String(payload.state)),
        `${agentName}: enquiry landed in "${payload.state}" — past the mandatory human gate`
      );
      assert.match(String(payload.enquiry_endpoint), /^https:\/\//);
    } finally {
      await close();
    }
  }
});

test("ADR-283: the MCP surface exposes no dispatch/send/commit tool", async () => {
  const { client, close } = await connect();
  try {
    const { tools } = await client.listTools();
    assert.deepStrictEqual(
      tools.map((tool) => tool.name).sort(),
      ["raia_get_property", "raia_request_viewing", "raia_search", "raia_verify_agent"]
    );
    assert.ok(
      !tools.some((tool) => /send|dispatch|commit|settle|approve/i.test(tool.name)),
      "a tool that could bypass the human gate is exposed"
    );
  } finally {
    await close();
  }
});

const STAGING_URL = process.env.RAIA_A2A_STAGING_URL;

test(
  "MoveHome.org staging endpoints (set RAIA_A2A_STAGING_URL to run)",
  { skip: STAGING_URL ? false : "RAIA_A2A_STAGING_URL not set — offline suite only" },
  async () => {
    const card = await fetchDiscoveryCard(STAGING_URL as string);
    assert.deepStrictEqual(cardConformanceIssues(card), []);

    const response = await a2aCall(
      new URL("/api/a2a", STAGING_URL as string).toString(),
      "search_properties",
      { limit: 1 }
    );
    assert.strictEqual(response.error, undefined, JSON.stringify(response.error));
    assert.notStrictEqual(firstDataArtifact(response), undefined, "expected a data artifact");
  }
);
