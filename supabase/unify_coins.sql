-- 2026-12-01 코인 지갑 하나로: 🪙 = race_garage.coins
--   버는 곳: 레이싱(race_reward) · 폭탄 놀이터(bomb_reward) · 격투기·포격전(game_reward, 새로) · 팀 나무 물주기(하루 1번 +1, 트리거)
--   쓰는 곳: 차 부품·실내(race_*) · 폭탄 옷장(bomb_buy·bomb_gift) · 호떡 물건 보태기(pet_fund)
--   bomb_closet.coins 는 화면 호환용 거울(race_garage.coins 를 트리거로 따라감) — 여기에 직접 더하거나 빼지 않는다.
--   pet_coins() = 지갑 잔액(예전: 물주기 수 − 보탠 수).
--   1회 이전: 지금 잔액 = 차고 + 옷장 + 호떡(예전 계산). 백업 coin_unify_backup. coin_migrations 표시로 두 번 돌지 않는다.
-- Safe to re-run.

-- ── 0. 표 ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS coin_migrations (name text PRIMARY KEY, done_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS coin_unify_backup (
  member_id uuid PRIMARY KEY, race int NOT NULL, bomb int NOT NULL, pet int NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
-- 물주기 코인 지급 기록(사람·날짜당 1번 — 물주기 줄을 지웠다 다시 넣어도 또 받지 않게)
CREATE TABLE IF NOT EXISTS coin_water_grants (member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE, watered_date date NOT NULL, PRIMARY KEY (member_id, watered_date));
-- 격투기·포격전 보상(같은 판 한 번 · 하루 상한)
CREATE TABLE IF NOT EXISTS game_rewards (
  member_id  uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  game       text NOT NULL CHECK (game IN ('brawl', 'fort')),
  gid        text NOT NULL,
  day        date NOT NULL,
  result     text NOT NULL,
  rank       int NOT NULL,
  humans     int NOT NULL,
  coins      int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, game, gid)
);
CREATE INDEX IF NOT EXISTS game_rewards_day_idx ON game_rewards (member_id, game, day);

ALTER TABLE coin_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE coin_unify_backup ENABLE ROW LEVEL SECURITY;
ALTER TABLE coin_water_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE game_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON coin_migrations, coin_unify_backup, coin_water_grants, game_rewards FROM anon, authenticated;
DROP POLICY IF EXISTS "read_all" ON game_rewards;
CREATE POLICY "read_all" ON game_rewards FOR SELECT TO authenticated USING (true);
GRANT SELECT ON game_rewards TO authenticated;
GRANT ALL ON coin_migrations, coin_unify_backup, coin_water_grants, game_rewards TO service_role;

-- ── 1. 1회 이전(예전 pet_coins 로 계산하므로 pet_coins 를 바꾸기 전에) ──────────
INSERT INTO coin_unify_backup (member_id, race, bomb, pet)
SELECT m.id, COALESCE(g.coins, 0), COALESCE(b.coins, 0), GREATEST(0, pet_coins(m.id))
  FROM members m
  LEFT JOIN race_garage g ON g.member_id = m.id
  LEFT JOIN bomb_closet b ON b.member_id = m.id
 WHERE NOT EXISTS (SELECT 1 FROM coin_migrations WHERE name = 'unify_2026_12_01')
ON CONFLICT (member_id) DO NOTHING;

INSERT INTO race_garage (member_id, coins)
SELECT member_id, race + bomb + pet FROM coin_unify_backup
 WHERE NOT EXISTS (SELECT 1 FROM coin_migrations WHERE name = 'unify_2026_12_01')
ON CONFLICT (member_id) DO UPDATE SET coins = EXCLUDED.coins, updated_at = now()
 WHERE NOT EXISTS (SELECT 1 FROM coin_migrations WHERE name = 'unify_2026_12_01');

-- 이미 한 물주기는 예전 방식으로 받은 셈 → 다시 주지 않는다
INSERT INTO coin_water_grants (member_id, watered_date)
SELECT DISTINCT member_id, watered_date FROM team_tree_waterings
ON CONFLICT DO NOTHING;

INSERT INTO coin_migrations (name) VALUES ('unify_2026_12_01') ON CONFLICT DO NOTHING;

-- ── 2. 지갑 더하기(내부용) ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION coin_add(p_member uuid, p_n int)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v int;
BEGIN
  INSERT INTO race_garage (member_id, coins) VALUES (p_member, GREATEST(0, p_n))
  ON CONFLICT (member_id) DO UPDATE SET coins = race_garage.coins + p_n, updated_at = now()
  RETURNING coins INTO v;
  RETURN v;
END $fn$;

-- ── 3. 옷장 거울 ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION coin_mirror_closet()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  UPDATE bomb_closet SET coins = NEW.coins WHERE member_id = NEW.member_id AND coins IS DISTINCT FROM NEW.coins;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS coin_mirror_closet ON race_garage;
CREATE TRIGGER coin_mirror_closet AFTER INSERT OR UPDATE OF coins ON race_garage
  FOR EACH ROW EXECUTE FUNCTION coin_mirror_closet();

CREATE OR REPLACE FUNCTION coin_closet_init()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  NEW.coins := COALESCE((SELECT coins FROM race_garage WHERE member_id = NEW.member_id), 0);
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS coin_closet_init ON bomb_closet;
CREATE TRIGGER coin_closet_init BEFORE INSERT ON bomb_closet
  FOR EACH ROW EXECUTE FUNCTION coin_closet_init();

UPDATE bomb_closet b SET coins = g.coins FROM race_garage g WHERE g.member_id = b.member_id AND b.coins IS DISTINCT FROM g.coins;
UPDATE bomb_closet b SET coins = 0 WHERE NOT EXISTS (SELECT 1 FROM race_garage g WHERE g.member_id = b.member_id) AND b.coins <> 0;

-- ── 4. 물주기 = 하루 1번 +1(오늘 날짜만) ─────────────────────────────────
CREATE OR REPLACE FUNCTION coin_on_water()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NEW.watered_date <> (now() AT TIME ZONE 'Asia/Seoul')::date THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || NEW.member_id::text));
  INSERT INTO coin_water_grants (member_id, watered_date) VALUES (NEW.member_id, NEW.watered_date) ON CONFLICT DO NOTHING;
  IF FOUND THEN PERFORM coin_add(NEW.member_id, 1); END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS coin_on_water ON team_tree_waterings;
