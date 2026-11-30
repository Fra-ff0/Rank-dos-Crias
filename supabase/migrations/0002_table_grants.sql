-- ============================================================================
-- 0002_table_grants.sql — Permissões mínimas explícitas para role authenticated
-- Execute este patch no SQL Editor do Supabase caso já tenha rodado 0001.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;

REVOKE ALL ON
  public.profiles,
  public.seasons,
  public.app_settings,
  public.public_app_settings,
  public.votes
FROM anon, authenticated;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.seasons TO authenticated;
GRANT SELECT, UPDATE ON public.app_settings TO authenticated;
GRANT SELECT ON public.public_app_settings TO authenticated;
GRANT SELECT ON public.votes TO authenticated;
