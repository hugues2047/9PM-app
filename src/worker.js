// 9PM : API minimale devant le site statique.
// - GET  /api/verify?session_id=cs_...  vérifie un paiement Stripe Checkout (Payment Link)
// - POST /api/restore {email}           retrouve un abonnement actif ou en essai par e-mail
// Sans le secret STRIPE_KEY, l'API répond 503 et le site retombe sur le déblocage simple (mode temporaire).

const STRIPE = "https://api.stripe.com/v1/";
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function stripe(env, path) {
  const r = await fetch(STRIPE + path, { headers: { Authorization: `Bearer ${env.STRIPE_KEY}` } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`stripe ${r.status}`);
  return r.json();
}
const ACTIVE = new Set(["active", "trialing"]);

async function api(url, req, env) {
  if (!env.STRIPE_KEY) return json({ ok: null, reason: "no_key" }, 503);
  try {
    if (url.pathname === "/api/verify") {
      const id = url.searchParams.get("session_id") || "";
      if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return json({ ok: false, reason: "bad_id" }, 400);
      const s = await stripe(env, `checkout/sessions/${id}`);
      if (!s) return json({ ok: false, reason: "unknown_session" });
      const ok = s.status === "complete" && (s.payment_status === "paid" || s.payment_status === "no_payment_required");
      return json({ ok, customer: ok ? s.customer : null });
    }
    if (url.pathname === "/api/restore" && req.method === "POST") {
      const { email } = await req.json().catch(() => ({}));
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, reason: "bad_email" }, 400);
      const cs = await stripe(env, `customers?limit=10&email=${encodeURIComponent(email.trim().toLowerCase())}`);
      for (const c of cs.data) {
        const subs = await stripe(env, `subscriptions?status=all&limit=10&customer=${c.id}`);
        if (subs.data.some((s) => ACTIVE.has(s.status))) return json({ ok: true, customer: c.id });
      }
      return json({ ok: false, reason: "none" });
    }
    return json({ ok: false, reason: "not_found" }, 404);
  } catch (e) {
    return json({ ok: null, reason: "stripe_error" }, 502);
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return api(url, req, env);
    return env.ASSETS.fetch(req);
  },
};
