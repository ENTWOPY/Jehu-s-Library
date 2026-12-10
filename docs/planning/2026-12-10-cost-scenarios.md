# Cost scenarios for Jehu's Library
Created: 2026-12-10
Status: estimates for comparison, not a quote or provider commitment.
Currency: USD; taxes, currency conversion and existing AI subscriptions excluded. No AUD conversion is assumed.

## Workload assumptions
2–3 hours/week is approximately 8.7–13 hours/month. At 150 words/minute, that is 78,000–117,000 words. Assuming six characters per word including spaces gives approximately 0.47–0.70 million characters/month of NEW narration. Actual punctuation, markup, retries, voice changes and reading speed change billing. Use 0.50–0.85 million characters as a planning envelope with some overhead.
Listening again to stored audio requires delivery but no new TTS generation. Imported recordings also avoid generation.

At 64 kbps: 28.8 MB/audio-hour, approximately 0.25–0.375 GB of new audio/month, or 3–4.5 GB/year if retained. At 32 kbps, halve those figures subject to acceptable quality. PDFs, images, duplicate voices, source recordings, backups and trial generations are additional.
Thus the owner's listening-driven audio growth is modest. Generating thousands of books upfront is a different workload and is not proposed.

## Published TTS example: Google Cloud Text-to-Speech
Source checked: https://cloud.google.com/text-to-speech/pricing
The page requires enabling billing and says usage over the free character allowance is automatically charged. These Cloud TTS allowances are separate from Google AI Plus and Gemini CLI.

| Voice family | Published monthly free characters | Listed rate beyond allowance / million characters | 0.50–0.85M cost with no free allowance |
|---|---:|---:|---:|
| Standard / WaveNet | 4 million | $4 | $2.00–$3.40 |
| Neural2 | 1 million | $16 | $8.00–$13.60 |
| Chirp 3 HD | 1 million | $30 | $15.00–$25.50 |

At the stated usage envelope, these published allowances could cover generation for $0 in an otherwise eligible account with allowance remaining. This is not a promise of permanently free service. Other account usage and generated-ahead material count too. Voice quality has not been auditioned; a price tier does not prove which voice the owner prefers.
Example at 1.5M characters/month: Neural2 is roughly $8 and Chirp 3 HD $15 after their 1M allowance; Standard/WaveNet remain within the listed 4M allowance.
Check output storage/download rights, account eligibility, request limits and pricing again before activation. Configure application-side caps and bounded retries; budget alerts are not hard caps.

## Storage example: Cloudflare R2 Standard
Source: https://developers.cloudflare.com/r2/pricing/
Verified via the official documentation repository because the rendered site returned 403:
https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/r2/pricing.mdx

Published monthly included quantities: 10 GB-month, 1M Class A operations, 10M Class B operations; direct R2 egress is free. Other services in the delivery path can charge.
Documentation announces $0.015/GB-month before the transition and $0.0185 for new/re-subscribed pay-as-you-go customers starting 2027-01-01; existing pre-2027 subscriptions transition 2027-03-15. Use the higher $0.0185 for forward planning.
At steady 100 GB stored, approximately 90 billable GB-month costs $1.67/month for storage alone, before rounding and request overages. At 400 GB, approximately $7.22/month. Account-wide usage matters. This is an example, not a selected provider.

Database/backup storage and request usage must also be accounted for. Thousands of original PDFs could dominate storage; their actual size is unknown. Avoid routing all audio through metered application compute unnecessarily.

## Hosting and discussion
- A static/free frontend alone cannot run the planned Codex subprocess or conversion worker.
- Reserve an illustrative $5–$15/month for a small process-capable backend with lightweight metadata storage; this is an unsourced planning allowance, NOT a verified provider quote or capacity guarantee. The attempted hosting-pricing fetch returned 403. Conversion and agent-runtime memory tests may require more.
- Additional managed database, backups, domain registration, traffic proxies or burst processing are not included in that allowance.
- Existing ChatGPT subscription: potentially $0 incremental inference within its included Codex allowance; subscription payment itself still exists. Limits and integration behavior remain to be tested.
- API alternative: cost depends on provider/model, context size and number of fresh questions. Saved-answer reuse reduces calls. Formula: input tokens / 1M * input rate + output tokens / 1M * output rate. Do not invent a monthly amount before choosing a model and discussion workload.
- A local-model route trades API bills for host availability, hardware and electricity; it is not a free universal fallback.

## Scenario comparison
| Scenario | Incremental monthly estimate | What it means |
|---|---|---|
| Free experiment | Potentially $0 within available trials/allowances | Good for limited tests; a continuously available subprocess host is not yet secured at $0 |
| Small hosted app using TTS allowances | Illustrative $5–$15, plus any backup/database/domain extras | Assumes hosting fits the allowance, storage/requests stay in free tiers and existing subscription covers discussion |
| Hosted app with basic TTS, without a generation allowance | Illustrative $7–$19 plus extras | Hosting allowance + Standard/WaveNet generation envelope |
| Hosted app with natural-voice candidates, without generation allowance | Illustrative $13–$41 plus extras | Hosting allowance + Neural2/Chirp generation envelope; quality and capacity untested |

These are conditional scenarios, not all-inclusive guaranteed totals. Published TTS allowances may make natural voice testing substantially cheaper than the no-allowance scenarios.
One-time book conversion consumes compute and setup effort; no commercial OCR budget is assumed because scans are deferred. Importing a large collection or storing duplicate narrations changes the estimate.

## Recommendation
Audition Standard/WaveNet, Neural2 and Chirp English voices using authorized sample text; compare actual billed usage and preparation time. Measure backend footprint. Obtain the final hosting/storage quote, then ask the owner to choose a spending ceiling. Do not sign up for a paid service merely to validate this document.
