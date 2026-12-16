# A2A Phase 2 — Personal-Agent Write, Federated L1 Consent & Partner Onboarding Specification

**Version:** 0.3-phase2 (Additive Interop Profile) · **Published:** December 2026 · **Status:** Implementer Specification (`raia-protocol#62`) · **License:** MIT

---

## 1. Purpose & Dual-Topology Model

Phase 1a restricted external Level 1 (`L1`) property writes to pre-registered Model Context Protocol (MCP) confidential clients (`client_credentials`), holding native Google Agent2Agent (`A2A`) endpoints read-only (`search_properties`, `get_property`). With the December 2026 rollout of consumer and enterprise personal AI agents (**Google Gemini Agent**, **Meta Muse**, **Anthropic Claude Cowork**, **OpenAI Skydive**, and **OpenAI Dots**), pre-registering static per-agency client secrets for every personal agent host does not scale.

**A2A Phase 2** defines the open, federated wire and trust contract enabling any compliant `buyer_agent` to execute `create_enquiry` and `schedule_viewing` over `POST /api/a2a` without a central proxy bottleneck, across two interoperable topologies:

### 1.1 Path A — Direct Peer-to-Peer (P2P) Agency Node Discovery & Write

1. **Discover:** Personal agent fetches the agency's canonical RAIA discovery card (`GET /.well-known/raia.json`, [SPEC.md §3](../SPEC.md#3-discover)) and ES256-signed Google A2A card (`GET /.well-known/agent-card.json`), reading `raia_id` (e.g. `org-gb-example`), `compliance`, `max_data_level`, `supportedInterfaces` (`1.0` and `0.3`), and `securitySchemes`.
2. **Consent:** Personal agent authenticates its human user locally and signs an audience-bound (`aud = <agency_raia_id>`) **Level 1 Consent Token** using its own key published in its Agent Card JWKS (`§3`).
3. **Transact:** Personal agent calls `POST /api/a2a` (`SendMessage` on A2A `1.0` or `message/send` on A2A `0.3`) carrying `create_enquiry` ([schemas/enquiry.json](../schemas/enquiry.json)) or `schedule_viewing` ([schemas/viewing.json](../schemas/viewing.json) `v0.2.0`).
4. **Human Gate:** The agency node records the request in `AWAITING_HUMAN_ASSERTION` (`working` / `TASK_STATE_WORKING`, `awaiting: "human_approval"`). Full street addresses remain masked to postcode district (`L0`) until human confirmation (`COMMITTED`).

### 1.2 Path B — MoveHome.org Neutral Directory Matchmaker → P2P Agency Handover

1. **Aggregate Search (`L0`):** Personal agent queries the open non-profit directory (`https://movehome.org/api/a2a`) using anonymous `search_properties` and `get_property`. Each [Property Card](../schemas/property.json) carries the listing controller's `listing_agent`, `agent_card_url`, and `raia_id`.
2. **Neutral Handover (`a2a.handover.enquiry`):** When the user requests an enquiry or viewing through the directory, MoveHome validates the personal agent's `callback_url` (`§3.4`) and emits a vendor-agnostic signed handover packet to the agency node:

   ```json
   {
     "handover_id": "hnd_550e8400-e29b-41d4-a716-446655440000",
     "timestamp": "2026-12-16T10:30:00Z",
     "target_listing": {
       "raia_id": "prop-gb-mcptest-000001",
       "agency_raia_id": "org-gb-mcptest"
     },
     "personal_agent": {
       "did": "did:web:agent.example.com",
       "agent_card_url": "https://agent.example.com/.well-known/agent-card.json",
       "callback_url": "https://agent.example.com/api/a2a/callback",
       "jwks_uri": "https://agent.example.com/.well-known/jwks.json"
     },
     "consent_token": "<ES256-or-RS256-L1-JWT>",
     "initial_enquiry": {
       "enquirer_name": "Alex Taylor",
       "enquirer_email": "alex.taylor@example.test",
       "message": "Requesting Tue 10:00 or Wed 14:00 viewing; pre-viewing EPC/lease Q&A attached."
     }
   }
   ```

