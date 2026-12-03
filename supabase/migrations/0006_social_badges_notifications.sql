-- ============================================================================
-- 0006_social_badges_notifications.sql
-- Notificações in-app, curtidas + Resenha do Dia, perfis/medalhas e Resumo Semanal
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. DESTAQUE "RESENHA DO DIA" EM app_settings / public_app_settings
-- ----------------------------------------------------------------------------

ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS featured_vote_id UUID REFERENCES public.votes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS featured_vote_at TIMESTAMPTZ;

ALTER TABLE public.public_app_settings
  ADD COLUMN IF NOT EXISTS featured_vote_id UUID,
  ADD COLUMN IF NOT EXISTS featured_vote_at TIMESTAMPTZ;

-- ----------------------------------------------------------------------------
-- 2. CURTIDAS NO FEED (vote_likes)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.vote_likes (
  vote_id UUID NOT NULL REFERENCES public.votes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (vote_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_vote_likes_vote_id
  ON public.vote_likes (vote_id);

ALTER TABLE public.vote_likes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vote_likes_select_members" ON public.vote_likes;
CREATE POLICY "vote_likes_select_members"
  ON public.vote_likes FOR SELECT
  TO authenticated
  USING (public.is_active_member());

REVOKE ALL ON public.vote_likes FROM anon, authenticated;
GRANT SELECT ON public.vote_likes TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. MEDALHAS E TÍTULOS ESPECIAIS (member_badges)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.member_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 32),
  description TEXT CHECK (description IS NULL OR char_length(trim(description)) <= 80),
  color TEXT NOT NULL DEFAULT '#10B981',
  icon TEXT NOT NULL DEFAULT 'award' CHECK (icon IN ('award', 'crown', 'flame', 'sparkles', 'trophy', 'skull', 'zap')),
  granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_member_badges_profile_id
  ON public.member_badges (profile_id, created_at DESC);

ALTER TABLE public.member_badges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "member_badges_select_members" ON public.member_badges;
CREATE POLICY "member_badges_select_members"
  ON public.member_badges FOR SELECT
  TO authenticated
  USING (public.is_active_member());

REVOKE ALL ON public.member_badges FROM anon, authenticated;
GRANT SELECT ON public.member_badges TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. NOTIFICAÇÕES IN-APP (notifications)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id)
  WHERE is_read = FALSE;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_select_self" ON public.notifications;
CREATE POLICY "notifications_select_self"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_update_self" ON public.notifications;
CREATE POLICY "notifications_update_self"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

REVOKE ALL ON public.notifications FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.notifications TO authenticated;

