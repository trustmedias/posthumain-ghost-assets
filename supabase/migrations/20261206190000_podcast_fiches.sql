-- Émission IA : fiches d'articles résumées section par section (mini-RAG), faites une seule fois par version d'article.
create table if not exists public.pc_fiches (
  post_id text primary key,
  post_maj text not null default '',
  titre text,
  url text,
  premium boolean not null default false,
  fiche jsonb not null default '{}'::jsonb,
  modele text,
  mots_article integer,
  mots_fiche integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.pc_fiches enable row level security;
comment on table public.pc_fiches is 'Émission IA : résumé détaillé de chaque article, section par section, pioché réplique par réplique (pc-realisateur). Service role seulement.';
