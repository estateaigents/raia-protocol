# Node conformance

`raia_conformance.py` checks that RAIA nodes speak the same contract. Every node
accepts the request in [search-request.json](../schemas/search-request.json),
answers `search_properties` with [search-response.json](../schemas/search-response.json),
and answers `get_property` with a card that validates against
[property.json](../schemas/property.json) and nothing else.

```bash
pip3 install 'jsonschema[format-nongpl]'

# Offline: samples/*.json must pass, samples/invalid/*.json must fail (CI runs this on every PR)
python3 conformance/raia_conformance.py --samples

# Live: the default nodes, or your own A2A endpoint
python3 conformance/raia_conformance.py
python3 conformance/raia_conformance.py --node mynode=https://agent.example.com/api/a2a
```

The live check sends `{"un_locode": "GBLON", "transaction_type": "LETTINGS", "limit": 3}`
as an A2A `message/send` DataPart `{skill, params}`. It validates the result, fetches the
first card with `get_property` and validates it too. It then asks every other node for
that same card and reports any field that disagrees (`transaction_type`, `status`,
`bedrooms`, `asking_rent_pcm`, `asking_price`). Disagreements are WARN lines, because
mirrored data can lag its source.

## Deprecation window

Until 2027-03-31 a node may still send the pre-v0.3 keys `listings` (search) and
`listing` (get_property) beside the canonical result. The check removes them before
validation and prints a WARN. After that date they are no longer removed, so a node
that still sends them fails.

The [Node Conformance](../.github/workflows/node-conformance.yml) workflow runs the
live check every Monday and on demand. It expires on 2027-06-30 unless renewed.
