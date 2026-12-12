-- Writinglab : scènes sur mesure des articles animés (bouton « 🎨 Scènes sur mesure », fonction wl-motion, 12/12/2026).
-- Une ligne par proposition de l'IA. Les dessins contrôlés (scenes) y attendent le test de conformité fait dans le navigateur du
-- rédacteur en chef, puis sa validation : rien n'est écrit dans Ghost avant. rapport = le compte rendu de ce test, gardé à l'application.
-- Lue et écrite par la fonction seulement (clé de service) : RLS activée, aucune règle.
create table if not exists public.wl_motion_essais (
  id uuid primary key default gen_random_uuid(),
  post_id text not null,
  statut text not null default 'en_cours' check (statut in ('en_cours', 'pret', 'erreur', 'applique', 'ecarte')),
  nb integer not null default 0,
  proposees integer not null default 0,
  scenes jsonb,
  refus jsonb,
  rapport jsonb,
  erreur text,
  cout_eur numeric not null default 0,
  par text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists wl_motion_essais_post on public.wl_motion_essais (post_id, created_at desc);
alter table public.wl_motion_essais enable row level security;
comment on table public.wl_motion_essais is 'Writinglab : propositions de scènes sur mesure (dessins SVG contrôlés) en attente de test et de validation. Rien dans Ghost tant que statut <> applique.';
