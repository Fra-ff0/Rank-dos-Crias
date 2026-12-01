-- ============================================================================
-- 0003_non_negative_score_and_6_weights.sql
-- 1) Impede que a pontuação acumulada fique negativa (piso 0 cronológico, sem dívida oculta)
-- 2) Atualiza os pesos padrão para 6 classes de avaliação
-- ============================================================================

-- Função de transição para soma cronológica com piso zero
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

-- Recria get_season_leaderboard usando soma cronológica com piso zero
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

-- Atualiza default e registro atual para 6 classes de avaliação
ALTER TABLE public.app_settings
  ALTER COLUMN weights_json SET DEFAULT '[
    {"key": "excelente", "label": "Excelente", "value": 3, "color": "#10B981"},
    {"key": "muito_boa", "label": "Muito Boa", "value": 2, "color": "#22C55E"},
    {"key": "boa",       "label": "Boa",       "value": 1, "color": "#84CC16"},
    {"key": "ok",        "label": "Ok",        "value": 0, "color": "#94A3B8"},
    {"key": "ruim",      "label": "Ruim",      "value": -1, "color": "#F59E0B"},
    {"key": "pessimo",   "label": "Péssimo",   "value": -3, "color": "#EF4444"}
  ]'::jsonb;

UPDATE public.app_settings
SET weights_json = '[
  {"key": "excelente", "label": "Excelente", "value": 3, "color": "#10B981"},
  {"key": "muito_boa", "label": "Muito Boa", "value": 2, "color": "#22C55E"},
  {"key": "boa",       "label": "Boa",       "value": 1, "color": "#84CC16"},
  {"key": "ok",        "label": "Ok",        "value": 0, "color": "#94A3B8"},
  {"key": "ruim",      "label": "Ruim",      "value": -1, "color": "#F59E0B"},
  {"key": "pessimo",   "label": "Péssimo",   "value": -3, "color": "#EF4444"}
]'::jsonb
WHERE id = 1;
