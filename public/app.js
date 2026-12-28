/* 9PM : version web */
"use strict";

// Liens de paiement Stripe (Payment Links). Après paiement, Stripe renvoie sur /?paid=1, qui débloque les packs.
// Code promo IKNOWHUGUES (100 %) accepté sur la page Stripe.
const PAY = {
  semester: "/api/checkout?plan=semester",  // 17,49 € pour 6 mois, 3 jours offerts (session Stripe créée par le worker, retour au jeu si on quitte)
  weekly: "/api/checkout?plan=weekly"        // 4,69 € par semaine
};

const PACKS = [
  { id: "pregame", name: "Pregame", sub: "La soirée démarre, on brise la glace et on chauffe le groupe", hour: 9, ampm: "PM", col: "#1A44C8", neon: "#6d8bff", free: true },
  { id: "chauffe", name: "Ça chauffe", sub: "On passe à la vitesse supérieure", hour: 10, ampm: "PM", col: "#C9440E", neon: "#ff8a5c" },
  { id: "spicy", name: "Spicy", sub: "Crush, ex et le reste", hour: 12, ampm: "AM", col: "#B3092B", neon: "#ff5c78" },
  { id: "hardcore", name: "Hardcore", sub: "Aucun filtre", hour: 1, ampm: "AM", col: "#5214A8", neon: "#b48cff" }
];
const PLAYER_COLORS = [
  { t: "#96AFFF", g: "#3C64FF" }, { t: "#FF9664", g: "#E65A1E" },
  { t: "#FF91A0", g: "#E61E50" }, { t: "#C3A0FF", g: "#8C46FF" }
];
const TRAP = { fill: "rgba(40,18,80,.55)", line: "rgba(180,140,255,.75)", txt: "#b48cff" };

const $app = document.getElementById("app");
const $modal = document.getElementById("modal");
const store = {
  get(k, d) { try { const v = localStorage.getItem("9pm_" + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("9pm_" + k, JSON.stringify(v)); } catch (e) {} }
};

let Q = [];
const S = {
  players: store.get("players", []),
  mode: 30,
  pack: null,
  used: new Set(),
  turn: 0,
  quarter: 0,
  cells: [],
  hintSeen: store.get("hintSeen", false)
};

const unlocked = () => !PAY.semester || store.get("unlocked", false);
/* ---------- mesure d'audience maison (anonyme, envoyée à /api/e) ---------- */
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const VID = store.get("vid", null) || (() => { const v = uid(); store.set("vid", v); return v; })();
let SID; try { SID = sessionStorage.getItem("9pm_sid") || uid(); sessionStorage.setItem("9pm_sid", SID); } catch (e) { SID = uid(); }
function T(n, p) {
  try {
    const body = JSON.stringify({ n, p, v: VID, s: SID, r: n === "visit" ? REF : undefined });
    if (!(navigator.sendBeacon && navigator.sendBeacon("/api/e", new Blob([body], { type: "application/json" }))))
      fetch("/api/e", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } });
  } catch (e) {}
}
const REF = (() => { const p = new URLSearchParams(location.search); const u = p.get("utm_source") || p.get("ref"); if (u) return u; try { const h = new URL(document.referrer).hostname; return h && h !== location.hostname ? h.replace(/^www\./, "") : ""; } catch (e) { return ""; } })();
T("visit", { path: location.pathname });

const PORTAL = "https://billing.stripe.com/p/login/eVq6oG31o53J21uaTU2sM01"; // portail client Stripe (connexion par e-mail)
const CONTACT = "hugues2047@gmail.com";

// Retour de Stripe : on vérifie la session côté serveur (/api/verify) avant de débloquer.
async function checkReturn() {
  const p = new URLSearchParams(location.search), sid = p.get("session_id"), paid = p.get("paid") === "1";
  if (!sid && !paid) return;
  history.replaceState({}, "", location.pathname);
  try {
    const r = await fetch("/api/verify?session_id=" + encodeURIComponent(sid || ""));
    const d = await r.json();
    if (d.ok === true) { store.set("unlocked", true); if (d.customer) store.set("customer", d.customer); if (!p.get("again")) T("purchase", {}); }
    else if (d.reason === "no_key" && paid) store.set("unlocked", true); // seulement si la clé Stripe n'est pas configurée
  } catch (e) { /* réseau : l'utilisateur pourra « Restaurer mes achats » */ }
}
// Paiement terminé dans un autre navigateur (cas TikTok / Instagram) : on demande au serveur si cet appareil est abonné.
let onUnlock = null; // { el, go } : écran de paiement affiché, et où aller une fois débloqué
let syncing = false;
async function syncAccess() {
  if (unlocked() || syncing) return;
  syncing = true;
  try {
    const d = await fetch("/api/access?d=" + VID, { signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined }).then(r => r.json());
    if (d.ok === true) {
      store.set("unlocked", true); if (d.customer) store.set("customer", d.customer);
      if (onUnlock && onUnlock.el.isConnected) onUnlock.go();
    }
  } catch (e) {}
  syncing = false;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) syncAccess(); });
window.addEventListener("pageshow", (e) => { if (e.persisted) syncAccess(); });
const pay = (plan) => { if (PAY[plan]) location.href = PAY[plan] + "&d=" + VID; };
async function restore(done) {
  $modal.innerHTML = `<div class="alert"><div class="b"><h4>Restaurer mes achats</h4><p>L'e-mail utilisé pour le paiement.</p><input id="em" type="email" autocomplete="email" style="width:100%;margin-top:12px;background:#1b1928;border:1px solid #3a3750;border-radius:8px;color:#fff;font:15px -apple-system,'Albert Sans';padding:9px 10px;outline:none"><p id="ms" style="min-height:16px"></p></div><div class="r"><button id="mc">Annuler</button><button id="mo" style="font-weight:700">Restaurer</button></div></div>`;
  $modal.classList.remove("hidden");
  const ms = $modal.querySelector("#ms");
  $modal.querySelector("#mc").onclick = () => $modal.classList.add("hidden");
  $modal.querySelector("#mo").onclick = async () => {
    ms.textContent = "Vérification…";
    try {
      const r = await fetch("/api/restore", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: $modal.querySelector("#em").value }) });
      const d = await r.json();
      T("restore", { ok: !!d.ok });
      if (d.ok) { store.set("unlocked", true); if (d.customer) store.set("customer", d.customer); $modal.classList.add("hidden"); done(); }
      else ms.textContent = d.ok === null ? "Indisponible pour le moment, réessaie plus tard." : "Aucun abonnement actif avec cet e-mail.";
    } catch (e) { ms.textContent = "Indisponible pour le moment, réessaie plus tard."; }
  };
}
const legal = `<div class="legal"><a href="#" class="rs">Restaurer</a><a href="/conditions.html">Conditions</a><a href="/confidentialite.html">Confidentialité</a></div>`;

