-- Questions vocales du Plateau (06/12/2026) : transcription brute (ElevenLabs Scribe, sans remise en forme), accord pour diffuser la voix, gain de normalisation
alter table public.pc_questions add column if not exists transcription text;
alter table public.pc_questions add column if not exists voix_antenne boolean not null default false;
alter table public.pc_questions add column if not exists audio_gain real;
