-- ============================================================================
-- 0001_initial_schema.sql — RESENHOMETRO (Supabase / PostgreSQL)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABELAS PRINCIPAIS
-- ----------------------------------------------------------------------------

-- 1.1 Perfis dos participantes
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 40),
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('adm', 'co_adm', 'member')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.2 Temporadas e histórico do Hall da Fama
CREATE TABLE public.seasons (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  final_standings_json JSONB
);

-- Garante no máximo 1 temporada ativa por vez
CREATE UNIQUE INDEX uq_seasons_single_active
  ON public.seasons (is_active)
  WHERE is_active = TRUE;

-- 1.3 Configurações globais (linha única id = 1; invite_code restrito a ADMs)
CREATE TABLE public.app_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  group_name TEXT NOT NULL DEFAULT 'RESENHOMETRO',
  invite_code TEXT NOT NULL CHECK (char_length(trim(invite_code)) >= 4),
  weights_json JSONB NOT NULL DEFAULT '[
    {"key": "excelente", "label": "Excelente", "value": 3, "color": "#10B981"},
    {"key": "muito_boa", "label": "Muito Boa", "value": 2, "color": "#22C55E"},
    {"key": "boa",       "label": "Boa",       "value": 1, "color": "#84CC16"},
    {"key": "ok",        "label": "Ok",        "value": 0, "color": "#94A3B8"},
    {"key": "ruim",      "label": "Ruim",      "value": -1, "color": "#F59E0B"},
    {"key": "pessimo",   "label": "Péssimo",   "value": -3, "color": "#EF4444"}
  ]'::jsonb,
  cooldown_seconds INT NOT NULL DEFAULT 180 CHECK (cooldown_seconds >= 0 AND cooldown_seconds <= 86400),
  daily_extreme_limit INT NOT NULL DEFAULT 0 CHECK (daily_extreme_limit >= 0 AND daily_extreme_limit <= 1000),
  voting_locked BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.4 Espelho público de configurações (SEM invite_code) para leitura e Realtime seguro
CREATE TABLE public.public_app_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  group_name TEXT NOT NULL,
  weights_json JSONB NOT NULL,
  cooldown_seconds INT NOT NULL,
  daily_extreme_limit INT NOT NULL,
  voting_locked BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

-- 1.5 Registro de votos (fonte única da verdade)
CREATE TABLE public.votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id INT NOT NULL REFERENCES public.seasons(id),
  voter_id UUID NOT NULL REFERENCES public.profiles(id),
  target_id UUID NOT NULL REFERENCES public.profiles(id),
  weight_key TEXT NOT NULL,
  label TEXT NOT NULL,
  value INT NOT NULL,
  extreme_type TEXT CHECK (extreme_type IN ('max', 'min')),
  note TEXT CHECK (note IS NULL OR char_length(trim(note)) <= 80),
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_by UUID REFERENCES public.profiles(id),
  revoked_reason TEXT CHECK (revoked_reason IN ('self_undo', 'adm_moderation')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (voter_id <> target_id)
);

-- ----------------------------------------------------------------------------
-- 2. ÍNDICES DE PERFORMANCE E INTEGRIDADE
-- ----------------------------------------------------------------------------

-- Ranking e agregação da temporada ativa
CREATE INDEX idx_votes_season_active
  ON public.votes (season_id, is_revoked, target_id);

-- Validação ultrarrápida de cooldown por alvo (apenas votos válidos)
CREATE INDEX idx_votes_cooldown
  ON public.votes (voter_id, target_id, created_at DESC)
  WHERE is_revoked = FALSE;

-- Validação de cota diária de extremos por eleitor
CREATE INDEX idx_votes_daily_extremes
  ON public.votes (voter_id, created_at DESC)
  WHERE is_revoked = FALSE AND extreme_type IS NOT NULL;

-- Feed público ordenado por mais recentes na temporada
CREATE INDEX idx_votes_feed
  ON public.votes (season_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. FUNÇÕES AUXILIARES E TRIGGERS
-- ----------------------------------------------------------------------------

-- Helpers SECURITY DEFINER para políticas RLS sem recursão
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = auth.uid() AND p.is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.is_active_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = TRUE
  );
$$;

-- Valida integridade estrutural do weights_json (items com key, label, value int, color)
CREATE OR REPLACE FUNCTION public.validate_weights_json()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_item JSONB;
  v_count INT;