3. **Step-Aside Rule:** Once `handover_id` is acknowledged, MoveHome steps aside. MoveHome **never** proxies qualification turns, **never** holds third-party KYC/AML/referencing vendor credentials, and **never** stores `L2`/`L3` personal data. Subsequent slot negotiation and stage updates flow directly P2P between the agency node and `personal_agent.callback_url` (or pull recovery via `tasks/get`).

---

## 2. A2A Phase 2 Personal-Agent Write Contract (`POST /api/a2a`)

### 2.1 Version Negotiation & Strict Method Binding

Agency nodes advertise both `1.0` and `0.3` JSON-RPC interfaces on `/api/a2a` (`supportedInterfaces`):

| Header `A2A-Version` | Permitted Write Method | Pending Human Gate State | Terminal Success State | Mismatch Rule |
|---|---|---|---|---|
| `1.0` | `SendMessage` | `TASK_STATE_WORKING` (`awaiting: "human_approval"`) | `TASK_STATE_COMPLETED` | Sending `message/send` under `1.0` returns `-32601` before policy evaluation. |
| Absent or `0.3` (`0.3.x`) | `message/send` | `working` (`awaiting: "human_approval"`) | `completed` | Sending `SendMessage` without `A2A-Version: 1.0` returns `-32601`. |

Clients MUST branch on `result.status.state` (`task.status.state` in `1.0`), never on HTTP `200` alone: schema and skill rejections return HTTP `200` with `failed` / `TASK_STATE_FAILED` and human-readable detail in `status.message`.

### 2.2 Write Skills (`create_enquiry` & `schedule_viewing`)

Both skills travel inside a single JSON-RPC `DataPart` (`{ "skill": "<id>", "params": { ... } }`) and enforce strict input schemas (unknown keys and caller-supplied `verified_platform`, `verification_method`, or `organisation_id` are rejected `400 CLIENT_ATTRIBUTION_FIELD_FORBIDDEN`):

| Skill | Required `params` | Optional `params` | Deterministic Agency Node Behaviour |
|---|---|---|---|
| `create_enquiry` | `property_raia_id`, `transaction_type` (`LETTINGS` \| `SALES`), `consent_token`, `idempotency_key`, `enquirer` (`{name, email}`), `message` | `enquirer.phone`, `qualification` (`employment_status`, `income_band`, `household_size`, `move_in_date`), `claimed_platform`, `callback_url` | Resolves `property_raia_id` server-side; verifies federated L1 `consent_token` (`§3`); commits enquiry + outbox + HITL approval in `AWAITING_HUMAN_ASSERTION`; withholds street address. |
| `schedule_viewing` | `property_raia_id`, `transaction_type`, `proposed_slots` (`1..3` `{start, end}` UTC ISO-8601), `consent_token`, `idempotency_key` | `viewing_type` (`IN_PERSON` \| `VIRTUAL`), `enquirer`, `qualification`, `notes` (no PII), `claimed_platform`, `callback_url` | Validates `schemas/viewing.json` `v0.2.0`; computes RFC 8785 JCS `raia.viewing-approval/1` SHA-256 hash; parks task in `working` (`awaiting: "human_approval"`). |

Example A2A `1.0` `SendMessage` wire request (`POST /api/a2a`, `A2A-Version: 1.0`, `X-A2A-Signature` detached JWS):

```json
{
  "jsonrpc": "2.0",
  "id": "req-view-01",
  "method": "SendMessage",
  "params": {
    "message": {
      "role": "ROLE_USER",
      "messageId": "8b7d4c1e-9a2b-4c1e-8b7d-1234567890ab",
      "parts": [{
        "data": {
          "skill": "schedule_viewing",
          "params": {
            "property_raia_id": "prop-gb-mcptest-000001",
            "transaction_type": "LETTINGS",
            "viewing_type": "IN_PERSON",
            "proposed_slots": [
              {"start": "2027-01-12T10:00:00Z", "end": "2027-01-12T10:30:00Z"},
              {"start": "2027-01-13T14:00:00Z", "end": "2027-01-13T14:30:00Z"}
            ],
            "consent_token": "eyJhbGciOiJFUzI1NiIsImtpZCI6ImFnZW50LWsyMDI2In0...",
            "idempotency_key": "idem-9f82c1-001",
            "claimed_platform": "dots"
          }
        }
      }]
    }
  }
}
```

