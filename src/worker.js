// 9PM : API minimale devant le site statique.
// - GET  /api/verify?session_id=cs_...  vérifie un paiement Stripe Checkout (Payment Link)
// - POST /api/restore {email}           retrouve un abonnement actif ou en essai par e-mail
// - GET  /api/access?d=<appareil>       l'appareil qui a cliqué « payer » a-t-il un abonnement actif ? (paiement fini dans un autre navigateur)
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

// ---------- mesure d'audience maison (D1) ----------
const EVENTS = new Set(["visit", "home", "paywall_view", "paywall_close", "paywall_free", "checkout_click", "purchase", "restore", "players", "pack_start",
  "question", "quarter", "hour", "pack_change", "quit", "night_end", "settings", "fullscreen"]);
function device(ua = "") { return /iPhone|iPad|iPod/.test(ua) ? "ios" : /Android/.test(ua) ? "android" : /Mobile/.test(ua) ? "mobile" : "desktop"; }
async function track(req, env) {
  const len = +(req.headers.get("content-length") || 0);
  if (len > 4000) return new Response(null, { status: 413 });
  const b = await req.json().catch(() => null);
  const list = Array.isArray(b) ? b.slice(0, 20) : b ? [b] : [];
  const now = Date.now(), day = new Date(now + 3600e3).toISOString().slice(0, 10); // jour à l'heure de Paris (UTC+1)
  const country = (req.cf && req.cf.country) || "", dev = device(req.headers.get("user-agent") || "");
  const stmts = [];
  for (const e of list) {
    if (!e || !EVENTS.has(e.n)) continue;
    const s = (v, m) => (typeof v === "string" ? v.slice(0, m) : null);
    stmts.push(env.DB.prepare("INSERT INTO events (ts, day, vid, sid, name, props, ref, country, device) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(now, day, s(e.v, 40), s(e.s, 40), e.n, e.p ? JSON.stringify(e.p).slice(0, 500) : null, s(e.r, 200), country, dev));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return new Response(null, { status: 204 });
}
async function sha256(t) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join(""); }
async function stats(url, req, env) {
  const pw = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (!pw || (await sha256(pw)) !== env.STATS_PW_SHA256) return json({ ok: false }, 401);
  const days = Math.min(90, Math.max(1, +url.searchParams.get("days") || 7));
  const since = new Date(Date.now() + 3600e3 - (days - 1) * 864e5).toISOString().slice(0, 10);
  const q = (sql, ...p) => env.DB.prepare(sql).bind(since, ...p).all().then(r => r.results);
  const [daily, funnel, paywalls, checkouts, packs, modes, depth, refs, countries, devices, players, quits, exits] = await Promise.all([
    q("SELECT day, COUNT(DISTINCT vid) visitors, COUNT(DISTINCT sid) sessions FROM events WHERE day>=? AND name='visit' GROUP BY day ORDER BY day"),
    q("SELECT name, COUNT(DISTINCT vid) n FROM events WHERE day>=? AND name IN ('visit','paywall_view','checkout_click','purchase','players','pack_start','hour','night_end') GROUP BY name"),
    q("SELECT json_extract(props,'$.w') w, COUNT(*) views, COUNT(DISTINCT vid) people FROM events WHERE day>=? AND name='paywall_view' GROUP BY w"),
    q("SELECT json_extract(props,'$.w') w, json_extract(props,'$.plan') plan, COUNT(*) n FROM events WHERE day>=? AND name='checkout_click' GROUP BY w, plan"),
    q("SELECT json_extract(props,'$.pack') pack, COUNT(*) n FROM events WHERE day>=? AND name='pack_start' GROUP BY pack ORDER BY n DESC"),
    q("SELECT json_extract(props,'$.mode') mode, COUNT(*) n FROM events WHERE day>=? AND name='pack_start' GROUP BY mode"),
    q("SELECT json_extract(props,'$.pack') pack, json_extract(props,'$.q') quarter, COUNT(*) n FROM events WHERE day>=? AND name='quarter' GROUP BY pack, quarter ORDER BY pack, quarter"),
    q("SELECT COALESCE(NULLIF(ref,''),'direct') ref, COUNT(DISTINCT vid) n FROM events WHERE day>=? AND name='visit' GROUP BY ref ORDER BY n DESC LIMIT 15"),
    q("SELECT country, COUNT(DISTINCT vid) n FROM events WHERE day>=? AND name='visit' GROUP BY country ORDER BY n DESC LIMIT 10"),
    q("SELECT device, COUNT(DISTINCT vid) n FROM events WHERE day>=? AND name='visit' GROUP BY device ORDER BY n DESC"),
    q("SELECT ROUND(AVG(json_extract(props,'$.n')),1) avg, COUNT(*) n FROM events WHERE day>=? AND name='players'"),
    q("SELECT COALESCE(json_extract(props,'$.pack'),'?') || ', quart ' || (COALESCE(json_extract(props,'$.q'),0)+1) at, COUNT(*) n FROM events WHERE day>=? AND name='quit' GROUP BY at ORDER BY n DESC"),
    q("SELECT json_extract(props,'$.w') w, name, COUNT(*) n FROM events WHERE day>=? AND name IN ('paywall_close','paywall_free') GROUP BY w, name")
  ]);
  return json({ ok: true, days, since, daily, funnel, paywalls, checkouts, packs, modes, depth, refs, countries, devices, players: players[0], quits, exits });
}

// GET /api/checkout?plan=semester|weekly : crée la session Stripe avec un retour vers le jeu si on quitte le paiement
// (les Payment Links renvoient vers stripe.com). En cas d'échec, on retombe sur le Payment Link.
const PLANS = {
  semester: { price: "price_1UixBqCgxG3HuVAFJPkdno4e", trial: 3, link: "https://buy.stripe.com/8x26oGeK6cwbgWofaa2sM06" },
  weekly: { price: "price_1UixDwCgxG3HuVAFUyyXTCvm", trial: 0, link: "https://buy.stripe.com/4gM8wO9pM3ZF5dG8LM2sM07" },
};
// Chaque session de paiement est reliée à l'appareil qui a cliqué (table D1 `checkouts`) : dans TikTok ou Instagram,
// le retour de paiement s'ouvre souvent dans un autre navigateur, et le jeu d'origine doit quand même se débloquer.
const deviceId = (url) => { const d = url.searchParams.get("d") || ""; return /^[a-z0-9]{12,40}$/.test(d) ? d : null; };
async function deviceSessions(env, device) {
  if (!device || !env.DB) return [];
  const { results } = await env.DB.prepare("SELECT session_id FROM checkouts WHERE device=? ORDER BY ts DESC LIMIT 5").bind(device).all();
  return (await Promise.all(results.map((r) => stripe(env, `checkout/sessions/${r.session_id}?expand[]=subscription`)))).filter(Boolean);
}
const activeSession = (list) => list.find((s) => s.status === "complete" && s.subscription && ACTIVE.has(s.subscription.status));

async function checkout(url, env) {
  const plan = PLANS[url.searchParams.get("plan")] ? url.searchParams.get("plan") : "semester", P = PLANS[plan];
  if (!env.STRIPE_KEY) return Response.redirect(P.link, 303);
  const device = deviceId(url);
  // Jamais deux abonnements pour le même appareil : déjà abonné = on débloque ; paiement déjà ouvert = on le reprend.
  try {
    const list = await deviceSessions(env, device), paid = activeSession(list);
    if (paid) return Response.redirect(`https://9pm-app.com/?paid=1&again=1&session_id=${paid.id}`, 303);
    const open = list.filter((s) => s.status === "open" && s.url), same = open.find((s) => s.metadata && s.metadata.plan === plan);
    for (const s of open) if (s !== same) await fetch(`${STRIPE}checkout/sessions/${s.id}/expire`, { method: "POST", headers: { Authorization: `Bearer ${env.STRIPE_KEY}` } });
    if (same) return Response.redirect(same.url, 303);
  } catch (e) { console.error("checkout lookup", e); }
  const f = new URLSearchParams({
    mode: "subscription", "line_items[0][price]": P.price, "line_items[0][quantity]": "1",
    success_url: "https://9pm-app.com/?paid=1&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: "https://9pm-app.com/?back=1",
    allow_promotion_codes: "true", payment_method_collection: "always",
    "metadata[app]": "9pm", "metadata[plan]": plan, "subscription_data[metadata][app]": "9pm", "subscription_data[metadata][plan]": plan,
  });
  if (P.trial) f.set("subscription_data[trial_period_days]", String(P.trial));
  try {
    const r = await fetch(STRIPE + "checkout/sessions", { method: "POST", body: f,
      headers: { Authorization: `Bearer ${env.STRIPE_KEY}`, "content-type": "application/x-www-form-urlencoded" } });
    const s = await r.json();
    if (r.ok && s.url) {
      if (device && env.DB) await env.DB.prepare("INSERT OR IGNORE INTO checkouts (session_id, device, plan, ts) VALUES (?,?,?,?)")
        .bind(s.id, device, plan, Date.now()).run().catch((e) => console.error("checkout save", e));
      return Response.redirect(s.url, 303);
    }
  } catch (e) {}
  return Response.redirect(P.link, 303);
}

async function api(url, req, env) {
  if (url.pathname === "/api/e" && req.method === "POST") return env.DB ? track(req, env) : new Response(null, { status: 204 });
  if (url.pathname === "/api/stats") return stats(url, req, env);
  if (url.pathname === "/api/checkout") return checkout(url, env);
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
    if (url.pathname === "/api/access") {
      const s = activeSession(await deviceSessions(env, deviceId(url)));
      return json({ ok: !!s, customer: s ? s.customer : null });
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
