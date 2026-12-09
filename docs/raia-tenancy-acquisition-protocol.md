# RAIA Tenancy Acquisition Protocol

Version 0.1, December 2026. Status: implementer draft.

This document defines how a prospect's agent requests a viewing or makes a lettings offer through a portal node, and how that request reaches the listing agency and reports progress back. Wire shapes are in [`schemas/application-intake.json`](../schemas/application-intake.json) and [`schemas/application-status.json`](../schemas/application-status.json).

## 1. Roles

| Role | Example | Responsibility |
|---|---|---|
| Prospect agent | A person's AI assistant | Calls the portal's A2A or MCP skills with the person's consent and real contact details. |
| Portal node | MoveHome.org | Neutral emitter. Records the request, forwards it to the listing agency, reports the stage. |
| Agency node | An agency on EstateAigents.com | Files the request for a person, runs its own checks, moves the stage. |

**Boundary rule.** A portal node never holds a vendor credential and never stores identity, referencing, payment or right-to-rent data. Those checks belong to the agency, which uses the providers it has chosen. One applicant is checked once, by the party that is accountable for the decision.

## 2. Skills on the portal node

| Skill | Effect |
|---|---|
| `request_viewing` | Records a viewing request (1–3 preferred dates, optional party size) and forwards it. |
| `submit_offer` | Records a lettings offer (monthly rent, currency, move-in date, optional term and occupants) and forwards it. Lettings only. |
| `get_application_status` | Returns the stage of one application by its `application_id`. |

Both write skills:

- are listed on the portal's agent card only while the portal accepts agent writes;
- apply the portal's write throttle and refuse when the throttle cannot be checked (fail closed);
- accept an `idempotency_key`, so a retry returns the first receipt and is sent once;
- refuse a listing whose agency has no application intake, before storing anything, and point the caller to `create_enquiry` instead.

A receipt carries the `application_id`, the stage, whether the agency acknowledged it (`forwarded`), and a `status_url`. The status URL is a read-only page that shows the stage only, so it is safe to give to the applicant.

## 3. Portal to agency

The portal sends one `application-intake.json` document to the agency's intake over HTTPS, authenticated by a credential the two nodes share out of band. The agency:

1. records the request in its ledger, encrypting contact details at rest (L1 data, see [SECURITY.md](../SECURITY.md) section 2);
2. puts it in front of a person: nothing is confirmed, accepted or sent back to the applicant by automation;
3. files one work item for it, so it sits in the agency's queue with every other job.

The `application_id` is the idempotency key. A repeated intake for the same id returns the first receipt and records nothing twice. The agency answers with a receipt only once all three steps are done. Any other answer means "not recorded yet": the agency must be able to finish a partly recorded request when the same id arrives again, without putting it in front of a person twice. If the agency cannot be reached, or answers without a receipt, the portal keeps the request and retries the forward the next time the stage is read.

An agency accepts an offer only when it can show the listing is a let. If it cannot tell, it refuses the offer rather than accepting it.

## 4. Stages

| Stage | Meaning |
|---|---|
| `received` | Filed for a person at the agency. |
| `under_review` | A person is working on it. |
| `offer_agreed_in_principle` | The agency has accepted the offer, subject to its checks. |
| `verification_in_progress` | The agency is running its own checks (identity, right to rent, referencing). |
| `verification_complete` | The checks are finished. The result is not disclosed here. |
| `closed` | Finished, either way. |

A viewing request uses `received`, `under_review` and `closed` only.

**Who moves a stage.** Only a person at the agency, or a deterministic rule the agency has configured, moves a stage. A language model may draft or recommend, but never advances a stage and never waives a check.

**What the status carries.** The stage, the kind and when it last changed. Never contact details, offer terms or a check outcome. The agency tells the applicant its decision itself.

## 5. Reading the stage

The portal reads the stage from the agency when asked (`get_application_status`) and caches the last answer, so the progress page still works if the agency is briefly unreachable. A push channel for stage changes is planned; until then, reads are pull-only. See [raia-a2a-push-and-security.md](raia-a2a-push-and-security.md) for how RAIA push notifications are signed when they are used.

## 6. Verification at the agency

From `offer_agreed_in_principle`, the agency routes the applicant to the verification provider it has configured. Different agencies use different providers. The protocol fixes only the stage names that the portal can see, not the provider, the checks run or their result. A provider's credentials, webhooks and data stay inside the agency node.

## 7. Conformance

- Samples: [`samples/application-intake.example.json`](../samples/application-intake.example.json) and [`samples/application-status.example.json`](../samples/application-status.example.json) are validated against their schemas in CI.
- An intake must reject: an offer without terms; a viewing request that carries an offer; unknown fields, including any identity or check block.
- A status must reject any field beyond `application_id`, `kind`, `stage` and `updated_at`.
