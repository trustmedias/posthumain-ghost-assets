-- Posthumain — l'émission IA (/podcast + régie du Writinglab), 06/12/2026.
-- Tout est AJOUTÉ à côté de l'existant : tables préfixées pc_, bucket « podcast », deux tâches pg_cron.
-- Aucune table existante n'est modifiée (seulement deux lignes de secrets ajoutées dans wl_reglages, si absentes).
-- RLS activée partout, sans politique : accès uniquement par les fonctions pc-* (clé de service).

create table if not exists public.pc_reglages (
  cle text primary key,
  valeur jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.pc_emissions (
  id bigserial primary key,
  date_emission date not null,
  statut text not null default 'preparation' check (statut in ('preparation','prete','direct','terminee','annulee','erreur')),
  etape text not null default 'dossier',
  mode text not null default 'direct' check (mode in ('direct','pilote')),
  test boolean not null default false,
  debut timestamptz,              -- heure prévue du direct
  debut_reel timestamptz,
  fin timestamptz,
  duree_min int not null default 20,
  titre text,
  dossier jsonb,                  -- articles de la veille, questions d'avance
  deroule jsonb,                  -- sommaire, blocs, personnages présents
  cout_usd numeric not null default 0,
  budget_atteint boolean not null default false,
  manitou_utilise int not null default 0,
  trolls_charries int not null default 0,
  jonathan_appel_at timestamptz,
  jonathan_gag boolean not null default false,
  push_envoye boolean not null default false,
  telegram_annonce boolean not null default false,
  replay_url text,
  replay_pret boolean not null default false,
  chapitres jsonb,
  transcription text,
  erreur text,
  verrou timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists pc_emissions_jour on public.pc_emissions (date_emission) where test = false and statut <> 'annulee';
create index if not exists pc_emissions_statut on public.pc_emissions (statut);

create table if not exists public.pc_segments (
  id bigserial primary key,
  emission_id bigint not null references public.pc_emissions(id) on delete cascade,
  ordre double precision not null,
  bloc int not null default 0,
  conclusion boolean not null default false,
  voix text not null,             -- id du personnage, ou 'jonathan'
  origine text not null default 'deroule' check (origine in ('deroule','question','jonathan','manitou','reaction','gag','troll','jingle','fond')),
  consigne text,                  -- intention donnée par le déroulé
  texte text,
  meta jsonb not null default '{}'::jsonb,
  statut text not null default 'a_ecrire' check (statut in ('a_ecrire','a_dire','pret','joue','coupe','erreur')),
  audio_url text,
  audio_type text,
  duree_ms int,
  debut_prevu timestamptz,
  question_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists pc_segments_emission on public.pc_segments (emission_id, ordre);

create table if not exists public.pc_questions (
  id bigserial primary key,
  emission_id bigint references public.pc_emissions(id) on delete set null,
  source text not null default 'site' check (source in ('site','telegram','jonathan','manitou','regie')),
  auteur_email text,
  auteur_nom text,
  telegram_id bigint,
  premium boolean not null default false,
  texte text not null default '',
  statut text not null default 'attente' check (statut in ('attente','acceptee','antenne','repondue','ecartee','troll')),
  raison text,
  verdicts jsonb,
  priorite int not null default 1,
  audio_url text,
  audio_type text,
  duree_ms int,
  created_at timestamptz not null default now(),
  traitee_at timestamptz
);
create index if not exists pc_questions_emission on public.pc_questions (emission_id, statut, created_at);

create table if not exists public.pc_votes (
  id bigserial primary key,
  emission_id bigint not null references public.pc_emissions(id) on delete cascade,
  email text not null,
  type text not null check (type in ('jonathan','manitou')),
  created_at timestamptz not null default now(),
  unique (emission_id, email, type)
);

create table if not exists public.pc_ecoutes (
  emission_id bigint not null references public.pc_emissions(id) on delete cascade,
  cle text not null,              -- adresse du membre
  secondes int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (emission_id, cle)
);

create table if not exists public.pc_telegram (
  telegram_id bigint primary key,
  email text,
  nom text,
  lie_le timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.pc_telegram_codes (
  code text primary key,
  email text not null,
  expire timestamptz not null
);

create table if not exists public.pc_journal (
  id bigserial primary key,
  emission_id bigint,
  niveau text not null default 'info',
  texte text not null,
  donnees jsonb,
  created_at timestamptz not null default now()
);
create index if not exists pc_journal_emission on public.pc_journal (emission_id, created_at desc);

create table if not exists public.pc_limites (
  cle text not null,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists pc_limites_idx on public.pc_limites (cle, action, at);

alter table public.pc_reglages enable row level security;
alter table public.pc_emissions enable row level security;
alter table public.pc_segments enable row level security;
alter table public.pc_questions enable row level security;
alter table public.pc_votes enable row level security;
alter table public.pc_ecoutes enable row level security;
alter table public.pc_telegram enable row level security;
alter table public.pc_telegram_codes enable row level security;
alter table public.pc_journal enable row level security;
alter table public.pc_limites enable row level security;

-- Secrets des appels pg_cron et du webhook Telegram (ajoutés seulement s'ils n'existent pas)
insert into public.wl_reglages (cle, valeur) values ('podcast_cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (cle) do nothing;
insert into public.wl_reglages (cle, valeur) values ('podcast_telegram_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (cle) do nothing;

-- Audio : bucket public tant que le stockage Bunny n'est pas branché (noms de fichiers imprévisibles)
insert into storage.buckets (id, name, public) values ('podcast', 'podcast', true) on conflict (id) do nothing;
