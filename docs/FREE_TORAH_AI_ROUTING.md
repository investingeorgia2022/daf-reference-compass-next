# Free Torah AI provider routing

The public Torah AI chat uses a free-first route:

1. Gemini server key (if configured and available).
2. Cloudflare Workers AI binding as the automatic fallback.
3. If both free capacities are unavailable, return a retry-later error. There is no automatic OpenAI API or other paid-provider fallback.

## Cloudflare setup

The Worker config declares the AI binding:

```json
"ai": { "binding": "AI" }
```

The selected model is @cf/openai/gpt-oss-20b, called through env.AI.run(). No user-facing API key is needed. The binding is resolved only server-side and is never exposed to the browser. For complex halachic questions, deep-study, structured-study, and opinion-comparison modes, the router first tries Gemini Pro on the free tier, expands retrieval to 12 verified passages, and allows a larger answer budget; it then falls back through Gemini Flash models and finally Workers AI.

## Cost boundary

Cloudflare documents a free allocation of 10,000 Neurons per day. On a Workers Free account, requests beyond the free allocation fail rather than continuing as paid usage. On a Workers Paid account, usage above the allocation can be billed. Confirm the Cloudflare account plan and configure a $0 spending limit / usage alert before enabling this for production users. The application itself never retries through a paid API provider.

Gemini free-tier quotas are project- and model-dependent. Provider limits can change, and neither provider guarantees unlimited free inference.

## Halachic accuracy boundary

The model provider is only the text-generation engine. Retrieval-first Sefaria/local-corpus lookup, citation validation, exact-quote checks, source attribution, and insufficient-evidence handling remain in the existing Torah AI pipeline. Cloudflare fallback does not get permission to invent or cite sources that were not retrieved and verified.