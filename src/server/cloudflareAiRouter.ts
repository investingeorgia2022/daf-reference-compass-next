/**
 * Cloudflare Workers AI adapter. Uses the Worker AI binding (no browser key and
 * no third-party API secret). The binding is only available in the Cloudflare runtime.
 */
export interface CloudflareAiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export const CLOUDFLARE_TORAH_MODEL = '@cf/openai/gpt-oss-20b';

export function resolveCloudflareAiBinding(runtimeEnv?: unknown): CloudflareAiBinding | null {
  if (!runtimeEnv || typeof runtimeEnv !== 'object') return null;
  const binding = (runtimeEnv as Record<string, unknown>)['AI'];
  if (!binding || typeof binding !== 'object') return null;
  const run = (binding as { run?: unknown }).run;
  return typeof run === 'function' ? (binding as CloudflareAiBinding) : null;
}

export async function runCloudflareAiCompletion(params: {
  binding: CloudflareAiBinding;
  model?: string | undefined;
  messages: Array<{ role: string; content: string }>;
  maxTokens?: number | undefined;
}): Promise<{ text: string; model: string }> {
  const model = params.model || CLOUDFLARE_TORAH_MODEL;
  const raw = await params.binding.run(model, {
    messages: params.messages,
    stream: false,
    max_tokens: params.maxTokens ?? 2800,
    temperature: 0.2,
  });

  if (typeof raw === 'string' && raw.trim()) return { text: raw.trim(), model };
  if (!raw || typeof raw !== 'object') throw new Error('Cloudflare AI returned an empty response.');
  const result = raw as {
    response?: unknown;
    choices?: Array<{ message?: { content?: unknown } }>;
    result?: { response?: unknown };
  };
  const candidate =
    (typeof result.response === 'string' ? result.response : '') ||
    (typeof result.result?.response === 'string' ? result.result.response : '') ||
    (typeof result.choices?.[0]?.message?.content === 'string'
      ? result.choices[0].message.content
      : '');
  if (!candidate.trim()) throw new Error('Cloudflare AI returned an empty response.');
  return { text: candidate.trim(), model };
}