CREATE TRIGGER coin_on_water AFTER INSERT ON team_tree_waterings
  FOR EACH ROW EXECUTE FUNCTION coin_on_water();

-- ── 5. 호떡: 잔액 = 지갑, 보태면 지갑에서 뺀다 ─────────────────────────────
CREATE OR REPLACE FUNCTION pet_coins(p_member uuid)
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE((SELECT coins FROM race_garage WHERE member_id = p_member), 0)
$fn$;

CREATE OR REPLACE FUNCTION pet_fund(p_item text, p_amount int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_me uuid := current_member_id();
  p pets;
  v_price int := pet_item_price(p_item);
  v_funded int;
  v_put int;
  v_done boolean := false;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'NOT_MEMBER'; END IF;
  IF v_price IS NULL THEN RAISE EXCEPTION 'BAD_ITEM'; END IF;
  IF p_amount IS NULL OR p_amount < 1 THEN RAISE EXCEPTION 'BAD_AMOUNT'; END IF;
  SELECT * INTO p FROM pets WHERE status <> 'graduated' ORDER BY id DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_PET'; END IF;
  PERFORM 1 FROM pets WHERE id = p.id FOR UPDATE;   -- 동시에 보태도 한 줄로
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || v_me::text));
  IF EXISTS (SELECT 1 FROM pet_items WHERE pet_id = p.id AND item = p_item) THEN RAISE EXCEPTION 'OWNED'; END IF;
  SELECT COALESCE(sum(amount), 0) INTO v_funded FROM pet_item_funds WHERE pet_id = p.id AND item = p_item;
  v_put := LEAST(p_amount, v_price - v_funded);
  IF pet_coins(v_me) < v_put THEN RAISE EXCEPTION 'NO_COIN'; END IF;
  UPDATE race_garage SET coins = coins - v_put, updated_at = now() WHERE member_id = v_me;
  INSERT INTO pet_item_funds (pet_id, item, member_id, amount) VALUES (p.id, p_item, v_me, v_put);
  v_funded := v_funded + v_put;
  IF v_funded >= v_price THEN
    INSERT INTO pet_items (pet_id, item, member_id, price) VALUES (p.id, p_item, v_me, v_price);   -- member_id = 마지막에 채운 사람
    v_done := true;
  END IF;
  RETURN jsonb_build_object('ok', true, 'put', v_put, 'funded', v_funded, 'price', v_price, 'done', v_done, 'coins', pet_coins(v_me));
END $fn$;

