# RAIA Samples

Copy-and-run examples for implementers who want to test RAIA quickly without a live registry account.

## 1. Start the Mock Registry

```bash
node samples/mock-registry-server.mjs
```

The mock server listens on:

```text
http://localhost:8787/api/raia/v0.2
```

It implements:

- `POST /properties/search`
- `GET /properties/{raia_id}`
- `GET /agents/{raia_id}/verify`
- `POST /enquiries/viewings`
- `POST /consent-tokens`

## 2. Run the JavaScript Demo

In another terminal:

```bash
node samples/http-client-demo.mjs
```

## 3. Run the Python Demo

```bash
python samples/python-client-demo.py
```

## 4. Point the MCP Server at the Mock Registry

```bash
cd mcp
npm ci
npm run build
$env:RAIA_REGISTRY_BASE_URL="http://localhost:8787/api/raia/v0.2"
$env:RAIA_REGISTRY_API_KEY="dev-key"
$env:RAIA_AGENT_ID="org-gb-example"
npm start
```

On macOS/Linux, use `export RAIA_REGISTRY_BASE_URL=...` instead of `$env:...`.

## Copy-Paste Payloads

- [agent.example.json](agent.example.json) - public `/.well-known/raia.json` discovery card (the legacy `/.well-known/raia-agent.json` path is a deprecated 308 redirect)
- [enquiry-l0-l3.example.json](enquiry-l0-l3.example.json) - full L0-L3 enquiry envelope
- [viewing.example.json](viewing.example.json) - viewing request with three proposed slots (`PROPOSED`)
- [viewing-confirmed.example.json](viewing-confirmed.example.json) - estate agent confirms one slot (`CONFIRMED`)
- [property.example.json](property.example.json) - public property card, as `get_property` returns it
- [search-request.example.json](search-request.example.json) - `search_properties` parameters
- [search-response.example.json](search-response.example.json) - `search_properties` result
- [application-intake.example.json](application-intake.example.json) - lettings offer forwarded from a portal node to the agency intake
- [application-status.example.json](application-status.example.json) - stage read back by the portal node (stage only)
- [invalid/](invalid/) - payloads every node must reject; CI fails if any of them validates
