# RAIA Agent Registry

Version 0.1, December 2026. Status: describes the reference registry run at MoveHome.org.

The registry lists real-estate A2A agents so that other agents can find them, and records how far each one can be trusted. Being listed says only that an agent exists. Trust comes from proofs that the registry re-checks on a schedule.

## 1. Joining

1. **Register.** `POST https://movehome.org/api/registry/v1/agents/register` with `{ "wellKnownURI": "https://<host>/.well-known/agent-card.json" }`. The registry fetches and validates the card, checks that it describes a real-estate agent, and stores it as **staged** (not public).
2. **Claim.** The agency claims the staged card through the registry's claim flow. A card becomes public only once claimed.
3. **Prove the domain** (optional, but needed for the verified tier). See section 2.

Listing is free. Duplicate registrations are refused.

## 2. Domain verification (DNS TXT)

Call `POST https://movehome.org/api/registry/v1/agents/<id-or-slug>/verify-domain`. The first call issues a token and returns the record to publish:

```text
_raia-verify.<card host>   TXT   "raia-verify=<token>"
```

Publish it, then call again. The registry resolves the record and passes only on an exact match. The token is not a secret: the DNS record is public anyway, and the token just binds the record to this registry entry. An issued token is never replaced, so nobody can invalidate a record the operator already published.

The record is re-checked on every health run. If it is removed, the agent drops out of the verified tier. It is not delisted for that.

> The record label is `_raia-verify`. Earlier planning notes called it `_raia-agent-verification`; agents that already verified use `_raia-verify`, so that label is the one the registry checks.

## 3. Health and conformance

A scheduled worker checks every listed agent:

1. **Liveness:** the agent card can be fetched.
2. **Conformance:** the A2A endpoint answers JSON-RPC. The probe sends `tasks/get` for an id that does not exist. A conformant agent answers with a JSON-RPC envelope, and the probe has no side effects (it never invokes a skill).
3. **Trust:** the card's signature is re-verified against the JWKS on the same host, and the DNS record is re-checked. Either failing clears that flag.

## 4. Trust rule

An agent is **trusted** when:

```text
domain_verified OR (signature_verified AND is_healthy)
```

That is, a proven domain, or a correctly signed card on an endpoint that currently passes health checks. The same rule decides where an agency node will deliver signed push notifications (see [raia-a2a-push-and-security.md](raia-a2a-push-and-security.md)).

## 5. Reading the registry

| Endpoint | Returns |
|---|---|
| `GET https://movehome.org/registry.json` | All public agents, with their trust flags. |
| `GET https://movehome.org/api/registry/v1/agents` | Searchable list (filters include healthy only). |
| `GET https://movehome.org/api/registry/v1/agents/<id-or-slug>` | One agent. |
| `GET https://movehome.org/api/registry/v1/stats` | Counts: listed, healthy, signed. |

Consumers should cache `registry.json` briefly (the reference agency node caches it for 60 seconds) and cap the response size they accept.

## 6. What the registry does not do

- It does not vouch for an agency's licences or client-money protection. Those are separate compliance signals on the agent card (see [`schemas/agent.json`](../schemas/agent.json)).
- It does not hold any agency's credentials or any personal data about applicants.