BEGIN
  IF jsonb_typeof(NEW.weights_json) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_WEIGHTS_JSON';
  END IF;

  v_count := jsonb_array_length(NEW.weights_json);
  IF v_count < 2 OR v_count > 10 THEN
    RAISE EXCEPTION 'INVALID_WEIGHTS_JSON';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(NEW.weights_json)
  LOOP
    IF (v_item->>'key') IS NULL OR trim(v_item->>'key') = ''
       OR (v_item->>'label') IS NULL OR trim(v_item->>'label') = ''
       OR (v_item->>'value') IS NULL
       OR (v_item->>'color') IS NULL THEN
      RAISE EXCEPTION 'INVALID_WEIGHTS_JSON';
    END IF;
    PERFORM (v_item->>'value')::INT;
  END LOOP;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_weights_json
  BEFORE INSERT OR UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.validate_weights_json();

-- Sincroniza public_app_settings (sem invite_code) a cada mudança em app_settings
CREATE OR REPLACE FUNCTION public.sync_public_app_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.public_app_settings (
    id, group_name, weights_json, cooldown_seconds,
    daily_extreme_limit, voting_locked, updated_at
  ) VALUES (
    NEW.id, NEW.group_name, NEW.weights_json, NEW.cooldown_seconds,
    NEW.daily_extreme_limit, NEW.voting_locked, NEW.updated_at
  )
  ON CONFLICT (id) DO UPDATE SET
    group_name = EXCLUDED.group_name,
    weights_json = EXCLUDED.weights_json,
    cooldown_seconds = EXCLUDED.cooldown_seconds,
    daily_extreme_limit = EXCLUDED.daily_extreme_limit,
    voting_locked = EXCLUDED.voting_locked,
    updated_at = EXCLUDED.updated_at;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_public_app_settings
  AFTER INSERT OR UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.sync_public_app_settings();

-- Impede membros comuns/co-ADMs de alterarem role ou is_active em profiles
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
  v_other_adms INT;
BEGIN
  -- Permite manutenção direta via SQL Editor / service_role (auth.uid() IS NULL)
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_caller_role := public.current_user_role();

  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active) THEN
    IF v_caller_role IS DISTINCT FROM 'adm' THEN
      RAISE EXCEPTION 'FORBIDDEN_PROFILE_FIELD'
        USING DETAIL = 'Apenas ADMs podem alterar role ou is_active.';
    END IF;

    -- Impede o grupo de ficar sem nenhum ADM ativo
    IF OLD.role = 'adm' AND (NEW.role <> 'adm' OR NEW.is_active = FALSE) THEN
      SELECT COUNT(*) INTO v_other_adms
      FROM public.profiles
      WHERE id <> OLD.id AND role = 'adm' AND is_active = TRUE;

      IF v_other_adms = 0 THEN
        RAISE EXCEPTION 'LAST_ADM_REQUIRED'
          USING DETAIL = 'O grupo precisa manter ao menos um ADM ativo.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_profile_privileged_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileged_fields();

-- ----------------------------------------------------------------------------
-- 4. FUNÇÕES RPC OBRIGATÓRIAS (SECURITY DEFINER)
-- ----------------------------------------------------------------------------

-- 4.1 Onboarding / validação de Código de Convite (servidor)
CREATE OR REPLACE FUNCTION public.complete_onboarding_with_invite(
  p_invite_code TEXT,
  p_name TEXT,
  p_avatar_url TEXT DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_expected_code TEXT;
  v_existing public.profiles;
  v_role TEXT;
  v_profile public.profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_existing FROM public.profiles WHERE id = v_uid;
  IF FOUND THEN
    IF NOT v_existing.is_active THEN
      RAISE EXCEPTION 'USER_INACTIVE';
    END IF;
    RETURN v_existing;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('onboarding_first_adm'));

  SELECT invite_code INTO v_expected_code FROM public.app_settings WHERE id = 1;
  IF v_expected_code IS NULL OR upper(trim(coalesce(p_invite_code, ''))) <> upper(trim(v_expected_code)) THEN
    RAISE EXCEPTION 'INVALID_INVITE_CODE';
  END IF;

  -- Primeiro usuário a entrar no grupo vira ADM automaticamente
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'adm' AND is_active = TRUE) THEN
    v_role := 'adm';
  ELSE
    v_role := 'member';
  END IF;

  INSERT INTO public.profiles (id, name, avatar_url, role, is_active)
  VALUES (v_uid, trim(p_name), p_avatar_url, v_role, TRUE)
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

