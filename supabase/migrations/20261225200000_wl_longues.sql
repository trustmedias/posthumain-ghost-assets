-- Writinglab — 🎬 Révision vidéo : les versions longues YouTube passent aussi par la rédaction (25/12/2026, Jonathan : « il faut
-- aussi que les versions longues passent par elle, c'est quand même 7 minutes, il peut y avoir plein de problèmes »).
-- L'usine rend la version longue quelques jours avant sa sortie et la dépose ici (fonction wl-longue) ; le jour J elle reprend
-- la vidéo relue et corrigée au lieu d'en rendre une autre. Table à part de tv_videos : une version longue n'est jamais une page
-- de Posthumain TV, et rien de ce qui publie les documentaires ne peut la prendre pour l'un d'eux.
create table if not exists public.wl_longues (
  ref text primary key,                 -- long-<job>
  job text not null,                    -- job de l'usine : jobs/<job>, release render-<job>
  sortie date not null,                 -- jour de sortie sur YouTube
  titre text not null,
  status text not null default 'fetching' check (status in ('fetching', 'encoding', 'ready', 'error', 'retiree', 'supprimee')),
  bunny_guid text,
  bunny_library_id text,
  replaced_guid text,                   -- ancienne vidéo Bunny, supprimée une fois la nouvelle encodée
  duration integer,
  limite timestamptz not null,          -- dernier moment pour envoyer une révision (avant le dernier passage de l'atelier)
  prise_le timestamptz,                 -- l'usine a repris la vidéo pour la publier : plus rien ne se corrige
  youtube_id text,
  rendu jsonb,                          -- réponse du rendu (chapitres, durées, relecture automatique), rendue à l'usine le jour J
  plan text,                            -- empreinte du script rendu : l'usine signale un script changé depuis
  code text not null default replace(gen_random_uuid()::text, '-', ''), -- demandé par « remplacer » (atelier)
  attempts integer not null default 0,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists wl_longues_sortie on public.wl_longues (sortie);
alter table public.wl_longues enable row level security;
revoke all on public.wl_longues from anon, authenticated;

-- Toutes les vidéos que la rédaction peut revoir : documentaires (tv_videos) et versions longues. close_le : fin de la révision
-- d'une version longue (heure limite, ou reprise par l'usine).
create or replace view public.wl_videos with (security_invoker = true) as
select ref, bunny_guid, bunny_library_id, title, status, duration, created_at, updated_at, published_at, youtube_id,
       null::date as sortie, null::timestamptz as limite, null::timestamptz as close_le
from public.tv_videos where ref like 'docu-%'
union all
select ref, bunny_guid, bunny_library_id, titre, status, duration, created_at, updated_at, null::timestamptz, youtube_id,
       sortie, limite, least(limite, prise_le)
from public.wl_longues;
revoke all on public.wl_videos from anon, authenticated;

-- Avance les encodages en cours et supprime les vidéos de relecture 14 jours après la sortie. Aucun appel quand il n'y a rien à faire.
select cron.unschedule('writinglab-longues-sync') where exists (select 1 from cron.job where jobname = 'writinglab-longues-sync');
select cron.schedule('writinglab-longues-sync', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-longue',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"action": "sync"}'::jsonb
  )
  where exists (select 1 from public.wl_longues where status in ('fetching', 'encoding') or replaced_guid is not null
    or (status in ('ready', 'error', 'retiree') and bunny_guid is not null and sortie < current_date - 14));
$$);
