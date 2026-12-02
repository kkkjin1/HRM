-- 2026-12-02 룰렛 "결과 본 사람" 칸 — Roulette.tsx가 읽고 쓰는데 새 프로젝트(11-05 이사)에 칸이 없어 매번 400이 났다.
-- Safe to re-run.
ALTER TABLE public.day_state ADD COLUMN IF NOT EXISTS meal_viewer_ids   uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE public.day_state ADD COLUMN IF NOT EXISTS coffee_viewer_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE public.day_state ADD COLUMN IF NOT EXISTS snack_viewer_ids  uuid[] NOT NULL DEFAULT '{}';
NOTIFY pgrst, 'reload schema';
