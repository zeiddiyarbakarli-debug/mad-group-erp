# 0010: Add NVIDIA Nemotron 3 Ultra as an opt-in engine

Date: 2026-12-24. Status: implemented on `feature/nvidia-nemotron3-provider`; not deployed or approved for confidential project data.

## Decision

Add NVIDIA Nemotron 3 Ultra to the existing MAD AI Gateway as an optional OpenAI-compatible provider. Do not change the agent's provider abstraction or the existing Anthropic, OpenRouter, OpenAI, Gemini, Groq, or Ollama engines.

- Endpoint: `https://integrate.api.nvidia.com/v1`
- Model: `nvidia/nemotron-3-ultra-550b-a55b`
- Secret: `NVIDIA_API_KEY`, server-side only.
- Cost: configured as `MAD_NVIDIA_PRICE=0/0` only for NVIDIA's free hosted endpoint. Do not configure this zero price for paid partner endpoints or self-hosted infrastructure.
- Default tasks: `reasoning review`; no vision or PDF capability.
- The provider stays off unless `MAD_ELIGIBLE_ENGINES` explicitly includes `nvidia`, the API key is present, the model and price are configured, and the general monthly limit exists.
- It is not trusted with confidential data by default. Adding `nvidia` to `MAD_CONFIDENTIAL_ENGINES` is a separate owner decision after reviewing NVIDIA's applicable service terms and data handling. Until then, the gateway's data-class filter excludes it from MAD ENGINEER's confidential Studio work.
- Hosted endpoint free-tier availability, rate limits and account eligibility must be checked at activation time. Do not assume unlimited free use.
- NVIDIA's hosted model does not support structured response schemas. The adapter rejects requests that require `req.schema` rather than silently ignoring the schema. Tool calling is supported by the model; it still needs a real-key integration test before approval.
- Reasoning is enabled with medium effort to limit unnecessary token consumption. The endpoint is text-only.

## Configuration (only after the owner has approved activation)

```dotenv
NVIDIA_API_KEY=<server-side NVIDIA API key>
MAD_NVIDIA_MODEL=nvidia/nemotron-3-ultra-550b-a55b
MAD_NVIDIA_PRICE=0/0
MAD_NVIDIA_TASKS=reasoning review
MAD_ELIGIBLE_ENGINES=<existing approved provider IDs plus nvidia>
```

Do not add `nvidia` to `MAD_CONFIDENTIAL_ENGINES` until the owner explicitly approves sending confidential project information to NVIDIA. Never put the key in frontend code, repository files, or logs.

## Validation

- Unit tests cover the OpenAI-compatible request shape, model ID, token limit field, reasoning template flags, tool schema forwarding, zero cost, and rejection of structured-output requests.
- These tests use a local mock server and do not call NVIDIA.
- A real NVIDIA smoke test and end-to-end agent run remain pending until an owner-provided key is configured and the free endpoint terms/eligibility are confirmed.

## Rollback

Remove `nvidia` from `MAD_ELIGIBLE_ENGINES` or remove `NVIDIA_API_KEY` to keep the provider off. Revert the provider integration commits to remove the adapter.
