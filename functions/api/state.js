/**
 * Cloudflare Pages Function: /api/state
 * Automatically saves & loads the organizer's guest list in Cloudflare KV.
 *
 * Setup in Cloudflare Dashboard:
 * 1. Create a KV Namespace (e.g. CHRISTMAS_DRAW_KV)
 * 2. Bind it to your Pages project with Variable name: DRAW_STATE
 */

const GATE_SHA256_HASH = 'd3e8b8705db68416c44f58f5b40cdcc77925b0aa4519f7640273096956a98636';
const KV_KEY = 'ov_xmas_2026_draw_state_v1';

async function verifyOrganizerPasscode(request) {
  const passcode = (request.headers.get('X-Organizer-Passcode') || '').trim();
  if (!passcode) return false;

  const bytes = new TextEncoder().encode(passcode);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return hashHex === GATE_SHA256_HASH;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!env || !env.DRAW_STATE) {
    return jsonResponse({ ok: false, error: 'KV_NOT_BOUND' }, 503);
  }

  const authorized = await verifyOrganizerPasscode(request);
  if (!authorized) {
    return jsonResponse({ ok: false, error: 'UNAUTHORIZED' }, 401);
  }

  try {
    const raw = await env.DRAW_STATE.get(KV_KEY);
    const state = raw ? JSON.parse(raw) : null;
    return jsonResponse({ ok: true, state });
  } catch (err) {
    return jsonResponse({ ok: false, error: 'READ_FAILED' }, 500);
  }
}

export async function onRequestPut(context) {
  const { request, env } = context;

  if (!env || !env.DRAW_STATE) {
    return jsonResponse({ ok: false, error: 'KV_NOT_BOUND' }, 503);
  }

  const authorized = await verifyOrganizerPasscode(request);
  if (!authorized) {
    return jsonResponse({ ok: false, error: 'UNAUTHORIZED' }, 401);
  }

  try {
    const body = await request.json();
    if (!body || typeof body !== 'object') {
      return jsonResponse({ ok: false, error: 'INVALID_BODY' }, 400);
    }

    const payload = {
      cleared: Boolean(body.cleared),
      defaultsMerged: Boolean(body.defaultsMerged),
      slotCount: Number.isInteger(body.slotCount) ? body.slotCount : 15,
      names: Array.isArray(body.names) ? body.names.map((n) => String(n || '')) : [],
      managerPhone: String(body.managerPhone || '60135523869'),
      items: Array.isArray(body.items) ? body.items : [],
      updatedAt: new Date().toISOString()
    };

    await env.DRAW_STATE.put(KV_KEY, JSON.stringify(payload));
    return jsonResponse({ ok: true, updatedAt: payload.updatedAt });
  } catch (err) {
    return jsonResponse({ ok: false, error: 'WRITE_FAILED' }, 500);
  }
}