-- ── 6. 폭탄 옷장: 지갑에서 빼고 넣는다(옷장 coins 는 거울) ─────────────────────
CREATE OR REPLACE FUNCTION bomb_buy(p_part text)
RETURNS bomb_closet LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  me uuid := bomb_me();
  price int := bomb_part_price(p_part);
  c bomb_closet;
  w int;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'NOT_MEMBER'; END IF;
  IF price <= 0 THEN RAISE EXCEPTION 'NOT_FOR_SALE %', p_part; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || me::text));
  INSERT INTO bomb_closet (member_id) VALUES (me) ON CONFLICT (member_id) DO NOTHING;
  SELECT * INTO c FROM bomb_closet WHERE member_id = me FOR UPDATE;
  IF p_part = ANY (c.owned) THEN RAISE EXCEPTION 'ALREADY_OWNED'; END IF;
  w := pet_coins(me);
  IF w < price THEN RAISE EXCEPTION 'NOT_ENOUGH_COINS %', w; END IF;
  UPDATE race_garage SET coins = coins - price, updated_at = now() WHERE member_id = me;
  UPDATE bomb_closet SET owned = array_append(owned, p_part), updated_at = now()
  WHERE member_id = me RETURNING * INTO c;
  RETURN c;
END $fn$;

CREATE OR REPLACE FUNCTION bomb_gift(p_to uuid, p_part text, p_message text)
RETURNS bomb_closet LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  me uuid := bomb_me();
  price int := bomb_part_price(p_part);
  c bomb_closet;
  t bomb_closet;
  w int;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'NOT_MEMBER'; END IF;
  IF p_to = me THEN RAISE EXCEPTION 'SELF_GIFT'; END IF;
  IF price <= 0 THEN RAISE EXCEPTION 'NOT_FOR_SALE %', p_part; END IF;
  IF NOT EXISTS (SELECT 1 FROM members WHERE id = p_to AND left_at IS NULL) THEN RAISE EXCEPTION 'NO_SUCH_MEMBER'; END IF;
  -- 두 사람 잠금은 id 순서대로 (서로 동시에 보내도 교착 없게)
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || LEAST(me, p_to)::text));
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || GREATEST(me, p_to)::text));
  INSERT INTO bomb_closet (member_id) VALUES (me), (p_to) ON CONFLICT (member_id) DO NOTHING;
  SELECT * INTO c FROM bomb_closet WHERE member_id = me FOR UPDATE;
  SELECT * INTO t FROM bomb_closet WHERE member_id = p_to FOR UPDATE;
  IF p_part = ANY (t.owned) THEN RAISE EXCEPTION 'ALREADY_OWNED'; END IF;
  w := pet_coins(me);
  IF w < price THEN RAISE EXCEPTION 'NOT_ENOUGH_COINS %', w; END IF;
  UPDATE bomb_closet SET owned = array_append(owned, p_part), updated_at = now() WHERE member_id = p_to;
  INSERT INTO bomb_gifts (from_id, to_id, part, message) VALUES (me, p_to, p_part, NULLIF(left(btrim(COALESCE(p_message, '')), 60), ''));
  UPDATE race_garage SET coins = coins - price, updated_at = now() WHERE member_id = me;
  SELECT * INTO c FROM bomb_closet WHERE member_id = me;
  RETURN c;
END $fn$;

-- 보상 규칙·상한은 add_bomb_closet.sql 그대로, 코인만 지갑으로
CREATE OR REPLACE FUNCTION bomb_reward(p_gid text, p_kind text, p_result text, p_rescues int, p_pops int, p_hits int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  me uuid := bomb_me();
  today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  r int := LEAST(20, GREATEST(0, COALESCE(p_rescues, 0)));
  po int := LEAST(20, GREATEST(0, COALESCE(p_pops, 0)));
  h int := LEAST(20, GREATEST(0, COALESCE(p_hits, 0)));
  want int;
  got_today int;
  got_solo int;
  give int;
  before bomb_closet;
  c bomb_closet;
  newly text[] := '{}';
  k text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'NOT_MEMBER'; END IF;
  IF p_kind NOT IN ('vs', 'cpu', 'practice') THEN RAISE EXCEPTION 'BAD_KIND'; END IF;
  IF p_kind = 'practice' THEN p_result := 'clear';
  ELSIF p_result NOT IN ('win', 'lose', 'draw') THEN RAISE EXCEPTION 'BAD_RESULT';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || me::text));
  INSERT INTO bomb_closet (member_id) VALUES (me) ON CONFLICT (member_id) DO NOTHING;
  SELECT * INTO before FROM bomb_closet WHERE member_id = me FOR UPDATE;
  IF EXISTS (SELECT 1 FROM bomb_rewards WHERE member_id = me AND gid = p_gid) THEN
    RETURN jsonb_build_object('coins', 0, 'unlocked', '[]'::jsonb, 'dup', true, 'closet', to_jsonb(before));
  END IF;
  IF p_kind = 'vs' THEN want := CASE WHEN p_result = 'win' THEN 5 ELSE 2 END;
  ELSIF p_kind = 'cpu' THEN want := CASE WHEN p_result = 'win' THEN 2 ELSE 1 END;
  ELSE want := 1;
  END IF;
  IF p_kind <> 'practice' THEN want := want + LEAST(3, r); END IF;
  SELECT COALESCE(sum(coins), 0) INTO got_today FROM bomb_rewards WHERE member_id = me AND day = today;
  SELECT COALESCE(sum(coins), 0) INTO got_solo FROM bomb_rewards WHERE member_id = me AND day = today AND kind <> 'vs';
  give := LEAST(want, GREATEST(0, 30 - got_today));
  IF p_kind <> 'vs' THEN give := LEAST(give, GREATEST(0, 6 - got_solo)); END IF;
  INSERT INTO bomb_rewards (member_id, gid, day, kind, result, coins) VALUES (me, p_gid, today, p_kind, p_result, give);
  IF give > 0 THEN PERFORM coin_add(me, give); END IF;
  IF p_kind = 'practice' THEN
    SELECT * INTO c FROM bomb_closet WHERE member_id = me;
  ELSE
    UPDATE bomb_closet SET
      games = games + 1, wins = wins + CASE WHEN p_result = 'win' THEN 1 ELSE 0 END,
      rescues = rescues + r, pops = pops + po, hits = hits + h, updated_at = now()
    WHERE member_id = me RETURNING * INTO c;
  END IF;
  FOREACH k IN ARRAY ARRAY['star', 'crown', 'wings', 'batWings', 'bandage'] LOOP
    IF bomb_has(c, k) AND NOT bomb_has(before, k) THEN newly := array_append(newly, k); END IF;
  END LOOP;
  RETURN jsonb_build_object('coins', give, 'unlocked', to_jsonb(newly), 'closet', to_jsonb(c));