const SB = "https://uorfpuwhtjtmxphndzga.supabase.co/rest/v1/questions?select=text,intensity,tags&order=id", SBK = "sb_publishable_egkPfwpSXGookNzzuSj6WA_xIeuF82R";
const loadQ = () => fetch(SB, { headers: { apikey: SBK } }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(d => { if (!d.length) throw 0; return d.map(x => ({ q: x.text, i: x.intensity, t: x.tags || [] })); }).catch(() => fetch("questions.json?v=26").then(r => r.json()));
checkReturn().then(syncAccess).finally(() => loadQ().then(d => { Q = d; home(); /* paywall d'entrée masqué ce soir ; remettre : unlocked() ? home() : openPaywall() */ }));

/* ---------- plein écran (Chrome, Android) au premier toucher ---------- */
function goFullscreen() {
  const d = document.documentElement, req = d.requestFullscreen || d.webkitRequestFullscreen;
  if (req && !document.fullscreenElement && !window.matchMedia("(display-mode: standalone)").matches) {
    try { const p = req.call(d, { navigationUI: "hide" }); if (p && p.then) p.then(() => T("fullscreen", {}), () => {}); } catch (e) {}
  }
}
document.addEventListener("pointerup", goFullscreen, { once: true });

/* ---------- utilitaires ---------- */
const h = (html) => { $app.innerHTML = html; return $app.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);   // majuscule en début de question (et de 2e partie), quelle que soit la saisie dans la base
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
function shade(hex, k) { // k<0 plus sombre, k>0 plus clair
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = k < 0 ? 0 : 255, p = Math.abs(k);
  r = Math.round(r + (t - r) * p); g = Math.round(g + (t - g) * p); b = Math.round(b + (t - b) * p);
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}
const qCol = (pack, q) => shade(pack.col, [-0.25, 0, 0.18, 0.38][q]);
const timeOf = (pack, q) => `${pack.hour}:${String(q * 15).padStart(2, "0")}`;
const player = () => S.players[S.turn % S.players.length];
const pColor = (i) => PLAYER_COLORS[i % 4];
const neonName = (name, i, size) => { const c = pColor(i); return `<div class="neon" style="font-size:${size || 34}px;color:${c.t};text-shadow:${c.g} 0 0 6px,${c.g} 0 0 18px,${c.g} 0 0 42px">${esc(name)}</div>`; };

/* ---------- questions ----------
   Une seule échelle d'intensité 1 à 4. Chaque pack donne, par quart, un dosage de niveaux
   (combien de cartes de niveau 1, 2, 3, 4 sur les 11 cases normales en mode 60).
   Tags : Spicy (crée le mode Spicy), Piège (dure en solo, tirée en priorité sur la case piège),
   Spéciale (moment collectif, case de fin de quart). Hardcore = règle : gorgées doublées. */
const DOSE = {
  pregame: [[5, 4, 2, 0], [3, 4, 3, 1], [5, 2, 3, 1], [3, 3, 3, 2]],
  chauffe: [[1, 5, 4, 1], [1, 3, 5, 2], [2, 3, 4, 2], [0, 3, 4, 4]],
  spicy: [[5, 4, 2, 0], [3, 4, 3, 1], [5, 2, 3, 1], [3, 3, 3, 2]],
  hardcore: [[0, 0, 7, 4], [0, 0, 7, 4], [0, 0, 7, 4], [0, 0, 5, 6]]
};
const isSpecial = (x) => x.t.includes("Spéciale");

function quarterBag(pack, q) {                    // niveaux à tirer pendant ce quart
  let dose = DOSE[pack.id][q];
  if (S.mode !== 60) {                            // mode 30 : 5 cartes, même répartition que le mode 60
    const raw = dose.map(k => k * 5 / 11), out = raw.map(Math.floor);
    raw.map((r, l) => [r - Math.floor(r), l]).sort((a, b) => b[0] - a[0]).slice(0, 5 - out.reduce((a, b) => a + b, 0)).forEach(([, l]) => out[l]++);
    dose = out;
  }
  return dose.flatMap((k, l) => Array(k).fill(l + 1)).sort(() => Math.random() - .5);
}
function nextLevel() {
  const b = S.bag; if (!b || !b.length) return DOSE[S.pack.id][S.quarter].findIndex(k => k) + 1 || 2;
  let i = 0;                                      // après une carte lourde, on respire si on peut
  if (S.lastLvl >= 3) { const j = b.findIndex(l => l <= 2); if (j >= 0 && Math.random() < .75) i = j; }
  return b.splice(i, 1)[0];
}

function pick(list, lvl) {
  if (S.pack.id === "pregame" && (S.drawn || 0) < 10) {                                  // pas de Spicy dans les 10 premières questions du Pregame
    const noSpicy = list.filter(x => !x.t.includes("Spicy")); if (noSpicy.length) list = noSpicy;
  }
  S.drawn = (S.drawn || 0) + 1;
  let src = list.filter(x => !S.used.has(x.q)); if (!src.length) src = list.slice();
  let best = Infinity, cands = [];
  // niveau voulu, sinon le niveau au-dessus d'abord, puis celui en dessous (lvl, lvl+1, lvl-1, lvl+2, ...)
  for (const x of src) { const e = x.i - lvl, d = e >= 0 ? 2 * e : -2 * e + 1; if (d < best) { best = d; cands = [x]; } else if (d === best) cands.push(x); }
  const x = rnd(cands);
  S.used.add(x.q); S.lastLvl = x.i;
  return x.q;
}
function drawQuestion(kind) {
  const pk = S.pack, stock = Q.filter(x => !isSpecial(x));
  if (kind === "special") {
    const sp = Q.filter(x => isSpecial(x));
    return pick(sp, Math.min(4, S.quarter + 1 + (pk.id === "hardcore" ? 2 : pk.id === "chauffe" ? 1 : 0)));
  }
  const top = 4 - [...DOSE[pk.id][S.quarter]].reverse().findIndex(k => k);              // niveau max du quart
  if (kind === "trap") {
    const lvl = top, traps = stock.filter(x => x.t.includes("Piège") && !S.used.has(x.q));
    return traps.length ? pick(traps, lvl) : pick(stock, lvl);
  }
  const lvl = nextLevel();                        // Spicy : 70 % de questions taguées Spicy, 30 % du reste ; les autres packs : tout le stock
  if (pk.id === "spicy") return pick(stock.filter(x => x.t.includes("Spicy") === (Math.random() < .7)), lvl);
  return pick(stock, lvl);
}
const DOUBLE = (pk, trap) => pk.id === "hardcore" || trap;
function punish(q, x2) {                          // Hardcore et Piège : gorgées doublées
  if (!x2) return q;
  return q.replace(/(\d+) gorgées?/gi, (m, n) => `${n * 2} gorgées`).replace(/(finis?|fini) ton verre(?! \+)/gi, "$1 ton verre + 2 gorgées d'un nouveau verre");
}

/* ---------- alerte iOS ---------- */
function confirmQuit() {
  $modal.innerHTML = `<div class="alert"><div class="b"><h4>Quitter la partie ?</h4><p>Êtes-vous sûr de vouloir quitter la partie ? La soirée en cours sera perdue.</p></div><div class="r"><button id="mc">Annuler</button><button class="d" id="mq">Quitter</button></div></div>`;
  $modal.classList.remove("hidden");
  $modal.querySelector("#mc").onclick = () => $modal.classList.add("hidden");
  $modal.querySelector("#mq").onclick = () => { $modal.classList.add("hidden"); T("quit", { pack: S.pack && S.pack.id, q: S.quarter }); home(); };
}

/* ---------- accueil ---------- */
function home() {
  T("home", {});
  const col = (a) => `<div>${a.map(v => `<div>${v}</div>`).join("")}</div>`;
  const el = h(`<div class="scr home">
    <div class="glow"></div><div class="sp"></div>
    <div style="text-align:center;position:relative">
      <div class="halo"></div>
      <div class="logo hm-t" style="position:relative"><div class="hm-w hm-h">${col(["9", "10", "11", "12", "1", "9"])}</div><div style="height:60px;line-height:60px">:</div><div class="hm-w hm-m">${col(["00", "15", "30", "45", "00", "15", "30", "45", "00", "15", "30", "45", "00", "15", "30", "45", "00", "15", "30", "45", "00"])}</div><div class="hm-w hm-a">${col(["PM", "AM", "PM"])}</div></div>
      <div class="hm-w hm-n" style="position:relative">${col(["Pregame", "Ça chauffe", "Spicy", "Hardcore", "Pregame"])}</div>
      <div class="mut" style="font-size:16px;margin-top:12px;position:relative">D'inconnus à meilleurs potes, en une soirée.</div>
    </div>
    <div class="sp"></div>
    <button class="btn" id="go" style="position:relative;margin-bottom:68px">Lancer la soirée</button>
    <button id="gear" aria-label="Réglages" style="position:absolute;top:max(56px,var(--st));right:24px;width:18px;height:18px;padding:0;border-radius:50%;border:3px dotted #8d8aa8;background:none;cursor:pointer;z-index:6"><div style="width:6px;height:6px;border-radius:50%;background:#8d8aa8;margin:3px auto 0"></div></button>
  </div>`);
  el.addEventListener("pointerdown", () => el.classList.add("paused"), { once: true });
  el.querySelector("#go").onclick = players;
  el.querySelector("#gear").onclick = settings;
}

/* ---------- joueurs ---------- */
function players() {
  const el = h(`<div class="scr" style="background:radial-gradient(90% 55% at 50% 55%, rgba(82,20,168,.22), transparent 75%), var(--bg)">
    <button class="x" id="bk">×</button>
    <div class="t1" style="padding-right:34px">Qui joue ce soir ?</div>
    <form class="inp" id="f"><input id="nm" maxlength="14" placeholder="Ajouter un prénom" autocomplete="off"><button>+</button></form>
    <div class="plist" id="pl"></div>
    <button class="btn" id="ok" style="margin-top:14px"></button>
  </div>`);
  const render = () => {
    el.querySelector("#pl").innerHTML = S.players.map((p, i) => `<div class="prow">${neonName(p, i, 30)}<button data-i="${i}">×</button></div>`).join("");
    el.querySelectorAll(".prow button").forEach(b => b.onclick = () => { S.players.splice(+b.dataset.i, 1); store.set("players", S.players); render(); });
    const ok = el.querySelector("#ok"), n = S.players.length;
    ok.textContent = n < 2 ? "Ajoute au moins 2 joueurs" : `C'est bon, ${n} joueurs`;
    ok.style.opacity = n < 2 ? .4 : 1;
  };
  el.querySelector("#f").onsubmit = (e) => { e.preventDefault(); const v = el.querySelector("#nm").value.trim(); if (v) { S.players.push(v); store.set("players", S.players); el.querySelector("#nm").value = ""; render(); } el.querySelector("#nm").focus(); };
  el.querySelector("#ok").onclick = () => {
    if (S.players.length < 2) return;
    T("players", { n: S.players.length });
    // paywall avant les packs : une fois par session, Pregame gratuit toujours visible
    if (!unlocked() && !sessionStorage.getItem("prepw")) { sessionStorage.setItem("prepw", "1"); paywall1(packs, "pre", () => start(PACKS[0])); }
    else packs();
  };
  el.querySelector("#bk").onclick = home;
  render();
}

/* ---------- choix du pack ---------- */
function packs() {
  const el = h(`<div class="scr">
    <button class="x" id="bk">×</button>
    <div class="t1" style="padding-right:34px">On commence par où ?</div>
    <div style="margin-top:10px">${PACKS.map((p, i) => `<div class="pk" data-i="${i}" style="border-color:${p.col};${unlocked() || p.free ? `box-shadow:0 0 24px -8px ${p.col}` : ""}">
      <div><div class="n">${p.name}</div><div class="s">${p.sub}</div></div>
      ${unlocked() ? "" : p.free ? `<div class="tag" style="background:rgba(26,68,200,.25);color:#8aa4ff">Offert</div>` : `<div class="lk"></div>`}</div>`).join("")}</div>
    <div class="sp"></div>
    <div class="seg"><button data-m="30">30 questions</button><button data-m="60">60 questions</button></div>
  </div>`);
  const seg = () => el.querySelectorAll(".seg button").forEach(b => b.classList.toggle("on", +b.dataset.m === S.mode));
  el.querySelectorAll(".seg button").forEach(b => b.onclick = () => { S.mode = +b.dataset.m; seg(); }); seg();
  el.querySelectorAll(".pk").forEach(c => c.onclick = () => { const p = PACKS[+c.dataset.i]; if (p.free || unlocked()) start(p); else paywall(p); });
  el.querySelector("#bk").onclick = players;
}

/* ---------- carte de la nuit ---------- */
/* frise des heures du paywall 2 (variante C retenue dans le doc des écrans) */
function nightFrise() {
  const rows = [["#6d8bff", "9 PM", "Pregame", "GRATUIT", "#8d8aa8"], ["#ff7a45", "10 PM", "Ça chauffe", "OFFERT", "#ffe08a"], ["#ff3b5c", "12 AM", "Spicy", "OFFERT", "#ffe08a"], ["#a46bff", "1 AM", "Hardcore", "OFFERT", "#ffe08a"], ["#ffe08a", "2 AM", "En boîte", "", ""]];
  let h = `<div style="position:relative;width:256px;height:138px;margin:14px auto 0"><div style="position:absolute;left:62px;top:14px;width:2px;height:112px;background:linear-gradient(180deg,#6d8bff,#ff7a45,#ff3b5c,#a46bff,#ffe08a);box-shadow:rgba(255,59,92,.4) 0 0 8px"></div>`;
  rows.forEach(([c, t, n, tag, tc], k) => {
    const y = 14 + k * 28;
    h += (k ? "" : `<div class="pulse" style="position:absolute;left:55px;top:${y - 8}px;width:16px;height:16px;border-radius:50%;border:2px solid ${c}"></div>`)
      + `<div style="position:absolute;left:58px;top:${y - 5}px;width:10px;height:10px;border-radius:50%;background:${c};box-shadow:${c} 0 0 10px"></div>`
      + `<div style="position:absolute;left:0;top:${y - 8}px;width:52px;text-align:right;font-family:'Dela Gothic One';font-size:12px;color:${c};text-shadow:${c} 0 0 8px;white-space:nowrap">${t}</div>`
      + `<div style="position:absolute;left:76px;top:${y - 8}px;font-size:13px;font-weight:700;color:${k ? "#fff" : "#d1cfdd"};white-space:nowrap">${n}</div>`
      + (tag ? `<div style="position:absolute;right:0;top:${y - 9}px;font-size:8px;font-weight:800;letter-spacing:.08em;color:${tc};border:1px solid ${tc};border-radius:20px;padding:2px 7px;white-space:nowrap;${tc === "#ffe08a" ? "text-shadow:#E6AA00 0 0 6px" : ""}">${tag}</div>` : "");
  });
  return h + `</div>`;
}
function nightMap(mode) {
  const line = (x, y, w, r, c1, c2, dim) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:3px;border-radius:2px;transform-origin:0 50%;transform:rotate(${r}deg);background:linear-gradient(90deg,${c1},${c2});box-shadow:${c2}66 0 0 8px;opacity:${dim ? .35 : 1}"></div>`;
  const dot = (x, y, s, c, dim) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${s}px;height:${s}px;border-radius:50%;background:${c};box-shadow:${c} 0 0 10px;border:2px solid #030209;opacity:${dim ? .6 : 1}"></div>`;
  const lab = (x, y, c, n, sub, dim) => `<div style="position:absolute;left:${x}px;top:${y}px;transform:translateX(-50%);text-align:center;white-space:nowrap;line-height:1.2;opacity:${dim ? .6 : 1}"><div style="font-size:12px;font-weight:800;color:${c}">${n}</div><div style="font-size:10px;color:#8d8aa8">${sub}</div></div>`;
  const d = mode === "here";
  let h = `<div style="position:relative;width:256px;height:138px;margin:18px auto 0">`;
  if (mode === "unlock") h += `<div style="position:absolute;left:74px;width:182px;top:0;text-align:center;font-size:10px;font-weight:800;letter-spacing:.12em;color:#ffe08a;text-shadow:#e6aa00 0 0 8px">DÉBLOQUÉ CE SOIR</div><div style="position:absolute;left:74px;width:182px;top:14px;height:5px;border:1px solid rgba(242,193,78,.55);border-bottom:0;border-radius:4px 4px 0 0"></div>`;
  h += line(16, 80.5, 68, 0, "#6d8bff", "#ff7a45") + line(84, 80.5, 84.1, -18, "#ff7a45", "#ff3b5c", d) + line(84, 80.5, 84.1, 18, "#ff7a45", "#a46bff", d)
    + line(164, 54.5, 82.2, 18.4, "#ff3b5c", "#f2c14e", d) + line(164, 106.5, 82.2, -18.4, "#a46bff", "#f2c14e", d);
  h += dot(10, 76, 12, "#6d8bff", d) + lab(16, 91, "#6d8bff", "Pregame", "9 PM", d) + dot(78, 76, 12, "#ff7a45") + lab(84, 91, "#ff7a45", "Ça chauffe", "10 PM")
    + dot(158, 50, 12, "#ff3b5c", d) + lab(164, 22, "#ff3b5c", "Spicy", "plus osé", d) + dot(158, 102, 12, "#a46bff", d) + lab(164, 117, "#a46bff", "Hardcore", "plus corsé", d)
    + dot(234, 74, 16, "#f2c14e", d) + lab(242, 91, "#f2c14e", "En boîte", "2 AM", d);
  if (d) h += `<div class="pulse" style="position:absolute;left:71px;top:69px;width:26px;height:26px;border-radius:50%;border:2px solid #ff8a5c"></div><div style="position:absolute;left:79px;top:77px;width:10px;height:10px;border-radius:50%;background:#fff;box-shadow:0 0 8px #fff,0 0 18px #ff8a5c"></div><div style="position:absolute;left:84px;top:54px;transform:translateX(-50%);font-size:10px;font-weight:800;letter-spacing:.12em;color:#ff8a5c;text-shadow:0 0 8px #C9440E;white-space:nowrap">TU ES ICI</div>`;
  return h + `</div>`;
}
const trialSection = () => {
  const st = (c, b, t, s, on) => `<div style="width:92px;text-align:center;position:relative;z-index:1"><div style="width:12px;height:12px;border-radius:50%;margin:0 auto;${on ? "background:#f2c14e;box-shadow:#e6aa00 0 0 10px" : "background:#141222;border:2px solid #4a4766"}"></div><div style="font-size:12px;font-weight:800;margin-top:6px;color:${c}">${t}</div><div style="font-size:11px;margin-top:2px;line-height:1.25;color:${c};font-weight:${b}">${s}</div></div>`;
  return `<div style="text-align:center;font-family:'Dela Gothic One';font-size:32px;line-height:1.1;color:#ffe08a;text-shadow:#e6aa00 0 0 10px,#e6aa00 0 0 28px">3 jours offerts.</div>
  <div style="position:relative;display:flex;justify-content:space-between;margin-top:28px"><div style="position:absolute;top:5px;left:40px;right:40px;height:2px;background:linear-gradient(90deg,#f2c14e,#4a4766 45%,#4a4766)"></div>
  ${st("#ffe08a", 700, "Ce soir", "Va au bout de la soirée. 0 € aujourd'hui.", 1)}${st("#fff", 700, "Jour 2", "On t'envoie un rappel.")}${st("#fff", 700, "Jour 3", "Ton semestre démarre.")}</div>`;
};
/* page scrollable en boucle (paywall 2 et paywall de fin), footer collé */
function scrollPay({ bg, top, footer, onClose }) {
  const sec = (inner, pad) => `<section style="height:100%;scroll-snap-align:start;display:flex;flex-direction:column;padding:${pad}">${inner}</section>`;
  const A = sec(top + `<div class="sp"></div><div id="hint" style="text-align:center;font-size:12px;color:#8d8aa8;transition:opacity .4s">Comment marche l'essai<div class="nudge" style="width:9px;height:9px;border-right:2px solid #8d8aa8;border-bottom:2px solid #8d8aa8;transform:rotate(45deg);margin:6px auto 0"></div></div>`, "max(54px,var(--st)) 22px 200px");
  const B = sec(`<div class="sp"></div>` + trialSection() + `<div class="sp"></div>`, "max(54px,var(--st)) 22px 200px");
  const el = h(`<div class="scr" style="padding:0;background:${bg}">
    <div id="sc" style="position:absolute;inset:0;overflow-y:scroll;scroll-snap-type:y mandatory;scrollbar-width:none">${B}${A}${B}${A}</div>
    <button class="x" id="cl">×</button>
    <div style="position:absolute;left:22px;right:22px;bottom:max(22px,var(--sb));z-index:5">${footer}</div></div>`);
  const sc = el.querySelector("#sc"), H = () => sc.clientHeight;
  requestAnimationFrame(() => { sc.scrollTop = H(); });
  let t; sc.addEventListener("scroll", () => {
    if (sc.scrollTop % H() > 30 || Math.round(sc.scrollTop / H()) !== 1) el.querySelectorAll("#hint").forEach(x => x.style.opacity = 0);
    clearTimeout(t); t = setTimeout(() => { const i = Math.round(sc.scrollTop / H()); if (i === 0) sc.scrollTop += 2 * H(); if (i === 3) sc.scrollTop -= 2 * H(); }, 120);
  });
  el.querySelector("#cl").onclick = onClose;
  return el;
}

/* ---------- paywall 1 (ouverture, ou pack payant touché) ---------- */
function paywall1(onClose, w, onFree) {
  let plan = "semester"; T("paywall_view", { w });
  const el = h(`<div class="scr pw" style="background:radial-gradient(110% 60% at 50% 0%, rgba(82,20,168,.45), transparent 70%), var(--bg)">
    <button class="x" id="cl">×</button>
    <div class="t1" style="margin-top:34px;padding-right:30px;font-size:31px">D'inconnus à meilleurs potes, en une soirée.</div>
    <div style="margin-top:30px">
      <div style="display:flex;gap:14px;padding:6px 0;align-items:center"><span class="logo" style="color:#6d8bff;font-size:15px;white-space:nowrap">9:00 PM</span><b style="font-size:15px">On ne se connaît pas.</b></div>
      <div style="display:flex;gap:14px;padding:6px 0;align-items:center"><span class="logo" style="color:#9b6bff;font-size:15px;white-space:nowrap">2:00 AM</span><b style="font-size:15px">On part en boîte ensemble. Potes à vie.</b></div>
    </div>
    <div class="sp"></div>
    <div class="plan on" data-p="semester"><div><div class="n">Semestre</div><div class="s">Soit 0,67 € par semaine</div></div><div class="p">17,49 €<small>pour 6 mois</small></div></div>
    <div class="plan" data-p="weekly"><div><div class="n">Semaine</div><div class="s" style="color:var(--mut)">Sans engagement</div></div><div class="p">4,69 €</div></div>
    <button class="btn" id="pay" style="margin-top:14px;background:#5214A8;box-shadow:0 0 28px -6px #5214A8">Continue</button>
    ${onFree ? `<div style="text-align:center;margin-top:12px"><button class="link" id="fr" style="font-size:14px;font-weight:600;color:#d1cfdd;text-decoration:none">Jouer au Pregame gratuitement</button></div>` : ""}
    ${legal}
  </div>`);
  onUnlock = { el, go: S.players.length > 1 ? packs : home };
  if (onFree) el.querySelector("#fr").onclick = () => { T("paywall_free", { w }); onFree(); };
  el.querySelectorAll(".plan").forEach(p => p.onclick = () => { plan = p.dataset.p; el.querySelectorAll(".plan").forEach(x => x.classList.toggle("on", x === p)); });
  el.querySelector("#pay").onclick = () => { T("checkout_click", { w, plan }); pay(plan); };
  el.querySelector("#cl").onclick = () => { T("paywall_close", { w }); onClose(); };
  el.querySelector(".rs").onclick = (e) => { e.preventDefault(); restore(home); };
}
function openPaywall() { paywall1(paywall2, "p1"); }
function paywall(target) { paywall1(() => (store.get("p2n", 0) < 2 ? paywall2(packs) : packs()), "pack"); }

/* ---------- paywall 2 : relance ---------- */
function paywall2(back = home) {
  T("paywall_view", { w: "p2" }); store.set("p2n", store.get("p2n", 0) + 1);
  const el = scrollPay({
    bg: "radial-gradient(90% 45% at 50% 18%, rgba(242,193,78,.16), transparent 70%), radial-gradient(110% 60% at 50% 100%, rgba(82,20,168,.35), transparent 70%), var(--bg)",
    top: `<div style="text-align:center;font-family:'Dela Gothic One';font-size:32px;line-height:1.1;margin-top:64px;color:#ffe08a;text-shadow:#e6aa00 0 0 10px,#e6aa00 0 0 28px">On t'offre la soirée.</div>
      <div style="text-align:center;font-size:14px;margin-top:10px;color:#d1cfdd">Ce soir, c'est toi qui choisis où va la soirée.</div>` + nightFrise(),
    footer: `<div class="chk"><i></i>Rien à payer aujourd'hui</div>
      <button class="btn" id="pay" style="background:#5214A8;box-shadow:0 0 28px -6px #5214A8;padding:13px">Lance la soirée<small>3 jours offerts, puis 17,49 € / 6 mois</small></button>
      <div style="text-align:center;margin-top:6px"><a id="wk" href="#" style="font-size:12px;color:#6e6b87">ou 4,69 € la semaine, sans engagement</a></div>
      <div style="text-align:center;margin-top:10px"><button class="link" id="fr" style="font-size:13px;font-weight:600;color:#8d8aa8;text-decoration:none">Jouer au Pregame gratuitement</button></div>`,
    onClose: () => { T("paywall_close", { w: "p2" }); back(); }
  });
  onUnlock = { el, go: S.players.length > 1 ? packs : home };
  el.querySelector("#pay").onclick = () => { T("checkout_click", { w: "p2", plan: "semester" }); pay("semester"); };
  el.querySelector("#wk").onclick = (e) => { e.preventDefault(); T("checkout_click", { w: "p2", plan: "weekly" }); pay("weekly"); };
  el.querySelector("#fr").onclick = () => { T("paywall_free", { w: "p2" }); home(); };
}

/* ---------- réglages ---------- */
function settings() {
  T("settings", {});
  const row = (id, t) => `<div id="${id}" style="display:flex;justify-content:space-between;align-items:center;padding:16px 4px;border-bottom:1px solid #23213a;font-size:15px;cursor:pointer">${t}<div style="width:8px;height:8px;border-right:2px solid #6e6b87;border-bottom:2px solid #6e6b87;transform:rotate(-45deg)"></div></div>`;
  const el = h(`<div class="scr"><button class="x" id="cl">×</button><div class="t1" style="margin-top:8px">Réglages</div>
    <div style="margin-top:24px">${row("r1", "Restaurer mes achats")}${row("r2", "Gérer mon abonnement")}${row("r3", "Conditions d'utilisation")}${row("r4", "Politique de confidentialité")}${row("r5", "Nous contacter")}</div>
    <div class="sp"></div><div style="text-align:center;font-size:12px;color:#6e6b87">9PM, version 1.0</div></div>`);
  el.querySelector("#cl").onclick = home;
  el.querySelector("#r1").onclick = () => restore(home);
  el.querySelector("#r2").onclick = () => { location.href = PORTAL; };
  el.querySelector("#r3").onclick = () => { location.href = "/conditions.html"; };
  el.querySelector("#r4").onclick = () => { location.href = "/confidentialite.html"; };
  el.querySelector("#r5").onclick = () => { location.href = "mailto:" + CONTACT + "?subject=9PM"; };
}

/* ---------- paywall de fin : feuille sur le cadran du pack suivant (option A retenue) ---------- */
function endPaywall(next) {
  T("paywall_view", { w: "end" });
  S.pack = next; S.quarter = 0; newQuarter();
  const el = dial({ locked: true });
  const sh = document.createElement("div"); sh.className = "sheet"; sh.style.borderTop = `1px solid ${next.col}8c`; sh.style.boxShadow = `0 -20px 50px -20px ${next.col}99`;
  sh.innerHTML = `<div style="width:36px;height:4px;border-radius:2px;background:rgba(255,255,255,.18);margin:0 auto 16px"></div>
    <div style="font-family:'Dela Gothic One';font-size:26px;line-height:1.1">On enchaîne ?</div>
    <div class="mut" style="font-size:14px;margin-top:8px;color:#d1cfdd">${next.name} commence. Les questions montent d'un cran.</div>
    <div class="chk" style="margin-top:18px"><i></i>Rien à payer aujourd'hui</div>
    <button class="btn" id="pay" style="background:${next.col};box-shadow:0 0 28px -6px ${next.col};padding:13px">On enchaîne<small>3 jours offerts, puis 17,49 € / 6 mois</small></button>
    <div style="text-align:center;margin-top:10px"><button class="link" id="te" style="font-size:12px;color:#6e6b87">Terminer la soirée</button></div>`;
  el.appendChild(sh);
  onUnlock = { el: sh, go: () => { S.pack = next; S.quarter = 0; newQuarter(); dial({ countdown: true, fork: next.id === "spicy" }); } };
  sh.querySelector("#pay").onclick = () => { T("checkout_click", { w: "end", plan: "semester" }); pay("semester"); };
  sh.querySelector("#te").onclick = () => { T("paywall_close", { w: "end" }); home(); };
}

/* ---------- partie ---------- */
function start(pack) {
  T("pack_start", { pack: pack.id, mode: S.mode });
  S.pack = pack; S.quarter = 0; S.used = new Set(); S.drawn = 0; S.lastLvl = 0; newQuarter(); dial();
}
function newQuarter() {
  const n = S.mode === 60 ? 12 : 6;
  const traps = S.mode === 60 ? (Math.random() < 0.5 ? 1 : 2) : 1;
  S.cells = Array.from({ length: n }, () => ({ played: false, kind: "q" }));
  S.cells[n - 1].kind = "special";
  S.bag = quarterBag(S.pack, S.quarter);
  const idx = [...Array(n - 1).keys()].sort(() => Math.random() - 0.5).slice(0, traps);
  idx.forEach(i => S.cells[i].kind = "trap");
}

function arcPath(i, n, r1, r2, gap) {
  const st = 360 / n, a0 = (i * st - 90 - st / 2 + gap) * Math.PI / 180, a1 = (i * st - 90 + st / 2 - gap) * Math.PI / 180;
  const P = (r, a) => [150 + r * Math.cos(a), 150 + r * Math.sin(a)];
  const [x1, y1] = P(r2, a0), [x2, y2] = P(r2, a1), [x3, y3] = P(r1, a1), [x4, y4] = P(r1, a0);
  return `M${x1} ${y1} A${r2} ${r2} 0 0 1 ${x2} ${y2} L${x3} ${y3} A${r1} ${r1} 0 0 0 ${x4} ${y4}Z`;
}
function dialSVG(pack, q, cells, prog) {
  const n = cells.length, col = qCol(pack, q), light = shade(pack.col, 0.45);
  let s = `<svg viewBox="0 0 300 300"><defs><filter id="gl" x="-40" y="-40" width="380" height="380" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
  cells.forEach((c, i) => {
    let fill = c.kind === "trap" ? TRAP.txt : c.kind === "special" ? light : col, extra = "";
    if (c.kind === "special" && !c.played) extra = `stroke="#fff" stroke-width="1.2" filter="url(#gl)"`;
    if (c.played) extra = c.kind === "trap" ? `stroke="#fff" stroke-width="1.5" fill-opacity=".18"` : `opacity=".18"`;
    s += `<path data-c="${i}" d="${arcPath(i, n, 116, 134, n <= 6 ? 2.6 : 3.2)}" fill="${fill}" ${extra}/>`;
  });
  s += `<circle cx="150" cy="150" r="100" fill="none" stroke="#1d1b2e" stroke-width="3"/>`;
  const C = 2 * Math.PI * 100;
  s += `<circle id="arc" cx="150" cy="150" r="100" fill="none" stroke="${light}" stroke-width="3" stroke-linecap="round" transform="rotate(-90 150 150)" stroke-dasharray="${(prog / 4 * C).toFixed(1)} ${C}" style="transition:stroke-dasharray .9s cubic-bezier(.2,.7,.3,1)"/>`;
  s += `<g id="ov"></g></svg>`;
  return s;
}

function dial(opts = {}) {
  const pk = S.pack, i = S.turn % S.players.length, col = qCol(pk, S.quarter);
  const el = h(`<div class="scr" style="align-items:center">
    <button class="x" id="qx" style="font-size:18px">×</button>
    <div style="margin-top:42px">${neonName(player(), i)}</div>
    <div class="dial breathe" id="dl" style="--c:${col}">${dialSVG(pk, S.quarter, S.cells, opts.fromProg ?? S.quarter)}
      <div class="ctr"><div class="t" id="tm" style="text-shadow:0 0 16px ${col}">${opts.fromTime || timeOf(pk, S.quarter)}<span>${pk.ampm}</span></div><div class="l" style="color:${shade(pk.col, .45)}">${pk.name}</div></div></div>
    <div class="sp"></div>
    <div id="bot" style="width:100%"></div>
    <div class="hint" id="hint">Touche le cadran pour lancer</div>
  </div>`);
  let busy = false;
  el.querySelector("#qx").onclick = (e) => { e.stopPropagation(); confirmQuit(); };
  if (opts.locked) { el.querySelector("#dl").classList.remove("breathe"); return el; }
  if (opts.fromProg !== undefined) {
    setTimeout(() => { el.querySelector("#tm").innerHTML = `${timeOf(pk, S.quarter)}<span>${pk.ampm}</span>`; el.querySelector("#tm").animate([{ transform: "scale(1.1)" }, { transform: "scale(1)" }], { duration: 400 }); const C = 2 * Math.PI * 100; el.querySelector("#arc").setAttribute("stroke-dasharray", `${(S.quarter / 4 * C).toFixed(1)} ${C}`); }, 350);
  }
  if (opts.countdown) {
    const b = el.querySelector("#bot");
    b.innerHTML = `<div class="cd" id="cd"><div class="bar"><div id="cb"></div></div>${opts.fork ? `<button class="hcbtn" id="hc">Plutôt Hardcore</button><br>` : ""}<button class="link" id="chg">Changer de pack</button></div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => { const cb = el.querySelector("#cb"); if (cb) cb.style.width = "0%"; }));
    const hide = () => { const cd = el.querySelector("#cd"); if (cd) { cd.style.transition = "opacity .5s"; cd.style.opacity = 0; setTimeout(() => cd.remove(), 500); } };
    const t = setTimeout(hide, 5200);
    el.querySelector("#chg").onclick = (e) => { e.stopPropagation(); clearTimeout(t); T("pack_change", { from: pk.id, to: "menu" }); packs(); };
    if (opts.fork) el.querySelector("#hc").onclick = (e) => { e.stopPropagation(); clearTimeout(t); T("pack_change", { from: pk.id, to: "hardcore" }); S.pack = PACKS[3]; S.quarter = 0; newQuarter(); dial(); };
    el.dataset.hide = "1"; el._hide = () => { clearTimeout(t); hide(); };
  }
  if (!S.hintSeen) setTimeout(() => { const hn = el.querySelector("#hint"); if (hn && !busy) hn.style.opacity = 1; }, 3000);
  el.querySelector("#dl").onclick = async () => {
    if (busy) return; busy = true;
    if (el._hide) el._hide();
    if (!S.hintSeen) { S.hintSeen = true; store.set("hintSeen", true); }
    el.querySelector("#hint").style.opacity = 0;
    el.querySelector("#dl").classList.remove("breathe");
    const open = S.cells.map((c, k) => k).filter(k => !S.cells[k].played && S.cells[k].kind !== "special");
    const target = open.length ? rnd(open) : S.cells.length - 1;
    await comet(el, target);
    const kind = S.cells[target].kind;
    if (kind === "trap") await trapReveal(el, target);
    S.cells[target].played = true;
    question(kind === "trap" ? "trap" : kind === "special" ? "special" : "q");
  };
}

