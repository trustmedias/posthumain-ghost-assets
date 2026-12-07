-- messages Telegram envoyés pour une émission (07/12/2026) : { annonce, rappel, debut, fin } = horodatages
alter table public.pc_emissions add column if not exists telegram_etat jsonb not null default '{}'::jsonb;
