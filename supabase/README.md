# Serveur Supabase — ce qui est installé

Projet : `hqgdpdnupjcknkderyac` (organisation « Mon Laen »).

Migrations appliquées (dans l'ordre, voir l'onglet *Database → Migrations* de Supabase) :

1. `monlaen_init` — table `records` (toutes les données synchronisées, une ligne par objet, protégée par propriétaire avec RLS), `access_log` (consultations du support, visibles par le client), `data_requests` (demandes d'export / suppression), `ai_calls` (journal des appels IA, sans le texte).
2. `revoke_rls_auto_enable_rpc` — durcissement.
3. `admin_dashboard` — tableau de bord : tables `admin_members` (équipe autorisée) et `admin_log` (journal), fonctions protégées `admin_data`, `admin_user_ops`, `admin_set_request`, `admin_save_member`, `admin_log_action`, `admin_me`.
4. `admin_require_internal` — la fonction de contrôle interne n'est pas appelable depuis l'extérieur.

Fonction Edge : `functions/analyze` (Gemini en priorité, Mistral en secours).
Secrets attendus côté Supabase : `GEMINI_API_KEY` (et facultatif `GEMINI_MODEL`, `MISTRAL_API_KEY`).

`schema.sql` est une ancienne ébauche plus détaillée, non appliquée.
