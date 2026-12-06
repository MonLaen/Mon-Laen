# Mon Laen — PWA de suivi des revenus et dépenses

Application web installable (PWA) pour suivre l’argent perso et celui de plusieurs entreprises,
en écrivant ou en dictant une phrase : « reçu 5000 pour A », « carburant taxi 7500 wave »,
« j’ai pris 20 000 dans la caisse de la boutique pour moi ».

## Lancer en local

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tests de l’analyseur de phrases
npm run build    # version de production dans dist/
```

## Ce qui est fait (V1 du PRD + écrans V2)

- Inscription en 3 étapes : téléphone ou e-mail + code, espaces (Perso + 2 entreprises gratuites), « Vos données »
- Saisie écrite en langage naturel, plusieurs opérations par phrase, suggestions, phrases récentes
- Saisie vocale (reconnaissance du navigateur, fr-FR), transcription corrigible ; hors ligne, la note audio est gardée
- Question courte si l’espace manque, carte de confirmation obligatoire avec champs incertains surlignés,
  montant en lettres et lu à voix haute, alerte si montant inhabituel (10 × la moyenne)
- Écran de succès avec « Annuler » pendant 5 s, formulaire manuel de secours
- Transferts internes (retraits / apports du propriétaire), exclus des revenus et dépenses
- Tableau de bord par espace et « Tout », jour / semaine / mois, part de chaque espace
- Historique avec filtres, recherche, questions (« combien j’ai dépensé en carburant ce mois ? »),
  modification et annulation avec historique des modifications ; l’IA apprend des corrections de catégorie
- Clôture de caisse avec fond de caisse (repris de la veille) et écart expliqué
- Rapports, export PDF (relevé mensuel) et Excel (CSV), partage WhatsApp
- Conseiller (5 réponses gratuites, puis écran Pro), rappels de paiement, notifications (bilan du soir, alertes)
- Réglages : espaces, PIN, masquer les montants, Mes données (accord facultatif, consultations, export, suppression)
- Fonctionne entièrement hors connexion (données dans IndexedDB, analyse sur le téléphone)

## Architecture

- React 19 + TypeScript + Vite, Tailwind CSS v4, vite-plugin-pwa (service worker, manifeste)
- Données locales : Dexie (IndexedDB) — `src/lib/db.ts`
- Analyseur de phrases : `src/lib/parser.ts` (tests : `src/lib/parser.test.ts`)
- Calculs : `src/lib/ops.ts` · Export : `src/lib/export.ts` · Conseiller : `src/lib/advisor.ts`
- Connexion : `src/lib/auth.ts` — mode local (code affiché à l’écran) ou Supabase si `.env` est rempli

## Reste à faire

- Serveur : créer le projet Supabase, appliquer `supabase/schema.sql`, brancher la synchronisation
- Brancher Mistral (compréhension) et Voxtral/Groq (transcription) côté serveur, selon le jeu de test de 300 phrases
- Paiement de l’offre Pro, tableau de bord d’administration (PRD séparé)
- Textes juridiques à faire valider avant le lancement
