-- ============================================================================
-- 0005_super_admin_suite.sql — Super-ADM Suite (RESENHOMETRO)
-- Execute este arquivo no Supabase SQL Editor (pode rodar com segurança;
-- comandos de schema e publicação são idempotentes).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXTENSÃO DE TABELAS E CONSTRAINTS
-- ----------------------------------------------------------------------------

-- 1.1 Novas regras globais e toggles em app_settings / public_app_settings
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS double_points_active BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS signups_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS allow_negative_scores BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS require_note_on_extreme BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS announcement_text TEXT,
  ADD COLUMN IF NOT EXISTS global_cooldown_reset_at TIMESTAMPTZ;

ALTER TABLE public.app_settings
  DROP CONSTRAINT IF EXISTS app_settings_announcement_len_check;

ALTER TABLE public.app_settings
  ADD CONSTRAINT app_settings_announcement_len_check
  CHECK (announcement_text IS NULL OR char_length(trim(announcement_text)) <= 140);

ALTER TABLE public.public_app_settings
  ADD COLUMN IF NOT EXISTS double_points_active BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS signups_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS allow_negative_scores BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS require_note_on_extreme BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS announcement_text TEXT,
  ADD COLUMN IF NOT EXISTS global_cooldown_reset_at TIMESTAMPTZ;

-- 1.2 Silenciamento ("Castigo") e reset de cooldown individual em profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS voting_muted_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cooldown_reset_at TIMESTAMPTZ;

-- 1.3 Suporte a Ajustes Manuais do ADM e motivo de reset de temporada em votes
ALTER TABLE public.votes
  ADD COLUMN IF NOT EXISTS is_adm_adjustment BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.votes'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) LIKE '%voter_id <> target_id%'
        OR conname = 'votes_no_self_vote_check'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.votes DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.votes'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) LIKE '%revoked_reason%'
        OR conname = 'votes_revoked_reason_check'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.votes DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.votes
  ADD CONSTRAINT votes_no_self_vote_check
  CHECK (is_adm_adjustment = TRUE OR voter_id <> target_id);

ALTER TABLE public.votes
  ADD CONSTRAINT votes_revoked_reason_check
  CHECK (
    revoked_reason IS NULL
    OR revoked_reason IN ('self_undo', 'adm_moderation', 'adm_season_reset')
  );

