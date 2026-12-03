/* 9PM : version web */
"use strict";

// Liens de paiement Stripe (Payment Links). Après paiement, Stripe renvoie sur /?paid=1, qui débloque les packs.
// Code promo IKNOWHUGUES (100 %) accepté sur la page Stripe.
const PAY = {
  annual: "https://buy.stripe.com/8x27sK9pM53J35yd222sM04",  // 34,97 € par an, 3 jours offerts
  weekly: "https://buy.stripe.com/6oU00i45sfIn5dG2no2sM05"   // 6,70 € par semaine
};

const PACKS = [
  { id: "pregame", name: "Pregame", sub: "La soirée démarre, on brise la glace", hour: 9, ampm: "PM", col: "#1A44C8", neon: "#6d8bff", free: true },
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
  mode: 60,
  pack: null,
  used: new Set(),
  turn: 0,
  quarter: 0,
  cells: [],
  hintSeen: store.get("hintSeen", false)
};

const unlocked = () => !PAY.annual || store.get("unlocked", false);
if (new URLSearchParams(location.search).get("paid") === "1") { store.set("unlocked", true); history.replaceState({}, "", location.pathname); }

fetch("questions.json?v=3").then(r => r.json()).then(d => { Q = d; unlocked() ? home() : openPaywall(); });

