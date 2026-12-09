# RAIA Protocol Sample Payloads

This directory contains valid example payloads demonstrating the RAIA Protocol JSON schemas.

## Payload Files

- [property.example.json](property.example.json) - public property card
- [agent.example.json](agent.example.json) - discovery card (/.well-known/raia.json)
- [enquiry-l0-l3.example.json](enquiry-l0-l3.example.json) - full L0-L3 enquiry envelope
- [viewing.example.json](viewing.example.json) - viewing request with three proposed slots (`PROPOSED`)
- [viewing-confirmed.example.json](viewing-confirmed.example.json) - estate agent confirms one slot (`CONFIRMED`)
- [search-request.example.json](search-request.example.json) - `search_properties` parameters
- [search-response.example.json](search-response.example.json) - `search_properties` result
- [application-intake.example.json](application-intake.example.json) - lettings offer forwarded from a portal node to the agency intake
- [application-status.example.json](application-status.example.json) - stage read back by the portal node (stage only)
- [invalid/](invalid/) - payloads every node must reject; CI fails if any of them validates
