// Fonction « analyze » : transforme une phrase en opérations structurées avec Gemini (ou Mistral).
// Secrets : GEMINI_API_KEY (prioritaire) et GEMINI_MODEL, ou MISTRAL_API_KEY et MISTRAL_MODEL.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const CATEGORIES_IN = ['Vente', 'Salaire', 'Prestation', 'Don reçu', 'Autre entrée']
const CATEGORIES_OUT = ['Carburant', 'Transport', 'Loyer', 'Électricité', 'Eau', 'Téléphone et internet', 'Achat marchandises', 'Salaires', 'Nourriture', 'Santé', 'Scolarité', 'Impôts et taxes', 'Entretien et réparation', 'Famille', 'Remboursement', 'Divers']
const CATEGORIES_TR = ['Retrait du propriétaire', 'Apport du propriétaire', 'Transfert']

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const gemini = Deno.env.get('GEMINI_API_KEY')
  const mistral = Deno.env.get('MISTRAL_API_KEY')
  if (!gemini && !mistral) return json({ error: 'not_configured' }, 503)
  let body: { text?: string; today?: string; spaces?: { id: string; name: string; type: string; nicknames: string[] }[] }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad_request' }, 400)
  }
  const text = (body.text ?? '').slice(0, 500)
  if (!text.trim()) return json({ error: 'empty' }, 400)
  const spaces = (body.spaces ?? []).slice(0, 12)
  const today = body.today ?? new Date().toISOString().slice(0, 10)

  const system = `Tu analyses des phrases de commerçants de Côte d'Ivoire (français, nouchi possible) qui notent leur argent.
Renvoie UNIQUEMENT un objet JSON : {"operations":[...]} — une entrée par opération (une phrase peut en contenir plusieurs).
Chaque opération : {"kind":"in"|"out"|"transfer","amount":nombre entier en FCFA ou null,"spaceId":id ou null,"toSpaceId":id ou null (transfert),"payment":"cash"|"wave"|"orange"|"mtn"|"moov"|"bank"|null,"category":texte,"date":"AAAA-MM-JJ","description":phrase courte et propre,"party":nom du client/fournisseur ou null,"uncertain":["amount"|"kind"|"space"|"payment"|"category"]}.
Règles :
- Montants : « 5k » = 5000, « cinq mille » = 5000, « 2.500 » = 2500, « 250 mille » = 250000. Une quantité (« 3 pagnes ») n'est pas un montant.
- Aujourd'hui = ${today}. « hier » = veille. Date absente = aujourd'hui.
- Espaces de l'utilisateur (id, nom, type, surnoms) : ${JSON.stringify(spaces.map((s) => ({ id: s.id, nom: s.name, type: s.type, surnoms: s.nicknames })))}.
  Associe l'espace par son nom ou un surnom. Si l'espace n'est pas mentionné, spaceId = null et ajoute "space" à uncertain. « pour moi », « perso » = espace de type perso. Un salaire reçu sans espace = perso.
- « j'ai pris X dans la caisse de B (pour moi) » = transfer de B vers l'espace perso, catégorie « Retrait du propriétaire ». « j'ai mis X dans la caisse de B » = transfer du perso vers B, « Apport du propriétaire ». Ce n'est jamais une dépense ni un revenu.
- Moyen de paiement absent = null (l'app mettra espèces). « caisse » = cash.
- Catégories autorisées — entrées : ${CATEGORIES_IN.join(', ')} ; sorties : ${CATEGORIES_OUT.join(', ')} ; transferts : ${CATEGORIES_TR.join(', ')}.
- En cas de doute sur un champ, mets-le dans uncertain au lieu de deviner. Ne invente jamais de montant.`

  // Fournisseur : Gemini si GEMINI_API_KEY est présent, sinon Mistral.
  let ok = false
  let content: string | null = null
  let usage: { in: number | null; out: number | null } = { in: null, out: null }
  let status = 0
  let detail: string | null = null

  const model = gemini ? (Deno.env.get('GEMINI_MODEL') ?? 'gemini-flash-lite-latest') : (Deno.env.get('MISTRAL_MODEL') ?? 'ministral-3b-latest')
  try {
    if (gemini) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        headers: { 'x-goog-api-key': gemini, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
      })
      ok = res.ok
      status = res.status
      if (ok) {
        const out = await res.json()
        content = out?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? null
        usage = { in: out?.usageMetadata?.promptTokenCount ?? null, out: out?.usageMetadata?.candidatesTokenCount ?? null }
      } else detail = (await res.text()).slice(0, 300)
    } else {
      const res = await fetch('https://api.mistral.ai/v1/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${mistral}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, temperature: 0, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: text }] }),
      })
      ok = res.ok
      status = res.status
      if (ok) {
        const out = await res.json()
        content = out?.choices?.[0]?.message?.content ?? null
        usage = { in: out?.usage?.prompt_tokens ?? null, out: out?.usage?.completion_tokens ?? null }
      } else detail = (await res.text()).slice(0, 300)
    }
  } catch (e) {
    detail = String(e).slice(0, 300)
  }

  // journal du coût (sans le texte de l'utilisateur)
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const auth = req.headers.get('Authorization')?.replace('Bearer ', '')
    const { data: u } = auth ? await admin.auth.getUser(auth) : { data: { user: null } }
    await admin.from('ai_calls').insert({ owner: u?.user?.id ?? null, kind: 'understanding', model, input_tokens: usage.in, output_tokens: usage.out, ok })
  } catch {
    /* le journal ne doit pas bloquer la réponse */
  }

  if (!ok) return json({ error: 'provider_error', status, detail }, 502)
  try {
    const parsed = JSON.parse((content ?? '').replace(/^```(?:json)?\s*|\s*```$/g, ''))
    return json({ operations: Array.isArray(parsed.operations) ? parsed.operations : [] })
  } catch {
    return json({ error: 'bad_output' }, 502)
  }
})
