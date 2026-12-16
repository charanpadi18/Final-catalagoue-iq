/*
AI provider abstraction (frontend side).

All generation calls go through `generateSuggestions`, which talks to the
server-side edge function where the provider key lives. The frontend
never sees provider credentials, and it never fabricates suggestions: if
the server reports the provider is not configured, that state is
surfaced honestly to the UI.
*/

import { supabase } from './supabase';

export interface SuggestionDraft {
  field: string;
  original_value: string | null;
  proposed_value: string;
  reason: string;
  evidence: Record<string, unknown>;
  confidence: 'high' | 'medium' | 'low';
  benefit: string;
  missing_info: string[];
}

export interface GenerateRequest {
  workspaceId: string;
  productIds: string[];
  tone: string;
  language: string;
  customInstructions: string;
}

export interface GenerateResponse {
  ok: boolean;
  error?: string;
  code?: 'provider_not_configured' | 'rate_limited' | 'upstream_error' | 'invalid_request';
  suggestions?: {
    productId: string;
    drafts: SuggestionDraft[];
  }[];
  provider?: string | null;
}

async function getAuthHeaders(): Promise<Record<string, string> | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  return {
    Authorization: `Bearer ${token}`,
    apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
    'Content-Type': 'application/json',
  };
}

export async function generateSuggestions(req: GenerateRequest): Promise<GenerateResponse> {
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-suggest`;
  const headers = await getAuthHeaders();
  if (!headers) {
    return {
      ok: false,
      code: 'invalid_request',
      error: 'You must be signed in to generate AI suggestions.',
    };
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(req),
    });
    if (!res.ok && res.status !== 400 && res.status !== 429 && res.status !== 503) {
      return { ok: false, code: 'upstream_error', error: `Request failed with status ${res.status}.` };
    }
    const body = await res.json();
    if (!body || typeof body !== 'object' || !('ok' in body)) {
      return { ok: false, code: 'upstream_error', error: 'Unexpected response from the AI service.' };
    }
    return body as GenerateResponse;
  } catch {
    return {
      ok: false,
      code: 'upstream_error',
      error: 'Could not reach the AI service. Check your connection and try again.',
    };
  }
}

export async function checkAiStatus(): Promise<{ configured: boolean; provider: string | null }> {
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-suggest`;
  const headers = await getAuthHeaders();
  if (!headers) {
    return { configured: false, provider: null };
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ statusOnly: true }),
    });
    if (!res.ok) {
      return { configured: false, provider: null };
    }
    const body = await res.json();
    return { configured: !!body?.configured, provider: body?.provider ?? null };
  } catch {
    return { configured: false, provider: null };
  }
}
