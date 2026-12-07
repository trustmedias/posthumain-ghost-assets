-- Chat en direct du Plateau (07/12/2026) : messages des membres (gratuits compris) et réactions en un clic, pendant l'émission
create table if not exists public.pc_chat (
  id bigserial primary key,
  emission_id bigint references public.pc_emissions(id) on delete cascade,
  membre text not null,                       -- e-mail du membre (jamais renvoyé au public)
  prenom text,                                -- affiché seulement si la personne l'a voulu
  premium boolean not null default false,
  type text not null default 'message' check (type in ('message', 'reaction')),
  texte text not null,
  statut text not null default 'ok' check (statut in ('ok', 'masque')),
  created_at timestamptz not null default now()
);
create index if not exists pc_chat_emission_id on public.pc_chat (emission_id, id);
create index if not exists pc_chat_membre on public.pc_chat (membre, id desc);
alter table public.pc_chat enable row level security;
-- où en est l'animateur avec le chat (dernier message lu, heure du dernier coup d'œil, nombre de coups d'œil)
alter table public.pc_emissions add column if not exists chat_etat jsonb not null default '{}'::jsonb;
-- origines manquantes : « auditeur » (question vocale diffusée, oubliée le 06/12) et « chat » (l'animateur lit le chat)
alter table public.pc_segments drop constraint if exists pc_segments_origine_check;
alter table public.pc_segments add constraint pc_segments_origine_check check (origine = any (array['deroule','question','jonathan','manitou','reaction','gag','troll','jingle','fond','auditeur','chat']));
-- code court anonyme par membre et par émission (on suit la conversation sans nommer personne)
alter table public.pc_chat add column if not exists code text;
-- modération du chat par la régie (séparée de chat_etat, écrit par le réalisateur) : { masques: [id], bannis: [code] }
alter table public.pc_emissions add column if not exists chat_moderation jsonb not null default '{}'::jsonb;