async function comet(el, target) {
  const svg = el.querySelector("svg"), ov = svg.querySelector("#ov"), n = S.cells.length;
  const paths = [...svg.querySelectorAll("path[data-c]")];
  const over = paths.map(p => { const o = document.createElementNS("http://www.w3.org/2000/svg", "path"); o.setAttribute("d", p.getAttribute("d")); o.setAttribute("fill", "#fff"); o.setAttribute("opacity", 0); o.setAttribute("filter", "url(#gl)"); ov.appendChild(o); return o; });
  const turns = 1 + Math.random() * 0.5, start = Math.floor(Math.random() * n);
  let dist = Math.floor(turns * n); dist += ((target - (start + dist)) % n + n) % n;
  const dur = 800, glow = new Array(n).fill(0);
  let last = start - 1, t0 = performance.now(), pt = t0;
  await new Promise(res => {
    const f = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3), hd = Math.floor(start + e * dist), dt = now - pt; pt = now;
      for (let i = 0; i < n; i++) glow[i] *= Math.pow(0.86, dt / 16);
      for (let x = last + 1; x <= hd; x++) glow[((x % n) + n) % n] = 1; last = hd;
      over.forEach((o, i) => o.setAttribute("opacity", Math.min(1, glow[i]).toFixed(3)));
      if (navigator.vibrate && hd !== last) {}
      if (k < 1) requestAnimationFrame(f); else res();
    };
    requestAnimationFrame(f);
  });
  over.forEach((o, i) => o.setAttribute("opacity", i === target ? 1 : 0));
  await wait(200);
}

