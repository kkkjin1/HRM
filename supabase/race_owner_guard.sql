-- 2026-12-01 레이싱 차고 함수: 넘겨받은 p_member(관리자 함수는 p_admin)가 로그인한 본인인지 확인 — 다른 사람 코인으로 사기·쓰기 막기.
-- 운영 DB의 정의를 그대로 가져와 BEGIN 바로 뒤에 검사 한 줄만 넣었다(guard_gen). Safe to re-run.

CREATE OR REPLACE FUNCTION public.admin_race_gift(p_admin uuid, p_member uuid, p_part text, p_team text, p_days integer, p_message text)
 RETURNS race_gifts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r race_gifts;
  slot_val jsonb;
BEGIN
  IF p_admin IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  IF COALESCE(auth.jwt() ->> 'email', '') <> 'ji.kim@egnis.kr' THEN RAISE EXCEPTION 'NOT_ADMIN'; END IF;
  INSERT INTO race_gifts (member_id, part, team, expires_at, given_by, message)
  VALUES (p_member, p_part, NULLIF(p_team, ''),
          CASE WHEN COALESCE(p_days, 0) <= 0 THEN NULL
               ELSE (((now() AT TIME ZONE 'Asia/Seoul')::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul') END,
          p_admin, NULLIF(btrim(COALESCE(p_message, '')), ''))
  RETURNING * INTO r;
  INSERT INTO race_garage (member_id) VALUES (p_member) ON CONFLICT (member_id) DO NOTHING;
  IF race_is_body(r.part) THEN
    UPDATE race_garage SET equipped = (equipped - 'bodyTeam') || jsonb_build_object('body', r.part)
        || CASE WHEN r.team IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('bodyTeam', r.team) END,
      updated_at = now()
    WHERE member_id = p_member;
  ELSE
    slot_val := CASE WHEN r.team IS NULL THEN to_jsonb('own'::text) ELSE to_jsonb(r.team) END;
    UPDATE race_garage SET equipped = equipped || jsonb_build_object(r.part, slot_val), updated_at = now()
    WHERE member_id = p_member;
  END IF;
  RETURN r;
END
$function$;

CREATE OR REPLACE FUNCTION public.admin_race_interior2_gift(p_admin uuid, p_member uuid, p_key text)
 RETURNS race_garage
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  g race_garage;
BEGIN
  IF p_admin IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  IF COALESCE(auth.jwt() ->> 'email', '') <> 'ji.kim@egnis.kr' THEN RAISE EXCEPTION 'NOT_ADMIN'; END IF;
  IF race_interior2_kind(p_key) IS NULL OR race_interior2_kind(p_key) = 'free' THEN RAISE EXCEPTION 'UNKNOWN_ITEM %', p_key; END IF;
  INSERT INTO race_garage (member_id) VALUES (p_member) ON CONFLICT (member_id) DO NOTHING;
  SELECT * INTO g FROM race_garage WHERE member_id = p_member FOR UPDATE;
  IF p_key = ANY (g.interior_owned) THEN RAISE EXCEPTION 'ALREADY_OWNED'; END IF;
  UPDATE race_garage SET
    interior_owned = array_append(interior_owned, p_key),
    interior_gifts = array_append(interior_gifts, p_key),
    updated_at = now()
  WHERE member_id = p_member RETURNING * INTO g;
  RETURN g;
END
$function$;

CREATE OR REPLACE FUNCTION public.admin_race_ticket_give(p_admin uuid, p_member uuid, p_kind text, p_message text)
 RETURNS race_tickets
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r race_tickets;
BEGIN
  IF p_admin IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  IF COALESCE(auth.jwt() ->> 'email', '') <> 'ji.kim@egnis.kr' THEN RAISE EXCEPTION 'NOT_ADMIN'; END IF;
  IF p_kind NOT IN ('body', 'part', 'interior') THEN RAISE EXCEPTION 'UNKNOWN_KIND %', p_kind; END IF;
  INSERT INTO race_tickets (member_id, kind, expires_at, given_by, message)
  VALUES (p_member, p_kind, (((now() AT TIME ZONE 'Asia/Seoul')::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul'),
          p_admin, NULLIF(btrim(COALESCE(p_message, '')), ''))
  RETURNING * INTO r;
  RETURN r;
END
$function$;

CREATE OR REPLACE FUNCTION public.race_buy(p_member uuid, p_part text)
 RETURNS race_garage
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  price int := race_part_price(p_part);
  g race_garage;
BEGIN
  IF p_member IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  IF price <= 0 THEN RAISE EXCEPTION 'UNKNOWN_PART %', p_part; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || p_member::text));
  INSERT INTO race_garage (member_id) VALUES (p_member) ON CONFLICT (member_id) DO NOTHING;
  SELECT * INTO g FROM race_garage WHERE member_id = p_member FOR UPDATE;
  IF p_part = ANY (g.owned)
     OR EXISTS (SELECT 1 FROM race_gifts WHERE member_id = p_member AND part = p_part AND team IS NULL AND expires_at IS NULL) THEN
    RAISE EXCEPTION 'ALREADY_OWNED';
  END IF;
  IF g.coins < price THEN RAISE EXCEPTION 'NOT_ENOUGH_COINS %', g.coins; END IF;
  UPDATE race_garage SET
    coins = coins - price,
    owned = array_append(owned, p_part),
    equipped = CASE WHEN race_is_body(p_part) THEN (equipped - 'bodyTeam') || jsonb_build_object('body', p_part)
                    ELSE equipped || jsonb_build_object(p_part, 'own') END,
    updated_at = now()
  WHERE member_id = p_member
  RETURNING * INTO g;
  RETURN g;
END
$function$;

CREATE OR REPLACE FUNCTION public.race_interior2_buy(p_member uuid, p_key text)
 RETURNS race_garage
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  price int := race_interior2_price(p_key);
  g race_garage;
BEGIN
  IF p_member IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  IF race_interior2_kind(p_key) IS DISTINCT FROM 'shop' OR price <= 0 THEN RAISE EXCEPTION 'NOT_FOR_SALE'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || p_member::text));
  INSERT INTO race_garage (member_id) VALUES (p_member) ON CONFLICT (member_id) DO NOTHING;
  SELECT * INTO g FROM race_garage WHERE member_id = p_member FOR UPDATE;
  IF p_key = ANY (g.interior_owned) THEN RAISE EXCEPTION 'ALREADY_OWNED'; END IF;
  IF g.coins < price THEN RAISE EXCEPTION 'NOT_ENOUGH_COINS %', g.coins; END IF;
  UPDATE race_garage SET
    coins = coins - price,
    interior_owned = array_append(interior_owned, p_key),
    interior = race_interior_put(interior, p_key),
    updated_at = now()
  WHERE member_id = p_member RETURNING * INTO g;
  RETURN g;