-- Soma cronológica com piso zero (nota pode diminuir, mas nunca fica negativa)
CREATE OR REPLACE FUNCTION public.clamped_zero_add(state BIGINT, val INT)
RETURNS BIGINT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT GREATEST(0::BIGINT, COALESCE(state, 0::BIGINT) + COALESCE(val, 0));
$$;

DROP AGGREGATE IF EXISTS public.sum_clamped_zero(INT);
CREATE AGGREGATE public.sum_clamped_zero(INT) (
  SFUNC = public.clamped_zero_add,
  STYPE = BIGINT,
  INITCOND = '0'
);

-- 4.2 Ranking calculado no servidor com critérios oficiais de desempate
CREATE OR REPLACE FUNCTION public.get_season_leaderboard(p_season_id INT DEFAULT NULL)
RETURNS TABLE (
  rank_position BIGINT,
  profile_id UUID,
  name TEXT,
  avatar_url TEXT,
  role TEXT,
  total_score BIGINT,
  max_votes_received BIGINT,
  min_votes_received BIGINT,
  total_votes_received BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_season_id INT;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_active_member() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  IF p_season_id IS NULL THEN
    SELECT id INTO v_season_id FROM public.seasons WHERE is_active = TRUE LIMIT 1;
  ELSE
    v_season_id := p_season_id;
  END IF;

  RETURN QUERY
  WITH agg AS (
    SELECT
      p.id AS profile_id,
      p.name,
      p.avatar_url,
      p.role,
      COALESCE(
        public.sum_clamped_zero(v.value ORDER BY v.created_at ASC, v.id ASC),
        0
      )::BIGINT AS total_score,
      COUNT(v.id) FILTER (WHERE v.extreme_type = 'max')::BIGINT AS max_votes_received,
      COUNT(v.id) FILTER (WHERE v.extreme_type = 'min')::BIGINT AS min_votes_received,
      COUNT(v.id)::BIGINT AS total_votes_received
    FROM public.profiles p
    LEFT JOIN public.votes v
      ON v.target_id = p.id
     AND v.season_id = v_season_id
     AND v.is_revoked = FALSE
    WHERE p.is_active = TRUE
    GROUP BY p.id, p.name, p.avatar_url, p.role
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        a.total_score DESC,
        a.max_votes_received DESC,
        a.min_votes_received ASC,
        LOWER(a.name) ASC
    ) AS rank_position,
    a.profile_id,
    a.name,
    a.avatar_url,
    a.role,
    a.total_score,
    a.max_votes_received,
    a.min_votes_received,
    a.total_votes_received
  FROM agg a
  ORDER BY rank_position ASC;
END;
$$;

-- 4.3 Registrar voto com TODAS as travas de integridade no banco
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

  -- Verifica se o alvo existe e está ativo
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_id AND is_active = TRUE) THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  -- Lock transacional anti-concorrência (duplo toque / race condition)
  PERFORM pg_advisory_xact_lock(hashtext('cast_vote_pair:' || v_voter_id::text || ':' || p_target_id::text));

  SELECT * INTO v_settings FROM public.app_settings WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SETTINGS_NOT_FOUND';
  END IF;

  -- Trava 2: Pausa global de votações
  IF v_settings.voting_locked THEN
    RAISE EXCEPTION 'VOTING_LOCKED';
  END IF;

  -- Temporada ativa
  SELECT id INTO v_season_id FROM public.seasons WHERE is_active = TRUE LIMIT 1;
  IF v_season_id IS NULL THEN
    RAISE EXCEPTION 'NO_ACTIVE_SEASON';
  END IF;

  -- Resolve peso configurado no JSON
  SELECT elem INTO v_weight
  FROM jsonb_array_elements(v_settings.weights_json) AS elem
  WHERE elem->>'key' = p_weight_key
  LIMIT 1;

  IF v_weight IS NULL THEN
    RAISE EXCEPTION 'INVALID_WEIGHT_KEY';
  END IF;

  v_label := v_weight->>'label';
  v_value := (v_weight->>'value')::INT;

  -- Identifica extremos configurados (maior e menor nota)
  SELECT MAX((elem->>'value')::INT), MIN((elem->>'value')::INT)
  INTO v_max_val, v_min_val
  FROM jsonb_array_elements(v_settings.weights_json) AS elem;

  IF v_value = v_max_val AND v_max_val <> v_min_val THEN
    v_extreme_type := 'max';
  ELSIF v_value = v_min_val AND v_max_val <> v_min_val THEN
    v_extreme_type := 'min';
  END IF;

  -- Trava 3: Cooldown por alvo (ignora votos revogados)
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

