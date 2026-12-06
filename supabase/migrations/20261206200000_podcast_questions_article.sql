-- Émission IA : une question du public porte sur un article précis (choisi dans l'onglet Questions de /podcast).
alter table public.pc_questions add column if not exists article_id text;
alter table public.pc_questions add column if not exists article_titre text;
