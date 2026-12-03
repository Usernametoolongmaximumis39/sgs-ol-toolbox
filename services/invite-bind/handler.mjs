const PATH = "/v5/invite-bind";
const ORIGINS = new Set(["https://web.sanguosha.com", "http://web.sanguosha.com"]);
const CODE = /^[A-Za-z0-9]{8}$/;
const TOKEN = /^[a-f0-9]{64}$/;
const PAIR = /^[a-f0-9-]{36}$/;
const RESULTS = new Set(["ok", "rejected", "unknown"]);

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const headers = {
      "Access-Control-Allow-Origin": ORIGINS.has(origin) ? origin : "https://web.sanguosha.com",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    const reply = (data, status = 200) => Response.json(data, { status, headers });
    if (new URL(request.url).pathname !== PATH) return reply({ error: "route" }, 404);
    if (origin && !ORIGINS.has(origin)) return reply({ error: "origin" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return reply({ error: "method" }, 405);

    const reader = request.body?.getReader();
    const chunks = [];
    let size = 0;
    let body;
    try {
      if (!reader) return reply({ error: "body" }, 400);
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1024) {
          await reader.cancel();
          return reply({ error: "size" }, 413);
        }
        chunks.push(value);
      }
      body = JSON.parse(await new Blob(chunks).text());
    } catch {
      return reply({ error: "json" }, 400);
    }
    const { act, code, key, op, remaining, pair, result, generation } = body ?? {};
    if (!Number.isSafeInteger(act) || act < 1 || act > 4294967295 ||
        typeof code !== "string" || !CODE.test(code) ||
        typeof key !== "string" || !TOKEN.test(key)) return reply({ error: "identity" }, 400);
    if (op === "poll" && (!Number.isInteger(remaining) || remaining < 0 || remaining > 3)) {
      return reply({ error: "remaining" }, 400);
    }
    if (op === "report" && (typeof pair !== "string" || !PAIR.test(pair) || !RESULTS.has(result))) {
      return reply({ error: "report" }, 400);
    }
    if (["claim", "cancel"].includes(op) && (typeof pair !== "string" || !PAIR.test(pair))) {
      return reply({ error: "task" }, 400);
    }
    if (!["poll", "claim", "cancel", "leave", "report"].includes(op)) return reply({ error: "operation" }, 400);
    if (!Number.isSafeInteger(generation) || generation < 1) return reply({ error: "generation" }, 400);

    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    const owner = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    // Private pool. The operator independently verifies each participant before provisioning a token.
    if (!env.ENROLLED_MEMBERS) return reply({ error: "enrollment_unavailable" }, 503);
    let enrolled;
    try { enrolled = JSON.parse(env.ENROLLED_MEMBERS); }
    catch { return reply({ error: "enrollment_unavailable" }, 503); }
    if (enrolled?.[act]?.[code.toUpperCase()] !== owner) return reply({ error: "enrollment_required" }, 403);
    const room = env.MATCH_POOL.get(env.MATCH_POOL.idFromName("contribution-v4:" + act));
    const answer = await room.exchange({ code: code.toUpperCase(), op, remaining, pair, result, generation });
    return reply(answer, answer.error ? 409 : 200);
  },
};