-- 4.4 Desfazer próprio voto (janela de 10s no servidor para toast de 5s na UI)
CREATE OR REPLACE FUNCTION public.undo_own_vote(p_vote_id UUID)
RETURNS public.votes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_vote public.votes;
  v_season_active BOOLEAN;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  SELECT * INTO v_vote
  FROM public.votes
  WHERE id = p_vote_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'VOTE_NOT_FOUND';
  END IF;

  IF v_vote.voter_id <> v_uid THEN
    RAISE EXCEPTION 'FORBIDDEN_NOT_OWNER';
  END IF;

  IF v_vote.is_revoked THEN
    RAISE EXCEPTION 'VOTE_ALREADY_REVOKED';
  END IF;

  SELECT is_active INTO v_season_active FROM public.seasons WHERE id = v_vote.season_id;
  IF NOT COALESCE(v_season_active, FALSE) THEN
    RAISE EXCEPTION 'SEASON_ALREADY_CLOSED';
  END IF;

  IF NOW() - v_vote.created_at > INTERVAL '10 seconds' THEN
    RAISE EXCEPTION 'UNDO_WINDOW_EXPIRED';
  END IF;

  UPDATE public.votes
  SET is_revoked = TRUE,
      revoked_by = v_uid,
      revoked_reason = 'self_undo'
  WHERE id = p_vote_id
  RETURNING * INTO v_vote;

  RETURN v_vote;
END;
$$;

-- 4.5 Anulação de voto por ADM ou Co-ADM (moderação no Feed Público)
CREATE OR REPLACE FUNCTION public.adm_revoke_vote(p_vote_id UUID)
RETURNS public.votes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_vote public.votes;
  v_season_active BOOLEAN;
BEGIN
  IF v_uid IS NULL OR v_role NOT IN ('adm', 'co_adm') THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  SELECT * INTO v_vote
  FROM public.votes
  WHERE id = p_vote_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'VOTE_NOT_FOUND';
  END IF;

  IF v_vote.is_revoked THEN
    RAISE EXCEPTION 'VOTE_ALREADY_REVOKED';
  END IF;

  SELECT is_active INTO v_season_active FROM public.seasons WHERE id = v_vote.season_id;
  IF NOT COALESCE(v_season_active, FALSE) THEN
    RAISE EXCEPTION 'SEASON_ALREADY_CLOSED';
  END IF;

  UPDATE public.votes
  SET is_revoked = TRUE,
      revoked_by = v_uid,
      revoked_reason = 'adm_moderation'
  WHERE id = p_vote_id
  RETURNING * INTO v_vote;

  RETURN v_vote;
END;
$$;

-- 4.6 Encerrar temporada atual, salvar snapshot no Hall da Fama e abrir a próxima
CREATE OR REPLACE FUNCTION public.adm_close_season(p_next_season_name TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_current public.seasons;
  v_next public.seasons;
  v_next_name TEXT;
  v_standings JSONB;
  v_total_votes BIGINT;
  v_snapshot JSONB;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  SELECT * INTO v_current
  FROM public.seasons
  WHERE is_active = TRUE
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_ACTIVE_SEASON';
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(lb) ORDER BY lb.rank_position), '[]'::jsonb)
  INTO v_standings
  FROM public.get_season_leaderboard(v_current.id) lb;

  SELECT COUNT(*) INTO v_total_votes
  FROM public.votes
  WHERE season_id = v_current.id AND is_revoked = FALSE;

  v_snapshot := jsonb_build_object(
    'season_id', v_current.id,
    'season_name', v_current.name,
    'closed_at', NOW(),
    'closed_by', v_uid,
    'total_votes', v_total_votes,
    'standings', v_standings,
    'podium', COALESCE((
      SELECT jsonb_agg(elem)
      FROM (SELECT elem FROM jsonb_array_elements(v_standings) AS elem LIMIT 3) sub
    ), '[]'::jsonb),
    'lanterna', CASE
      WHEN jsonb_array_length(v_standings) > 1
        THEN v_standings -> (jsonb_array_length(v_standings) - 1)
      ELSE NULL
    END
  );

  UPDATE public.seasons
  SET is_active = FALSE,
      ended_at = NOW(),
      final_standings_json = v_snapshot
  WHERE id = v_current.id
  RETURNING * INTO v_current;

  v_next_name := NULLIF(trim(coalesce(p_next_season_name, '')), '');
  IF v_next_name IS NULL THEN
    v_next_name := 'Temporada ' || (v_current.id + 1)::TEXT;
  END IF;

  INSERT INTO public.seasons (name, is_active)
  VALUES (v_next_name, TRUE)
  RETURNING * INTO v_next;

  RETURN jsonb_build_object(
    'closed_season', to_jsonb(v_current),
    'next_season', to_jsonb(v_next)
  );
