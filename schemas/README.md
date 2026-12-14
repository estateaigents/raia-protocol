# RAIA Protocol Schemas

Published with v0.3 (November 2026). Field definitions in prose are in [SPEC.md](../SPEC.md). The `property.json` `raia_version` default is now `"0.3"` (a default, not an enum — v0.2 cards stay valid).

## Published Schemas

| Schema | Version | Description |
|---|---|---|
| `property.json` | 0.2.0 | Public property card for lettings and sales |
| `agent.json` | 0.1.0 | Discovery card with compliance, endpoints, A2A interop, consent endpoint, and max data level |
| `enquiry.json` | 0.2.0 | Transaction lifecycle plus L0/L1/L2/L3 data-level envelopes |
| `viewing.json` | 0.2.0 | Viewing request and confirmation — buyer agent proposes up to 3 slots, estate agent confirms one or counter-proposes |
| `search-request.json` | 0.3.0 | Parameters of `search_properties` (A2A) and `raia_search` (MCP); unknown keys are rejected |
| `search-response.json` | 0.3.0 | Result of `search_properties`: `properties` (cards per `property.json`), `total`, `count`, `offset`, `limit` |
| `application-intake.json` | 0.1.0 | Viewing request or lettings offer forwarded from a portal node to the listing agency ([guide](../docs/raia-tenancy-acquisition-protocol.md)) |
| `application-status.json` | 0.1.0 | Stage of one application, stage only |

## property.json

Public-facing listing card. Full address is never included; location is masked to district/postcode district. Required fields include `raia_id`, `agent_card_url`, `transaction_type`, `status`, `location`, `headline`, `listing_agent`, and `enquiry_endpoint`.

## Search and conformance

Every node takes the same `search_properties` parameters ([search-request.json](search-request.json)) and returns the same result ([search-response.json](search-response.json)). `get_property` returns one card that validates against `property.json`. A node that cannot apply an optional filter refuses the request rather than ignoring the filter.

[conformance/raia_conformance.py](../conformance/README.md) checks this. On every pull request it validates `samples/` (and requires every file in `samples/invalid/` to fail). Every week it checks the live nodes.

## Related HTTP contracts

- [openapi/raia-portal-feed-api.yaml](../openapi/raia-portal-feed-api.yaml) — vendor-neutral Portal Feed API for listing upload/update/removal, branch reconciliation, performance, enquiries, and product activations. See the [developer guide](../docs/raia-portal-feed-api.md).

## Join the working group

## agent.json

Discovery card exposed at `/.well-known/raia.json` (the pre-ADR-438 path `/.well-known/raia-agent.json` is a deprecated alias that permanently redirects, HTTP 308, to it). Key fields:

- `raia_id` - stable org identifier
- `jurisdiction`, `additional_jurisdictions`, `markets`, `coverage`
- `compliance` - jurisdiction-keyed compliance signals
- `verified`, `registry_admitted`, `max_data_level`
- `agent_identity_credential` - registry-issued credential summary for L1+ exchanges
- `mcp_endpoint`, `enquiry_endpoint`, `consent_endpoint`
- `a2a_endpoint`, `a2a_agent_card_url` - native Google A2A interop

Example card: [../.well-known/raia.json](../.well-known/raia.json).

## enquiry.json

The enquiry schema now covers both the lifecycle workflow and SECURITY.md's data-level architecture.

Lifecycle fields:

- `state` - `IDENTIFIED` -> `DATA_GATHERING` -> `AWAITING_HUMAN_ASSERTION` -> `COMMITTED` -> `SETTLED`
- `qualification`, `viewing`, `offer`, `offer_history`, `fee_split`
- `session_ttl_hours`, `created_at`, `updated_at`, `expires_at`

Data-level fields:

- `l0` - public listing context; no personal data
- `l1` - enquiry identity/contact data with `ct_l1_...` consent
- `l2` - KYC assertions, GPG45/eIDAS/NIST assurance, Right to Rent `share_code_hash`, CDD sanctions/PEP screening
- `l3` - AML/proof-of-funds, `edd_required`, source-of-funds assertion hash, document content hashes, payment references

Every L1+ module carries `data_subject_id`, `data_residency`, and a scoped consent token reference. Raw identity documents, bank details, Right to Rent share codes, and raw source-of-funds evidence are out of protocol.

## viewing.json

A viewing request always belongs to an enquiry (`enquiry_id`) and moves that enquiry along the same state machine defined in `enquiry.json`.

- `state` - `PROPOSED` -> `CONFIRMED`, or `COUNTER_PROPOSED`, `DECLINED`, `CANCELLED`, `COMPLETED`, `EXPIRED`
- `enquiry_state` - the parent enquiry's state at the time of the message: `IDENTIFIED`, `DATA_GATHERING`, or `AWAITING_HUMAN_ASSERTION`
- `proposed_slots` - 1 to 3 `{start, end}` slots proposed by the buyer agent
- `counter_proposals` - 0.2.0. Up to 3 rounds of `{round, proposed_by, proposed_at, slots, note}`, oldest first; required when `state` is `COUNTER_PROPOSED`
- `confirmed_slot`, `confirmed_at` - the single slot chosen by the estate agent; both are required when `state` is `CONFIRMED`
- `viewing_type` - `IN_PERSON` or `VIRTUAL`
- `decline_reason`, `notes`, `expires_at`

Examples: [../samples/viewing.example.json](../samples/viewing.example.json) (proposed), [../samples/viewing-counter-proposed.example.json](../samples/viewing-counter-proposed.example.json) (counter-proposed) and [../samples/viewing-confirmed.example.json](../samples/viewing-confirmed.example.json) (confirmed).

**0.2.0 compatibility.** Adding `COUNTER_PROPOSED` to a closed enum is a real version bump: a strict 0.1.0 validator rejects a counter-proposed message. Every 0.1.0 message is still valid under 0.2.0.

## Compatibility Notes

Breaking changes from `enquiry.json` v0.1.0:

- Added `l0`, `l1`, `l2`, and `l3` modules.
- Added `transaction_id` and `property_ref` aliases used by consent and AML assertions.
- Added Agent Identity Credential summaries on agent references.
- Added consent token, data residency, erasure, KYC, CDD, AML, document reference, and payment reference structures.

## Working Group

Open an issue labelled `schema-working-group` at github.com/estateaigents/raia-protocol or contact [protocol@estateaigents.org](mailto:protocol@estateaigents.org).