async function trapReveal(el, target) {
  const tm = el.querySelector("#tm");
  tm.innerHTML = `<span style="font-family:'Dela Gothic One';font-size:30px;margin:0;color:${TRAP.txt};text-shadow:0 0 18px ${TRAP.txt}">PIÈGE</span>`;
  const o = el.querySelectorAll("#ov path")[target];
  for (let k = 0; k < 2; k++) { o.setAttribute("opacity", 0); await wait(150); o.setAttribute("opacity", 1); await wait(150); }
  if (navigator.vibrate) navigator.vibrate(120);
  await wait(300);
}

function question(kind) {
  const pk = S.pack, i = S.turn % S.players.length, c = pColor(i), q = cap(punish(drawQuestion(kind), DOUBLE(S.pack, kind === "trap")));
  T("question", { kind, pack: pk.id, q: S.quarter });
  const special = kind === "special", trap = kind === "trap";
  // question en deux temps : dans la base, « [pause] » (ou tout texte entre crochets) coupe la question ; le joueur appuie quand il a fait la 1re partie
  const steps = q.split(/\s*\[[^\]]*\]\s*/).filter(Boolean).slice(0, 2).map((t, k) => (k ? cap(t) : t));
  const line = trap ? TRAP.line : special ? shade(pk.col, .45) : qCol(pk, S.quarter);
  const card = `<div class="qcard${trap ? " tr" : ""}" style="border:1px solid ${line};box-shadow:${trap ? "rgb(140,70,255) 0 0 44px -14px" : line + " 0 0 40px -18px"};${special ? "margin:24px 0 auto;" : ""}${trap ? `background:${TRAP.fill}` : ""}">
    ${trap ? `<div class="kick" style="color:${TRAP.txt}">PIÈGE</div>` : ""}
    <div id="qt" style="${trap ? "color:#ebe1ff;font-size:22px;line-height:1.3" : ""}">${esc(steps[0])}</div></div>`;
  const bg = trap ? "radial-gradient(80% 50% at 50% 50%, rgba(140,70,255,.22), transparent 70%)" : `radial-gradient(90% 50% at 50% 100%, ${pk.col}33, transparent 70%)`;
  const el = h(`<div class="scr qs" style="background:${bg}, var(--bg)">
    <button class="x" id="qx" style="font-size:18px">×</button>
    ${special ? `<div style="text-align:center"><div class="neon" style="font-size:32px;color:${pk.neon};text-shadow:${pk.col} 0 0 6px,${pk.col} 0 0 18px,${pk.col} 0 0 42px">Plus loin dans la nuit</div><div style="font-size:13px;letter-spacing:.08em;color:#d1cfdd;margin-top:8px">question spéciale</div></div>` : neonName(player(), i, 38)}
    ${card}
    <button class="obtn" id="nx" style="border-color:${trap ? TRAP.txt : shade(pk.col, .3)}">${steps.length > 1 ? "Appuie quand c'est fait" : "Suivant"}</button>
  </div>`);
  el.querySelector("#qx").onclick = confirmQuit;
  let step = 0;
  el.querySelector("#nx").onclick = () => {
    if (step < steps.length - 1) {
      step++; const qt = el.querySelector("#qt");
      qt.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 }).onfinish = () => { qt.textContent = steps[step]; qt.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" }); };
      if (step === steps.length - 1) el.querySelector("#nx").textContent = "Suivant";
      return;
    }
    if (!special) S.turn++;
    if (special) { S.turn++; nextQuarter(); } else dial();
  };
}