END
$function$;

CREATE OR REPLACE FUNCTION public.race_interior2_draw(p_member uuid, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  price int := CASE p_body WHEN 'kart' THEN 3 WHEN 'mini' THEN 3 WHEN 'compact' THEN 3 WHEN 'sedan' THEN 4 WHEN 'suv' THEN 4 WHEN 'grand' THEN 4 WHEN 'coupe' THEN 5 WHEN 'lux' THEN 5 WHEN 'sport' THEN 6 WHEN 'super' THEN 6 ELSE 0 END;
  g race_garage;
  k text;
BEGIN
  IF p_member IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  IF price <= 0 THEN RAISE EXCEPTION 'UNKNOWN_BODY %', p_body; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || p_member::text));
  INSERT INTO race_garage (member_id) VALUES (p_member) ON CONFLICT (member_id) DO NOTHING;
  SELECT * INTO g FROM race_garage WHERE member_id = p_member FOR UPDATE;
  IF g.coins < price THEN RAISE EXCEPTION 'NOT_ENOUGH_COINS %', g.coins; END IF;
  SELECT 'prop:' || p_body || ':' || c INTO k FROM (VALUES ('charm:pennant'), ('charm:ball'), ('doll:dog'), ('hands:mitten'), ('charm:star'), ('doll:penguin'), ('doll:duck'), ('hands:mitt')) AS pool(c)
  WHERE NOT (('prop:' || p_body || ':' || c) = ANY (g.interior_owned)) ORDER BY random() LIMIT 1;
  IF k IS NULL THEN RAISE EXCEPTION 'ALL_OWNED'; END IF;
  UPDATE race_garage SET
    coins = coins - price,
    interior_owned = array_append(interior_owned, k),
    interior_gifts = array_append(interior_gifts, k),
    updated_at = now()
  WHERE member_id = p_member RETURNING * INTO g;
  RETURN jsonb_build_object('garage', to_jsonb(g), 'got', k);