### 2.3 Idempotency, Counter-Proposals & Slot Conflict Invariants

1. **RFC 8785 JCS Idempotency:** Requests deduplicate on `(verified_principal_id, agency_id, property_raia_id, idempotency_key)` against the SHA-256 digest of the RFC 8785 JSON Canonicalization Scheme (JCS) request payload. Identical replays return the stored receipt; mutated payloads under the same key fail with `409 IDEMPOTENCY_PAYLOAD_MISMATCH`.
2. **Exact Approval Hash Binding (`raia.viewing-approval/1`):** Human confirmation binds the JCS SHA-256 digest covering `(enquiry_id, agency_id, property_raia_id, transaction_type, buyer_agent_claim, proposed_slots, viewing_type, qualification)`. Any post-approval field mutation aborts confirmation with `409 APPROVAL_PAYLOAD_MISMATCH`.
3. **Atomic Calendar Slot Exclusion:** Confirmed slots lock half-open intervals `[slot_start, slot_end)` per property in the database. Concurrent overlapping confirmations yield exactly one `CONFIRMED` winner and one typed `409 VIEWING_SLOT_CONFLICT` loser.
4. **Same-Task Counter-Proposals:** If none of `proposed_slots` are available, the agency transitions the viewing to `COUNTER_PROPOSED` with `counter_proposals[]` (`round: 1..3`) and A2A task state `input-required` (`TASK_STATE_INPUT_REQUIRED`). The personal agent MUST resume the **same `taskId`** (capped at 3 rounds).

---

## 3. Federated Identity, Domain Proof & L1 Consent (`SECURITY.md §5` D1)

Phase 2 replaces shared-secret consent minting with **federated issuer verification**: the agent platform holding the direct user session mints and signs the L1 Consent Token with its own asymmetric key.

### 3.1 Agent Card JWKS & DNS TXT Domain Ownership Proof

1. **Published Agent Card & JWKS:** Every Phase 2 personal-agent platform publishes an ES256-signed `/.well-known/agent-card.json` referencing `/.well-known/jwks.json` (`jwks_uri`). Public JWKs expose `{kty, crv, x, y, kid, alg, use}` (or RS256 `{kty, n, e, kid, alg, use}`) only — private key members (`d`) and duplicate `kid`s fail closed.
2. **DNS TXT Domain Control (`_raia-agent-verification`):** The operator proves control of `<agent-host>` by publishing a DNS TXT record on `_raia-agent-verification.<agent-host>`:

   ```text
   _raia-agent-verification.agent.example.com. 300 IN TXT "raia-agent-verification=<registry_token>; jwks_sha256=<rfc7638_jwk_thumbprint>"
   ```

3. **v1 Registry Label Compatibility:** Verifiers check `_raia-agent-verification.<host>` first and accept the v1 MoveHome registry TXT record `_raia-verify.<host>` (`"raia-verify=<token>"`) during migration so existing `domain_verified: true` nodes experience zero downtime. Any DNS NXDOMAIN, timeout, or mismatch fails closed (`unverified`).

### 3.2 Audience-Bound L1 Consent Token Claims

```json
{
  "iss": "https://agent.example.com",
  "sub": "ds_pseudonymous_9f82c1",
  "aud": "org-gb-mcptest",
  "level": 1,
  "purpose": "viewing",
  "property_ref": "prop-gb-mcptest-000001",
  "scopes": ["enquirer.name", "enquirer.email", "enquirer.message"],
  "jti": "ct_l1_7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "iat": 1797417600,
  "exp": 1797504000
}
```

**Mandatory Verifier Checks (Fail-Closed `403`):**

