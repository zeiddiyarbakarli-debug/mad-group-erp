#!/usr/bin/env python3
"""Checks an agent handoff (JSON) against the contract in docs/architecture/agents.md. Exit 1 on any violation."""
import json, pathlib, re, sys

AGENTS = {p.stem for p in (pathlib.Path(__file__).resolve().parents[3] / "agents").glob("*.md")}
STATUS = {"verified", "computed", "needs_confirmation"}


def check(h):
    bad = []
    for key, kind in (("task", str), ("from", str), ("to", str), ("findings", list), ("open_questions", list), ("artifacts", list)):
        if not isinstance(h.get(key), kind):
            bad.append(f"{key}: missing or not a {kind.__name__}")
    for key in ("from", "to"):
        if isinstance(h.get(key), str) and h[key] not in AGENTS | {"user"}:
            bad.append(f"{key}: unknown agent {h[key]!r}")
    findings = h.get("findings") if isinstance(h.get("findings"), list) else []
    for i, f in enumerate(findings):
        if not isinstance(f, dict) or not f.get("claim"):
            bad.append(f"findings[{i}]: no claim")
            continue
        if f.get("status") not in STATUS:
            bad.append(f"findings[{i}]: status must be one of {', '.join(sorted(STATUS))}")
        elif f["status"] != "needs_confirmation" and not f.get("source"):
            bad.append(f"findings[{i}]: {f['status']} without a source")
        if "price" in f and not (f.get("currency") in ("USD", "SYP") and f.get("source") and re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(f.get("date")))):
            bad.append(f"findings[{i}]: a price needs currency (USD or SYP), source and date (YYYY-MM-DD)")
    if any(isinstance(f, dict) and f.get("status") == "needs_confirmation" for f in findings) and not h.get("open_questions"):
        bad.append("open_questions: empty although a finding needs confirmation")
    return bad


if __name__ == "__main__":
    problems = check(json.load(open(sys.argv[1], encoding="utf-8") if len(sys.argv) > 1 else sys.stdin))
    print("\n".join("INVALID " + p for p in problems) or "HANDOFF OK")
    sys.exit(bool(problems))
