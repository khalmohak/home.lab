// OpenAI chat-completions client. Uses plain fetch so we don't pull the heavy
// `openai` npm package — the chat-completions surface is small and stable.
// Configurable base URL means this also works with OpenRouter, Azure OpenAI,
// or a local proxy (Ollama, llama.cpp) that speaks the OpenAI protocol.

import { settingValue } from './settings.service.js';
import { HttpError }    from '../lib/errors.js';

export async function chatCompletion({ messages, model, temperature = 0.3, max_tokens, tools }) {
  const apiKey  = settingValue('openai.api_key');
  if (!apiKey)  throw HttpError.badRequest('openai.api_key not configured — set it on the Settings page');
  const baseUrl = (settingValue('openai.base_url') || 'https://api.openai.com/v1').replace(/\/$/, '');
  const chosenModel = model || settingValue('openai.default_model') || 'gpt-4o';

  const body = { model: chosenModel, messages, temperature };
  if (max_tokens) body.max_tokens = max_tokens;
  if (tools)      body.tools = tools;

  let res;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type':  'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw HttpError.upstream(`network error reaching ${baseUrl}: ${err.message}`);
  }

  const text = await res.text();
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw HttpError.upstream(`non-JSON response from openai: ${text.slice(0, 200)}`); }

  if (!res.ok) {
    const msg = parsed?.error?.message || `openai ${res.status}`;
    throw HttpError.upstream(`openai: ${msg}`);
  }
  return parsed;
}
