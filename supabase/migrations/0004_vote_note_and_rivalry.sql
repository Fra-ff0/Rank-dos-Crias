-- ============================================================================
-- 0004_vote_note_and_rivalry.sql
-- 1) Contexto opcional no voto ("Qual foi a resenha?")
-- 2) RPC get_my_season_stats (Fã #1, Hater #1, distribuição e cota diária usada)
-- ============================================================================

-- 1. Coluna opcional de contexto no voto (até 80 caracteres)
ALTER TABLE public.votes
  ADD COLUMN IF NOT EXISTS note TEXT CHECK (note IS NULL OR char_length(trim(note)) <= 80);

-- 2. Remove assinatura antiga para evitar overload ambíguo no PostgREST
DROP FUNCTION IF EXISTS public.cast_vote(UUID, TEXT);

CREATE OR REPLACE FUNCTION public.cast_vote(
  p_target_id UUID,
  p_weight_key TEXT,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_voter_id UUID := auth.uid();
  v_settings public.app_settings;
  v_season_id INT;
  v_weight JSONB;
  v_label TEXT;
  v_value INT;
  v_max_val INT;
  v_min_val INT;
  v_extreme_type TEXT := NULL;
  v_last_vote_at TIMESTAMPTZ;
  v_elapsed NUMERIC;
  v_remaining INT;
  v_today_extremes INT;
  v_note TEXT;
  v_vote public.votes;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_voter_id IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  -- Trava 1: Auto-voto
  IF v_voter_id = p_target_id THEN
    RAISE EXCEPTION 'SELF_VOTE_FORBIDDEN';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_id AND is_active = TRUE) THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('cast_vote_pair:' || v_voter_id::text || ':' || p_target_id::text));

  SELECT * INTO v_settings FROM public.app_settings WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SETTINGS_NOT_FOUND';
  END IF;

  -- Trava 2: Pausa global
  IF v_settings.voting_locked THEN
    RAISE EXCEPTION 'VOTING_LOCKED';
  END IF;

  SELECT id INTO v_season_id FROM public.seasons WHERE is_active = TRUE LIMIT 1;
  IF v_season_id IS NULL THEN
    RAISE EXCEPTION 'NO_ACTIVE_SEASON';
  END IF;

  SELECT elem INTO v_weight
  FROM jsonb_array_elements(v_settings.weights_json) AS elem
  WHERE elem->>'key' = p_weight_key
  LIMIT 1;

  IF v_weight IS NULL THEN
    RAISE EXCEPTION 'INVALID_WEIGHT_KEY';
  END IF;

  v_label := v_weight->>'label';
  v_value := (v_weight->>'value')::INT;

  SELECT MAX((elem->>'value')::INT), MIN((elem->>'value')::INT)
  INTO v_max_val, v_min_val
  FROM jsonb_array_elements(v_settings.weights_json) AS elem;

  IF v_value = v_max_val AND v_max_val <> v_min_val THEN
    v_extreme_type := 'max';
  ELSIF v_value = v_min_val AND v_max_val <> v_min_val THEN
    v_extreme_type := 'min';
  END IF;

  -- Trava 3: Cooldown por alvo
  IF v_settings.cooldown_seconds > 0 THEN
    SELECT v.created_at INTO v_last_vote_at
    FROM public.votes v
    WHERE v.voter_id = v_voter_id
      AND v.target_id = p_target_id
      AND v.is_revoked = FALSE
    ORDER BY v.created_at DESC
    LIMIT 1;

    IF v_last_vote_at IS NOT NULL THEN
      v_elapsed := EXTRACT(EPOCH FROM (v_now - v_last_vote_at));
      IF v_elapsed < v_settings.cooldown_seconds THEN
        v_remaining := CEIL(v_settings.cooldown_seconds - v_elapsed)::INT;
        RAISE EXCEPTION 'COOLDOWN_ACTIVE'
          USING DETAIL = jsonb_build_object(
            'code', 'COOLDOWN_ACTIVE',
            'remaining_seconds', v_remaining
          )::text;
      END IF;
    END IF;
  END IF;

  -- Trava 4: Cota diária de extremos (fuso horário de Brasília: America/Sao_Paulo)
  IF v_settings.daily_extreme_limit > 0 AND v_extreme_type IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtext('cast_vote_extreme:' || v_voter_id::text || ':' || to_char(v_now AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD'))
    );

    SELECT COUNT(*)::INT INTO v_today_extremes
    FROM public.votes v
    WHERE v.voter_id = v_voter_id
      AND v.is_revoked = FALSE
      AND v.extreme_type IS NOT NULL
      AND (v.created_at AT TIME ZONE 'America/Sao_Paulo')::date = (v_now AT TIME ZONE 'America/Sao_Paulo')::date;

    IF v_today_extremes >= v_settings.daily_extreme_limit THEN
      RAISE EXCEPTION 'DAILY_EXTREME_LIMIT_REACHED'
        USING DETAIL = jsonb_build_object(
          'code', 'DAILY_EXTREME_LIMIT_REACHED',
          'limit', v_settings.daily_extreme_limit,
          'used', v_today_extremes
        )::text;
    END IF;
  END IF;

  v_note := NULLIF(left(trim(coalesce(p_note, '')), 80), '');

  INSERT INTO public.votes (
    season_id, voter_id, target_id, weight_key, label, value, extreme_type, note, created_at
  ) VALUES (
    v_season_id, v_voter_id, p_target_id, p_weight_key, v_label, v_value, v_extreme_type, v_note, v_now
  )
  RETURNING * INTO v_vote;

  RETURN jsonb_build_object(
    'vote', to_jsonb(v_vote),
    'server_now', v_now,
    'cooldown_seconds', v_settings.cooldown_seconds,
    'cooldown_ends_at', v_now + make_interval(secs => v_settings.cooldown_seconds)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cast_vote(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cast_vote(UUID, TEXT, TEXT) TO authenticated;

-- 3. Estatísticas pessoais + Rivalidades (Fã #1, Hater #1, distribuição e cota usada hoje)
CREATE OR REPLACE FUNCTION public.get_my_season_stats(p_season_id INT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_season_id INT;
  v_top_fan JSONB;
  v_top_hater JSONB;
  v_distribution JSONB;
  v_today_extremes INT := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  IF p_season_id IS NULL THEN
    SELECT id INTO v_season_id FROM public.seasons WHERE is_active = TRUE LIMIT 1;
  ELSE
    v_season_id := p_season_id;
  END IF;

  -- Maior Fã: quem mais deu nota máxima ou maior saldo positivo ao usuário
  SELECT to_jsonb(sub) INTO v_top_fan
  FROM (
    SELECT
      p.id AS profile_id,
      p.name,
      p.avatar_url,
      COUNT(*) FILTER (WHERE v.extreme_type = 'max')::INT AS extreme_count,
      COALESCE(SUM(v.value), 0)::INT AS total_points
    FROM public.votes v
    JOIN public.profiles p ON p.id = v.voter_id
    WHERE v.season_id = v_season_id
      AND v.target_id = v_uid
      AND v.is_revoked = FALSE
      AND p.is_active = TRUE
    GROUP BY p.id, p.name, p.avatar_url
    HAVING COUNT(*) FILTER (WHERE v.extreme_type = 'max') > 0 OR SUM(v.value) > 0
    ORDER BY
      COUNT(*) FILTER (WHERE v.extreme_type = 'max') DESC,
      SUM(v.value) DESC,
      LOWER(p.name) ASC
    LIMIT 1
  ) sub;

  -- Maior Hater: quem mais deu nota mínima ou menor saldo negativo ao usuário
  SELECT to_jsonb(sub) INTO v_top_hater
  FROM (
    SELECT
      p.id AS profile_id,
      p.name,
      p.avatar_url,
      COUNT(*) FILTER (WHERE v.extreme_type = 'min')::INT AS extreme_count,
      COALESCE(SUM(v.value), 0)::INT AS total_points
    FROM public.votes v
    JOIN public.profiles p ON p.id = v.voter_id
    WHERE v.season_id = v_season_id
      AND v.target_id = v_uid
      AND v.is_revoked = FALSE
      AND p.is_active = TRUE
    GROUP BY p.id, p.name, p.avatar_url
    HAVING COUNT(*) FILTER (WHERE v.extreme_type = 'min') > 0 OR SUM(v.value) < 0
    ORDER BY
      COUNT(*) FILTER (WHERE v.extreme_type = 'min') DESC,
      SUM(v.value) ASC,
      LOWER(p.name) ASC
    LIMIT 1
  ) sub;

  -- Distribuição de notas recebidas na temporada
  SELECT COALESCE(jsonb_agg(to_jsonb(dist) ORDER BY dist.value DESC, dist.label ASC), '[]'::jsonb)
  INTO v_distribution
  FROM (
    SELECT
      v.weight_key,
      MAX(v.label) AS label,
      v.value,
      COUNT(*)::INT AS count
    FROM public.votes v
    WHERE v.season_id = v_season_id
      AND v.target_id = v_uid
      AND v.is_revoked = FALSE
    GROUP BY v.weight_key, v.value
  ) dist;

  -- Quantas notas extremas o usuário já usou hoje (fuso Brasília)
  SELECT COUNT(*)::INT INTO v_today_extremes
  FROM public.votes v
  WHERE v.voter_id = v_uid
    AND v.is_revoked = FALSE
    AND v.extreme_type IS NOT NULL
    AND (v.created_at AT TIME ZONE 'America/Sao_Paulo')::date = (NOW() AT TIME ZONE 'America/Sao_Paulo')::date;

  RETURN jsonb_build_object(
    'top_fan', v_top_fan,
    'top_hater', v_top_hater,
    'distribution', v_distribution,
    'today_extremes_used', v_today_extremes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_season_stats(INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_season_stats(INT) TO authenticated;
