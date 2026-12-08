-- Le Plateau : suivi des conversions (07/12/2026, Jonathan : « mettre en place un suivi sur le lien d'abonnement de l'émission »).
-- Une ligne par arrivée sur /podcast (une par visite du navigateur, avec sa provenance : ?ref=, ?utm_source=, site d'où l'on vient)
-- et par clic sur un bouton d'abonnement ou de création de compte (quel mur, combien de secondes écoutées avant).
-- vid = identifiant aléatoire du navigateur (localStorage), jamais l'adresse IP. cle = adresse du membre quand il est connecté,
-- ou rattachée après coup quand le visiteur crée son compte sur la page (action « lier »).
-- Les abonnements eux-mêmes viennent de Ghost (événements d'abonnement : page /podcast ou lien ?ref= de l'émission), recoupés ici.
create table if not exists public.pc_suivi (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  type text not null check (type in ('arrivee', 'clic')),
  bouton text,                 -- clic : entete, compte, premium, conclusion, question, vocal, manitou, gestes, chat
  cible text,                  -- clic : abonnement (offres payantes) ou compte (compte gratuit)
  source text,                 -- provenance de la visite : telegram, mail-recap, facebook.com, site, direct…
  vid text not null,
  cle text,
  role text,                   -- visiteur, gratuit, premium au moment de l'événement
  emission_id bigint,
  secondes integer not null default 0
);
create index if not exists pc_suivi_date on public.pc_suivi (created_at);
create index if not exists pc_suivi_vid on public.pc_suivi (vid);
create index if not exists pc_suivi_cle on public.pc_suivi (cle) where cle is not null;
alter table public.pc_suivi enable row level security; -- lu et écrit seulement par les fonctions (service_role)

-- ménage : 13 mois de suivi, SQL pur
select cron.unschedule(jobid) from cron.job where jobname = 'posthumain-podcast-suivi-menage';
select cron.schedule('posthumain-podcast-suivi-menage', '47 3 * * *', $$
  delete from public.pc_suivi where created_at < now() - interval '400 days';
$$);
