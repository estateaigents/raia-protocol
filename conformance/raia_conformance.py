#!/usr/bin/env python3
"""RAIA node conformance: one schema set, checked against every node.

Two modes, one validator:

  --samples   offline. Every samples/*.json must validate against its schema and
              every samples/invalid/*.json must FAIL against its schema. CI runs
              this on each pull request.
  (default)   live. Sends the same canonical search_properties request to each
              node over A2A, validates the result against search-response.json,
              fetches the first card with get_property and validates it against
              property.json, then compares that card across nodes.

Schemas are resolved offline by their $id, so $ref "property.json" works without
network access.

Usage:
  python3 conformance/raia_conformance.py --samples
  python3 conformance/raia_conformance.py
  python3 conformance/raia_conformance.py --node example=https://agent.example.com/api/a2a

Exit code 0 when every check passes, 1 otherwise. WARN lines never fail the run.
"""

from __future__ import annotations

import argparse
import datetime as dt
import glob
import json
import os
import sys
import urllib.error
import urllib.request
import uuid

from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry
from referencing.jsonschema import DRAFT202012

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DEFAULT_NODES = {
    "estateaigents": "https://app.estateaigents.com/api/a2a",
    "movehome": "https://movehome.org/api/a2a",
}

# Every node must accept this request exactly as written.
CANONICAL_SEARCH = {"un_locode": "GBLON", "transaction_type": "LETTINGS", "limit": 3}

# Pre-v0.3 result keys a node may still send beside the canonical ones, during a
# fixed window. They are removed before validation and reported as WARN. After
# the date they are no longer removed, so a node still sending them fails.
DEPRECATED_KEYS = {"listings", "listing"}
DEPRECATED_UNTIL = dt.date(2027, 3, 31)

# Fields that must agree when two nodes serve the same raia_id.
COMPARE_FIELDS = ("transaction_type", "status", "bedrooms", "asking_rent_pcm", "asking_price")

failures = 0


def report(level: str, where: str, detail: str) -> None:
    global failures
    if level == "FAIL":
        failures += 1
    print(f"{level:4}  {where}: {detail}")


def load_schemas() -> tuple[dict[str, dict], Registry]:
    by_stem: dict[str, dict] = {}
    resources = []
    for path in sorted(glob.glob(os.path.join(ROOT, "schemas", "*.json"))):
        with open(path, encoding="utf-8") as f:
            schema = json.load(f)
        by_stem[os.path.basename(path)[:-5]] = schema
        if "$id" in schema:
            resources.append((schema["$id"], DRAFT202012.create_resource(schema)))
    return by_stem, Registry().with_resources(resources)


SCHEMAS, REGISTRY = load_schemas()


def errors_for(stem: str, instance: object) -> list[str]:
    validator = Draft202012Validator(SCHEMAS[stem], registry=REGISTRY, format_checker=FormatChecker())
    return [
        f"{e.message} at {'/'.join(str(p) for p in e.absolute_path) or '(root)'}"
        for e in sorted(validator.iter_errors(instance), key=lambda e: list(e.absolute_path))
    ]


def stem_for(path: str) -> str | None:
    base = os.path.basename(path).replace("raia-", "", 1)
    matches = [k for k in SCHEMAS if base.startswith(k + ".") or base.startswith(k + "-")]
    return max(matches, key=len, default=None)


# ── offline: samples ──────────────────────────────────────────────────────────

def check_samples() -> None:
    for path, must_pass in [(p, True) for p in sorted(glob.glob(os.path.join(ROOT, "samples", "*.json")))] + [
        (p, False) for p in sorted(glob.glob(os.path.join(ROOT, "samples", "invalid", "*.json")))
    ]:
        rel = os.path.relpath(path, ROOT).replace(os.sep, "/")
        stem = stem_for(path)
        if not stem:
            if must_pass:
                print(f"SKIP  {rel}: no matching schemas/*.json")
            else:
                report("FAIL", rel, "invalid fixture has no matching schema")
            continue
        with open(path, encoding="utf-8") as f:
            errs = errors_for(stem, json.load(f))
        if must_pass and errs:
            for e in errs:
                report("FAIL", rel, e)
        elif must_pass:
            report("PASS", rel, f"schemas/{stem}.json")
        elif errs:
            report("PASS", rel, f"rejected by schemas/{stem}.json as expected ({len(errs)} error(s))")
        else:
            report("FAIL", rel, f"must fail schemas/{stem}.json but validated")


# ── live: nodes ───────────────────────────────────────────────────────────────