END
$function$;

CREATE OR REPLACE FUNCTION public.race_interior2_set(p_member uuid, p_interior jsonb)
 RETURNS race_garage
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  g race_garage;
  trims jsonb := '{}'::jsonb;
  props jsonb := '{}'::jsonb;
  one jsonb;
  b text;
  s text;
  v text;
  k text;
  seen text[] := '{}';
BEGIN
  IF p_member IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  INSERT INTO race_garage (member_id) VALUES (p_member) ON CONFLICT (member_id) DO NOTHING;
  SELECT * INTO g FROM race_garage WHERE member_id = p_member FOR UPDATE;
  FOREACH b IN ARRAY ARRAY['kart', 'mini', 'compact', 'sedan', 'suv', 'grand', 'coupe', 'lux', 'sport', 'super'] LOOP
    v := p_interior -> 'trims' ->> b;
    IF v IN ('0', '1', '2') THEN
      k := 'trim:' || b || ':' || v;
      IF v = '0' OR k = ANY (g.interior_owned) OR race_interior_rented(p_member, k) THEN trims := trims || jsonb_build_object(b, v::int); seen := array_append(seen, k); END IF;
    END IF;
    one := '{}'::jsonb;
    FOREACH s IN ARRAY ARRAY['charm', 'doll', 'hands'] LOOP
      v := p_interior -> 'props' -> b ->> s;
      IF v IS NULL THEN CONTINUE; END IF;
      k := 'prop:' || b || ':' || s || ':' || v;
      IF race_interior2_kind(k) = 'free' OR k = ANY (g.interior_owned) OR race_interior_rented(p_member, k) THEN one := one || jsonb_build_object(s, v); seen := array_append(seen, k); END IF;
    END LOOP;
    IF one <> '{}'::jsonb THEN props := props || jsonb_build_object(b, one); END IF;
  END LOOP;
  UPDATE race_garage SET
    interior = jsonb_build_object('trims', trims, 'props', props),
    interior_gifts = ARRAY(SELECT x FROM unnest(interior_gifts) x WHERE NOT (x = ANY (seen))),
    updated_at = now()
  WHERE member_id = p_member RETURNING * INTO g;
  RETURN g;
END
$function$;

CREATE OR REPLACE FUNCTION public.race_reward(p_member uuid, p_rid text, p_rank integer, p_humans integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  want int;
  got_today int;
  got_solo int;
  give int;
BEGIN
  IF p_member IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  IF p_rank <= 0 THEN want := 0;
  ELSIF p_humans <= 1 THEN want := 1;
  ELSIF p_rank = 1 THEN want := 5;
  ELSIF p_rank = 2 THEN want := 3;
  ELSIF p_rank = 3 THEN want := 2;
  ELSE want := 1;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('race_coins:' || p_member::text));
  IF EXISTS (SELECT 1 FROM race_rewards WHERE member_id = p_member AND rid = p_rid) THEN RETURN 0; END IF;
  SELECT COALESCE(sum(coins), 0) INTO got_today FROM race_rewards WHERE member_id = p_member AND day = today;
  SELECT COALESCE(sum(coins), 0) INTO got_solo FROM race_rewards WHERE member_id = p_member AND day = today AND humans <= 1;
  give := LEAST(want, GREATEST(0, 30 - got_today));
  IF p_humans <= 1 THEN give := LEAST(give, GREATEST(0, 5 - got_solo)); END IF;
  INSERT INTO race_rewards (member_id, rid, day, rank, humans, coins) VALUES (p_member, p_rid, today, p_rank, p_humans, give);
  INSERT INTO race_garage (member_id, coins) VALUES (p_member, give)
  ON CONFLICT (member_id) DO UPDATE SET coins = race_garage.coins + give, updated_at = now();
  RETURN give;
END
$function$;

CREATE OR REPLACE FUNCTION public.race_set(p_member uuid, p_team text, p_equipped jsonb)
 RETURNS race_garage
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  g race_garage;
  eq jsonb := '{}'::jsonb;
  k text;
  v text;
  body text;
  bt text;