-- Publicação Realtime segura
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'vote_likes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.vote_likes;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'member_badges'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.member_badges;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. HELPERS INTERNOS DE NOTIFICAÇÃO
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.notify_user(
  p_user_id UUID,
  p_type TEXT,
  p_title TEXT,
  p_body TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, body, metadata)
  VALUES (p_user_id, p_type, p_title, p_body, COALESCE(p_metadata, '{}'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_all_active_members(
  p_type TEXT,
  p_title TEXT,
  p_body TEXT,
  p_exclude_user_id UUID DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, type, title, body, metadata)
  SELECT p.id, p_type, p_title, p_body, COALESCE(p_metadata, '{}'::jsonb)
  FROM public.profiles p
  WHERE p.is_active = TRUE
    AND (p_exclude_user_id IS NULL OR p.id <> p_exclude_user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.notify_user(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_all_active_members(TEXT, TEXT, TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. ATUALIZAÇÃO DE TRIGGERS E RPCs COM NOTIFICAÇÕES
-- ----------------------------------------------------------------------------

-- 6.1 Espelho público com featured_vote_id / featured_vote_at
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
    featured_vote_id, featured_vote_at,
    updated_at
  ) VALUES (
    NEW.id, NEW.group_name, NEW.weights_json, NEW.cooldown_seconds,
    NEW.daily_extreme_limit, NEW.voting_locked,
    NEW.double_points_active, NEW.signups_locked, NEW.allow_negative_scores,
    NEW.require_note_on_extreme, NEW.announcement_text, NEW.global_cooldown_reset_at,
    NEW.featured_vote_id, NEW.featured_vote_at,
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
    featured_vote_id = EXCLUDED.featured_vote_id,
    featured_vote_at = EXCLUDED.featured_vote_at,
    updated_at = EXCLUDED.updated_at;
  RETURN NEW;
END;
$$;

UPDATE public.app_settings SET updated_at = NOW() WHERE id = 1;

-- 6.2 Auditoria + notificações em Modo 2x e Mural do ADM
CREATE OR REPLACE FUNCTION public.audit_app_settings_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_parts TEXT[] := ARRAY[]::TEXT[];
  v_new_announcement TEXT := NULLIF(trim(coalesce(NEW.announcement_text, '')), '');
  v_old_announcement TEXT := NULLIF(trim(coalesce(OLD.announcement_text, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.voting_locked IS DISTINCT FROM OLD.voting_locked THEN
    v_parts := array_append(v_parts, CASE WHEN NEW.voting_locked THEN 'Votação pausada' ELSE 'Votação retomada' END);
  END IF;

  IF NEW.double_points_active IS DISTINCT FROM OLD.double_points_active THEN
    v_parts := array_append(v_parts, CASE WHEN NEW.double_points_active THEN 'Modo 2× ativado' ELSE 'Modo 2× desativado' END);
    IF NEW.double_points_active AND NOT OLD.double_points_active THEN
      PERFORM public.notify_all_active_members(
        'double_points',
        'Modo Resenha em Dobro (2×)!',
        'O ADM ativou pontuação em dobro em todos os votos por tempo limitado.',
        NULL,
        '{}'::jsonb
      );
    END IF;
  END IF;

  IF NEW.signups_locked IS DISTINCT FROM OLD.signups_locked THEN
    v_parts := array_append(v_parts, CASE WHEN NEW.signups_locked THEN 'Novos cadastros travados' ELSE 'Novos cadastros liberados' END);
  END IF;

  IF NEW.allow_negative_scores IS DISTINCT FROM OLD.allow_negative_scores THEN
    v_parts := array_append(v_parts, CASE WHEN NEW.allow_negative_scores THEN 'Placar negativo liberado' ELSE 'Piso 0 ativado no placar' END);
  END IF;

  IF NEW.require_note_on_extreme IS DISTINCT FROM OLD.require_note_on_extreme THEN
    v_parts := array_append(v_parts, CASE WHEN NEW.require_note_on_extreme THEN 'Motivo obrigatório em extremos' ELSE 'Motivo opcional em extremos' END);
  END IF;

  IF v_new_announcement IS DISTINCT FROM v_old_announcement THEN
    v_parts := array_append(v_parts, CASE WHEN v_new_announcement IS NULL THEN 'Mural do ADM removido' ELSE 'Mural do ADM atualizado' END);
    IF v_new_announcement IS NOT NULL THEN
      PERFORM public.notify_all_active_members(
        'announcement',
        'Novo aviso no Mural do ADM',
        v_new_announcement,
        v_uid,
        '{}'::jsonb
      );
    END IF;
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

-- 6.3 cast_vote com notificações de voto recebido e troca de líder (#1)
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
  v_prev_leader_id UUID;
  v_new_leader_id UUID;
  v_new_leader_name TEXT;
  v_formatted_pts TEXT;
BEGIN
  IF v_voter_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  SELECT * INTO v_caller FROM public.profiles WHERE id = v_voter_id;
  IF NOT FOUND OR NOT v_caller.is_active THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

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

  IF v_settings.require_note_on_extreme AND v_extreme_type IS NOT NULL AND v_note IS NULL THEN
    RAISE EXCEPTION 'NOTE_REQUIRED_FOR_EXTREME';
  END IF;

  IF v_settings.double_points_active THEN
    v_value := v_value * 2;
    v_label := v_label || ' (2×)';
  END IF;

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

  -- Captura líder atual antes do voto
  SELECT lb.profile_id INTO v_prev_leader_id
  FROM public.get_season_leaderboard(v_season_id) lb
  ORDER BY lb.rank_position ASC
  LIMIT 1;

  INSERT INTO public.votes (
    season_id, voter_id, target_id, weight_key, label, value, extreme_type, note, is_adm_adjustment, created_at
  ) VALUES (
    v_season_id, v_voter_id, p_target_id, p_weight_key, v_label, v_value, v_extreme_type, v_note, FALSE, v_now
  )
  RETURNING * INTO v_vote;

  v_formatted_pts := CASE WHEN v_value > 0 THEN '+' || v_value::TEXT ELSE v_value::TEXT END;

  -- Notifica quem recebeu o voto
  PERFORM public.notify_user(
    p_target_id,
    'vote_received',
    format('%s votou em você (%s pts)', v_caller.name, v_formatted_pts),
    CASE
      WHEN v_note IS NOT NULL THEN format('%s · "%s"', v_label, v_note)
      ELSE format('Nota %s na resenha', v_label)
    END,
    jsonb_build_object('vote_id', v_vote.id, 'voter_id', v_voter_id, 'value', v_value)
  );

  -- Verifica se houve troca de líder (#1)
  SELECT lb.profile_id, lb.name INTO v_new_leader_id, v_new_leader_name
  FROM public.get_season_leaderboard(v_season_id) lb
  ORDER BY lb.rank_position ASC
  LIMIT 1;

  IF v_prev_leader_id IS NOT NULL AND v_new_leader_id IS NOT NULL AND v_new_leader_id <> v_prev_leader_id THEN
    PERFORM public.notify_all_active_members(
      'leader_change',
      format('Novo líder no #1: %s!', v_new_leader_name),
      format('%s assumiu a liderança do ranking após a última votação.', v_new_leader_name),
      NULL,
      jsonb_build_object('leader_id', v_new_leader_id)
    );
  END IF;

  RETURN jsonb_build_object(
    'vote', to_jsonb(v_vote),
    'server_now', v_now,
    'cooldown_seconds', v_settings.cooldown_seconds,
    'cooldown_ends_at', v_now + make_interval(secs => v_settings.cooldown_seconds)
  );
END;
$$;

-- 6.4 Ajuste ADM e Castigo notificando o alvo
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
  v_pts TEXT;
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

  v_pts := CASE WHEN p_points > 0 THEN '+' || p_points::TEXT ELSE p_points::TEXT END;

  PERFORM public.log_admin_action(
    v_uid,
    'score_adjusted',
    format('Ajuste ADM (%s pts) para %s: %s', v_pts, v_target.name, v_reason),
    jsonb_build_object('target_id', p_target_id, 'points', p_points, 'reason', v_reason)
  );

  PERFORM public.notify_user(
    p_target_id,
    'adm_adjustment',
    format('Ajuste ADM no seu placar (%s pts)', v_pts),
    v_reason,
    jsonb_build_object('vote_id', v_vote.id, 'points', p_points)
  );

  RETURN v_vote;
END;
$$;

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

  PERFORM public.notify_user(
    p_member_id,
    'mute',
    CASE
      WHEN p_minutes = 0 THEN 'Seu castigo acabou!'
      ELSE format('Você levou castigo de %s min', p_minutes)
    END,
    CASE
      WHEN p_minutes = 0 THEN 'O ADM liberou você para voltar a votar no ranking.'
      ELSE 'Sua votação foi silenciada temporariamente pelo ADM.'
    END,
    jsonb_build_object('minutes', p_minutes)
  );

  RETURN v_updated;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. NOVAS RPCs (CURTIDAS, RESENHA DO DIA, MEDALHAS, NOTIFICAÇÕES, PERFIL, RESUMO)
-- ----------------------------------------------------------------------------

-- 7.1 Curtir / Descurtir voto no Feed
CREATE OR REPLACE FUNCTION public.toggle_vote_like(p_vote_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_caller_name TEXT;
  v_vote public.votes;
  v_liked BOOLEAN;
  v_count INT;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  SELECT * INTO v_vote FROM public.votes WHERE id = p_vote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'VOTE_NOT_FOUND';
  END IF;

  IF v_vote.is_revoked THEN
    RAISE EXCEPTION 'VOTE_ALREADY_REVOKED';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.vote_likes WHERE vote_id = p_vote_id AND user_id = v_uid
  ) THEN
    DELETE FROM public.vote_likes WHERE vote_id = p_vote_id AND user_id = v_uid;
    v_liked := FALSE;
  ELSE
    INSERT INTO public.vote_likes (vote_id, user_id) VALUES (p_vote_id, v_uid);
    v_liked := TRUE;

    IF v_vote.voter_id <> v_uid AND NOT v_vote.is_adm_adjustment THEN
      SELECT name INTO v_caller_name FROM public.profiles WHERE id = v_uid;
      PERFORM public.notify_user(
        v_vote.voter_id,
        'vote_liked',
        format('%s curtiu sua resenha', COALESCE(v_caller_name, 'Alguém')),
        CASE
          WHEN v_vote.note IS NOT NULL THEN format('"%s"', v_vote.note)
          ELSE format('Voto %s no Feed', v_vote.label)
        END,
        jsonb_build_object('vote_id', p_vote_id, 'liker_id', v_uid)
      );
    END IF;
  END IF;

  SELECT COUNT(*)::INT INTO v_count FROM public.vote_likes WHERE vote_id = p_vote_id;

  RETURN jsonb_build_object(
    'liked', v_liked,
    'likes_count', v_count
  );
END;
$$;

-- 7.2 Fixar ou desfixar "Resenha do Dia" pelo ADM/Co-ADM
CREATE OR REPLACE FUNCTION public.adm_set_featured_vote(p_vote_id UUID DEFAULT NULL)
RETURNS JSONB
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

  IF p_vote_id IS NULL THEN
    UPDATE public.app_settings
    SET featured_vote_id = NULL,
        featured_vote_at = NULL
    WHERE id = 1;

    PERFORM public.log_admin_action(
      v_uid,
      'featured_vote_updated',
      'Removeu o destaque fixado de Resenha do Dia',
      '{}'::jsonb
    );

    RETURN jsonb_build_object('featured_vote_id', NULL);
  END IF;

  SELECT * INTO v_vote FROM public.votes WHERE id = p_vote_id;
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

  UPDATE public.app_settings
  SET featured_vote_id = p_vote_id,
      featured_vote_at = NOW()
  WHERE id = 1;

  SELECT name INTO v_target_name FROM public.profiles WHERE id = v_vote.target_id;

  PERFORM public.log_admin_action(
    v_uid,
    'featured_vote_updated',
    format('Fixou como Resenha do Dia (%s para %s)', v_vote.label, COALESCE(v_target_name, 'Cria')),
    jsonb_build_object('vote_id', p_vote_id)
  );

  PERFORM public.notify_user(
    v_vote.target_id,
    'featured_vote',
    'Sua resenha virou Destaque do Dia!',
    COALESCE(v_vote.note, format('Avaliação %s fixada pelo ADM no Feed.', v_vote.label)),
    jsonb_build_object('vote_id', p_vote_id)
  );

  IF v_vote.voter_id <> v_vote.target_id AND NOT v_vote.is_adm_adjustment THEN
    PERFORM public.notify_user(
      v_vote.voter_id,
      'featured_vote',
      'Seu voto foi fixado como Resenha do Dia!',
      COALESCE(v_vote.note, format('Seu voto para %s ganhou destaque do ADM.', COALESCE(v_target_name, 'um cria'))),
      jsonb_build_object('vote_id', p_vote_id)
    );
  END IF;

  RETURN jsonb_build_object('featured_vote_id', p_vote_id);
END;
$$;

-- 7.3 Conceder e revogar títulos especiais pelo ADM
CREATE OR REPLACE FUNCTION public.adm_grant_badge(
  p_member_id UUID,
  p_title TEXT,
  p_description TEXT DEFAULT NULL,
  p_color TEXT DEFAULT '#10B981',
  p_icon TEXT DEFAULT 'award'
)
RETURNS public.member_badges
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_clean_title TEXT := trim(coalesce(p_title, ''));
  v_clean_desc TEXT := NULLIF(left(trim(coalesce(p_description, '')), 80), '');
  v_clean_color TEXT := COALESCE(NULLIF(trim(p_color), ''), '#10B981');
  v_clean_icon TEXT := CASE WHEN p_icon IN ('award', 'crown', 'flame', 'sparkles', 'trophy', 'skull', 'zap') THEN p_icon ELSE 'award' END;
  v_member_name TEXT;
  v_badge public.member_badges;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  IF char_length(v_clean_title) < 2 OR char_length(v_clean_title) > 32 THEN
    RAISE EXCEPTION 'INVALID_ADJUSTMENT';
  END IF;

  SELECT name INTO v_member_name FROM public.profiles WHERE id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  INSERT INTO public.member_badges (profile_id, title, description, color, icon, granted_by)
  VALUES (p_member_id, v_clean_title, v_clean_desc, v_clean_color, v_clean_icon, v_uid)
  RETURNING * INTO v_badge;

  PERFORM public.log_admin_action(
    v_uid,
    'badge_granted',
    format('Entregou título "%s" para %s', v_clean_title, v_member_name),
    jsonb_build_object('badge_id', v_badge.id, 'member_id', p_member_id, 'title', v_clean_title)
  );

  PERFORM public.notify_user(
    p_member_id,
    'badge_granted',
    format('Nova medalha: %s!', v_clean_title),
    COALESCE(v_clean_desc, 'Você recebeu um título especial do ADM no seu perfil.'),
    jsonb_build_object('badge_id', v_badge.id, 'title', v_clean_title)
  );

  RETURN v_badge;
END;
$$;

CREATE OR REPLACE FUNCTION public.adm_revoke_badge(p_badge_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.current_user_role();
  v_badge public.member_badges;
  v_member_name TEXT;
BEGIN
  IF v_uid IS NULL OR v_role <> 'adm' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADM_ONLY';
  END IF;

  SELECT * INTO v_badge FROM public.member_badges WHERE id = p_badge_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  SELECT name INTO v_member_name FROM public.profiles WHERE id = v_badge.profile_id;

  DELETE FROM public.member_badges WHERE id = p_badge_id;

  PERFORM public.log_admin_action(
    v_uid,
    'badge_revoked',
    format('Removeu título "%s" de %s', v_badge.title, COALESCE(v_member_name, 'Cria')),
    jsonb_build_object('badge_id', p_badge_id, 'member_id', v_badge.profile_id)
  );

  RETURN jsonb_build_object('deleted_id', p_badge_id);
END;
$$;

-- 7.4 Marcar notificações como lidas
CREATE OR REPLACE FUNCTION public.mark_notifications_read(p_notification_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_count INT := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  IF p_notification_id IS NULL THEN
    UPDATE public.notifications
    SET is_read = TRUE
    WHERE user_id = v_uid AND is_read = FALSE;
  ELSE
    UPDATE public.notifications
    SET is_read = TRUE
    WHERE id = p_notification_id AND user_id = v_uid AND is_read = FALSE;
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object('updated_count', v_count);
END;
$$;

-- 7.5 Estatísticas completas + Medalhas de qualquer participante
CREATE OR REPLACE FUNCTION public.get_member_profile_stats(
  p_target_id UUID,
  p_season_id INT DEFAULT NULL
)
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
  v_recent_votes JSONB;
  v_custom_badges JSONB;
  v_auto_badges JSONB := '[]'::jsonb;
  v_votes_cast_count INT := 0;
  v_notes_written_count INT := 0;
  v_today_extremes INT := 0;
  v_season_champ_count INT := 0;
  v_season_podium_count INT := 0;
  v_season_lanterna_count INT := 0;
  v_current_rank BIGINT := NULL;
  v_current_score BIGINT := 0;
  v_max_received_season INT := 0;
  v_min_received_season INT := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_id) THEN
    RAISE EXCEPTION 'INVALID_TARGET';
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
      AND v.target_id = p_target_id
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
      AND v.target_id = p_target_id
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
      AND v.target_id = p_target_id
      AND v.is_revoked = FALSE
      AND v.is_adm_adjustment = FALSE
    GROUP BY v.weight_key, v.value
  ) dist;

  SELECT COALESCE(jsonb_agg(to_jsonb(rv)), '[]'::jsonb)
  INTO v_recent_votes
  FROM (
    SELECT
      v.id,
      v.label,
      v.value,
      v.note,
      v.is_adm_adjustment,
      v.created_at,
      COALESCE(p.name, 'Cria') AS voter_name
    FROM public.votes v
    LEFT JOIN public.profiles p ON p.id = v.voter_id
    WHERE v.season_id = v_season_id
      AND v.target_id = p_target_id
      AND v.is_revoked = FALSE
    ORDER BY v.created_at DESC
    LIMIT 5
  ) rv;

  SELECT
    COUNT(*) FILTER (WHERE v.season_id = v_season_id)::INT,
    COUNT(*) FILTER (WHERE v.note IS NOT NULL)::INT
  INTO v_votes_cast_count, v_notes_written_count
  FROM public.votes v
  WHERE v.voter_id = p_target_id
    AND v.is_revoked = FALSE
    AND v.is_adm_adjustment = FALSE;

  SELECT COUNT(*)::INT INTO v_today_extremes
  FROM public.votes v
  WHERE v.voter_id = p_target_id
    AND v.is_revoked = FALSE
    AND v.is_adm_adjustment = FALSE
    AND v.extreme_type IS NOT NULL
    AND (v.created_at AT TIME ZONE 'America/Sao_Paulo')::date = (NOW() AT TIME ZONE 'America/Sao_Paulo')::date;

  -- Contagem de conquistas permanentes no Hall da Fama (sem subquery dentro de FILTER)
  SELECT
    COALESCE(COUNT(*) FILTER (WHERE hall_stats.is_champ), 0)::INT,
    COALESCE(COUNT(*) FILTER (WHERE hall_stats.is_podium), 0)::INT,
    COALESCE(COUNT(*) FILTER (WHERE hall_stats.is_lanterna), 0)::INT
  INTO v_season_champ_count, v_season_podium_count, v_season_lanterna_count
  FROM (
    SELECT
      (s.final_standings_json->'podium'->0->>'profile_id' = p_target_id::text) AS is_champ,
      EXISTS (
        SELECT 1
        FROM jsonb_array_elements(COALESCE(s.final_standings_json->'podium', '[]'::jsonb)) elem
        WHERE elem->>'profile_id' = p_target_id::text
      ) AS is_podium,
      (s.final_standings_json->'lanterna'->>'profile_id' = p_target_id::text) AS is_lanterna
    FROM public.seasons s
    WHERE s.is_active = FALSE AND s.final_standings_json IS NOT NULL
  ) hall_stats;

  -- Posição e extremos na temporada atual
  SELECT lb.rank_position, lb.total_score, lb.max_votes_received::INT, lb.min_votes_received::INT
  INTO v_current_rank, v_current_score, v_max_received_season, v_min_received_season
  FROM public.get_season_leaderboard(v_season_id) lb
  WHERE lb.profile_id = p_target_id;

  -- Contagem total de votos válidos dados (para Juiz Fiel)
  PERFORM 1;
  IF v_season_champ_count > 0 THEN
    v_auto_badges := v_auto_badges || jsonb_build_object(
      'key', 'season_champion',
      'title', CASE WHEN v_season_champ_count > 1 THEN format('Campeão (%sx)', v_season_champ_count) ELSE 'Campeão de Temporada' END,
      'description', 'Terminou uma temporada em 1º lugar no Hall da Fama',
      'tier', 'gold',
      'icon', 'crown',
      'count', v_season_champ_count
    );
  END IF;

  IF v_season_podium_count > 0 THEN
    v_auto_badges := v_auto_badges || jsonb_build_object(
      'key', 'season_podium',
      'title', CASE WHEN v_season_podium_count > 1 THEN format('Pódio (%sx)', v_season_podium_count) ELSE 'Top 3 no Hall' END,
      'description', 'Subiu ao pódio em temporada encerrada',
      'tier', 'silver',
      'icon', 'trophy',
      'count', v_season_podium_count
    );
  END IF;

  IF v_season_lanterna_count > 0 THEN
    v_auto_badges := v_auto_badges || jsonb_build_object(
      'key', 'season_lanterna',
      'title', CASE WHEN v_season_lanterna_count > 1 THEN format('Lanterna Histórica (%sx)', v_season_lanterna_count) ELSE 'Lanterna Histórica' END,
      'description', 'Segurou a lanterna em temporada encerrada',
      'tier', 'ember',
      'icon', 'flame',
      'count', v_season_lanterna_count
    );
  END IF;

  IF v_current_rank = 1 AND COALESCE(v_current_score, 0) > 0 THEN
    v_auto_badges := v_auto_badges || jsonb_build_object(
      'key', 'rei_da_resenha',
      'title', 'Rei da Resenha',
      'description', 'Líder atual do ranking nesta temporada',
      'tier', 'gold',
      'icon', 'crown',
      'count', 1
    );
  END IF;

  IF COALESCE(v_max_received_season, 0) >= 3 THEN
    v_auto_badges := v_auto_badges || jsonb_build_object(
      'key', 'em_chamas',
      'title', 'Em Chamas',
      'description', format('Recebeu %s notas máximas na temporada', v_max_received_season),
      'tier', 'emerald',
      'icon', 'flame',
      'count', v_max_received_season
    );
  END IF;

  IF COALESCE(v_min_received_season, 0) >= 3 THEN
    v_auto_badges := v_auto_badges || jsonb_build_object(
      'key', 'zicado',
      'title', 'Zicado',
      'description', format('Recebeu %s notas mínimas na temporada', v_min_received_season),
      'tier', 'ember',
      'icon', 'skull',
      'count', v_min_received_season
    );
  END IF;

  IF (
    SELECT COUNT(*)::INT FROM public.votes
    WHERE voter_id = p_target_id AND is_revoked = FALSE AND is_adm_adjustment = FALSE
  ) >= 10 THEN
    v_auto_badges := v_auto_badges || jsonb_build_object(
      'key', 'juiz_fiel',
      'title', 'Juiz Fiel',
      'description', 'Já registrou 10+ avaliações válidas no grupo',
      'tier', 'sky',
      'icon', 'zap',
      'count', 1
    );
  END IF;

  IF v_notes_written_count >= 5 THEN
    v_auto_badges := v_auto_badges || jsonb_build_object(
      'key', 'cronista',
      'title', 'Cronista da Resenha',
      'description', 'Escreveu 5+ motivos/contextos nos votos',
      'tier', 'violet',
      'icon', 'sparkles',
      'count', v_notes_written_count
    );
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(mb) ORDER BY mb.created_at DESC), '[]'::jsonb)
  INTO v_custom_badges
  FROM public.member_badges mb
  WHERE mb.profile_id = p_target_id;

  RETURN jsonb_build_object(
    'top_fan', v_top_fan,
    'top_hater', v_top_hater,
    'distribution', v_distribution,
    'votes_cast_count', v_votes_cast_count,
    'notes_written_count', v_notes_written_count,
    'today_extremes_used', v_today_extremes,
    'recent_received_votes', v_recent_votes,
    'auto_badges', v_auto_badges,
    'custom_badges', v_custom_badges
  );
END;
$$;

-- 7.6 Resumo Semanal (últimos 7 dias) para card compartilhável no WhatsApp
CREATE OR REPLACE FUNCTION public.get_weekly_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_season public.seasons;
  v_since TIMESTAMPTZ := NOW() - INTERVAL '7 days';
  v_total_votes INT := 0;
  v_mvp JSONB;
  v_lanterna JSONB;
  v_top_voter JSONB;
  v_top_quote JSONB;
  v_top3_week JSONB;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_MEMBER';
  END IF;

  SELECT * INTO v_season FROM public.seasons WHERE is_active = TRUE LIMIT 1;

  SELECT COUNT(*)::INT INTO v_total_votes
  FROM public.votes v
  WHERE (v_season.id IS NULL OR v.season_id = v_season.id)
    AND v.is_revoked = FALSE
    AND v.is_adm_adjustment = FALSE
    AND v.created_at >= v_since;

  WITH week_scores AS (
    SELECT
      p.id AS profile_id,
      p.name,
      p.avatar_url,
      COALESCE(SUM(v.value), 0)::INT AS weekly_points,
      COUNT(v.id)::INT AS votes_received
    FROM public.profiles p
    JOIN public.votes v
      ON v.target_id = p.id
     AND v.is_revoked = FALSE
     AND v.created_at >= v_since
     AND (v_season.id IS NULL OR v.season_id = v_season.id)
    WHERE p.is_active = TRUE
    GROUP BY p.id, p.name, p.avatar_url
  )
  SELECT
    (SELECT to_jsonb(w) FROM (SELECT * FROM week_scores ORDER BY weekly_points DESC, votes_received DESC, LOWER(name) ASC LIMIT 1) w),
    (SELECT to_jsonb(w) FROM (SELECT * FROM week_scores ORDER BY weekly_points ASC, votes_received DESC, LOWER(name) ASC LIMIT 1) w),
    (SELECT COALESCE(jsonb_agg(to_jsonb(w)), '[]'::jsonb) FROM (SELECT * FROM week_scores ORDER BY weekly_points DESC, votes_received DESC, LOWER(name) ASC LIMIT 3) w)
  INTO v_mvp, v_lanterna, v_top3_week;

  IF v_mvp IS NOT NULL AND v_lanterna IS NOT NULL AND (v_mvp->>'profile_id') = (v_lanterna->>'profile_id') THEN
    v_lanterna := NULL;
  END IF;

  SELECT to_jsonb(sub) INTO v_top_voter
  FROM (
    SELECT
      p.id AS profile_id,
      p.name,
      p.avatar_url,
      COUNT(v.id)::INT AS votes_cast
    FROM public.votes v
    JOIN public.profiles p ON p.id = v.voter_id
    WHERE (v_season.id IS NULL OR v.season_id = v_season.id)
      AND v.is_revoked = FALSE
      AND v.is_adm_adjustment = FALSE
      AND v.created_at >= v_since
      AND p.is_active = TRUE
    GROUP BY p.id, p.name, p.avatar_url
    ORDER BY votes_cast DESC, LOWER(p.name) ASC
    LIMIT 1
  ) sub;

  SELECT to_jsonb(sub) INTO v_top_quote
  FROM (
    SELECT
      v.id,
      v.label,
      v.value,
      v.note,
      COALESCE(voter.name, 'Cria') AS voter_name,
      COALESCE(target.name, 'Cria') AS target_name,
      COUNT(vl.user_id)::INT AS likes_count
    FROM public.votes v
    LEFT JOIN public.profiles voter ON voter.id = v.voter_id
    LEFT JOIN public.profiles target ON target.id = v.target_id
    LEFT JOIN public.vote_likes vl ON vl.vote_id = v.id
    WHERE (v_season.id IS NULL OR v.season_id = v_season.id)
      AND v.is_revoked = FALSE
      AND v.is_adm_adjustment = FALSE
      AND v.created_at >= v_since
    GROUP BY v.id, v.label, v.value, v.note, voter.name, target.name, v.created_at
    ORDER BY
      (v.note IS NOT NULL) DESC,
      COUNT(vl.user_id) DESC,
      ABS(v.value) DESC,
      v.created_at DESC
    LIMIT 1
  ) sub;

  RETURN jsonb_build_object(
    'period_start', v_since,
    'period_end', NOW(),
    'season_name', COALESCE(v_season.name, 'Temporada Atual'),
    'total_votes', v_total_votes,
    'mvp', v_mvp,
    'lanterna', v_lanterna,
    'top_voter', v_top_voter,
    'top_quote', v_top_quote,
    'top3_week', COALESCE(v_top3_week, '[]'::jsonb)
  );
END;
$$;

-- Permissões das novas RPCs
REVOKE ALL ON FUNCTION public.toggle_vote_like(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_set_featured_vote(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_grant_badge(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adm_revoke_badge(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_notifications_read(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_member_profile_stats(UUID, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_weekly_summary() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.toggle_vote_like(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_set_featured_vote(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_grant_badge(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adm_revoke_badge(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_member_profile_stats(UUID, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_weekly_summary() TO authenticated;

NOTIFY pgrst, 'reload schema';