def a2a_call(url: str, skill: str, params: dict) -> tuple[dict | None, str | None]:
    """Send one A2A message/send with a DataPart; return (data, error)."""
    body = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "message/send",
        "params": {
            "message": {
                "role": "user",
                "kind": "message",
                "messageId": str(uuid.uuid4()),
                "parts": [{"kind": "data", "data": {"skill": skill, "params": params}}],
            }
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "raia-conformance/0.3"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            payload = json.load(resp)
    except urllib.error.HTTPError as e:
        return None, f"HTTP {e.code}"
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
        return None, f"no usable response ({e})"

    if "error" in payload:
        return None, f"JSON-RPC error {payload['error'].get('code')}: {payload['error'].get('message')}"
    result = payload.get("result") or {}
    if result.get("kind") == "message":
        parts = result.get("parts", [])
    else:
        state = (result.get("status") or {}).get("state")
        if state != "completed":
            text = " ".join(
                p.get("text", "") for p in ((result.get("status") or {}).get("message") or {}).get("parts", [])
            )
            return None, f"task {state}: {text.strip()[:300]}"
        parts = [p for a in result.get("artifacts", []) for p in a.get("parts", [])]
    for part in parts:
        if part.get("kind") == "data" and isinstance(part.get("data"), dict):
            return part["data"], None
    return None, "no data part in the result"


def strip_deprecated(where: str, data: dict, today: dt.date) -> dict:
    present = sorted(DEPRECATED_KEYS & data.keys())
    if not present or today > DEPRECATED_UNTIL:
        return data
    report("WARN", where, f"deprecated key(s) {', '.join(present)} accepted until {DEPRECATED_UNTIL.isoformat()}")
    return {k: v for k, v in data.items() if k not in DEPRECATED_KEYS}


def check_node(name: str, url: str, today: dt.date) -> dict | None:
    where = f"{name} search_properties"
    data, err = a2a_call(url, "search_properties", CANONICAL_SEARCH)
    if err:
        report("FAIL", where, err)
        return None
    data = strip_deprecated(where, data, today)
    errs = errors_for("search-response", data)
    for e in errs[:20]:
        report("FAIL", where, e)
    if errs:
        return None
    report("PASS", where, f"{data['count']} of {data['total']} card(s) valid")
    if not data["properties"]:
        report("WARN", f"{name} get_property", "search returned no cards, nothing to fetch")
        return None

    raia_id = data["properties"][0]["raia_id"]
    where = f"{name} get_property (first card)"
    card, err = a2a_call(url, "get_property", {"raia_id": raia_id})
    if err:
        report("FAIL", where, err)
        return None
    card = strip_deprecated(where, card, today)
    errs = errors_for("property", card)
    for e in errs[:20]:
        report("FAIL", where, e)
    if errs:
        return None
    report("PASS", where, "card valid")
    return card


def compare_across(nodes: dict[str, str], cards: dict[str, dict], today: dt.date) -> None:
    """The first node's card, fetched from every other node, must say the same thing."""
    if not cards:
        return
    ref_name, ref = next(iter(cards.items()))
    for name, url in nodes.items():
        if name == ref_name:
            continue
        where = f"{name} vs {ref_name} (same card)"
        other, err = a2a_call(url, "get_property", {"raia_id": ref["raia_id"]})
        if err:
            report("WARN", where, f"not served by {name} ({err})")
            continue
        other = strip_deprecated(where, other, today)
        diffs = [f"{f}: {ref.get(f)!r} vs {other.get(f)!r}" for f in COMPARE_FIELDS if ref.get(f) != other.get(f)]
        if diffs:
            report("WARN", where, "; ".join(diffs))
        else:
            report("PASS", where, "same " + ", ".join(COMPARE_FIELDS))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--samples", action="store_true", help="validate samples/ offline (no network)")
    parser.add_argument("--node", action="append", default=[], metavar="NAME=URL", help="A2A endpoint to check (repeatable)")
    args = parser.parse_args()

    req_errs = errors_for("search-request", CANONICAL_SEARCH)
    if req_errs:
        report("FAIL", "canonical request", "; ".join(req_errs))

    if args.samples:
        check_samples()
    else:
        nodes = dict(n.split("=", 1) for n in args.node) if args.node else DEFAULT_NODES
        today = dt.datetime.now(dt.timezone.utc).date()
        cards = {}
        for name, url in nodes.items():
            card = check_node(name, url, today)
            if card is not None:
                cards[name] = card
        compare_across(nodes, cards, today)

    print(f"\n{'FAIL' if failures else 'PASS'}: {failures} failure(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