-- ----------------------------------------------------------------------------
-- 2. TABELA DE AUDITORIA ADM (admin_audit_logs)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at
  ON public.admin_audit_logs (created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_audit_logs_select_adm" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_select_adm"
  ON public.admin_audit_logs FOR SELECT
  TO authenticated
  USING (public.current_user_role() IN ('adm', 'co_adm'));

REVOKE ALL ON public.admin_audit_logs FROM anon, authenticated;
GRANT SELECT ON public.admin_audit_logs TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'admin_audit_logs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_audit_logs;
  END IF;
END $$;

-- Helper interno de auditoria (não exposto diretamente a clientes)
CREATE OR REPLACE FUNCTION public.log_admin_action(
  p_actor_id UUID,
  p_action TEXT,
  p_summary TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_name TEXT := 'ADM';
BEGIN
  IF p_actor_id IS NOT NULL THEN
    SELECT COALESCE(name, 'ADM') INTO v_actor_name
    FROM public.profiles
    WHERE id = p_actor_id;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_id, actor_name, action, summary, metadata)
  VALUES (
    p_actor_id,
    COALESCE(v_actor_name, 'ADM'),
    p_action,
    p_summary,
    COALESCE(p_metadata, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_admin_action(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. TRIGGERS ATUALIZADOS (ESPELHO PÚBLICO, PROTEÇÃO DE PERFIL E AUDITORIA)
-- ----------------------------------------------------------------------------

-- 3.1 Espelho público de configurações (NUNCA inclui invite_code)
CREATE OR REPLACE FUNCTION public.sync_public_app_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.public_app_settings (
    id, group_name, weights_json, cooldown_seconds,
    daily_extreme_limit, voting_locked,
    double_points_active, signups_locked, allow_negative_scores,
    require_note_on_extreme, announcement_text, global_cooldown_reset_at,
    updated_at
  ) VALUES (
    NEW.id, NEW.group_name, NEW.weights_json, NEW.cooldown_seconds,
    NEW.daily_extreme_limit, NEW.voting_locked,
    NEW.double_points_active, NEW.signups_locked, NEW.allow_negative_scores,
    NEW.require_note_on_extreme, NEW.announcement_text, NEW.global_cooldown_reset_at,
    NEW.updated_at
  )
  ON CONFLICT (id) DO UPDATE SET
    group_name = EXCLUDED.group_name,
    weights_json = EXCLUDED.weights_json,
    cooldown_seconds = EXCLUDED.cooldown_seconds,
    daily_extreme_limit = EXCLUDED.daily_extreme_limit,
    voting_locked = EXCLUDED.voting_locked,
    double_points_active = EXCLUDED.double_points_active,
    signups_locked = EXCLUDED.signups_locked,
    allow_negative_scores = EXCLUDED.allow_negative_scores,
    require_note_on_extreme = EXCLUDED.require_note_on_extreme,
    announcement_text = EXCLUDED.announcement_text,
    global_cooldown_reset_at = EXCLUDED.global_cooldown_reset_at,
    updated_at = EXCLUDED.updated_at;
  RETURN NEW;
END;
$$;

-- Força backfill do espelho público com as colunas novas
UPDATE public.app_settings SET updated_at = NOW() WHERE id = 1;

-- 3.2 Auditoria automática em mudanças de app_settings (sem vazar invite_code)
CREATE OR REPLACE FUNCTION public.audit_app_settings_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_parts TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.voting_locked IS DISTINCT FROM OLD.voting_locked THEN
    v_parts := array_append(
      v_parts,
      CASE WHEN NEW.voting_locked THEN 'Votação pausada' ELSE 'Votação retomada' END
    );
  END IF;

  IF NEW.double_points_active IS DISTINCT FROM OLD.double_points_active THEN
    v_parts := array_append(
      v_parts,
      CASE WHEN NEW.double_points_active THEN 'Modo 2× ativado' ELSE 'Modo 2× desativado' END
    );
  END IF;

  IF NEW.signups_locked IS DISTINCT FROM OLD.signups_locked THEN
    v_parts := array_append(
      v_parts,
      CASE WHEN NEW.signups_locked THEN 'Novos cadastros travados' ELSE 'Novos cadastros liberados' END
    );
  END IF;

  IF NEW.allow_negative_scores IS DISTINCT FROM OLD.allow_negative_scores THEN
    v_parts := array_append(
      v_parts,
      CASE WHEN NEW.allow_negative_scores THEN 'Placar negativo liberado' ELSE 'Piso 0 ativado no placar' END
    );
  END IF;

  IF NEW.require_note_on_extreme IS DISTINCT FROM OLD.require_note_on_extreme THEN
    v_parts := array_append(
      v_parts,
      CASE WHEN NEW.require_note_on_extreme THEN 'Motivo obrigatório em extremos' ELSE 'Motivo opcional em extremos' END
    );
  END IF;

  IF NEW.announcement_text IS DISTINCT FROM OLD.announcement_text THEN
    v_parts := array_append(
      v_parts,
      CASE WHEN NULLIF(trim(coalesce(NEW.announcement_text, '')), '') IS NULL
        THEN 'Mural do ADM removido'
        ELSE 'Mural do ADM atualizado'
      END
    );
  END IF;

  IF NEW.group_name IS DISTINCT FROM OLD.group_name THEN
    v_parts := array_append(v_parts, format('Nome do grupo alterado para "%s"', NEW.group_name));
  END IF;

  IF NEW.invite_code IS DISTINCT FROM OLD.invite_code THEN
    v_parts := array_append(v_parts, 'Código de convite atualizado');
  END IF;

  IF NEW.cooldown_seconds IS DISTINCT FROM OLD.cooldown_seconds THEN
    v_parts := array_append(v_parts, format('Cooldown alterado para %ss', NEW.cooldown_seconds));
  END IF;

  IF NEW.daily_extreme_limit IS DISTINCT FROM OLD.daily_extreme_limit THEN
    v_parts := array_append(v_parts, format('Cota diária de extremos: %s', NEW.daily_extreme_limit));
  END IF;

  IF NEW.weights_json IS DISTINCT FROM OLD.weights_json THEN
    v_parts := array_append(v_parts, 'Classes de voto atualizadas');
  END IF;

  IF array_length(v_parts, 1) IS NOT NULL THEN
    PERFORM public.log_admin_action(
      v_uid,
      'settings_updated',
      array_to_string(v_parts, ' · '),
      jsonb_build_object('fields', v_parts)
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_app_settings_changes ON public.app_settings;
CREATE TRIGGER trg_audit_app_settings_changes
  AFTER UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_app_settings_changes();

-- 3.3 Guarda campos privilegiados de profiles (inclui voting_muted_until e cooldown_reset_at)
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
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_caller_role := public.current_user_role();

  IF (
    NEW.role IS DISTINCT FROM OLD.role
    OR NEW.is_active IS DISTINCT FROM OLD.is_active
    OR NEW.voting_muted_until IS DISTINCT FROM OLD.voting_muted_until
    OR NEW.cooldown_reset_at IS DISTINCT FROM OLD.cooldown_reset_at
  ) THEN
    IF v_caller_role IS DISTINCT FROM 'adm' THEN
      RAISE EXCEPTION 'FORBIDDEN_PROFILE_FIELD'
        USING DETAIL = 'Apenas ADMs podem alterar papéis, status ou punições.';
    END IF;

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

-- 3.4 Auditoria de mudanças de cargo / suspensão em profiles
CREATE OR REPLACE FUNCTION public.audit_profile_adm_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    PERFORM public.log_admin_action(
      v_uid,
      'member_role_changed',
      format('Cargo de %s alterado de %s para %s', NEW.name, OLD.role, NEW.role),
      jsonb_build_object('target_id', NEW.id, 'old_role', OLD.role, 'new_role', NEW.role)
    );
  END IF;

  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    PERFORM public.log_admin_action(
      v_uid,
      CASE WHEN NEW.is_active THEN 'member_reactivated' ELSE 'member_suspended' END,
      format('%s %s', NEW.name, CASE WHEN NEW.is_active THEN 'teve acesso reativado' ELSE 'foi suspenso' END),
      jsonb_build_object('target_id', NEW.id, 'is_active', NEW.is_active)
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_profile_adm_changes ON public.profiles;
CREATE TRIGGER trg_audit_profile_adm_changes
  AFTER UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.audit_profile_adm_changes();

-- ----------------------------------------------------------------------------
-- 4. ATUALIZAÇÃO DAS RPCs EXISTENTES
-- ----------------------------------------------------------------------------

-- 4.1 Onboarding respeitando signups_locked para novos participantes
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
  v_settings public.app_settings;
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

  SELECT * INTO v_settings FROM public.app_settings WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SETTINGS_NOT_FOUND';
  END IF;

  IF v_settings.signups_locked THEN
    RAISE EXCEPTION 'SIGNUPS_LOCKED';
  END IF;

  IF upper(trim(coalesce(p_invite_code, ''))) <> upper(trim(v_settings.invite_code)) THEN
    RAISE EXCEPTION 'INVALID_INVITE_CODE';
  END IF;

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

-- 4.2 Ranking respeitando allow_negative_scores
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
  v_allow_negative BOOLEAN := FALSE;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_active_member() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  SELECT COALESCE(allow_negative_scores, FALSE)
  INTO v_allow_negative
  FROM public.app_settings
  WHERE id = 1;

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
      CASE
        WHEN v_allow_negative THEN COALESCE(SUM(v.value), 0)::BIGINT
        ELSE COALESCE(
          public.sum_clamped_zero(v.value ORDER BY v.created_at ASC, v.id ASC),
          0
        )::BIGINT
      END AS total_score,
      COUNT(v.id) FILTER (WHERE v.extreme_type = 'max')::BIGINT AS max_votes_received,
      COUNT(v.id) FILTER (WHERE v.extreme_type = 'min')::BIGINT AS min_votes_received,
      COUNT(v.id) FILTER (WHERE v.is_adm_adjustment = FALSE)::BIGINT AS total_votes_received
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

-- 4.3 Registrar voto com castigo, nota obrigatória em extremos, modo 2x e resets de cooldown
DROP FUNCTION IF EXISTS public.cast_vote(UUID, TEXT);
DROP FUNCTION IF EXISTS public.cast_vote(UUID, TEXT, TEXT);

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
  v_caller public.profiles;
  v_settings public.app_settings;
  v_season_id INT;
  v_weight JSONB;
  v_label TEXT;
  v_value INT;
  v_max_val INT;
  v_min_val INT;
  v_extreme_type TEXT := NULL;
  v_last_vote_at TIMESTAMPTZ;
  v_reset_cutoff TIMESTAMPTZ;
  v_elapsed NUMERIC;
  v_remaining INT;
  v_today_extremes INT;
  v_note TEXT;
  v_vote public.votes;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_voter_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  SELECT * INTO v_caller FROM public.profiles WHERE id = v_voter_id;
  IF NOT FOUND OR NOT v_caller.is_active THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  -- Trava de castigo (silenciamento temporário)
  IF v_caller.voting_muted_until IS NOT NULL AND v_caller.voting_muted_until > v_now THEN
    v_remaining := CEIL(EXTRACT(EPOCH FROM (v_caller.voting_muted_until - v_now)))::INT;
    RAISE EXCEPTION 'VOTER_MUTED'
      USING DETAIL = jsonb_build_object(
        'code', 'VOTER_MUTED',
        'remaining_seconds', v_remaining
      )::text;
  END IF;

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

  v_note := NULLIF(left(trim(coalesce(p_note, '')), 80), '');

  -- Regra: nota escrita obrigatória em extremos
  IF v_settings.require_note_on_extreme AND v_extreme_type IS NOT NULL AND v_note IS NULL THEN
    RAISE EXCEPTION 'NOTE_REQUIRED_FOR_EXTREME';
  END IF;

  -- Modo Resenha em Dobro (2x)
  IF v_settings.double_points_active THEN
    v_value := v_value * 2;
    v_label := v_label || ' (2×)';
  END IF;

  -- Cooldown por alvo (respeitando reset global ou individual)
  IF v_settings.cooldown_seconds > 0 THEN
    v_reset_cutoff := GREATEST(
      COALESCE(v_settings.global_cooldown_reset_at, '-infinity'::timestamptz),
      COALESCE(v_caller.cooldown_reset_at, '-infinity'::timestamptz)
    );

    SELECT v.created_at INTO v_last_vote_at
    FROM public.votes v
    WHERE v.voter_id = v_voter_id
      AND v.target_id = p_target_id
      AND v.is_revoked = FALSE
      AND v.is_adm_adjustment = FALSE
      AND v.created_at > v_reset_cutoff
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

  -- Cota diária de extremos (America/Sao_Paulo)
  IF v_settings.daily_extreme_limit > 0 AND v_extreme_type IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtext('cast_vote_extreme:' || v_voter_id::text || ':' || to_char(v_now AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD'))
    );

    SELECT COUNT(*)::INT INTO v_today_extremes
    FROM public.votes v
    WHERE v.voter_id = v_voter_id
      AND v.is_revoked = FALSE
      AND v.is_adm_adjustment = FALSE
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

  INSERT INTO public.votes (
    season_id, voter_id, target_id, weight_key, label, value, extreme_type, note, is_adm_adjustment, created_at
  ) VALUES (
    v_season_id, v_voter_id, p_target_id, p_weight_key, v_label, v_value, v_extreme_type, v_note, FALSE, v_now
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

-- 4.4 Undo próprio voto (bloqueia desfazer ajustes ADM)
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

  IF v_vote.is_adm_adjustment OR v_vote.voter_id <> v_uid THEN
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

-- 4.5 Anulação de voto por ADM/Co-ADM com log de auditoria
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
  v_target_name TEXT;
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

  SELECT COALESCE(name, 'Participante') INTO v_target_name
  FROM public.profiles
  WHERE id = v_vote.target_id;

  PERFORM public.log_admin_action(
    v_uid,
    'vote_revoked',
    format('Anulou voto (%s, %s pts) para %s', v_vote.label, v_vote.value, COALESCE(v_target_name, 'Participante')),
    jsonb_build_object('vote_id', v_vote.id, 'target_id', v_vote.target_id, 'value', v_vote.value)
  );

  RETURN v_vote;
END;
$$;

-- 4.6 Encerrar temporada com log de auditoria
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
  WHERE season_id = v_current.id AND is_revoked = FALSE AND is_adm_adjustment = FALSE;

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

  PERFORM public.log_admin_action(
    v_uid,
    'season_closed',
    format('Encerrou "%s" no Hall da Fama e abriu "%s"', v_current.name, v_next.name),
    jsonb_build_object('closed_season_id', v_current.id, 'next_season_id', v_next.id)
  );

  RETURN jsonb_build_object(
    'closed_season', to_jsonb(v_current),
    'next_season', to_jsonb(v_next)
  );
END;
$$;

-- 4.7 Estatísticas pessoais ignorando ajustes manuais em Fã #1 / Hater #1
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
      AND v.is_adm_adjustment = FALSE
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
      AND v.is_adm_adjustment = FALSE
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
      AND v.is_adm_adjustment = FALSE
    GROUP BY v.weight_key, v.value
  ) dist;

  SELECT COUNT(*)::INT INTO v_today_extremes
  FROM public.votes v
  WHERE v.voter_id = v_uid
    AND v.is_revoked = FALSE
    AND v.is_adm_adjustment = FALSE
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
-- 5. NOVAS RPCs EXCLUSIVAS DO SUPER-ADM
-- ----------------------------------------------------------------------------

-- 5.1 Ajuste manual de pontos (+/- com motivo obrigatório)
CREATE OR REPLACE FUNCTION public.adm_adjust_score(
  p_target_id UUID,
  p_points INT,
  p_reason TEXT
)
RETURNS public.votes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_season_id INT;
  v_target public.profiles;
  v_reason TEXT;
  v_vote public.votes;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  IF p_points IS NULL OR p_points = 0 OR p_points < -100 OR p_points > 100 THEN
    RAISE EXCEPTION 'INVALID_ADJUSTMENT';
  END IF;

  v_reason := trim(coalesce(p_reason, ''));
  IF char_length(v_reason) < 2 OR char_length(v_reason) > 80 THEN
    RAISE EXCEPTION 'INVALID_ADJUSTMENT';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_target_id AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  SELECT id INTO v_season_id FROM public.seasons WHERE is_active = TRUE LIMIT 1;
  IF v_season_id IS NULL THEN
    RAISE EXCEPTION 'NO_ACTIVE_SEASON';
  END IF;

  INSERT INTO public.votes (
    season_id, voter_id, target_id, weight_key, label, value, extreme_type, note, is_adm_adjustment
  ) VALUES (
    v_season_id, v_uid, p_target_id, 'adm_adjustment', 'Ajuste ADM', p_points, NULL, v_reason, TRUE
  )
  RETURNING * INTO v_vote;

  PERFORM public.log_admin_action(
    v_uid,
    'score_adjusted',
    format(
      'Ajuste ADM (%s%s pts) para %s: %s',
      CASE WHEN p_points > 0 THEN '+' ELSE '' END,
      p_points,
      v_target.name,
      v_reason
    ),
    jsonb_build_object('target_id', p_target_id, 'points', p_points, 'reason', v_reason)
  );

  RETURN v_vote;
END;
$$;

-- 5.2 Renomear temporada ativa
CREATE OR REPLACE FUNCTION public.adm_rename_active_season(p_new_name TEXT)
RETURNS public.seasons
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_clean TEXT := trim(coalesce(p_new_name, ''));
  v_old_name TEXT;
  v_season public.seasons;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  IF char_length(v_clean) < 1 OR char_length(v_clean) > 60 THEN
    RAISE EXCEPTION 'INVALID_ADJUSTMENT';
  END IF;

  SELECT name INTO v_old_name FROM public.seasons WHERE is_active = TRUE LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_ACTIVE_SEASON';
  END IF;

  UPDATE public.seasons
  SET name = v_clean
  WHERE is_active = TRUE
  RETURNING * INTO v_season;

  PERFORM public.log_admin_action(
    v_uid,
    'season_renamed',
    format('Temporada renomeada de "%s" para "%s"', v_old_name, v_season.name),
    jsonb_build_object('season_id', v_season.id, 'old_name', v_old_name, 'new_name', v_season.name)
  );

  RETURN v_season;
END;
$$;

-- 5.3 Zerar placar da temporada ativa sem arquivar
CREATE OR REPLACE FUNCTION public.adm_reset_active_season()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_season public.seasons;
  v_revoked_count INT := 0;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  SELECT * INTO v_season FROM public.seasons WHERE is_active = TRUE FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_ACTIVE_SEASON';
  END IF;

  UPDATE public.votes
  SET is_revoked = TRUE,
      revoked_by = v_uid,
      revoked_reason = 'adm_season_reset'
  WHERE season_id = v_season.id
    AND is_revoked = FALSE;

  GET DIAGNOSTICS v_revoked_count = ROW_COUNT;

  PERFORM public.log_admin_action(
    v_uid,
    'season_reset',
    format('Zerou o placar de "%s" (%s registros anulados)', v_season.name, v_revoked_count),
    jsonb_build_object('season_id', v_season.id, 'revoked_count', v_revoked_count)
  );

  RETURN jsonb_build_object(
    'season_id', v_season.id,
    'revoked_count', v_revoked_count
  );
END;
$$;

-- 5.4 Excluir temporada arquivada do Hall da Fama
CREATE OR REPLACE FUNCTION public.adm_delete_archived_season(p_season_id INT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_season public.seasons;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  SELECT * INTO v_season FROM public.seasons WHERE id = p_season_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_ACTIVE_SEASON';
  END IF;

  IF v_season.is_active THEN
    RAISE EXCEPTION 'SEASON_IS_ACTIVE';
  END IF;

  DELETE FROM public.votes WHERE season_id = p_season_id;
  DELETE FROM public.seasons WHERE id = p_season_id;

  PERFORM public.log_admin_action(
    v_uid,
    'season_deleted',
    format('Excluiu temporada arquivada "%s" do Hall da Fama', v_season.name),
    jsonb_build_object('deleted_season_id', p_season_id, 'season_name', v_season.name)
  );

  RETURN jsonb_build_object('deleted_id', p_season_id);
END;
$$;

-- 5.5 Editar nome e/ou remover foto de participante
CREATE OR REPLACE FUNCTION public.adm_update_member_profile(
  p_member_id UUID,
  p_name TEXT,
  p_clear_avatar BOOLEAN DEFAULT FALSE
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_clean TEXT := trim(coalesce(p_name, ''));
  v_old public.profiles;
  v_updated public.profiles;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  IF char_length(v_clean) < 2 OR char_length(v_clean) > 40 THEN
    RAISE EXCEPTION 'INVALID_ADJUSTMENT';
  END IF;

  SELECT * INTO v_old FROM public.profiles WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  UPDATE public.profiles
  SET name = v_clean,
      avatar_url = CASE WHEN p_clear_avatar THEN NULL ELSE avatar_url END
  WHERE id = p_member_id
  RETURNING * INTO v_updated;

  PERFORM public.log_admin_action(
    v_uid,
    'member_profile_updated',
    format(
      'Perfil de %s atualizado para "%s"%s',
      v_old.name,
      v_updated.name,
      CASE WHEN p_clear_avatar THEN ' (foto removida)' ELSE '' END
    ),
    jsonb_build_object('member_id', p_member_id, 'clear_avatar', p_clear_avatar)
  );

  RETURN v_updated;
END;
$$;

-- 5.6 Silenciar votação ("Castigo") por X minutos (0 remove castigo)
CREATE OR REPLACE FUNCTION public.adm_set_member_mute(
  p_member_id UUID,
  p_minutes INT
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_until TIMESTAMPTZ;
  v_updated public.profiles;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  IF p_minutes IS NULL OR p_minutes < 0 OR p_minutes > 10080 THEN
    RAISE EXCEPTION 'INVALID_ADJUSTMENT';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_member_id) THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  v_until := CASE WHEN p_minutes = 0 THEN NULL ELSE NOW() + make_interval(mins => p_minutes) END;

  UPDATE public.profiles
  SET voting_muted_until = v_until
  WHERE id = p_member_id
  RETURNING * INTO v_updated;

  PERFORM public.log_admin_action(
    v_uid,
    CASE WHEN p_minutes = 0 THEN 'member_unmuted' ELSE 'member_muted' END,
    CASE
      WHEN p_minutes = 0 THEN format('Removeu castigo de votação de %s', v_updated.name)
      ELSE format('Silenciou %s na votação por %s min', v_updated.name, p_minutes)
    END,
    jsonb_build_object('member_id', p_member_id, 'minutes', p_minutes, 'muted_until', v_until)
  );

  RETURN v_updated;
END;
$$;

-- 5.7 Resetar cooldown em 1 toque (individual ou global se p_member_id IS NULL)
CREATE OR REPLACE FUNCTION public.adm_reset_cooldown(
  p_member_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_now TIMESTAMPTZ := NOW();
  v_member_name TEXT;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  IF p_member_id IS NULL THEN
    UPDATE public.app_settings
    SET global_cooldown_reset_at = v_now
    WHERE id = 1;

    PERFORM public.log_admin_action(
      v_uid,
      'cooldown_reset_global',
      'Resetou o cooldown de votação para todo o grupo',
      jsonb_build_object('scope', 'global', 'reset_at', v_now)
    );

    RETURN jsonb_build_object('scope', 'global', 'reset_at', v_now);
  END IF;

  UPDATE public.profiles
  SET cooldown_reset_at = v_now
  WHERE id = p_member_id
  RETURNING name INTO v_member_name;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  PERFORM public.log_admin_action(
    v_uid,
    'cooldown_reset_member',
    format('Resetou cooldown de votação de %s', v_member_name),
    jsonb_build_object('scope', 'member', 'member_id', p_member_id, 'reset_at', v_now)
  );

  RETURN jsonb_build_object('scope', 'member', 'reset_at', v_now);
END;
$$;

-- 5.8 Resetar senha de participante pelo ADM
CREATE OR REPLACE FUNCTION public.adm_reset_member_password(
  p_member_id UUID,
  p_new_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_member_name TEXT;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  IF char_length(coalesce(p_new_password, '')) < 6 THEN
    RAISE EXCEPTION 'PASSWORD_TOO_SHORT';
  END IF;

  SELECT name INTO v_member_name FROM public.profiles WHERE id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  UPDATE auth.users
  SET encrypted_password = crypt(p_new_password, gen_salt('bf')),
      updated_at = NOW()
  WHERE id = p_member_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  PERFORM public.log_admin_action(
    v_uid,
    'member_password_reset',
    format('Definiu nova senha temporária para %s', v_member_name),
    jsonb_build_object('member_id', p_member_id)
  );

  RETURN jsonb_build_object('updated', TRUE);
END;
$$;

-- 5.9 Excluir participante e conta permanentemente
CREATE OR REPLACE FUNCTION public.adm_delete_member(p_member_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_target public.profiles;
  v_other_adms INT;
  v_auth_deleted BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  IF p_member_id = v_uid THEN
    RAISE EXCEPTION 'CANNOT_DELETE_SELF';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  IF v_target.role = 'adm' AND v_target.is_active THEN
    SELECT COUNT(*) INTO v_other_adms
    FROM public.profiles
    WHERE id <> p_member_id AND role = 'adm' AND is_active = TRUE;

    IF v_other_adms = 0 THEN
      RAISE EXCEPTION 'LAST_ADM_REQUIRED';
    END IF;
  END IF;

  -- Remove referências de votos para evitar violação de FK
  UPDATE public.votes SET revoked_by = NULL WHERE revoked_by = p_member_id;
  DELETE FROM public.votes WHERE voter_id = p_member_id OR target_id = p_member_id;
  DELETE FROM public.profiles WHERE id = p_member_id;

  DELETE FROM auth.users WHERE id = p_member_id;
  v_auth_deleted := FOUND;

  PERFORM public.log_admin_action(
    v_uid,
    'member_deleted',
    format('Excluiu permanentemente a conta de %s', v_target.name),
    jsonb_build_object('deleted_member_id', p_member_id, 'deleted_name', v_target.name)
  );

  RETURN jsonb_build_object(
    'deleted_id', p_member_id,
    'auth_deleted', v_auth_deleted
  );
END;
$$;

-- Permissões das novas RPCs
REVOKE ALL ON FUNCTION public.adm_adjust_score(UUID, INT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_rename_active_season(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_reset_active_season() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_delete_archived_season(INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_update_member_profile(UUID, TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_set_member_mute(UUID, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_reset_cooldown(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_reset_member_password(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_delete_member(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.adm_adjust_score(UUID, INT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_rename_active_season(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_reset_active_season() TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_delete_archived_season(INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_update_member_profile(UUID, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_set_member_mute(UUID, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_reset_cooldown(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_reset_member_password(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_delete_member(UUID) TO authenticated;
