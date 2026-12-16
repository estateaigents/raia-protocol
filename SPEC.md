# RAIA Protocol Specification

## Version 0.3 - Additive Release

**Published:** November 2026
**Trademark:** UK00003359082 (Classes 36 + 42)
**License:** MIT
**Status:** Additive minor release — search pagination plus a totals envelope. v0.2 stays valid and is superseded in part by this release; no key is renamed, removed, or made required.

Changes in v0.3:

- Search accepts an optional `offset` (integer 0-10000, default 0) alongside `limit` (1-50, default 10). See [§4](#4-query).
- The A2A search result envelope is exactly `{properties, total, count, offset, limit}`; `properties` remains the canonical and only listing key. See [§4.1](#41-search-response-envelope).
- Results are ordered ascending by `raia_id`, so pages are disjoint and stable. Clients end a crawl on `count < limit`.
- `schemas/property.json` gains no constraint change: its `raia_version` *default* moves from `"0.2"` to `"0.3"`. It is a default, not an enum — v0.2 cards remain valid.
- Discovery path corrected: the canonical RAIA agent card is `/.well-known/raia.json`. `/.well-known/raia-agent.json` is a deprecated alias that permanently redirects (HTTP 308) to it (ADR-438 D2). No consumer breaks; a crawler still fetching the legacy path lands on the canonical card. See [§3](#3-discover).

## Version 0.2 - Implementer Release (superseded in part)

**Published:** May 2026
**Trademark:** UK00003359082 (Classes 36 + 42)
**License:** MIT
**Status:** Implementer release. Core schemas, reference MCP server, client SDKs, and consent-token contract are published. Breaking changes remain possible before v1.0 certification. Superseded in part by v0.3: the query parameters in §4 and the search response envelope in §4.1 supersede the v0.2 descriptions.

---

## 1. Overview

RAIA (Real Estate Artificial Intelligence Agent) Protocol defines how AI agents discover, query, verify and transact property — lettings, sales and management — agent to agent, without human intervention at each step.

Built on:

- **Google A2A** (<https://github.com/google-a2a/A2A>) — agent-to-agent messaging and task routing
- **Anthropic MCP** (<https://github.com/modelcontextprotocol/servers>) — model-to-tool connections

RAIA sits on top of both as the property-specific schema and trust layer.

**Breaking changes from v0.1:** `property.json` now requires `transaction_type` (LETTINGS | SALES) and `status`. Field `letting_agent` renamed to `listing_agent`.

---

## 2. Core Concepts

### 2.1 Agent Types

| Type | Description |
|---|---|
| `estate_agent` | A licensed property professional or their AI representative |
| `buyer_agent` | A personal AI assistant acting on behalf of a buyer or tenant |

Every `estate_agent` must carry verifiable compliance signals for their jurisdiction. Accepted bodies are defined per-jurisdiction in `/modules/`.

### 2.2 Property Identifier

Stable `raia_id`. Format: `prop-{jurisdiction}-{org-slug}-{sequence}`.

### 2.3 Session

Stateful exchange between two agents. TTL: 24 hours (lettings), 30 days (sales).

### 2.4 End-Client Privacy

Buyer agents never expose end-client identity in protocol messages. Qualification signals only (employment status, income band, household size). PII held by buyer agent locally — shared directly between agents over TLS at identity verification stage only.

---

## 3. Discover

Every RAIA-compliant estate agent exposes a discovery card at:

```text
GET /.well-known/raia.json
```

The RAIA agent card declares identity, jurisdiction, UN/LOCODE coverage, markets, compliance signals, max permitted data level, MCP endpoint, consent endpoint, and A2A endpoint.

The legacy path `/.well-known/raia-agent.json` is a **permanent redirect** to `/.well-known/raia.json` (HTTP 308) and is a **deprecated alias** only (ADR-438 D2). Implementers MUST publish and advertise `raia.json`; an agent MAY keep the legacy path answering solely as that redirect so that crawlers coded against the pre-ADR-438 path still land on the canonical card.

Registry of verified agent cards: `estateaigents.org/registry`

### 3.1 A2A agent card relationship

RAIA and Google A2A cards coexist.

| Card | Path | Purpose |
|---|---|---|
| RAIA Agent Card | `/.well-known/raia.json` | Property/compliance metadata, RAIA registry status, MCP endpoint, consent endpoint, data-level credential summary |
| Google A2A Agent Card | `/.well-known/agent-card.json` (legacy alias `/.well-known/agent.json`) | Native A2A discovery, skills, messaging, and task-routing metadata |

`/.well-known/raia-agent.json` is not a third card: it is a deprecated alias that permanently redirects (HTTP 308) to `/.well-known/raia.json` (ADR-438 D2). `/.well-known/agent.json` likewise remains only as an alias of the canonical A2A path `/.well-known/agent-card.json`.

The RAIA card is not a replacement for the native A2A card. It links to the native card with `a2a_agent_card_url` and to the A2A service with `a2a_endpoint`. A2A messages carrying RAIA payloads MUST use the schemas in `/schemas/` unchanged. For personal-agent Level 1 writes (`create_enquiry`, `schedule_viewing`), directory-to-agency P2P handovers (`a2a.handover.enquiry`), federated JWKS/DNS consent verification, and the 5-minute partner onboarding kit, see [docs/a2a-phase2-personal-agent-interop.md](docs/a2a-phase2-personal-agent-interop.md).

---

## 4. Query

Buyer agents submit structured search requests to estate agent MCP endpoints via the `raia_search` MCP tool.

### Query parameters

| Parameter | Type | Applies to | Description |
|---|---|---|---|
| `un_locode` | string | both | UN/LOCODE city code. e.g. `GBLON`, `THBKK`. Required. |
| `transaction_type` | enum | both | `LETTINGS` or `SALES`. Required. |
| `property_type` | enum | both | `FLAT`, `APARTMENT`, `TERRACED`, `SEMI_DETACHED`, `DETACHED`, `BUNGALOW`, `STUDIO`, `MAISONETTE`, etc. Optional. |
| `min_bedrooms` | integer | both | Minimum number of bedrooms. |
| `max_bedrooms` | integer | both | Maximum number of bedrooms. |
| `min_rent_pcm` | number | lettings | Minimum asking rent per calendar month. |
| `max_rent_pcm` | number | lettings | Maximum asking rent per calendar month. |
| `min_price` | number | sales | Minimum asking price. |
| `max_price` | number | sales | Maximum asking price. |
| `currency` | string | both | ISO 4217 currency code. Defaults to jurisdiction default. |
| `available_from` | date | both | ISO 8601 date — property must be available on or before this date. |
| `furnishing` | enum | lettings | `FURNISHED`, `PART_FURNISHED`, `UNFURNISHED`, `FURNISHED_OR_UNFURNISHED`. |
| `parking` | enum array | both | One or more of: `OFF_STREET`, `GARAGE`, `ALLOCATED`, `RESIDENTS_PERMIT`. |
| `outside_space` | enum array | both | One or more of: `PRIVATE_GARDEN`, `BALCONY`, `TERRACE`, `ROOF_TERRACE`. |
| `tenure` | enum | sales | `FREEHOLD`, `LEASEHOLD`, `SHARE_OF_FREEHOLD`, `COMMONHOLD`. |
| `epc_min_rating` | enum | both | Minimum EPC letter rating. e.g. `C` returns C, B, and A. |
| `min_floor_area_sqm` | number | both | Minimum floor area in square metres. |
| `term_months` | integer | lettings | Preferred minimum tenancy length in months. |
| `limit` | integer | both | Page size — maximum number of cards to return. 1-50. Default 10. Optional. |
| `offset` | integer | both | Pagination — skip that many matching listings before returning a page. 0-10000. Default 0. Optional. |

Responses return property cards (`schemas/property.json`) at suburb/district level. Full address is only released when session state reaches COMMITTED.

### 4.1 Search response envelope

The A2A `search_properties` result envelope carries **exactly five keys**, in this order, and no others:

```json
{
  "properties": ["<PropertyCard>", "..."],
  "total": 281,
  "count": 50,
  "offset": 0,
  "limit": 50
}
```

| Key | Meaning |
|---|---|
| `properties` | The page of property cards. Canonical and the **only** listing key — there is no `listings` alias in RAIA. |
| `total` | Number of matching cards found inside the bounded scan window. It **may under-count**: the window is 1000 rows, deterministically ordered by `public_ref`, so a corpus larger than that is measured only to its edge. Treat `total` as a lower bound, not a guaranteed corpus size. |
| `count` | `properties.length` — cards returned in this page. |
| `offset` | The effective offset for this page (after defaulting). |
| `limit` | The effective limit for this page (after defaulting). |

Pagination and crawl rules:

1. Results are ordered **ascending by `raia_id`** before slicing. That total order is what makes pages disjoint and stable across calls; without it a crawl can duplicate or skip rows.
2. Page *n* is `matched[offset : offset + limit]`. An `offset` past the end returns an empty `properties` array with `total` unchanged.
3. `count === properties.length` and `count <= limit` always hold.
4. **End-of-crawl rule: a client stops when `count < limit`.** Never terminate on `offset >= total` alone — `total` is scan-bounded and can under-count, which would end a crawl early and silently drop listings.
5. The MCP `raia_search` tool keeps returning its own `{count, query, properties}` object; `offset` is accepted and honoured there, but the five-key envelope above is the A2A search result. The REST v0.2 search route keeps returning a bare `PropertyCard[]`.

---

## 5. Verify

Agents verify each other's compliance status before transacting.

Returns: compliance signals, status (active/suspended/expired), expiry date.

Protocol does not mandate specific regulatory bodies. Each jurisdictional module defines accepted bodies. See `/modules/`.

---

## 6. Transact

### Task State Machine

```text
IDENTIFIED
  → DATA_GATHERING
    → AWAITING_HUMAN_ASSERTION  (mandatory human approval gate)
      → COMMITTED
        → SETTLED

  → WITHDRAWN  (any stage before COMMITTED)
  → EXPIRED    (session TTL exceeded)
```

`AWAITING_HUMAN_ASSERTION` is mandatory for:

- Offer acceptance (landlord or vendor must approve)
- Fee split finalisation (both agents must explicitly approve)
- AI confidence score below threshold

### Viewing request

Buyer agent proposes up to three slots. Estate agent confirms one, or counter-proposes with `state: COUNTER_PROPOSED` and a `counter_proposals[]` round (at most three rounds). See [schemas/viewing.json](schemas/viewing.json).

### Offer

Structured offer with amount, term, start date, expiry window. Routes to human for approval. Counter-offers follow the same structure.

### Fee split

Negotiable between agents — no default percentage defined by the protocol. Both agents must explicitly approve. Finalised splits are immutable.

---

## 7. Trust

| Tier | Who | Requirement |
|---|---|---|
| Verified | Licensed estate agents | Compliance signal + registry admission |
| Unverified | Anyone | Can query. Cannot list. Cannot receive enquiries. |

No PII in search or property card responses. Jurisdiction scoping mandatory on every message.

---

## 8. MCP Tools (v0.3)

| Tool | Description |
|---|---|
| `raia_search` | Search properties by structured requirements (see §4 for query parameters) |
| `raia_verify_agent` | Verify an estate agent's compliance status against registry |
| `raia_request_viewing` | Submit a viewing request (initiates or advances the enquiry state machine) |
| `raia_get_property` | Get full property card by `raia_id` |

The reference MCP server is published in [mcp/](mcp/). It runs against stub data by default and switches to a live registry/private CRM adapter when `RAIA_REGISTRY_BASE_URL` is configured. Hosted reference endpoint: `mcp.estateaigents.com`.

---

## 9. Schemas (v0.3)

All four schemas are now published. `viewing.json` was added within v0.2 and is additive — it does not change `raia_version` on existing messages.

v0.3 changes no schema constraint. `schemas/property.json` `raia_version` *defaults* to `"0.3"` (it is a default, not an enum: cards issued under v0.2 remain valid), and the search parameters in §4 gain `offset` — no schema field is added, renamed, or made required.

| Schema | Version | Description |
|---|---|---|
| `schemas/agent.json` | 0.1.0 | Agent Card — identity, jurisdiction, compliance signals, MCP/A2A endpoints |
| `schemas/property.json` | 0.2.0 | Property Card — lettings and sales, all queryable fields. `raia_version` default `"0.3"` as of v0.3 |
| `schemas/enquiry.json` | 0.2.0 | Enquiry - transaction lifecycle plus L0/L1/L2/L3 data-level envelopes |
| `schemas/viewing.json` | 0.2.0 | Viewing request - buyer agent proposes up to 3 slots, estate agent confirms one or counter-proposes |

See [schemas/README.md](schemas/README.md) for field-level summaries and breaking change notes. Example RAIA agent card (canonical discovery path): [/.well-known/raia.json](.well-known/raia.json). The same example is also kept under the deprecated alias name at [.well-known/raia-agent.json](.well-known/raia-agent.json), which redirects to the canonical path (ADR-438 D2).

---

## 10. Consent Token Service

All L1+ exchanges require a scoped consent token issued by the data subject or an authorised buyer agent acting for the data subject. The issuing service is advertised by `consent_endpoint` on the RAIA agent card.

```text
POST /consent-tokens
Authorization: Bearer {agent_api_token}
Content-Type: application/json
```

Request:

```json
{
  "data_subject_id": "ds_123",
  "audience": "org-gb-listingagent",
  "purpose": "viewing",
  "level": 1,
  "property_ref": "prop-gb-rlf-000031",
  "scopes": ["enquirer.name", "enquirer.email"],
  "expires_in_seconds": 604800
}
```

Response:

```json
{
  "token": "ct_l1_...",
  "token_type": "Bearer",
  "level": 1,
  "scopes": ["enquirer.name", "enquirer.email"],
  "issued_at": "2026-05-24T00:00:00Z",
  "expires_at": "2026-05-31T00:00:00Z"
}
```

Token issuers MUST verify the presenting agent identity, bind `audience` to the receiving agent, reject scope escalation, and produce JWT claims matching [SECURITY.md](SECURITY.md). Standard errors: `400 INVALID_SCOPE`, `401 INVALID_AGENT_CREDENTIAL`, `403 LEVEL_NOT_PERMITTED`, `409 CONSENT_REVOKED`. Federated Agent Card JWKS + `_raia-agent-verification` DNS TXT issuer rules for personal agents are specified in [docs/a2a-phase2-personal-agent-interop.md](docs/a2a-phase2-personal-agent-interop.md#3-federated-identity-domain-proof--l1-consent-securitymd-5-d1).

---

## 11. Versioning

Semantic versioning MAJOR.MINOR. Breaking changes: 60-day deprecation notice + MAJOR bump. All messages carry `raia_version`.

---

## 12. Out of scope for v0.2

Payment processing execution, conveyancing, biometric liveness, raw identity-document transmission, raw Right to Rent share-code transmission, raw bank statement transmission, blockchain attestations, automated compliance body verification.
