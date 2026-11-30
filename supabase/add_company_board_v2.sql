-- 🎲 회사 한 바퀴 v2 (2026-11-30): 멤버를 골라 판을 여러 개 동시에. add_company_board.sql 다음에 실행.
--   · 진행 중인 판 하나 제한(company_board_one_active) 제거 → 동시에 최대 5판
--   · 새 판은 만드는 사람이 참가자에 들어 있어야 함, 참가자 2~12명
--   · 저장(commit)은 그 판 참가자만
-- 함수 본문은 작은따옴표 본문('' 이스케이프). Safe to re-run.

DROP INDEX IF EXISTS company_board_one_active;

CREATE OR REPLACE FUNCTION company_board_new(p_state jsonb)
RETURNS company_board_games
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS '
DECLARE
  v_me uuid := current_member_id();
  v_n int;
  r company_board_games;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION ''NOT_MEMBER''; END IF;
  IF p_state IS NULL OR jsonb_typeof(p_state) <> ''object'' OR octet_length(p_state::text) > 200000 THEN RAISE EXCEPTION ''BAD_INPUT''; END IF;
  IF jsonb_typeof(p_state->''players'') <> ''array'' THEN RAISE EXCEPTION ''BAD_INPUT''; END IF;
  v_n := jsonb_array_length(p_state->''players'');
  IF v_n < 2 OR v_n > 12 THEN RAISE EXCEPTION ''BAD_INPUT''; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_state->''players'') e WHERE e->>''id'' = v_me::text) THEN RAISE EXCEPTION ''NOT_PLAYER''; END IF;
  IF (SELECT count(*) FROM company_board_games WHERE ended_at IS NULL) >= 5 THEN RAISE EXCEPTION ''TOO_MANY''; END IF;
  INSERT INTO company_board_games (state, created_by) VALUES (p_state, v_me) RETURNING * INTO r;
  RETURN r;
END ';

CREATE OR REPLACE FUNCTION company_board_commit(p_id bigint, p_version int, p_state jsonb, p_over boolean)
RETURNS company_board_games
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS '
DECLARE
  v_me uuid := current_member_id();
  r company_board_games;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION ''NOT_MEMBER''; END IF;
  IF p_state IS NULL OR jsonb_typeof(p_state) <> ''object'' OR octet_length(p_state::text) > 200000 THEN RAISE EXCEPTION ''BAD_INPUT''; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM company_board_games g, jsonb_array_elements(g.state->''players'') e
     WHERE g.id = p_id AND e->>''id'' = v_me::text
  ) THEN RAISE EXCEPTION ''NOT_PLAYER''; END IF;
  UPDATE company_board_games
     SET state = p_state, version = version + 1, updated_at = now(),
         ended_at = CASE WHEN p_over THEN now() ELSE NULL END
   WHERE id = p_id AND version = p_version AND ended_at IS NULL
  RETURNING * INTO r;
  IF r.id IS NULL THEN RAISE EXCEPTION ''CONFLICT''; END IF;
  RETURN r;
END ';

REVOKE EXECUTE ON FUNCTION company_board_new(jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION company_board_commit(bigint, int, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION company_board_new(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION company_board_commit(bigint, int, jsonb, boolean) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
