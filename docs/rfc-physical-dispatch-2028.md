# RAIA Protocol — Physical-World Dispatch Extension (RFC)

**Status:** Draft (Horizon 3 · 2027–2028) — non-normative
**Version:** 0.1.0-draft
**Date:** December 2026
**Schema:** `schemas/work-order.draft.json`
**License:** MIT

This document does not modify or supersede RAIA v0.3, creates no conformance
requirement, and expresses no commitment to ship. It records a design
exploration for review and community feedback only.

## 1. Motivation

RAIA currently models agent-to-agent coordination as a purely digital activity.
A growing class of real-estate workflows — routine access checks, gas safety
inspections, parcel delivery, sensor calibration, and emergency shut-off —
requires an agent to orchestrate physical actions: unlocking a door, dispatching
a contractor, sending a drone, or commanding a building actuator. Without a
common envelope these interactions are handled ad-hoc, producing inconsistent
audit trails, no cross-jurisdiction consent model, and no standard for what
counts as evidence that the physical task actually completed.

This draft sketches a five-layer pipeline that sits above RAIA's existing A2A
messaging layer, defines a work order envelope, and specifies the conditions
under which a work order may transition to `COMPLETED`.

## 2. Non-goals

- This RFC does not define a new wire protocol.
- It does not specify firmware or hardware interfaces for any device type.
- It does not replace jurisdiction-specific regulatory guidance; it surfaces
  jurisdiction as a first-class data field that operators must populate.
- It does not introduce new authentication or key-management primitives; it
  defers to Aliro 1.0 and existing credential kinds.
- It does not define pricing, SLA, or commercial terms between parties.

## 3. The five-layer pipeline

Each layer has a defined contract and a named failure mode.

| Layer | Name | Contract | Failure mode |
|------:|------|----------|--------------|
| 1 | Trigger | A RAIA task event or schedule fires a work order in `DRAFT` state | Work order never created; task silently abandoned |
| 2 | Deterministic statutory and consent gate | Jurisdiction, statutory certificates, and consent reference are validated before dispatch | Work order blocked in `GATED`; executor not contacted |
| 3 | Scoped ephemeral access grant | A short-lived `access_grant_ref` is minted for the specific asset and time window | Access denied at device; grant not revoked on failure |
| 4 | A2A v1.0 polymorphic FulfillmentExecutor | The executor (contractor, actuator, drone, robot) is dispatched via a standard A2A capability | Executor unreachable; vendor adapter exception |
| 5 | Independently verified proof of completion | A `proof_of_completion` carrying hashed sensor or media evidence closes the work order | Work order stuck in `PROOF_PENDING`; closure denied |

Layer 4 is advertised, not assumed. An executor-capable agent publishes an
`a2a.physical.dispatch` object in its A2A Agent Card at
`/.well-known/agent-card.json`, declaring the `supported_executors` it can
actually reach (`human_contractor`, `iot_actuator`, `drone_fleet`,
`robot_fleet`). A work order may only be routed to an executor an agent has
advertised; the capability object also records that a peer `COMPLETED` state is
not proof, so `requires_proof_of_completion` is always true.

## 4. Standard mappings

The following standards and APIs have been evaluated against this draft as of
the date shown.

| Concern | Standard or API | Version verified 2026 | Role |
|---------|-----------------|-----------------------|------|
| Smart-home device interoperability | Matter | 1.6 (Matter 1.3 leak/freeze/valve device types) | IoT actuator control for shut-off and sensor triggers |
| Mesh networking for devices | Thread | 1.4.1 | Low-power mesh transport beneath Matter devices |
| Building metadata | Brick Schema | Current release | Semantic model for HVAC, doors, and sensors |
| Physical access control | Aliro | 1.0 | Credential kind for NFC and BLE door unlock |
| Cloud access control API | Seam API and hosted MCP | Current release | Vendor adapter for access grant lifecycle |
| Autonomous mobile robots | VDA 5050 | 3.0.0 (18 Mar 2026) | Interface definition for robot fleet dispatch |
| Robot interfaces | ISO 21423 | 2026 (14 Oct 2026) | Service robot interface requirements |
| Multi-robot coordination | Open-RMF rmf-web api-server | Current release | Fleet management and task routing |
| Drone mission scheduling | Skydio Cloud API | POST /v0/mission/schedule_now | Autonomous drone dispatch |
| Drone fleet management | DJI FlightHub 2 OpenAPI | V2.0 | Alternative drone fleet vendor adapter |
| UK drone operations | UK CAA CAP3239B | Atypical Air Environment best practice (May 2026) | Regulatory best-practice reference |
| UK AAE policy | UK CAA CAP3040 | AAE policy concept | Regulatory policy concept reference |
| UK DAA policy | UK CAA CAP 3015 | DAA policy concept v2 | Detect-and-avoid policy concept reference |
| Agent-to-agent messaging | A2A | v1.0 | Work order dispatch and state machine |
| IoT device description | W3C WoT Thing Description | 1.1 (W3C Recommendation 5 Dec 2023) | Semantic description of actuators and sensors |

## 5. Work order envelope

A work order groups everything an executor needs to carry out a physical task
and everything an auditor needs to verify it happened. The `title` and `summary`
fields are localised to four locales (en, th, ja, ms) stored as separate
per-row language values, never as translation rows.

