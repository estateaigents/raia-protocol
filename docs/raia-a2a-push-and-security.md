# RAIA A2A Push Notifications and Transport Security

Version 0.1, December 2026. Status: describes the reference agency node's behaviour. Push delivery is available to implementers but is not yet switched on for tenancy applications, which use pull reads today (see [raia-tenancy-acquisition-protocol.md](raia-tenancy-acquisition-protocol.md) section 5).

## 1. Signed push notifications

When an agency node pushes an A2A task update to a subscriber's callback, it signs the body so the receiver can prove who sent it and that it was not changed.

- **Body:** canonical JSON (RFC 8785 JCS), so sender and receiver hash the same bytes.
- **Signature:** a *detached* JWS (`header..signature`), algorithm `ES256` (P-256), sent in the `X-A2A-Signature` header. The protected header carries:
  - `kid`, the signing key;
  - `jku`, the URL of the sender's JWKS;
  - `timestamp` (ISO 8601);
  - `nonce` (UUID).
- **Keys:** the push-signing key must not be the agent-card signing key. A sender refuses to sign if the two keys share an RFC 7638 thumbprint. Public keys are published at the sender's `/.well-known/jwks.json`, and duplicate `kid`s are refused.
- **Other headers:** `Content-Type` and `A2A-Version`.

### Verifying a push (receiver)

1. Fetch the JWKS from `jku`, but only from the sender's own host, and select the key by `kid`.
2. Re-attach the received body (canonicalised) as the JWS payload and verify the `ES256` signature.
3. Reject a `timestamp` outside a short window (a few minutes), and reject any `nonce` already seen in that window.
4. Treat the signature as proof of origin only. Act on the update under your own rules.

## 2. Where a node will deliver

Before delivering to a callback, the sender checks all of the following. Any failure refuses delivery:

| Check | Rule |
|---|---|
| Scheme and port | `https` only, port 443 only, no user info in the URL. |
| Address | The host must resolve only to public addresses. Loopback, private, link-local and metadata ranges are blocked, for IPv4 and IPv6. |
| DNS pinning | The connection uses the address that was checked, so a second lookup cannot redirect it to a private address (DNS rebinding). TLS still verifies against the hostname. |
| Self | A node never delivers to its own host. |
| Registry | The callback host must match the card host of a registry entry that passes the trust rule `domain_verified OR (signature_verified AND is_healthy)` (see [raia-agent-registry.md](raia-agent-registry.md)). If an agent id is expected, the entry must match it. |

## 3. Retries

Delivery is retried on failure at 0 s, 30 s, 2 min, 10 min, 1 h, 6 h and 24 h, then stops. A signing failure is permanent and is not retried. Receivers must treat deliveries as at-least-once and de-duplicate by task id and state.

## 4. Service-to-service calls

Some calls between a portal node and an agency node are internal doors, not public ones: an enquiry forward, and an application intake or status read. They are authenticated with a credential the two nodes share out of band, checked in constant time, and:

- the credential is attached **only** when the target is the agency node's own origin, never to a URL taken from listing data;
- redirects are refused while it is attached, because an HTTP client would carry the header across a cross-origin redirect;
- an agency node with no credential configured refuses the call (fails closed) rather than accepting it unauthenticated.

External agents never use these doors. They use the portal's open A2A and MCP skills, which apply their own throttles and write controls.

## 5. Personal data in transit

- Contact details travel only in the intake document, over TLS, and are encrypted at rest on arrival (L1, [SECURITY.md](../SECURITY.md) section 2).
- Status reads and push updates carry stages, never contact details, offer terms or check results.
- Identity, referencing and payment data never cross from an agency node to a portal node.
