#!/usr/bin/env python3
"""PreToolUse hook: asks for confirmation before a shell command that can reach production or rewrite shared history.

A reminder with a prompt, not a security boundary. Pushing to main deploys the live site (Cloudflare Workers Builds).
"""
import json, re, subprocess, sys


def branch(cwd):
    try:
        return subprocess.run(["git", "branch", "--show-current"], cwd=cwd or None, capture_output=True, text=True, timeout=5).stdout.strip()
    except Exception:
        return ""


def reason(command, current):
    for part in re.split(r"&&|\|\||[;|\n]", command):
        m = re.search(r"\bgit\b(?:\s+-[cC]\s+\S+)*\s+push\b(.*)", part)
        if m:
            args = m.group(1).split()
            refs = [a for a in args if not a.startswith("-")][1:]
            if any(a in ("-f", "--mirror", "--all") or a.startswith("--force") for a in args) or any(r.startswith("+") for r in refs):
                return "Force or bulk push: this can rewrite history shared with Lovable and other sessions."
            targets = [r.split(":")[-1].removeprefix("refs/heads/") for r in refs] or [current]
            if any((current if t == "HEAD" else t) == "main" for t in targets):
                return "Push to main: this deploys to the live site. It needs the owner's explicit approval."
        if re.search(r"\bwrangler\b.*\b(deploy|publish|delete|rollback|secret)\b|\bnitro\s+deploy\b", part):
            return "Direct Cloudflare change: production deploys go through main."
        if re.search(r"\bdrizzle-kit\s+(push|migrate|drop)\b|\bsupabase\s+(db\s+(push|reset)|migration\s+up)\b", part):
            return "Database schema change outside the documented process (docs/architecture/database.md)."
        if re.search(r"\bgh\b.*\bpr\s+merge\b|\bgh\s+api\b.*/(merge|merges)\b", part):
            return "Merging a pull request into main deploys to the live site."
    return None


if __name__ == "__main__":
    try:
        data = json.load(sys.stdin)
        why = reason(data.get("tool_input", {}).get("command", ""), branch(data.get("cwd")))
    except Exception as e:  # never block work because of a bug here
        print(f"guard-bash: {e}", file=sys.stderr)
        sys.exit(0)
    if why:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "ask", "permissionDecisionReason": why}}))
