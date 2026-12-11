-- Writinglab : articles animés (bouton « ✨ Transformer en article animé », fonction wl-motion, 11/12/2026).
-- Une ligne par article transformé. Lue et écrite par la fonction seulement (clé de service) : RLS activée, aucune règle.
create table if not exists public.wl_motion (
  post_id text primary key,
  statut text not null default 'en_cours' check (statut in ('en_cours', 'actif', 'retire', 'erreur')),
  titre text,
  uuid text,
  nb integer not null default 0,
  nb_gratuit integer not null default 0,
  sur_mesure boolean not null default false,
  plan jsonb,
  erreur text,
  lexical_avant text,
  moteur text,
  cout_eur numeric not null default 0,
  par text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.wl_motion enable row level security;
comment on table public.wl_motion is 'Writinglab : articles animés au défilement (tag #motion). lexical_avant = article sans les cartes Motion, juste avant la dernière transformation.';