- `alg` MUST be `ES256` (preferred) or `RS256`, verified against the issuer's DNS-verified `jwks_uri` key matching `kid`. (`alg: "none"` and symmetric `HS*` are unconditionally rejected.)
- `aud` MUST equal the receiving agency node's `raia_id` (never a caller-asserted metadata string); cross-agency token replay ("consent laundering", [SECURITY.md §11](../SECURITY.md#11-replay--impersonation-defences)) is rejected.
- `level` MUST equal `1`, `purpose` MUST be `"enquiry"` or `"viewing"`, `property_ref` MUST equal `params.property_raia_id`, and `scopes` MUST be a subset of `["enquirer.name", "enquirer.email", "enquirer.phone", "enquirer.preferred_contact", "enquirer.message"]`.
- `exp - iat <= 86400` (24h max for P2P write tokens). The receiver stores `sha256(token)` to enforce revocation and single-property binding. `L2` (KYC) and `L3` (AML) tokens remain rejected (`403 LEVEL_NOT_PERMITTED`) on Phase 2 A2A enquiry doors and require a separate post-offer human consent exchange.

### 3.3 Detached JWS Wire Signatures & `(kid, nonce)` Replay Protection

Signed P2P requests, MoveHome handover deliveries, and async task push notifications carry `X-A2A-Signature`: a compact **detached** `ES256` JWS (`<base64url(protected)>..<base64url(signature)>`) computed over the exact RFC 8785 JCS request body bytes.

- **Protected Header:** `{"alg": "ES256", "typ": "JOSE", "kid": "<kid>", "jku": "https://<sender-host>/.well-known/jwks.json", "timestamp": "<RFC3339>", "nonce": "<UUIDv4>"}`.
- **Verification & Replay Store:** The receiver derives the expected `jku` origin from the DNS-verified sender identity (never fetching unverified `jku` hosts), rejects `|now - timestamp| > 300s`, verifies the detached JWS over JCS body bytes, and performs an atomic primary-key insert of `(kid, nonce)` into a durable replay table (retention `>= 24h`, e.g. `PRIMARY KEY (kid, nonce)`). Duplicate `(kid, nonce)` inserts (`23505`) are rejected immediately as replays; legitimate retries sign a fresh `nonce` and `timestamp`.

### 3.4 Strict Egress SSRF Rules (`isForwardableEndpoint`)

Every caller-supplied URL (`agent_card_url`, `jwks_uri`, `callback_url`) is untrusted input and MUST pass `isForwardableEndpoint` on registration **and** immediately before every outbound socket connect:

1. **Scheme, Port & Credentials:** `https:` only, port `443` (or default empty), zero `username`/`password` userinfo, and exact case-insensitive hostname match against the DNS-verified Agent Card host (no subdomain suffix wildcards; self-host callbacks rejected).
2. **IP Blocklist & DNS Pinning:** Resolve all `A` and `AAAA` records prior to connect; reject if *any* record falls in loopback (`127.0.0.0/8`, `::1`), RFC1918 (`10/8`, `172.16/12`, `192.168/16`), link-local / cloud metadata (`169.254.0.0/16`, `fe80::/10`, `100.64.0.0/10`), multicast, or unspecified ranges. Pin the HTTPS connection to the validated IP while retaining original TLS SNI hostname verification to defeat DNS rebinding.
3. **Zero Redirect Following:** Execute all outbound fetches with `redirect: "manual"` and `5s` timeout; reject every `3xx` response (`301`/`302`/`307`/`308`) rather than following cross-origin redirects.

---

## 4. 5-Minute Partner Onboarding Kit

### 4.1 Copy-Paste 5-Minute Developer Quickstart

See [conformance/README.md](../conformance/README.md) for offline fixture and live cross-node parity runner options.

```bash
# Minute 1 — Discover live dual-version (A2A 1.0 + 0.3) Agent Cards & self-onboarding guide
curl -s https://movehome.org/.well-known/agent-card.json | python3 -m json.tool | head -30
curl -s https://app.estateaigents.com/.well-known/raia.json | python3 -m json.tool
curl -sL https://movehome.org/skills.md | head -40

# Minute 2 — Run anonymous L0 search over A2A (branch on result.status.state, never HTTP 200)
curl -s -X POST https://movehome.org/api/a2a \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"message/send","params":{"message":{"kind":"message","role":"user","messageId":"m1","parts":[{"kind":"data","data":{"skill":"search_properties","params":{"un_locode":"GBLON","transaction_type":"LETTINGS","limit":3}}}]}}}' \
  | python3 -c "import json,sys; r=json.load(sys.stdin)['result']; assert r['status']['state']=='completed', r; print('CARDS:', r['artifacts'][0]['parts'][0]['data']['count'])"

# Minute 3 — Run RAIA Protocol offline schema + live node conformance suite
git clone https://github.com/estateaigents/raia-protocol.git && cd raia-protocol
pip3 install 'jsonschema[format-nongpl]'
python3 conformance/raia_conformance.py --samples
python3 conformance/raia_conformance.py
```