```json
{
  "work_order_id": "550e8400-e29b-41d4-a716-446655440000",
  "raia_version": "0.3.0",
  "jurisdiction": "GB",
  "title": {
    "en": "Annual gas safety inspection",
    "th": "การตรวจสอบความปลอดภัยของแก๊สประจำปี",
    "ja": "年次ガス安全点検",
    "ms": "Pemeriksaan keselamatan gas tahunan"
  },
  "summary": {
    "en": "Inspect all gas appliances and issue a safety record.",
    "th": "ตรวจสอบเครื่องใช้แก๊สทั้งหมดและออกบันทึกความปลอดภัย",
    "ja": "すべてのガス機器を点検し、安全記録を発行します。",
    "ms": "Periksa semua peralatan gas dan keluarkan rekod keselamatan."
  },
  "kind": "inspect",
  "asset_id": "asset-gb-7f3a9c2d",
  "tenancy_id": "tenancy-gb-4b1e8f0a",
  "organisation_id": "org-gb-c3d9e2f1",
  "address": {
    "line1": "12 Acacia Road",
    "line2": "Flat 3",
    "city": "London",
    "postal_code": "EC1A 1BB",
    "country_code": "GB"
  },
  "person": {
    "person_id": "person-gb-9d4f2a7b",
    "role": "tenant"
  },
  "statutory_cert_required": ["gas_safe"],
  "executor": {
    "executor_type": "human_contractor"
  },
  "access_grant_ref": {
    "grant_id": "grant-01HZXYZ1234567890ABCDEF",
    "credential_kind": "aliro_nfc",
    "valid_from": "2026-12-15T09:00:00Z",
    "valid_to": "2026-12-15T12:00:00Z"
  },
  "spatial_ref": {
    "frame": "map",
    "floorplan_ref": "fp-floor3-east"
  },
  "state": "DRAFT",
  "proof_of_completion": null,
  "created_at": "2026-12-11T08:00:00Z"
}
```

## 6. Access grants

Access grants follow a mint-never-share model. The orchestrating agent mints a
short-lived grant and passes only the opaque `access_grant_ref` to the executor.
Raw credentials, PINs, and secrets are never transmitted in the work order.

A grant carries: `grant_id`, `subject`, `asset`, `doors`, `valid_from`,
`valid_to`, `credential_kind`, `max_uses`, and a `revocation` pointer. Grant
events are recorded in an append-only log; a grant cannot be modified, only
superseded by a new grant or invalidated by a revocation event.

An API acknowledging a request is not proof that the physical operation
completed. Every unlock event must pair with a door-contact event from an
independent sensor to form a complete access record.

## 7. Completion is proof, not a message

An A2A `COMPLETED` state and a vendor "mission complete" acknowledgement are
peer claims. They record what a system reported, not what physically occurred.
Closing a work order requires a `proof_of_completion` backed by hashed sensor
or media evidence carrying a verifier identity and a verified timestamp.

| Item | A peer claim | A proof of completion |
|------|--------------|-----------------------|
| Source | A2A state machine or vendor API response | Sensor delta, door-contact event, photo, or signed log |
| Hashed | No | Yes — SHA-256 of evidence payload |
| Independently verifiable | No | Yes — verifier field identifies the checking system |
| Sufficient to close work order | No | Yes |

## 8. Jurisdiction and locale

Jurisdiction is a data field (`jurisdiction`, ISO 3166-1 alpha-2), never a code
branch. Operators populate it; the protocol does not interpret it.

Statutory certificates required by jurisdiction are listed in
`statutory_cert_required`. Any entry in that array locks `executor.executor_type`
to `human_contractor`. Current enumerated values are `gas_safe`, `niceic_part_p`,
`eicr`, and `legionella_l8`. This list is non-exhaustive and jurisdiction-specific
additions are expected.

Localised text fields (`title`, `summary`) store four locales — `en`, `th`, `ja`,
`ms` — as separate per-row language values. Translation rows, language fallback
chains, and locale detection logic are outside the scope of this RFC.

## 9. Open questions

- **BVLOS approvals:** Beyond-visual-line-of-sight drone operations require
  regulatory approval workflows that vary by jurisdiction; no standard API exists.
- **Cost of sensor evidence:** Requiring hashed sensor evidence for every work
  order may be prohibitively expensive for simple tasks such as parcel delivery.
- **No standard proof-of-completion artifact:** No industry-wide standard
  defines the format or exchange mechanism for a physical proof-of-completion;
  this RFC introduces a bespoke structure.
- **Privacy of media evidence:** Photos and thermal images captured inside a
  residential asset raise data-protection questions not addressed here.
- **Robot safety liability:** When an autonomous robot causes damage during a
  work order, liability attribution across the asset owner, organisation, and
  robot vendor is unresolved.
- **Offline proof:** Executors operating in areas without connectivity cannot
  upload evidence in real time; a delayed-submission model is not yet specified.

## 10. References

- <https://csa-iot.org/>
- <https://threadgroup.org/ThreadSpec>
- <https://brickschema.org/>
- <https://www.seam.co/docs/developer-tools/seam-mcp>
- <https://www.vda.de/en/topics/automotive-industry/vda-5050>
- <https://www.iso.org/standard/86749.html>
- <https://github.com/open-rmf/rmf>
- <https://apidocs.skydio.com/reference/missions>
- <https://fh.dji.com/user-manual/en/custom-development/open-api/public-cloud-v2.html>
- <https://www.caa.co.uk/data-and-publications/publications/documents/content/cap3239b>
- <https://www.caa.co.uk/data-and-publications/publications/documents/content/cap3040/>
- <https://caa.co.uk/data-and-publications/publications/documents/content/cap3015/>
- <https://a2a-protocol.org/latest/specification>
- <https://www.w3.org/TR/wot-thing-description11/>