BEGIN
  IF p_member IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  IF p_team IS NOT NULL AND p_team NOT IN ('lg', 'doosan', 'kia', 'samsung', 'ssg', 'lotte', 'hanwha', 'nc', 'kt', 'kiwoom') THEN
    RAISE EXCEPTION 'UNKNOWN_TEAM %', p_team;
  END IF;
  INSERT INTO race_garage (member_id) VALUES (p_member) ON CONFLICT (member_id) DO NOTHING;
  SELECT * INTO g FROM race_garage WHERE member_id = p_member FOR UPDATE;
  IF p_equipped IS NULL THEN
    eq := g.equipped;
  ELSE
    FOREACH k IN ARRAY ARRAY['flag', 'wheels', 'exhaust', 'wing', 'helmet', 'tail', 'neon', 'aura'] LOOP
      v := p_equipped ->> k;
      IF v IN ('true', 'own') THEN
        IF race_has(p_member, k, NULL) THEN eq := eq || jsonb_build_object(k, 'own'); END IF;
      ELSIF v IS NOT NULL AND v <> 'false' THEN
        IF race_has(p_member, k, v) THEN eq := eq || jsonb_build_object(k, v); END IF;
      END IF;
    END LOOP;
    body := p_equipped ->> 'body';
    bt := NULLIF(p_equipped ->> 'bodyTeam', '');
    IF race_is_body(body) AND race_has(p_member, body, bt) THEN
      eq := eq || jsonb_build_object('body', body) || CASE WHEN bt IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('bodyTeam', bt) END;
    END IF;
  END IF;
  UPDATE race_garage SET team = COALESCE(p_team, team), equipped = eq, updated_at = now()
  WHERE member_id = p_member RETURNING * INTO g;
  RETURN g;
END
$function$;

CREATE OR REPLACE FUNCTION public.race_ticket_use(p_member uuid, p_ticket uuid, p_choice text)
 RETURNS race_garage
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t race_tickets;
  g race_garage;
BEGIN
  IF p_member IS DISTINCT FROM current_member_id() THEN RAISE EXCEPTION 'NOT_ME'; END IF; -- 본인만(2026-12-01)
  SELECT * INTO t FROM race_tickets WHERE id = p_ticket AND member_id = p_member FOR UPDATE;
  IF NOT FOUND OR t.used_at IS NOT NULL OR t.expires_at <= now() THEN RAISE EXCEPTION 'TICKET_INVALID'; END IF;
  INSERT INTO race_garage (member_id) VALUES (p_member) ON CONFLICT (member_id) DO NOTHING;
  IF t.kind = 'body' THEN
    IF NOT race_is_body(p_choice) THEN RAISE EXCEPTION 'BAD_CHOICE %', p_choice; END IF;
    INSERT INTO race_gifts (member_id, part, team, expires_at, given_by, message) VALUES (p_member, p_choice, NULL, t.expires_at, t.given_by, t.message);
    UPDATE race_garage SET equipped = (equipped - 'bodyTeam') || jsonb_build_object('body', p_choice), updated_at = now() WHERE member_id = p_member;
  ELSIF t.kind = 'part' THEN
    IF p_choice NOT IN ('flag', 'wheels', 'exhaust', 'wing', 'helmet', 'tail', 'neon', 'aura') THEN RAISE EXCEPTION 'BAD_CHOICE %', p_choice; END IF;
    INSERT INTO race_gifts (member_id, part, team, expires_at, given_by, message) VALUES (p_member, p_choice, NULL, t.expires_at, t.given_by, t.message);
    UPDATE race_garage SET equipped = equipped || jsonb_build_object(p_choice, 'own'), updated_at = now() WHERE member_id = p_member;
  ELSE
    IF race_interior2_kind(p_choice) IS NULL OR race_interior2_kind(p_choice) = 'free' THEN RAISE EXCEPTION 'BAD_CHOICE %', p_choice; END IF;
    UPDATE race_garage SET interior = race_interior_put(interior, p_choice), updated_at = now() WHERE member_id = p_member;
  END IF;
  UPDATE race_tickets SET used_at = now(), choice = p_choice WHERE id = t.id;
  SELECT * INTO g FROM race_garage WHERE member_id = p_member;
  RETURN g;
END
$function$;

NOTIFY pgrst, 'reload schema';