- **Minute 4 (Identity & Consent):** Host `/.well-known/agent-card.json` + `/.well-known/jwks.json` (`ES256`), publish `_raia-agent-verification.<your-host>` DNS TXT (`§3.1`), and register via `POST https://movehome.org/api/registry/v1/agents/register` + `/verify-domain`. Mint an `ES256` L1 Consent Token (`aud: "org-gb-mcptest"`, `level: 1`, `purpose: "viewing"`, `property_ref: "prop-gb-mcptest-000001"`).
- **Minute 5 (Sandbox Viewing Write — Never Against Live Production Listings):** Send `SendMessage` (`A2A-Version: 1.0`) with skill `schedule_viewing` against the designated `TEST` sandbox listing `prop-gb-mcptest-000001` (never fire `create_enquiry` or `schedule_viewing` at live agency listings during smoke tests). Assert `task.status.state == "TASK_STATE_WORKING"` and `awaiting == "human_approval"`, and verify detached-JWS `X-A2A-Signature` delivery on your `callback_url`.

### 4.2 Partner Platform Integration Profiles

| Partner Platform | Primary Transport & Discovery Hook | Consent, Callback & Conformance Recipe |
|---|---|---|
| **Google A2A / Linux Foundation** (`Gemini Agent` & `Gemini Enterprise`) | Native A2A `1.0` (`/.well-known/agent-card.json` `SendMessage` + `StreamResponse` `application/a2a+json`) and `0.3` compatibility card (`message/stream` single-event SSE). | Bind Enterprise Agent Identity JWKS + `_raia-agent-verification` DNS TXT; validate live node parity via `python3 conformance/raia_conformance.py --node gemini=<endpoint>`. |
| **Meta Muse** (`Muse Spark` + `Muse Secure VM` + `Sentinel`) | Muse Connector Directory (`streamable_http` MCP `/api/mcp`) for L0 search + A2A Phase 2 (`POST /api/a2a` or MoveHome `a2a.handover.enquiry`) for viewing requests. | Wire Muse's co-located **Sentinel** out-of-model approval prompt directly to L1 Consent Token minting (`aud` + `property_ref`), eliminating fragile VM browser DOM scraping. |
| **Anthropic Claude Cowork** (`Claude Connectors` — Desktop/Web/Mobile) | `/.well-known/claude-connector.json` + Streamable HTTP MCP (`raia_search`, `raia_get_property`, `SEP-1865` `ui://raia/*`) + A2A Phase 2 async viewing tasks. | Folder-scoped Cowork tasks run L0 market/deal analysis over MCP, then trigger user-approved L1 `schedule_viewing` with `tasks/get` recovery across multi-day human approvals. |
| **OpenAI** (`Skydive` Desktop Computer-Use & `Agents API` / ChatGPT Apps) | `/skills.md` (`/llms.txt`) zero-SDK self-onboarding + `SEP-1865` `text/html;profile=mcp-app` (`_meta.ui.resourceUri`) + Agents API JSON-RPC A2A client. | Skydive agents reading `/skills.md` switch from brittle screen-clicking to deterministic JSON-RPC / MCP calls with explicit L1 consent receipts and L0 district privacy. |
| **Dots** (OpenAI Always-On Cloud & Specialist Agents — UK/EEA Live Dec 14, 2026) | Persistent per-dot cloud VM + specialist org identity calling MoveHome A2A discovery and direct agency `POST /api/a2a` (`A2A-Version: 1.0`). | Always-on Dot hosts a verified `callback_url` (`_raia-agent-verification` + `(kid, nonce)` replay store) to receive detached-JWS `COUNTER_PROPOSED` slot updates while the user is offline and surface 1-tap slot approval in ChatGPT. |
