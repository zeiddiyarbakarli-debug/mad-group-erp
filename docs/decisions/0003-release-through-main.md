# 0003: Release only through `main`, with approval

Date: 2026-12-22. Status: accepted (requested by the owner in the environment setup brief).

## Context

Cloudflare builds and deploys every push to `main`. The branch has no protection on GitHub, there is no CI, and Lovable also commits to it.

## Decision

- Work happens on branches. Significant changes use a pull request.
- Nobody pushes or merges to `main` without the owner's explicit approval.
- `.claude/hooks/guard-bash.py` asks for confirmation before pushes to `main`, force pushes, direct Cloudflare deploys, schema pushes and pull request merges.
- `.claude/settings.json` asks before Supabase tools that can write, and blocks edits to generated code and migration folders.

## Consequences

- The hook is a reminder inside Claude Code, not protection. Real protection needs a branch rule on GitHub, which only the owner can set. A strict rule may block Lovable's sync, so test it.
- Rollback: revert through `main`, or restore an earlier Worker version in the Cloudflare dashboard. Database changes need their own reverse script.