function nextQuarter() {
  T("quarter", { pack: S.pack.id, q: S.quarter + 1, mode: S.mode });
  if (S.quarter < 3) { const from = timeOf(S.pack, S.quarter); S.quarter++; newQuarter(); dial({ fromProg: S.quarter - 1, fromTime: from }); return; }
  endOfHour();
}

async function endOfHour() {
  const cur = S.pack, order = { pregame: "chauffe", chauffe: "spicy", spicy: null, hardcore: null };
  const nextId = order[cur.id], next = nextId ? PACKS.find(p => p.id === nextId) : null;
  T("hour", { pack: cur.id, next: nextId || "end" });
  const to = next ? { t: `${next.hour}:00`, a: next.ampm, n: next.id === "spicy" ? "Minuit" : next.name, c: next.neon, g: next.col } : { t: "2:00", a: "AM", n: "En boîte", c: "#ffe08a", g: "#E6AA00" };
  const from = { t: `${cur.hour}:45`, a: cur.ampm, n: cur.name, c: cur.neon, g: cur.col };
  const line = (x) => `<div class="logo" style="height:64px;line-height:64px;color:${x.c};text-shadow:0 0 12px ${x.g},0 0 30px ${x.g}">${x.t}<small>${x.a}</small></div>`;
  const nm = (x) => `<div style="height:34px;line-height:34px;color:${x.c};text-shadow:0 0 10px ${x.g}">${x.n}</div>`;
  const played = S.cells.map(c => ({ ...c, played: true }));
  const el = h(`<div class="scr" style="padding:0">
    ${next ? `<button class="x" id="qx" style="font-size:18px;z-index:8">×</button>` : ""}
    <div id="od" class="scr" style="align-items:center;transition:opacity .8s;z-index:4"><div style="margin-top:42px">${neonName(player(), S.turn % S.players.length)}</div><div class="dial">${dialSVG(cur, 3, played, 4)}<div class="ctr"><div class="t">${cur.hour}:45<span>${cur.ampm}</span></div><div class="l" style="color:${shade(cur.col, .45)}">${cur.name}</div></div></div></div>
    <div class="bglow" id="gw" style="color:${from.g}"></div>
    <div class="bigh" id="bh" style="opacity:0;transition:opacity .8s">
      <div class="clip" style="height:64px"><div id="r1" style="font-size:56px;transition:transform .9s cubic-bezier(.3,0,.2,1.3)">${line(from)}${line(to)}</div></div>
      <div class="clip" style="height:34px;margin-top:10px"><div id="r2" style="font-family:'Dela Gothic One';font-size:26px;transition:transform .9s cubic-bezier(.3,0,.2,1.3)">${nm(from)}${nm(to)}</div></div>
    </div></div>`);
  if (next) el.querySelector("#qx").onclick = confirmQuit;
  await wait(1000); el.querySelector("#od").style.opacity = 0; await wait(800); el.querySelector("#od").remove();
  const gw = el.querySelector("#gw"); gw.style.opacity = .45; gw.style.top = "70%";
  el.querySelector("#bh").style.opacity = 1; await wait(1200);
  el.querySelector("#r1").style.transform = el.querySelector("#r2").style.transform = "translateY(-50%)";
  gw.style.color = to.g; gw.style.top = "30%";
  await wait(2400);
  if (!next) return finale(el, to);
  el.querySelector("#bh").style.opacity = 0; await wait(800);
  if (!unlocked()) return endPaywall(next);
  S.pack = next; S.quarter = 0; newQuarter(); dial({ countdown: true, fork: next.id === "spicy" });
}

function finale(el, to) {
  T("night_end", { pack: S.pack.id });
  const b = document.createElement("div");
  b.style.cssText = "position:absolute;left:22px;right:22px;bottom:max(40px,var(--sb));z-index:4;animation:fadeIn .6s ease";
  b.innerHTML = `<button class="btn" id="rj" style="background:#B88A00;box-shadow:0 0 28px -6px #E6AA00">Rejouer</button><div style="text-align:center;margin-top:14px"><button class="link" id="te">Terminer la soirée</button></div>`;
  el.appendChild(b);
  b.querySelector("#rj").onclick = packs;
  b.querySelector("#te").onclick = home;
}
