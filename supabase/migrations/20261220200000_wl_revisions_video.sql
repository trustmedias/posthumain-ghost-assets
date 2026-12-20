-- Writinglab — 🎬 Révision vidéo (20/12/2026, Jonathan : « ma rédactrice voit le documentaire fini, met sur pause, choisit le type de bug,
-- précise, et ça part dans une file ; un atelier Claude les traite ; elle gagne des pièces par révision »). Aucun appel à l'IA ici :
-- les remarques sont écrites par la journaliste, l'atelier programmé (abonnement Claude, pas l'API) les lit en SQL et les traite.

create table if not exists public.wl_revisions (
  id bigserial primary key,
  ref text not null,                 -- tv_videos.ref (docu-<job>) : la vidéo
  bunny_guid text not null,          -- la version revue (un nouveau rendu = un nouveau guid)
  job text,                          -- job de l'usine (sans « docu- »), pour l'atelier
  kind text not null default 'docu' check (kind in ('docu', 'long')),
  titre text,
  membre text not null,              -- wl_equipe.id de la personne qui révise
  statut text not null default 'en_cours' check (statut in ('en_cours', 'envoyee', 'en_traitement', 'traitee')),
  envoyee_le timestamptz,
  traitee_le timestamptz,
  pieces integer not null default 0, -- pièces gagnées à l'envoi (0 pour le rédacteur en chef)
  bilan text,                        -- compte rendu de l'atelier, lu dans le lab
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ref, bunny_guid, membre)
);

create table if not exists public.wl_remarques (
  id bigserial primary key,
  revision_id bigint not null references public.wl_revisions(id) on delete cascade,
  t numeric(8, 2) not null check (t >= 0),   -- secondes dans la vidéo (là où elle a mis pause)
  type text not null,                         -- id d'un type de bug (réglage revision_types)
  texte text not null default '',
  capture_path text,                          -- capture facultative, bucket writinglab (revisions/<revision>/…)
  statut text not null default 'a_traiter' check (statut in ('a_traiter', 'corrigee', 'pas_retenue')),
  reponse text,                               -- ce que l'atelier a fait, ou pourquoi ce n'est pas retenu
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists wl_remarques_revision on public.wl_remarques (revision_id, t);
create index if not exists wl_revisions_statut on public.wl_revisions (statut, envoyee_le);

alter table public.wl_revisions enable row level security;
alter table public.wl_remarques enable row level security;

-- Réglages (rédacteur en chef, Writinglab → 🎬 Révision vidéo → Réglages) ; le rédacteur en chef a toujours accès.
insert into public.wl_reglages (cle, valeur) values
  ('revision_acces', '["valisoa"]'),
  ('revision_bareme', '{"docu":12,"long":7}'),
  ('revision_types', '[
    {"id":"anatomie","emoji":"🖐️","nom":"Main, doigts ou corps déformé"},
    {"id":"traversee","emoji":"👻","nom":"Quelqu''un ou quelque chose traverse un objet"},
    {"id":"proportions","emoji":"📏","nom":"Mauvaise taille ou proportion (lit, corps, objet)"},
    {"id":"sens","emoji":"🤔","nom":"Le plan ne colle pas à ce que dit la voix"},
    {"id":"regression","emoji":"⏪","nom":"Plan remplacé ou moins bien qu''avant"},
    {"id":"texte","emoji":"🔢","nom":"Texte, chiffre ou étiquette faux"},
    {"id":"vide","emoji":"🧊","nom":"Image figée, vide ou trop petite"},
    {"id":"personnage","emoji":"🎭","nom":"Personnage qui change ou ne ressemble pas"},
    {"id":"son","emoji":"🔊","nom":"Voix, musique ou bruitage"},
    {"id":"autre","emoji":"💬","nom":"Autre"}
  ]')
on conflict (cle) do nothing;
