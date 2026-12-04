# 9PM web : comment c'est construit

Dernière mise à jour : 3 décembre 2026.

## En bref

- **Site** : fichiers statiques dans `public/` (HTML, CSS, JS sans framework, `questions.json`).
- **Hébergement** : Cloudflare Workers, Worker `9pm-app`, domaine `9pm-app.com` (+ `www`), et `9pm-app.hugues2047.workers.dev`.
- **Déploiement** : automatique à chaque push sur `main` du repo GitHub `hugues2047/9PM-app` (build Cloudflare relié au repo, config dans `wrangler.jsonc`).
- **API** : `src/worker.js`, servie sur `/api/*` par le même Worker. Tout le reste est servi depuis `public/`.
- **Paiement** : Stripe (compte live « Hugues Moreau »), via des Payment Links.

## Parcours (suit le doc « 9PM : écrans de l'app »)

1. Paywall 1 à l'ouverture (si pas abonné) → croix → Paywall 2 (« On t'offre la soirée », scrollable en boucle vers l'essai) → croix → Accueil avec Pregame gratuit.
2. Accueil (heure qui défile) → Joueurs → Choix du pack (30 / 60 questions).
3. Cadran : tap → comète (1 à 3 tours), tirage uniquement parmi les cases non jouées. Pièges et case spéciale (dernière case du quart).
4. Fin d'heure : le cadran s'efface, l'heure roule en grand, nouveau cadran + compte à rebours 5 s (« Changer de pack », à minuit « Plutôt Hardcore »).
5. Non abonné à la fin du Pregame : paywall de fin option C (heure en titre, carte « Tu es ici », scroll vers l'essai).
6. 2 AM : fin de soirée (Rejouer / Terminer).

## Questions

`public/questions.json` : 393 questions `{q, i, t}` (texte, intensité 1 à 4, types `Spicy`, `Hardcore`, `Spéciale`, `Piège`). Source : doc « 100questions : le contenu ».

Règles de tirage (`app.js`, fonctions `pool`, `targetLevel`, `drawQuestion`) :
- Pregame : questions sans type, intensité 1 et 2 (quarts : 1, 1, 2, 2).
- Ça chauffe : sans type, intensité 2 à 4 (quarts : 2, 3, 3, 4).
- Spicy : type Spicy (quarts : 1, 2, 3, 4).
- Hardcore : type Hardcore + Spicy d'intensité 4.
- Piège : questions marquées Piège du pack, un niveau au-dessus.
- Case spéciale : questions Spéciale (hors thèmes « Noël : », etc.) ou intensité 4 du pack.
- Une question tirée ne revient pas de la soirée.

## Stripe

| Objet | ID |
|---|---|
| Produit « 9PM : tous les packs » | `prod_Vk8HyK6TVJN6yJ` |
| Prix annuel 34,97 € / an | `price_1Uie1eCgxG3HuVAFtQq5AIhY` |
| Prix semaine 6,70 € / semaine | `price_1Uie1eCgxG3HuVAFGTCCHp3E` |
| Lien annuel (3 jours d'essai, carte demandée) | https://buy.stripe.com/8x27sK9pM53J35yd222sM04 |
| Lien semaine | https://buy.stripe.com/6oU00i45sfIn5dG2no2sM05 |
| Coupon 100 % à vie + code promo `IKNOWHUGUES` | coupon `1d3mHErm`, `promo_1Uie1nCgxG3HuVAF3RlFK5Wf` |
| Portail client (connexion par e-mail) | https://billing.stripe.com/p/login/eVq6oG31o53J21uaTU2sM01 |

Pas de TVA calculée (franchise en base supposée). Les liens renvoient sur `https://9pm-app.com/?paid=1&session_id={CHECKOUT_SESSION_ID}`.

## Déblocage des packs

- Au retour de Stripe, le site appelle `/api/verify?session_id=…`. Le Worker interroge Stripe et ne débloque que si la session est payée (ou à 0 € avec le code promo).
- « Restaurer mes achats » : `/api/restore` cherche un abonnement actif ou en essai pour l'e-mail donné.
- Le déblocage est ensuite gardé sur l'appareil (`localStorage`, clé `9pm_unlocked`).
- Secret `STRIPE_KEY` (clé restreinte Stripe, lecture seule : Checkout Sessions, Customers, Subscriptions) configuré dans Cloudflare le 4 décembre 2026 (Workers & Pages > 9pm-app > Settings > Variables and Secrets). Sans ce secret, l'API répondrait `no_key` et le site débloquerait sur simple retour de Stripe.
- Une session inconnue ou non payée ne débloque rien. Si Stripe ne répond pas, rien n'est débloqué : le joueur peut ensuite « Restaurer mes achats ».

## Divers

- Plein écran : demandé au premier toucher (Chrome, Android). Sur iPhone : « Ajouter à l'écran d'accueil » (manifest `display: fullscreen`).
- Contact : `hugues2047@gmail.com` (provisoire).
- Pages légales : `public/conditions.html`, `public/confidentialite.html`.
- Cache : les fichiers sont versionnés (`?v=5`) ; à incrémenter dans `index.html` et `app.js` à chaque changement.

## Pistes suivantes

- Webhook Stripe + base (Supabase ou D1) pour suivre les abonnements et révoquer un accès après annulation.
- Fonction de partage (viralité), prévue le 4 décembre.
- Version anglaise (questions déjà traduites dans le doc « 9PM : questions (English) »).
