# 9PM web : comment c'est construit

Dernière mise à jour : 3 décembre 2026.

## En bref

- **Site** : fichiers statiques dans `public/` (HTML, CSS, JS sans framework, `questions.json`).
- **Hébergement** : Cloudflare Workers, Worker `9pm-app`, domaine `9pm-app.com` (+ `www`), et `9pm-app.hugues2047.workers.dev`.
- **Déploiement** : automatique à chaque push sur `main` du repo GitHub `hugues2047/9PM-app` (build Cloudflare relié au repo, config dans `wrangler.jsonc`).
- **API** : `src/worker.js`, servie sur `/api/*` par le même Worker. Tout le reste est servi depuis `public/`.
- **Paiement** : Stripe (compte live « Hugues Moreau »), via des Payment Links.

## Parcours (suit le doc « 9PM : écrans de l'app »)

1. Paywall 1 à l'ouverture (si pas abonné) → croix → Paywall 2 (« On t'offre la soirée », scrollable en boucle vers l'essai) → croix ou lien « Jouer au Pregame gratuitement » → Accueil avec Pregame gratuit. Pack payant touché : Paywall 1, puis Paywall 2 si celui-ci a été vu moins de 2 fois sur l'appareil (compteur `p2n`), sinon retour au choix du pack.
2. Accueil (l'heure défile par quarts d'heure de 9:00 PM à 1:45 AM ; seules les minutes, l'heure ou AM/PM qui changent roulent) → Joueurs → Choix du pack (30 / 60 questions, 30 par défaut).
3. Cadran (croix pour quitter en haut à droite) : tap → comète de 0,8 s (1 à 1,5 tour) + 0,2 s sur la case tirée, tirage uniquement parmi les cases non jouées. Pièges et case spéciale (dernière case du quart).
4. Fin d'heure : le cadran s'efface, l'heure roule en grand, nouveau cadran + compte à rebours 5 s (« Changer de pack », à minuit « Plutôt Hardcore »).
5. Non abonné à la fin du Pregame : le cadran de Ça chauffe s'affiche verrouillé et une feuille de paywall monte par-dessus (option A retenue) : « On enchaîne » (essai) ou « Terminer la soirée ».
6. 2 AM : fin de soirée (Rejouer / Terminer).

## Questions

`public/questions.json` : 393 questions `{q, i, t}` (texte, intensité 1 à 4, types `Spicy`, `Hardcore`, `Spéciale`, `Piège`). Source : doc « 100questions : le contenu ».

Règles de tirage (`app.js`, constante `DOSE`, fonctions `quarterBag`, `nextLevel`, `pick`, `drawQuestion`, `punish`) :
- Un seul stock commun (toutes les questions sauf les Spéciales). Le tag `Hardcore` n'est plus lu.
- Pregame, Ça chauffe, Hardcore : tout le stock, Spicy compris, sans quota (les questions Spicy tombent selon leur poids dans la base). Pack Spicy : 70 % de questions taguées Spicy, 30 % du reste du stock (au même niveau d'intensité). Aucune question Spicy dans les 10 premières questions du Pregame.
- Dosage par quart : nombre de cartes de niveau 1·2·3·4 sur les 11 cases normales du mode 60.
  - Pregame et Spicy : 5·4·2·0, 3·4·3·1, 5·2·3·1, 3·3·3·2.
  - Ça chauffe : 1·5·4·1, 1·3·5·2, 2·3·4·2, 0·3·4·4.
  - Hardcore : 0·0·7·4 sur les trois premiers quarts, 0·0·5·6 au dernier.
  - Mode 30 : 5 cartes, même répartition ramenée à 5 (ex. Pregame quart 1 : 2·2·1·0).
- Respiration : après une carte de niveau 3 ou 4, la suivante est de niveau 1 ou 2 dans 75 % des cas (si le quart en contient encore). Règle ajoutée par Claude, pas encore validée.
- Si le niveau voulu est épuisé : niveau au-dessus d'abord, puis en dessous.
- Piège : question taguée Piège au niveau max du quart ; gorgées doublées.
- Hardcore : gorgées doublées sur toutes les cartes.
- Piège et Hardcore : « finis ton verre » devient « finis ton verre + 2 gorgées d'un nouveau verre ».
- Case spéciale : questions Spéciale (thèmes compris), niveau selon le quart (+1 en Ça chauffe, +2 en Hardcore). Règle de niveau ajoutée par Claude, pas encore validée.
- Une question ne revient pas dans la soirée. Aucune mémoire entre les parties.

## Stripe

| Objet | ID |
|---|---|
| Produit « 9PM : tous les packs » | `prod_Vk8HyK6TVJN6yJ` |
| Prix semestre 17,49 € / 6 mois (actuel) | `price_1UixBqCgxG3HuVAFJPkdno4e` |
| Prix annuel 34,97 € / an (ancien, plus affiché) | `price_1Uie1eCgxG3HuVAFtQq5AIhY` |
| Prix semaine 4,69 € / semaine (actuel) | `price_1UixDwCgxG3HuVAFUyyXTCvm` |
| Prix semaine 6,70 € / semaine (ancien, plus affiché) | `price_1Uie1eCgxG3HuVAFGTCCHp3E` |
| Lien semestre (3 jours d'essai, carte demandée) | https://buy.stripe.com/8x26oGeK6cwbgWofaa2sM06 (`plink_1UixBuCgxG3HuVAFKphMLDXm`) |
| Lien annuel (ancien, toujours actif, plus affiché) | https://buy.stripe.com/8x27sK9pM53J35yd222sM04 |
| Lien semaine | https://buy.stripe.com/4gM8wO9pM3ZF5dG8LM2sM07 (`plink_1UixE0CgxG3HuVAFZFBazNbe`) |
| Lien semaine 6,70 € (ancien, toujours actif, plus affiché) | https://buy.stripe.com/6oU00i45sfIn5dG2no2sM05 |
| Coupon 100 % à vie + code promo `IKNOWHUGUES` | coupon `1d3mHErm`, `promo_1Uie1nCgxG3HuVAF3RlFK5Wf` |
| Portail client (connexion par e-mail) | https://billing.stripe.com/p/login/eVq6oG31o53J21uaTU2sM01 |

Pas de TVA calculée (franchise en base supposée). Les liens renvoient sur `https://9pm-app.com/?paid=1&session_id={CHECKOUT_SESSION_ID}`.

## Déblocage des packs

- Au retour de Stripe, le site appelle `/api/verify?session_id=…`. Le Worker interroge Stripe et ne débloque que si la session est payée (ou à 0 € avec le code promo).
- Paiement fini dans un autre navigateur (TikTok, Instagram) : `/api/checkout?plan=…&d=<vid>` enregistre la session dans la table D1 `checkouts` (`session_id`, `device`, `plan`, `ts`). Au chargement et au retour sur la page, le jeu appelle `/api/access?d=<vid>` et se débloque si l'abonnement est actif ou en essai.
- Pas de double abonnement par appareil : si l'appareil a déjà un abonnement actif, `/api/checkout` débloque au lieu de faire payer ; si un paiement est déjà ouvert, il est repris.
- « Restaurer mes achats » : `/api/restore` cherche un abonnement actif ou en essai pour l'e-mail donné.
- Le déblocage est ensuite gardé sur l'appareil (`localStorage`, clé `9pm_unlocked`).
- Secret `STRIPE_KEY` (clé restreinte Stripe, lecture seule : Checkout Sessions, Customers, Subscriptions) configuré dans Cloudflare le 4 décembre 2026 (Workers & Pages > 9pm-app > Settings > Variables and Secrets). Sans ce secret, l'API répondrait `no_key` et le site débloquerait sur simple retour de Stripe.
- Une session inconnue ou non payée ne débloque rien. Si Stripe ne répond pas, rien n'est débloqué : le joueur peut ensuite « Restaurer mes achats ».

## Mesure d'audience

Deux couches, sans service tiers payant :

1. **Cloudflare Web Analytics** : visites, pages, provenance, pays, appareils. Sans cookie. Dans Cloudflare : Analytics & Logs > Web Analytics.
2. **Mesure maison** : le site envoie des événements anonymes à `POST /api/e` ; le Worker les écrit dans la base D1 `9pm-analytics` (id `7f0cf721-cbb8-4281-a09b-aaa9a80faf32`, table `events`). Tableau de bord : **https://9pm-app.com/stats** (mot de passe donné à Hugues, seule son empreinte SHA-256 est dans `wrangler.jsonc`, variable `STATS_PW_SHA256`).

Identifiants : `vid` (aléatoire, gardé dans le navigateur), `sid` (par onglet). Le `vid` est aussi associé à la session Stripe quand un paiement est lancé (table `checkouts`). Pays (Cloudflare) et type d'appareil ajoutés côté serveur. Aucune donnée personnelle dans `events`.

| Événement | Quand | Propriétés |
|---|---|---|
| `visit` | chargement du site | `path` ; provenance (`utm_source`, `ref` ou référent) |
| `paywall_view` / `paywall_close` | paywall affiché / fermé | `w` : `p1`, `p2`, `pack`, `end` |
| `checkout_click` | clic vers Stripe | `w`, `plan` (`semester`, `weekly` ; `annual` avant le 4/12) |
| `purchase` | paiement vérifié au retour de Stripe | |
| `restore` | « Restaurer mes achats » | `ok` |
| `home`, `settings`, `fullscreen` | écrans / plein écran | |
| `players` | joueurs validés | `n` |
| `paywall_free` | lien « Jouer au Pregame gratuitement » (paywall 2) | `w` |
| `pack_start` | pack lancé | `pack`, `mode` |
| `question` | question affichée | `kind` (`q`, `trap`, `special`), `pack`, `q` (quart) |
| `quarter` | quart terminé | `pack`, `q` (1 à 4), `mode` |
| `hour` | fin d'une heure | `pack`, `next` |
| `pack_change` | « Changer de pack » ou « Plutôt Hardcore » | `from`, `to` |
| `quit` | « Quitter la partie » | `pack`, `q` |
| `night_end` | arrivée à 2 AM | `pack` |

Requêtes libres possibles directement sur D1 (console Cloudflare ou outil D1).

Astuce : mettre `?utm_source=tiktok` (ou `instagram`, `bio`…) dans les liens partagés pour voir d'où viennent les gens.

## Divers

- Plein écran : demandé au premier toucher (Chrome, Android). Sur iPhone : « Ajouter à l'écran d'accueil » (manifest `display: fullscreen`).
- Contact : `hugues2047@gmail.com` (provisoire).
- Pages légales : `public/conditions.html`, `public/confidentialite.html`.
- Cache : les fichiers sont versionnés (`?v=5`) ; à incrémenter dans `index.html` et `app.js` à chaque changement.

## Pistes suivantes

- Webhook Stripe + base (Supabase ou D1) pour suivre les abonnements et révoquer un accès après annulation.
- Fonction de partage (viralité), prévue le 4 décembre.
- Version anglaise (questions déjà traduites dans le doc « 9PM : questions (English) »).
