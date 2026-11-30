-- 🎲 회사 한 바퀴 (홈 "한 판" 카드, 🎯 한 발 자리) — 팀 전체가 같이 하는 비동기 턴제 보드게임. 2026-11-30
-- 판 하나 = 행 하나. 상태(state: 말 위치·돈·소유·로그)는 화면 엔진(src/lib/companyBoard.ts)이 계산해 통째로 저장한다.
-- 규칙:
--   · 진행 중인 판(ended_at IS NULL)은 한 번에 하나 — company_board_new
--   · 저장은 version이 맞을 때만(동시에 두 사람이 저장하면 늦은 쪽은 CONFLICT → 화면이 최신을 다시 받아 다시 계산) — company_board_commit
--   · 브라우저는 표를 읽기만(SELECT), 쓰기는 위 두 함수로만. 팀원(current_member_id)만 호출 가능
--   · 게임 규칙 검증은 화면 엔진이 한다(팀 내부 놀이라 서버 재검증은 안 함)
-- 함수 본문은 작은따옴표 본문('' 이스케이프)으로 쓴다(달러 태그 복붙 깨짐 방지). Safe to re-run.

CREATE TABLE IF NOT EXISTS company_board_games (
  id         bigserial PRIMARY KEY,
  state      jsonb NOT NULL,
  version    int NOT NULL DEFAULT 1,
  created_by uuid REFERENCES members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  ended_at   timestamptz
);
-- 진행 중인 판은 하나만
CREATE UNIQUE INDEX IF NOT EXISTS company_board_one_active ON company_board_games ((true)) WHERE ended_at IS NULL;

ALTER TABLE company_board_games ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_select" ON company_board_games;
CREATE POLICY "auth_select" ON company_board_games FOR SELECT TO authenticated USING (true);
REVOKE ALL ON company_board_games FROM anon, authenticated; -- Supabase 기본 권한(TRUNCATE 등)까지 걷어 내고 SELECT만 다시 준다
GRANT SELECT ON company_board_games TO authenticated;
GRANT ALL ON company_board_games TO service_role;
GRANT USAGE, SELECT ON SEQUENCE company_board_games_id_seq TO service_role;

-- 새 판 — 진행 중인 판이 있으면 ACTIVE
CREATE OR REPLACE FUNCTION company_board_new(p_state jsonb)
RETURNS company_board_games
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS '
DECLARE
  v_me uuid := current_member_id();
  r company_board_games;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION ''NOT_MEMBER''; END IF;
  IF p_state IS NULL OR jsonb_typeof(p_state) <> ''object'' OR octet_length(p_state::text) > 200000 THEN RAISE EXCEPTION ''BAD_INPUT''; END IF;
  IF EXISTS (SELECT 1 FROM company_board_games WHERE ended_at IS NULL) THEN RAISE EXCEPTION ''ACTIVE''; END IF;
  INSERT INTO company_board_games (state, created_by) VALUES (p_state, v_me) RETURNING * INTO r;
  RETURN r;
END ';

-- 저장 — version이 맞을 때만. p_over면 판 끝 시각도 남긴다
CREATE OR REPLACE FUNCTION company_board_commit(p_id bigint, p_version int, p_state jsonb, p_over boolean)
RETURNS company_board_games
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS '
DECLARE
  v_me uuid := current_member_id();
  r company_board_games;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION ''NOT_MEMBER''; END IF;
  IF p_state IS NULL OR jsonb_typeof(p_state) <> ''object'' OR octet_length(p_state::text) > 200000 THEN RAISE EXCEPTION ''BAD_INPUT''; END IF;
  UPDATE company_board_games
     SET state = p_state, version = version + 1, updated_at = now(),
         ended_at = CASE WHEN p_over THEN now() ELSE NULL END
   WHERE id = p_id AND version = p_version AND ended_at IS NULL
  RETURNING * INTO r;
  IF r.id IS NULL THEN RAISE EXCEPTION ''CONFLICT''; END IF;
  RETURN r;
END ';

REVOKE EXECUTE ON FUNCTION company_board_new(jsonb) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION company_board_commit(bigint, int, jsonb, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION company_board_new(jsonb) FROM anon; -- Supabase 기본 권한으로 anon에도 붙어 있다
REVOKE EXECUTE ON FUNCTION company_board_commit(bigint, int, jsonb, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION company_board_new(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION company_board_commit(bigint, int, jsonb, boolean) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

-- 실시간 반영은 처음 한 번만 따로 실행(이미 있으면 42710):
-- ALTER PUBLICATION supabase_realtime ADD TABLE company_board_games;
