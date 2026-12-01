-- 2026-12-01 회사 한 바퀴: 진행 중인 판은 동시에 2개까지 + 방장(만든 사람)이나 팀장(is_lead)이 진행 중인 판을 지울 수 있다.
-- Safe to re-run.

-- 새 판: 진행 중 2판까지(동시에 눌러도 넘지 않게 잠금)
CREATE OR REPLACE FUNCTION public.company_board_new(p_state jsonb)
 RETURNS company_board_games
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE
  v_me uuid := current_member_id();
  v_n int;
  r company_board_games;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'NOT_MEMBER'; END IF;
  IF p_state IS NULL OR jsonb_typeof(p_state) <> 'object' OR octet_length(p_state::text) > 200000 THEN RAISE EXCEPTION 'BAD_INPUT'; END IF;
  IF jsonb_typeof(p_state->'players') <> 'array' THEN RAISE EXCEPTION 'BAD_INPUT'; END IF;
  v_n := jsonb_array_length(p_state->'players');
  IF v_n < 2 OR v_n > 12 THEN RAISE EXCEPTION 'BAD_INPUT'; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_state->'players') e WHERE e->>'id' = v_me::text) THEN RAISE EXCEPTION 'NOT_PLAYER'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('company_board_new'));
  IF (SELECT count(*) FROM company_board_games WHERE ended_at IS NULL) >= 2 THEN RAISE EXCEPTION 'TOO_MANY'; END IF;
  INSERT INTO company_board_games (state, created_by) VALUES (p_state, v_me) RETURNING * INTO r;
  RETURN r;
END $fn$;

-- 판 지우기: 진행 중인 판만, 방장(created_by) 또는 팀장(자기가 없는 판도). 끝난 판은 기록으로 남긴다
CREATE OR REPLACE FUNCTION public.company_board_delete(p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE
  v_me uuid := current_member_id();
  g company_board_games;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'NOT_MEMBER'; END IF;
  SELECT * INTO g FROM company_board_games WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF g.ended_at IS NOT NULL THEN RAISE EXCEPTION 'ENDED'; END IF;
  IF g.created_by IS DISTINCT FROM v_me AND NOT is_lead() THEN RAISE EXCEPTION 'NOT_HOST'; END IF;
  DELETE FROM company_board_games WHERE id = p_id;
END $fn$;

REVOKE ALL ON FUNCTION public.company_board_new(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.company_board_delete(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_board_new(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.company_board_delete(bigint) TO authenticated;

NOTIFY pgrst, 'reload schema';
