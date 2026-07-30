"""Stdio translation worker: newline-delimited JSON requests on stdin,
responses on stdout. Spawned and owned by server.js — no port, no daemon.

Requests:  {"id": 1, "op": "langs"}
           {"id": 2, "op": "translate", "q": "...", "source": "en", "target": "zh"}
Responses: {"id": 1, "langs": ["en", "zh", ...]}
           {"id": 2, "translatedText": "..."}
           {"id": n, "error": "..."}

Argos pivots non-English pairs through English internally, which suits this
application perfectly.
"""

import json
import sys

import argostranslate.translate


def handle(request: dict) -> dict:
    op = request.get("op")
    if op == "langs":
        langs = sorted({l.code for l in argostranslate.translate.get_installed_languages()})
        return {"langs": langs}
    if op == "translate":
        text = argostranslate.translate.translate(request["q"], request["source"], request["target"])
        return {"translatedText": text}
    return {"error": f"unknown op: {op}"}


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        request = json.loads(line)
        try:
            response = handle(request)
        except Exception as err:  # noqa: BLE001 — every failure goes back over the wire
            response = {"error": str(err)}
        response["id"] = request.get("id")
        print(json.dumps(response), flush=True)


if __name__ == "__main__":
    main()
