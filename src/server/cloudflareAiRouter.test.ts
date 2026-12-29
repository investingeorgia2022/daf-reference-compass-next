import { describe, expect, it, vi } from 'vitest';
import { CLOUDFLARE_TORAH_MODEL, resolveCloudflareAiBinding, runCloudflareAiCompletion } from './cloudflareAiRouter';
import { normalizeProviderPreference } from '../features/torahAi/torahAiTypes';
import { resolveTorahProvider } from './torahAiStream';

describe('Cloudflare Workers AI free fallback adapter', () => {
  it('normalizes paid OpenAI selection back to automatic free routing', () => {
    expect(normalizeProviderPreference('openai')).toBe('auto');
    expect(normalizeProviderPreference('gemini')).toBe('gemini');
  });
  it('resolves only a runtime AI binding with a callable run method', () => {
    expect(resolveCloudflareAiBinding(undefined)).toBeNull();
    expect(resolveCloudflareAiBinding({ AI: {} })).toBeNull();
    const binding = { run: vi.fn(async () => ({ response: 'ok' })) };
    expect(resolveCloudflareAiBinding({ AI: binding })).toBe(binding);
  });

  it('uses the configured open model with non-streaming chat completion arguments', async () => {
    const run = vi.fn(async () => ({ response: 'Verified answer.' }));
    const result = await runCloudflareAiCompletion({
      binding: { run },
      messages: [
        { role: 'system', content: 'Be accurate.' },
        { role: 'user', content: 'Explain the source.' },
      ],
    });
    expect(result).toEqual({ text: 'Verified answer.', model: CLOUDFLARE_TORAH_MODEL });
    expect(run).toHaveBeenCalledWith(CLOUDFLARE_TORAH_MODEL, {
      messages: [
        { role: 'system', content: 'Be accurate.' },
        { role: 'user', content: 'Explain the source.' },
      ],
      stream: false,
      max_tokens: 2800,
      temperature: 0.2,
    });
  });

  it('accepts OpenAI-compatible response shapes', async () => {
    const result = await runCloudflareAiCompletion({
      binding: { run: async () => ({ choices: [{ message: { content: 'Compatible response.' } }] }) },
      model: '@cf/example/model',
      messages: [{ role: 'user', content: 'Hi' }],
    });
    expect(result).toEqual({ text: 'Compatible response.', model: '@cf/example/model' });
  });

  it('fails closed on empty model output', async () => {
    await expect(runCloudflareAiCompletion({
      binding: { run: async () => ({ response: '' }) },
      messages: [{ role: 'user', content: 'Hi' }],
    })).rejects.toThrow('Cloudflare AI returned an empty response.');
  });
  it('selects Cloudflare Workers AI when Gemini is unavailable', () => {
    const binding = { run: vi.fn(async () => ({ response: 'free fallback' })) };
    const provider = resolveTorahProvider(
      new Request('https://daf.linguavision.net/api/torah/ask'),
      'gemini',
      { AI: binding, ALLOW_BYOK: 'false' },
    );
    expect(provider.provider).toBe('cloudflare');
    expect(provider.cloudflareAi).toBe(binding);
  });

  it('never selects a configured paid OpenAI key in free automatic mode', () => {
    const binding = { run: vi.fn(async () => ({ response: 'free fallback' })) };
    const provider = resolveTorahProvider(
      new Request('https://daf.linguavision.net/api/torah/ask'),
      'gemini',
      { AI: binding, OPENAI_API_KEY: 'must-not-be-used', ALLOW_BYOK: 'false' },
    );
    expect(provider.provider).toBe('cloudflare');
  });

});