END $fn$;

-- ── 7. 격투기·포격전 보상 ─────────────────────────────────────────────
-- 사람 2명 이상: 격투기 1등 5 · 2등 3 · 3등 2 · 그 밖 1 / 포격전 승 5 · 패·무 2
-- 혼자(CPU 상대): 이기면(1등) 2 · 아니면 1
-- 하루 상한(게임마다): 전체 30, 혼자 판 6. 같은 판(gid) 한 번. 반환 = 받은 코인
CREATE OR REPLACE FUNCTION game_reward(p_game text, p_gid text, p_result text, p_rank int, p_humans int)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  me uuid := current_member_id();
  today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  solo boolean := COALESCE(p_humans, 1) <= 1;
  won boolean;
  want int;
  got_today int;
  got_solo int;
  give int;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'NOT_MEMBER'; END IF;
  IF p_game NOT IN ('brawl', 'fort') THEN RAISE EXCEPTION 'BAD_GAME'; END IF;
  IF p_gid IS NULL OR length(p_gid) > 80 THEN RAISE EXCEPTION 'BAD_GID'; END IF;
  IF p_result NOT IN ('win', 'lose', 'draw') THEN RAISE EXCEPTION 'BAD_RESULT'; END IF;
  won := p_result = 'win';
  IF solo THEN want := CASE WHEN won THEN 2 ELSE 1 END;
  ELSIF p_game = 'fort' THEN want := CASE WHEN won THEN 5 ELSE 2 END;
  ELSE want := CASE COALESCE(p_rank, 0) WHEN 1 THEN 5 WHEN 2 THEN 3 WHEN 3 THEN 2 ELSE 1 END;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || me::text));
  IF EXISTS (SELECT 1 FROM game_rewards WHERE member_id = me AND game = p_game AND gid = p_gid) THEN RETURN 0; END IF;
  SELECT COALESCE(sum(coins), 0) INTO got_today FROM game_rewards WHERE member_id = me AND game = p_game AND day = today;
  SELECT COALESCE(sum(coins), 0) INTO got_solo FROM game_rewards WHERE member_id = me AND game = p_game AND day = today AND humans <= 1;
  give := LEAST(want, GREATEST(0, 30 - got_today));
  IF solo THEN give := LEAST(give, GREATEST(0, 6 - got_solo)); END IF;
  INSERT INTO game_rewards (member_id, game, gid, day, result, rank, humans, coins)
  VALUES (me, p_game, p_gid, today, p_result, COALESCE(p_rank, 0), COALESCE(p_humans, 1), give);
  IF give > 0 THEN PERFORM coin_add(me, give); END IF;
  RETURN give;
END $fn$;

-- ── 8. 권한 ───────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION coin_add(uuid, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION coin_mirror_closet() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION coin_closet_init() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION coin_on_water() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION game_reward(text, text, text, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION game_reward(text, text, text, int, int) TO authenticated;
REVOKE ALL ON FUNCTION pet_fund(text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pet_fund(text, int) TO authenticated;
REVOKE ALL ON FUNCTION bomb_buy(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bomb_gift(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bomb_reward(text, text, text, int, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bomb_buy(text), bomb_gift(uuid, text, text), bomb_reward(text, text, text, int, int, int) TO authenticated;

NOTIFY pgrst, 'reload schema';
