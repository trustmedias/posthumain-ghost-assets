-- auditeurs connectés (07/12/2026) : une ligne par onglet ouvert pendant l'émission, rafraîchie toutes les 30 s par la page
create table if not exists public.pc_presence (
  emission_id bigint not null references public.pc_emissions(id) on delete cascade,
  pid text not null,
  vu_at timestamptz not null default now(),
  primary key (emission_id, pid)
);
create index if not exists pc_presence_vu on public.pc_presence (emission_id, vu_at);
alter table public.pc_presence enable row level security;
alter table public.pc_emissions add column if not exists auditeurs integer not null default 0;
alter table public.pc_emissions add column if not exists auditeurs_max integer not null default 0;
-- annonces de l'animateur sur l'audience (accueil, record) ; mémoire résumée de l'émission pour les suivantes
alter table public.pc_emissions add column if not exists audience jsonb not null default '{}'::jsonb;
alter table public.pc_emissions add column if not exists memo jsonb;
