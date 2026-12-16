// Edge function: ai-suggest
// Generates AI repair suggestions for products using a pluggable provider.
// The provider API key lives only here (server-side secret), never in the app.

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface SuggestionDraft {
  field: string;
  original_value: string | null;
  proposed_value: string;
  reason: string;
  evidence: Record<string, unknown>;
  confidence: 'high' | 'medium' | 'low';
  benefit: string;
  missing_info: string[];
}

const SYSTEM_PROMPT = `You are a product data specialist for e-commerce feeds.

STRICT RULES — violating these is a failure:
- NEVER invent or guess GTINs, MPNs, certifications, ingredients, dimensions, materials, prices, availability, or any product specification not present in the provided source data.
- NEVER fabricate product features or claims.
- If source information is insufficient to improve a field, return a draft with proposed_value equal to the original and list the missing information in missing_info.
- Base every proposed value strictly on the source product data provided.

For each product, you may improve: title, description. Only propose changes for those fields. Return STRICT JSON:
{"suggestions":[{"productId":"<id>","drafts":[{"field":"title","original_value":"...","proposed_value":"...","reason":"...","evidence":{},"confidence":"high|medium|low","benefit":"...","missing_info":[]}]}]}`;

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const {
      data: { user },
    } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
    if (!user) return jsonRes({ ok: false, error: 'Not authenticated.' }, 401);

    const body = await req.json().catch(() => ({}));

    // Provider configuration check (shared status + generate paths)
    // The provider NAME is a plain label (e.g. "google_gemini"); the key is
    // read only here and never echoed back in any response.
    const providerKey = Deno.env.get('GEMINI_API_KEY') ?? Deno.env.get('AI_PROVIDER_API_KEY');
    const providerName = Deno.env.get('AI_PROVIDER') ?? 'google_gemini';

    if (body.statusOnly) {
      // Safe status only: never include the key or any key-like value.
      return jsonRes({ configured: !!providerKey, provider: providerName });
    }

    if (!providerKey) {
      return jsonRes(
        {
          ok: false,
          code: 'provider_not_configured',
          error:
            'No AI provider is connected. Suggestions cannot be generated until an AI provider key is configured by the platform administrator. Everything else in the app keeps working.',
        },
        503
      );
    }

    const workspaceId = String(body.workspaceId ?? '');
    const productIds: string[] = Array.isArray(body.productIds) ? body.productIds.slice(0, 50) : [];
    if (!workspaceId || productIds.length === 0) {
      return jsonRes({ ok: false, code: 'invalid_request', error: 'workspaceId and productIds are required.' }, 400);
    }

    // Load products scoped to the workspace (RLS applies with user's token)
    const { data: products, error: prodErr } = await supabase
      .from('products')
      .select('*')
      .eq('workspace_id', workspaceId)
      .in('id', productIds);
    if (prodErr || !products || products.length === 0) {
      return jsonRes({ ok: false, code: 'invalid_request', error: 'No eligible products found in this workspace.' }, 400);
    }

    const tone = String(body.tone ?? 'professional').slice(0, 200);
    const language = String(body.language ?? 'English').slice(0, 100);
    const custom = String(body.customInstructions ?? '').slice(0, 500);

    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `${SYSTEM_PROMPT}\n\nUSER SETTINGS: tone=${tone}, language=${language}, customInstructions=${custom}\n\nPRODUCTS (JSON):`,
            },
            {
              text: JSON.stringify(
                products.map((p) => ({
                  productId: p.id,
                  title: p.title,
                  description: p.description,
                  brand: p.brand,
                  product_type: p.product_type,
                  google_product_category: p.google_product_category,
                  extra: p.extra ?? {},
                })),
              ),
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.4,
      },
    };

    let generated: { suggestions?: { productId: string; drafts: SuggestionDraft[] }[] };
    try {
      const aiRes = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
        {
          method: 'POST',
          headers: {
            'x-goog-api-key': providerKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }
      );
      if (aiRes.status === 429) {
        return jsonRes({ ok: false, code: 'rate_limited', error: 'The AI provider rate limit was hit. Please wait a moment and retry.' }, 429);
      }
      if (!aiRes.ok) {
        return jsonRes({ ok: false, code: 'upstream_error', error: `The AI provider returned an error (${aiRes.status}). Please retry.` }, 503);
      }
      const aiJson = await aiRes.json();
      const content =
        aiJson?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
      generated = JSON.parse(content);
    } catch {
      return jsonRes({ ok: false, code: 'upstream_error', error: 'Could not parse the AI response. Please retry.' }, 503);
    }

    // Server-side safety net: strip any draft that fabricates restricted fields
    const allowedFields = new Set(['title', 'description']);
    const safe = (generated.suggestions ?? [])
      .map((s) => ({
        productId: s.productId,
        drafts: (s.drafts ?? [])
          .filter((d) => allowedFields.has(d.field) && d.proposed_value && d.reason)
          .filter((d) => {
            if (d.field === 'title') {
              const src = products.find((p) => p.id === s.productId)?.title ?? '';
              // A title suggestion must not contain digits-only identifiers that look like invented GTINs
              return !/^\d{8}(\d{4,6})?$/.test(d.proposed_value.replace(/\s/g, ''));
            }
            return true;
          }),
      }))
      .filter((s) => s.drafts.length > 0);

    return jsonRes({ ok: true, suggestions: safe, provider: providerName });
  } catch (err) {
    return jsonRes({ ok: false, code: 'upstream_error', error: 'Unexpected server error. Please retry.' }, 500);
  }
});
