-- Mon Laen : schéma serveur (Supabase / Postgres), prêt pour la synchronisation.
-- Non appliqué : à exécuter quand un projet Supabase sera créé.
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text, phone text, email text, language text default 'fr', country text default 'CI',
  plan text default 'free', consent_improve boolean default false, consent_improve_at timestamptz,
  created_at timestamptz default now()
);
create table public.spaces (
  id uuid primary key, owner uuid not null references auth.users on delete cascade,
  type text not null check (type in ('perso','business')), name text not null, description text,
  nicknames text[] default '{}', currency text default 'XOF', color text, icon text,
  archived boolean default false, payment_methods jsonb default '[]', sort int default 0,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create unique index one_perso_per_user on public.spaces(owner) where type = 'perso';
create table public.operations (
  id uuid primary key, owner uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('in','out','transfer')), amount bigint not null check (amount > 0),
  currency text default 'XOF', space_id uuid not null references public.spaces, to_space_id uuid references public.spaces,
  payment text, to_payment text, category text, date date not null, description text, party text,
  source text check (source in ('text','voice','manual','sms')), original_text text, confidence real,
  corrected boolean default false, status text default 'valid',
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table public.operation_history (
  id bigserial primary key, op_id uuid references public.operations on delete cascade,
  owner uuid not null references auth.users on delete cascade,
  field text, old_value text, new_value text, at timestamptz default now()
);
create table public.cash_days (
  id text primary key, owner uuid not null references auth.users on delete cascade,
  space_id uuid references public.spaces, date date, opening bigint, counted bigint, diff bigint, explanation text, closed_at timestamptz
);
create table public.reminders (
  id uuid primary key, owner uuid not null references auth.users on delete cascade, space_id uuid references public.spaces,
  name text, amount bigint, due_day int check (due_day between 1 and 31), notify_days int check (notify_days in (1,3,7)),
  active boolean default true, custom boolean default false, created_at timestamptz default now()
);
-- Journal des consultations par l'équipe (visible par le client, non modifiable)
create table public.access_log (
  id bigserial primary key, client uuid not null references auth.users on delete cascade,
  member text not null, reason text, at timestamptz default now()
);

-- Sécurité : chaque utilisateur ne voit que ses propres lignes
alter table public.profiles enable row level security;
alter table public.spaces enable row level security;
alter table public.operations enable row level security;
alter table public.operation_history enable row level security;
alter table public.cash_days enable row level security;
alter table public.reminders enable row level security;
alter table public.access_log enable row level security;
create policy own_profile on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy own_spaces on public.spaces for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy own_ops on public.operations for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy own_hist on public.operation_history for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy own_cash on public.cash_days for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy own_rem on public.reminders for all using (owner = auth.uid()) with check (owner = auth.uid());
create policy read_own_log on public.access_log for select using (client = auth.uid());