/* ---------- plein écran (Chrome, Android) au premier toucher ---------- */
function goFullscreen() {
  const d = document.documentElement, req = d.requestFullscreen || d.webkitRequestFullscreen;
  if (req && !document.fullscreenElement && !window.matchMedia("(display-mode: standalone)").matches) {
    try { const p = req.call(d, { navigationUI: "hide" }); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  }
}
document.addEventListener("pointerup", goFullscreen, { once: true });

/* ---------- utilitaires ---------- */
const h = (html) => { $app.innerHTML = html; return $app.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const wait = (ms) => new Promise(r => setTimeout(r, ms));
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

/* ---------- questions ---------- */
function pool(pack) {
  const untyped = (x) => !x.t.some(t => ["Spicy", "Hardcore", "Spéciale"].includes(t));
  if (pack.id === "pregame") return Q.filter(x => untyped(x) && x.i <= 2);
  if (pack.id === "chauffe") return Q.filter(x => untyped(x) && x.i >= 2);
  if (pack.id === "spicy") return Q.filter(x => x.t.includes("Spicy"));
  return Q.filter(x => x.t.includes("Hardcore") || (x.t.includes("Spicy") && x.i === 4));
}
function targetLevel(pack, q) { return pack.id === "pregame" ? [1, 1, 2, 2][q] : pack.id === "chauffe" ? [2, 3, 3, 4][q] : q + 1; }
function pick(list, lvl) {
  const free = list.filter(x => !S.used.has(x.q));
  const src = free.length ? free : list;
  let best = Infinity, cands = [];
  for (const x of src) { const d = Math.abs(x.i - lvl); if (d < best) { best = d; cands = [x]; } else if (d === best) cands.push(x); }
  const x = rnd(cands); S.used.add(x.q); return x.q;
}
function drawQuestion(kind) {
  const pk = S.pack, lvl = targetLevel(pk, S.quarter), P = pool(pk);
  if (kind === "trap") {
    const traps = P.filter(x => x.t.includes("Piège"));
    return pick(traps.length >= 2 ? traps : P, Math.min(4, lvl + 1));
  }
  if (kind === "special") {
    const sp = Q.filter(x => x.t.includes("Spéciale") && !x.q.includes(" : "));
    return S.quarter === 3 || Math.random() < 0.5 ? pick(sp, S.quarter + 1) : pick(P, 4);
  }
  return pick(P, lvl);
}

/* ---------- alerte iOS ---------- */
function confirmQuit() {
  $modal.innerHTML = `<div class="alert"><div class="b"><h4>Quitter la partie ?</h4><p>Êtes-vous sûr de vouloir quitter la partie ? La soirée en cours sera perdue.</p></div><div class="r"><button id="mc">Annuler</button><button class="d" id="mq">Quitter</button></div></div>`;
  $modal.classList.remove("hidden");
  $modal.querySelector("#mc").onclick = () => $modal.classList.add("hidden");
  $modal.querySelector("#mq").onclick = () => { $modal.classList.add("hidden"); home(); };
}

/* ---------- accueil ---------- */
function home() {
  const rows = [["9:00", "PM", "Pregame", "#6d8bff", "#1A44C8"], ["10:00", "PM", "Ça chauffe", "#ff8a5c", "#C9440E"], ["12:00", "AM", "Spicy", "#ff5c78", "#B3092B"], ["1:00", "AM", "Hardcore", "#b48cff", "#5214A8"], ["9:00", "PM", "Pregame", "#6d8bff", "#1A44C8"]];
  const el = h(`<div class="scr home">
    <div class="glow"></div><div class="sp"></div>
    <div style="text-align:center;position:relative">
      <div class="halo"></div>
      <div class="clip" style="height:62px;position:relative"><div class="roll" style="font-size:54px">${rows.map(r => `<div class="logo" style="height:62px;line-height:62px;color:${r[3]};text-shadow:0 0 12px ${r[4]},0 0 30px ${r[4]}">${r[0]}<small>${r[1]}</small></div>`).join("")}</div></div>
      <div class="clip" style="height:18px;margin-top:6px;position:relative"><div class="roll" style="font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase">${rows.map(r => `<div style="height:18px;line-height:18px;color:${r[3]}">${r[2]}</div>`).join("")}</div></div>
      <div class="mut" style="font-size:16px;margin-top:12px;position:relative">D'inconnus à meilleurs potes, en une soirée.</div>
    </div>
    <div class="sp"></div>
    <button class="btn" id="go" style="position:relative;margin-bottom:40px">Lancer la soirée</button>
  </div>`);
  el.addEventListener("pointerdown", () => el.classList.add("paused"), { once: true });
  el.querySelector("#go").onclick = players;
}

/* ---------- joueurs ---------- */
function players() {
  const el = h(`<div class="scr">
    <button class="x" id="bk">×</button>
    <div class="t1">Qui joue ce soir ?</div>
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
  el.querySelector("#ok").onclick = () => { if (S.players.length >= 2) packs(); };
  el.querySelector("#bk").onclick = home;
  render();
}

/* ---------- choix du pack ---------- */
function packs() {
  const el = h(`<div class="scr">
    <button class="x" id="bk">×</button>
    <div class="t1">On commence par où ?</div>
    <div style="margin-top:10px">${PACKS.map((p, i) => `<div class="pk" data-i="${i}" style="border-color:${p.col};${unlocked() || p.free ? `box-shadow:0 0 24px -8px ${p.col}` : "opacity:.8"}">
      <div><div class="n">${p.name}</div><div class="s">${p.sub}</div></div>
      <div style="text-align:right"><div class="h" style="color:${p.neon}">${p.hour} ${p.ampm}</div>${!unlocked() && !p.free ? `<div class="lock">Verrouillé</div>` : p.free && !unlocked() ? `<div class="lock" style="color:#8aa4ff">Offert</div>` : ""}</div></div>`).join("")}</div>
    <div class="sp"></div>
    <div class="seg"><button data-m="30">30 questions</button><button data-m="60">60 questions</button></div>
  </div>`);
  const seg = () => el.querySelectorAll(".seg button").forEach(b => b.classList.toggle("on", +b.dataset.m === S.mode));
  el.querySelectorAll(".seg button").forEach(b => b.onclick = () => { S.mode = +b.dataset.m; seg(); }); seg();
  el.querySelectorAll(".pk").forEach(c => c.onclick = () => { const p = PACKS[+c.dataset.i]; if (p.free || unlocked()) start(p); else paywall(p); });
  el.querySelector("#bk").onclick = players;
}

/* ---------- paywall d'ouverture ---------- */
function openPaywall() {
  let plan = "annual";
  const el = h(`<div class="scr pw" style="background:radial-gradient(110% 60% at 50% 0%, rgba(82,20,168,.45), transparent 70%), var(--bg)">
    <button class="x" id="cl">×</button>
    <div class="t1" style="margin-top:34px;padding-right:30px;font-size:31px">D'inconnus à meilleurs potes, en une soirée.</div>
    <div style="margin-top:30px">
      <div style="display:flex;gap:14px;padding:6px 0;align-items:center"><span class="logo" style="color:#6d8bff;font-size:15px;white-space:nowrap">9:00 PM</span><b style="font-size:15px">On ne se connaît pas.</b></div>
      <div style="display:flex;gap:14px;padding:6px 0;align-items:center"><span class="logo" style="color:#9b6bff;font-size:15px;white-space:nowrap">2:00 AM</span><b style="font-size:15px">On part en boîte ensemble. Potes à vie.</b></div>
    </div>
    <div class="sp"></div>
    <div class="plan on" data-p="annual"><div><div class="n">Annuel</div><div class="s">Soit 0,67 € par semaine</div></div><div class="p">34,97 €</div></div>
    <div class="plan" data-p="weekly"><div><div class="n">Semaine</div><div class="s" style="color:var(--mut)">Sans engagement</div></div><div class="p">6,70 €</div></div>
    <button class="btn" id="pay" style="margin-top:14px;background:#5214A8;box-shadow:0 0 28px -6px #5214A8">Continuer</button>
    <div class="legal"><a href="#" id="rs">Restaurer</a><a href="#">Conditions</a><a href="#">Confidentialité</a></div>
  </div>`);
  el.querySelectorAll(".plan").forEach(p => p.onclick = () => { plan = p.dataset.p; el.querySelectorAll(".plan").forEach(x => x.classList.toggle("on", x === p)); });
  el.querySelector("#pay").onclick = () => { if (PAY[plan]) location.href = PAY[plan]; };
  el.querySelector("#cl").onclick = relaunchPaywall;
  el.querySelector("#rs").onclick = (e) => { e.preventDefault(); if (store.get("unlocked", false)) home(); };
}
function relaunchPaywall() {
  const stop = (c, n, h2) => `<div style="text-align:center;width:72px"><div style="width:12px;height:12px;border-radius:50%;background:${c};box-shadow:0 0 10px ${c};margin:0 auto"></div><div style="font-size:12px;font-weight:800;color:${c};margin-top:6px">${n}</div><div style="font-size:10px;color:var(--mut)">${h2}</div></div>`;
  const el = h(`<div class="scr" style="background:radial-gradient(90% 45% at 50% 18%, rgba(242,193,78,.16), transparent 70%), radial-gradient(110% 60% at 50% 100%, rgba(82,20,168,.35), transparent 70%), var(--bg)">
    <button class="x" id="cl">×</button>
    <div style="text-align:center;font-family:'Dela Gothic One';font-size:32px;line-height:1.1;margin-top:40px;color:#ffe08a;text-shadow:0 0 10px #e6aa00,0 0 28px #e6aa00">On t'offre la soirée.</div>
    <div class="mut" style="text-align:center;margin-top:10px;color:#d1cfdd">3 jours offerts : tous les packs, jusqu'à 2 AM.</div>
    <div style="display:flex;justify-content:space-between;margin-top:34px;position:relative">
      <div style="position:absolute;left:36px;right:36px;top:5px;height:2px;background:linear-gradient(90deg,#6d8bff,#ff7a45,#ff3b5c,#f2c14e)"></div>
      ${stop("#6d8bff", "Pregame", "9 PM")}${stop("#ff7a45", "Ça chauffe", "10 PM")}${stop("#ff3b5c", "Spicy", "12 AM")}${stop("#f2c14e", "En boîte", "2 AM")}
    </div>
    <div style="margin-top:30px;font-size:13px;line-height:1.6;color:#d1cfdd;text-align:center"><b style="color:#ffe08a">Ce soir</b> : tout débloqué, tu ne paies rien.<br><b>Jour 2</b> : on te prévient avant la fin de l'essai.<br><b>Jour 3</b> : l'abonnement démarre si tu restes.</div>
    <div class="sp"></div>
    <button class="btn" id="pay" style="background:#5214A8;box-shadow:0 0 28px -6px #5214A8">Lancer la soirée<small>3 jours offerts, puis 34,97 € par an</small></button>
    <div style="text-align:center;font-size:12px;margin-top:10px;color:#c3a0ff;font-weight:700">Rien à payer aujourd'hui</div>
    <div style="text-align:center;margin-top:10px"><button class="link" id="free">Continuer avec le Pregame gratuit</button></div>
  </div>`);
  el.querySelector("#pay").onclick = () => { location.href = PAY.annual; };
  el.querySelector("#free").onclick = el.querySelector("#cl").onclick = home;
}

/* ---------- paywall ---------- */
function paywall(target) {
  let plan = "annual";
  const el = h(`<div class="scr pw" style="background:radial-gradient(100% 50% at 50% 10%, rgba(201,68,14,.35), transparent 72%), var(--bg)">
    <button class="x" id="cl">×</button>
    <div class="t1" style="margin-top:6px;padding-right:30px">D'inconnus à meilleurs potes, en une soirée.</div>
    <div style="margin-top:24px">
      <div style="display:flex;gap:14px;padding:6px 0;align-items:center"><span class="logo" style="color:#6d8bff;font-size:15px;white-space:nowrap">9:00 PM</span><b style="font-size:15px">On ne se connaît pas.</b></div>
      <div style="display:flex;gap:14px;padding:6px 0;align-items:center"><span class="logo" style="color:#9b6bff;font-size:15px;white-space:nowrap">2:00 AM</span><b style="font-size:15px">On part en boîte ensemble. Potes à vie.</b></div>
    </div>
    <div class="sp"></div>
    <div class="plan on" data-p="annual"><div><div class="n">Annuel</div><div class="s">3 jours offerts, puis 34,97 € par an</div></div><div class="p">0 €</div></div>
    <div class="plan" data-p="weekly"><div><div class="n">Semaine</div><div class="s" style="color:var(--mut)">Sans engagement</div></div><div class="p">6,70 €</div></div>
    <button class="btn" id="pay" style="margin-top:14px;background:#5214A8;box-shadow:0 0 28px -6px #5214A8">Débloquer la soirée<small id="sub">Rien à payer aujourd'hui</small></button>
    <div class="legal"><a href="#" id="rs">Restaurer</a><a href="#">Conditions</a><a href="#">Confidentialité</a></div>
  </div>`);
  el.querySelectorAll(".plan").forEach(p => p.onclick = () => {
    plan = p.dataset.p; el.querySelectorAll(".plan").forEach(x => x.classList.toggle("on", x === p));
    el.querySelector("#sub").textContent = plan === "annual" ? "Rien à payer aujourd'hui" : "6,70 € par semaine, sans engagement";
  });
  el.querySelector("#pay").onclick = () => { const u = PAY[plan]; if (u) location.href = u; else { store.set("unlocked", true); start(target); } };
  el.querySelector("#rs").onclick = (e) => { e.preventDefault(); if (store.get("unlocked", false)) start(target); };
  el.querySelector("#cl").onclick = packs;
}

/* ---------- partie ---------- */
function start(pack) { S.pack = pack; S.quarter = 0; S.used = new Set(); newQuarter(); dial(); }
function newQuarter() {
  const n = S.mode === 60 ? 12 : 6;
  const traps = S.mode === 60 ? (Math.random() < 0.5 ? 1 : 2) : 1;
  S.cells = Array.from({ length: n }, () => ({ played: false, kind: "q" }));
  S.cells[n - 1].kind = "special";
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
    ${neonName(player(), i)}
    <div class="dial breathe" id="dl" style="--c:${col}">${dialSVG(pk, S.quarter, S.cells, opts.fromProg ?? S.quarter)}
      <div class="ctr"><div class="t" id="tm" style="text-shadow:0 0 16px ${col}">${opts.fromTime || timeOf(pk, S.quarter)}<span>${pk.ampm}</span></div><div class="l" style="color:${shade(pk.col, .45)}">${pk.name}</div></div></div>
    <div class="sp"></div>
    <div id="bot" style="width:100%"></div>
    <div class="hint" id="hint">Touche le cadran pour lancer</div>
  </div>`);
  let busy = false;
  if (opts.fromProg !== undefined) {
    setTimeout(() => { el.querySelector("#tm").innerHTML = `${timeOf(pk, S.quarter)}<span>${pk.ampm}</span>`; el.querySelector("#tm").animate([{ transform: "scale(1.1)" }, { transform: "scale(1)" }], { duration: 400 }); const C = 2 * Math.PI * 100; el.querySelector("#arc").setAttribute("stroke-dasharray", `${(S.quarter / 4 * C).toFixed(1)} ${C}`); }, 350);
  }
  if (opts.countdown) {
    const b = el.querySelector("#bot");
    b.innerHTML = `<div class="cd" id="cd"><div class="bar"><div id="cb"></div></div>${opts.fork ? `<button class="hcbtn" id="hc">Plutôt Hardcore</button><br>` : ""}<button class="link" id="chg">Changer de pack</button></div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => { const cb = el.querySelector("#cb"); if (cb) cb.style.width = "0%"; }));
    const hide = () => { const cd = el.querySelector("#cd"); if (cd) { cd.style.transition = "opacity .5s"; cd.style.opacity = 0; setTimeout(() => cd.remove(), 500); } };
    const t = setTimeout(hide, 5200);
    el.querySelector("#chg").onclick = (e) => { e.stopPropagation(); clearTimeout(t); packs(); };
    if (opts.fork) el.querySelector("#hc").onclick = (e) => { e.stopPropagation(); clearTimeout(t); S.pack = PACKS[3]; S.quarter = 0; newQuarter(); dial(); };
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
  const turns = 1 + Math.random() * 2, start = Math.floor(Math.random() * n);
  let dist = Math.floor(turns * n); dist += ((target - (start + dist)) % n + n) % n;
  const dur = 1400 + turns * 450, glow = new Array(n).fill(0);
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
  await wait(550);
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
  const pk = S.pack, i = S.turn % S.players.length, c = pColor(i), q = drawQuestion(kind);
  const special = kind === "special", trap = kind === "trap";
  const line = trap ? TRAP.line : special ? shade(pk.col, .45) : qCol(pk, S.quarter);
  const card = `<div class="qcard" style="border:1px solid ${line};box-shadow:${trap ? "rgb(140,70,255)" : line} 0 0 44px -16px;${trap ? `background:${TRAP.fill}` : ""}">
    ${trap ? `<div class="kick" style="color:${TRAP.txt}">PIÈGE</div>` : special ? `<div class="kick" style="color:${shade(pk.col, .45)}">PLUS LOIN DANS LA NUIT</div>` : ""}
    <div style="${trap ? "color:#ebe1ff;font-size:22px" : ""}">${esc(q)}</div></div>`;
  const el = h(`<div class="scr">
    <button class="x" id="qx" style="font-size:18px">×</button>
    ${special ? `<div class="neon" style="font-size:26px;color:#fff;text-shadow:0 0 14px ${pk.col}">Toute la table</div>` : neonName(player(), i, 38)}
    ${card}
    <button class="obtn" id="nx" style="border-color:${trap ? TRAP.txt : shade(pk.col, .3)}">Suivant</button>
  </div>`);
  el.querySelector("#qx").onclick = confirmQuit;
  el.querySelector("#nx").onclick = () => {
    if (!special) S.turn++;
    if (special) { S.turn++; nextQuarter(); } else dial();
  };
}

function nextQuarter() {
  if (S.quarter < 3) { const from = timeOf(S.pack, S.quarter); S.quarter++; newQuarter(); dial({ fromProg: S.quarter - 1, fromTime: from }); return; }
  endOfHour();
}

async function endOfHour() {
  const cur = S.pack, order = { pregame: "chauffe", chauffe: "spicy", spicy: null, hardcore: null };
  const nextId = order[cur.id], next = nextId ? PACKS.find(p => p.id === nextId) : null;
  const to = next ? { t: `${next.hour}:00`, a: next.ampm, n: next.id === "spicy" ? "Minuit" : next.name, c: next.neon, g: next.col } : { t: "2:00", a: "AM", n: "En boîte", c: "#ffe08a", g: "#E6AA00" };
  const from = { t: `${cur.hour}:45`, a: cur.ampm, n: cur.name, c: cur.neon, g: cur.col };
  const line = (x) => `<div class="logo" style="height:64px;line-height:64px;color:${x.c};text-shadow:0 0 12px ${x.g},0 0 30px ${x.g}">${x.t}<small>${x.a}</small></div>`;
  const nm = (x) => `<div style="height:34px;line-height:34px;color:${x.c};text-shadow:0 0 10px ${x.g}">${x.n}</div>`;
  const el = h(`<div class="scr" style="padding:0">
    <div class="bglow" id="gw" style="background-color:${from.g}"></div>
    <div class="bigh" id="bh" style="opacity:0;transition:opacity .8s">
      <div class="clip" style="height:64px"><div id="r1" style="font-size:56px;transition:transform .9s cubic-bezier(.3,0,.2,1.3)">${line(from)}${line(to)}</div></div>
      <div class="clip" style="height:34px;margin-top:10px"><div id="r2" style="font-family:'Dela Gothic One';font-size:26px;transition:transform .9s cubic-bezier(.3,0,.2,1.3)">${nm(from)}${nm(to)}</div></div>
    </div></div>`);
  await wait(60);
  const gw = el.querySelector("#gw"); gw.style.opacity = .45; gw.style.top = "70%";
  el.querySelector("#bh").style.opacity = 1; await wait(1200);
  el.querySelector("#r1").style.transform = el.querySelector("#r2").style.transform = "translateY(-50%)";
  gw.style.backgroundColor = to.g; gw.style.top = "30%";
  await wait(2400);
  if (!next) return finale(el, to);
  el.querySelector("#bh").style.opacity = 0; await wait(800);
  if (!unlocked()) return endPaywall(next);
  S.pack = next; S.quarter = 0; newQuarter(); dial({ countdown: true, fork: next.id === "spicy" });
}

function finale(el, to) {
  const b = document.createElement("div");
  b.style.cssText = "position:absolute;left:22px;right:22px;bottom:max(40px,env(safe-area-inset-bottom));z-index:4;animation:fadeIn .6s ease";
  b.innerHTML = `<button class="btn" id="rj" style="background:#B88A00;box-shadow:0 0 28px -6px #E6AA00">Rejouer</button><div style="text-align:center;margin-top:14px"><button class="link" id="te">Terminer la soirée</button></div>`;
  el.appendChild(b);
  b.querySelector("#rj").onclick = packs;
  b.querySelector("#te").onclick = home;
}

function endPaywall(next) {
  const el = h(`<div class="scr" style="background:radial-gradient(100% 50% at 50% 10%, rgba(201,68,14,.4), transparent 72%), var(--bg)">
    <button class="x" id="cl">×</button>
    <div style="text-align:center;margin-top:8px">
      <div class="logo" style="font-size:44px;color:${next.neon};text-shadow:0 0 12px ${next.col},0 0 30px ${next.col}">${next.hour}:00<small>${next.ampm}</small></div>
      <div style="font-family:'Dela Gothic One';font-size:22px;color:${next.neon};text-shadow:0 0 10px ${next.col};margin-top:4px">${next.name}</div>
      <div style="font-size:15px;font-weight:700;margin-top:14px">La table est chaude. La vraie soirée commence.</div>
    </div>
    <div class="sp"></div>
    <button class="btn" id="pay" style="background:${next.col};box-shadow:0 0 28px -6px ${next.col}">On enchaîne<small>3 jours offerts, puis 34,97 € par an</small></button>
    <div style="text-align:center;font-size:12px;margin-top:10px;color:#c3a0ff;font-weight:700">Rien à payer aujourd'hui</div>
    <div style="text-align:center;margin-top:10px"><button class="link" id="te">Terminer la soirée</button></div>
    <div class="legal"><a href="#">Restaurer</a><a href="#">Conditions</a><a href="#">Confidentialité</a></div>
  </div>`);
  el.querySelector("#pay").onclick = () => { if (PAY.annual) location.href = PAY.annual; else { store.set("unlocked", true); S.pack = next; S.quarter = 0; newQuarter(); dial(); } };
  el.querySelector("#te").onclick = el.querySelector("#cl").onclick = home;
}