END;
$$;

-- 4.7 Estatísticas pessoais + Rivalidades (Fã #1, Hater #1, distribuição e cota diária usada)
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

-- ----------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY (RLS) E PERMISSÕES
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;

-- profiles: leitura para membros ativos (e próprio perfil); UPDATE próprio ou ADM
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_active_member());

CREATE POLICY "profiles_update_self_or_adm"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.current_user_role() = 'adm')
  WITH CHECK (id = auth.uid() OR public.current_user_role() = 'adm');

-- seasons: somente leitura para membros ativos (mutação apenas via adm_close_season)
CREATE POLICY "seasons_select_members"
  ON public.seasons FOR SELECT
  TO authenticated
  USING (public.is_active_member());

-- app_settings: acesso completo restrito a ADM (protege invite_code de vazamento)
CREATE POLICY "app_settings_adm_select"
  ON public.app_settings FOR SELECT
  TO authenticated
  USING (public.current_user_role() = 'adm');

CREATE POLICY "app_settings_adm_update"
  ON public.app_settings FOR UPDATE
  TO authenticated
  USING (public.current_user_role() = 'adm')
  WITH CHECK (public.current_user_role() = 'adm');

-- public_app_settings: leitura liberada para membros ativos (sem invite_code)
CREATE POLICY "public_app_settings_select_members"
  ON public.public_app_settings FOR SELECT
  TO authenticated
  USING (public.is_active_member());

-- votes: leitura liberada para membros ativos; INSERT/UPDATE/DELETE diretos bloqueados (apenas RPCs)
CREATE POLICY "votes_select_members"
  ON public.votes FOR SELECT
  TO authenticated
  USING (public.is_active_member());

-- Permissões mínimas de tabela (RLS controla linha a linha)
GRANT USAGE ON SCHEMA public TO authenticated;
REVOKE ALL ON public.profiles, public.seasons, public.app_settings, public.public_app_settings, public.votes FROM anon, authenticated;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.seasons TO authenticated;
GRANT SELECT, UPDATE ON public.app_settings TO authenticated;
GRANT SELECT ON public.public_app_settings TO authenticated;
GRANT SELECT ON public.votes TO authenticated;

-- Permissões explícitas nas RPCs
REVOKE ALL ON FUNCTION public.complete_onboarding_with_invite(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_season_leaderboard(INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cast_vote(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.undo_own_vote(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_revoke_vote(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_close_season(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_season_stats(INT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.complete_onboarding_with_invite(TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_season_leaderboard(INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cast_vote(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.undo_own_vote(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_revoke_vote(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_close_season(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_season_stats(INT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. STORAGE (AVATARES) + REALTIME + SEED INICIAL
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  TRUE,
  524288,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "avatars_public_read"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'avatars');

CREATE POLICY "avatars_owner_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "avatars_owner_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "avatars_owner_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Publicação Realtime (NUNCA inclui app_settings para não expor invite_code)
ALTER PUBLICATION supabase_realtime ADD TABLE public.votes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.public_app_settings;
ALTER PUBLICATION supabase_realtime ADD TABLE public.seasons;
ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;

-- Seed idempotente inicial (troque 'CRIAS2026' no Painel ADM após o primeiro acesso)
INSERT INTO public.app_settings (id, group_name, invite_code)
VALUES (1, 'RESENHOMETRO', 'CRIAS2026')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.seasons (name, is_active)
SELECT 'Temporada 1', TRUE
WHERE NOT EXISTS (SELECT 1 FROM public.seasons WHERE is_active = TRUE);
