# Build note: AI connection architecture
Created: 2026-12-08
Status: design direction, not implemented or account-tested.

## Confirmed scope
English only for initial reading and narration. Passage discussion ships in the first usable version: selected/current audio passage plus nearby context, open questions and preset prompts. Whole-book retrieval and standalone smartwatch playback follow later.

Connection preference:
1. AI subscriptions, across eligible providers.
2. API connections.
3. Local LLMs.

This order is a product preference, not automatic fallback permission or a requirement to implement all providers on day one.

## Shared architecture
Reader/audio player -> discussion service -> provider adapter -> selected model.
The discussion service constructs context using stable book and passage identifiers, keeps portable conversation history, and streams responses to the UI. Provider-specific session identifiers remain separate from application conversation identifiers.

Define a small adapter boundary for connection status, available capabilities/models, starting/continuing a response, cancellation, and normalized errors. Authentication and quota reporting vary by provider and must remain optional capabilities rather than assumed universal features.

Persist connection kind, provider, model, endpoint reference, and credential reference. Keep secrets outside the repository and out of browser bundles. Do not depend on a provider's conversation store as the only copy of discussion history.

## 1. Subscription-backed connections
### Initial candidate: official Codex app-server
Host a private backend that launches Codex and uses its documented default stdio transport. The browser communicates only with our authenticated backend. Codex manages ChatGPT sign-in and token renewal; device-code authentication is documented for remote hosts.
Requires process-capable hosting and protected persistent credential storage, not static hosting alone. Expose only discussion operations; disable or constrain unrelated agent tools and isolate the runtime. Do not expose the raw agent server publicly.

Use the account's available models and allowance. Subscription use can compete with other Codex usage. Show reconnect and limit-reached states. This does not provide TTS access.

### Other subscriptions
Add separate adapters only after verifying the provider's documented authentication, eligible plan, intended integration use, quotas, and remote-host behavior. A consumer subscription is not a universal inference API.
Gemini CLI documents Google sign-in, but its currently reviewed subscription tier documentation excludes Google AI Plus and names Pro/Ultra. Free individual CLI access is distinct from a paid-plan entitlement. Do not promise Google AI Plus integration.
Claude and other subscription routes remain unverified; do not assume Hermes support establishes provider authorization or compatibility for this app.

### Validation gate
Before committing to this connection: test user login, model access, an English passage discussion, follow-up context, latency, usage reporting, restart/renewal behavior, and loss of access. Confirm applicable integration terms. Documentation establishes a technical route; it does not prove this account or deployment works.

## 2. API connections
Implement provider-specific API adapters as needed: OpenAI, Gemini, NVIDIA NIM, or another selected provider. An OpenAI-compatible endpoint can share transport code where compatible, but authentication, models, limits, streaming and errors still differ.
Use server-held credentials for hosted access. Support cancellation, bounded context, response limits, rate-limit backoff and clear allowance/billing status. Do not automatically retry partial responses indefinitely or silently spend credits.
A configured API can be an explicitly chosen fallback. Failover that changes cost or sends passages to another provider requires prior user configuration or a prompt.

## 3. Local LLM connections
Future routes:
- Self-host the application backend beside Ollama or another local model server.
- Connect a hosted backend to a user-controlled model host through a secured private connection.
- Evaluate a local companion bridge if the above do not fit.
A hosted backend's localhost is the server, not the user's PC. The model host must be awake and reachable. Direct browser connections require separate CORS/HTTPS/network validation and are not the default design.
In-browser inference is a different optional future implementation with device/model-download constraints, not equivalent to connecting to Ollama.
A local model route is optional and must not reintroduce mandatory PC preparation for normal phone usage.

## Failure and portability rules
Normalize: disconnected, login expired, quota exhausted, rate limited, model unavailable, network interrupted, cancelled.
Keep drafts and completed messages. Let the user retry or select an already configured connection. Show the actual provider/model used; no silent paid fallback.
Book files, converted text, playback, and downloaded narration must remain usable when the discussion connection fails.
Keep TTS generation/storage/playback behind separate interfaces. Discussion-provider changes must not force audio regeneration.

## Delivery sequence
1. Test the Codex subscription candidate.
2. Implement one working discussion adapter and the shared interface.
3. Add an API alternative when useful.
4. Add local model access later.
If the initial candidate fails validation, use an agreed API alternative without changing the reader/discussion UI.

## Sources checked 2026-12-08
- https://developers.openai.com/codex/app-server/
- https://developers.openai.com/codex/auth/
- https://developers.openai.com/codex/pricing/
- https://geminicli.com/docs/get-started/authentication/
- https://geminicli.com/docs/resources/quota-and-pricing/
