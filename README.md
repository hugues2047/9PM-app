# 9PM : version web

Jeu de soirée : 4 packs (Pregame 9 PM, Ça chauffe 10 PM, Spicy 12 AM, Hardcore 1 AM), un cadran par quart d'heure, comète au tap, pièges et cases spéciales.

Site statique (index.html, styles.css, app.js, questions.json), déployé par Cloudflare à chaque push sur `main`.

- `questions.json` : base des questions (q, i = intensité 1 à 4, t = types : Spicy, Hardcore, Spéciale, Piège).
- Paiement : liens Stripe dans `PAY` en haut de `app.js`. Vides = mode démo (tout débloqué). Code promo IKNOWHUGUES (100 %) sur la page Stripe.
