-- ============================================================================
-- integrity_checks.sql — Bateria transacional de validação (RESENHOMETRO)
-- Execute no SQL Editor do Supabase após 0001_initial_schema.sql.
-- Roda inteiramente dentro de BEGIN ... ROLLBACK sem alterar dados reais.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_adm_id UUID := '11111111-1111-4111-8111-111111111111';
  v_mem1_id UUID := '22222222-2222-4222-8222-222222222222';
  v_mem2_id UUID := '33333333-3333-4333-8333-333333333333';
  v_res JSONB;
  v_vote_id UUID;
  v_vote public.votes;
  v_profile public.profiles;
  v_count INT;
  v_caught BOOLEAN;
BEGIN
  -- 0. Cria usuários sintéticos em auth.users apenas para esta transação
  INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_adm_id,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'adm@crias.test',  '{}'::jsonb, '{}'::jsonb, NOW(), NOW()),
    (v_mem1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mem1@crias.test', '{}'::jsonb, '{}'::jsonb, NOW(), NOW()),
    (v_mem2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mem2@crias.test', '{}'::jsonb, '{}'::jsonb, NOW(), NOW());

  -- Simula ambiente limpo de perfis caso já exista algum teste anterior
  DELETE FROM public.votes;
  DELETE FROM public.profiles;

  -- Configura settings determinísticos para o teste
  UPDATE public.app_settings
  SET invite_code = 'CRIAS2026',
      cooldown_seconds = 180,
      daily_extreme_limit = 1,
      voting_locked = FALSE
  WHERE id = 1;

  -- 1. Teste de convite inválido
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  v_caught := FALSE;
  BEGIN
    PERFORM public.complete_onboarding_with_invite('ERRADO', 'Primeiro ADM', NULL);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%INVALID_INVITE_CODE%' THEN
      v_caught := TRUE;
    END IF;
  END;
  ASSERT v_caught, 'Esperava INVALID_INVITE_CODE para convite incorreto';

  -- 2. Primeiro usuário com convite válido vira ADM
  v_profile := public.complete_onboarding_with_invite('crias2026', 'Primeiro ADM', NULL);
  ASSERT v_profile.role = 'adm', 'Primeiro usuário deveria ser adm';

  -- 3. Demais usuários viram member
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mem1_id, 'role', 'authenticated')::text, true);
  v_profile := public.complete_onboarding_with_invite('CRIAS2026', 'Crias Alfa', NULL);
  ASSERT v_profile.role = 'member', 'Segundo usuário deveria ser member';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mem2_id, 'role', 'authenticated')::text, true);
  v_profile := public.complete_onboarding_with_invite('CRIAS2026', 'Crias Beta', NULL);
  ASSERT v_profile.role = 'member', 'Terceiro usuário deveria ser member';

  -- 4. Bloqueio de auto-voto
  v_caught := FALSE;
  BEGIN
    PERFORM public.cast_vote(v_mem2_id, 'excelente');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%SELF_VOTE_FORBIDDEN%' THEN
      v_caught := TRUE;
    END IF;
  END;
  ASSERT v_caught, 'Esperava SELF_VOTE_FORBIDDEN no auto-voto';

  -- 5. Voto válido + bloqueio por cooldown no mesmo alvo + livre em outro alvo
  v_res := public.cast_vote(v_mem1_id, 'excelente');
  v_vote_id := (v_res->'vote'->>'id')::UUID;

  v_caught := FALSE;
  BEGIN
    PERFORM public.cast_vote(v_mem1_id, 'muito_boa');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%COOLDOWN_ACTIVE%' THEN
      v_caught := TRUE;
    END IF;
  END;
  ASSERT v_caught, 'Esperava COOLDOWN_ACTIVE ao votar novamente no mesmo alvo';

  -- Outro alvo continua liberado (nota não-extrema para não bater na cota diária)
  PERFORM public.cast_vote(v_adm_id, 'muito_boa');

  -- 6. Desfazer próprio voto dentro de 10s libera o cooldown e a cota
  v_vote := public.undo_own_vote(v_vote_id);
  ASSERT v_vote.is_revoked = TRUE AND v_vote.revoked_reason = 'self_undo', 'undo_own_vote falhou';

  -- Agora v_mem1_id está liberado novamente para receber extremo!
  v_res := public.cast_vote(v_mem1_id, 'pessimo');
  v_vote_id := (v_res->'vote'->>'id')::UUID;

  -- Simula voto antigo (>10s) para validar expiração do undo
  PERFORM set_config('role', 'postgres', true);
  UPDATE public.votes SET created_at = NOW() - INTERVAL '15 seconds' WHERE id = v_vote_id;
  PERFORM set_config('role', 'authenticated', true);

  v_caught := FALSE;
  BEGIN
    PERFORM public.undo_own_vote(v_vote_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%UNDO_WINDOW_EXPIRED%' THEN
      v_caught := TRUE;
    END IF;
  END;
  ASSERT v_caught, 'Esperava UNDO_WINDOW_EXPIRED após 10 segundos';

  -- 8. Cota diária de extremos bloqueia novo extremo em outro alvo (sem cooldown)
  PERFORM set_config('role', 'postgres', true);
  UPDATE public.votes SET created_at = NOW() - INTERVAL '300 seconds' WHERE voter_id = v_mem2_id AND target_id = v_adm_id;
  PERFORM set_config('role', 'authenticated', true);

  v_caught := FALSE;
  BEGIN
    PERFORM public.cast_vote(v_adm_id, 'excelente');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%DAILY_EXTREME_LIMIT_REACHED%' THEN
      v_caught := TRUE;
    END IF;
  END;
  ASSERT v_caught, 'Esperava DAILY_EXTREME_LIMIT_REACHED após exceder cota diária';

  -- 8b. Piso zero cronológico (nota nunca fica negativa e volta a subir sem dívida oculta)
  PERFORM set_config('role', 'postgres', true);
  DECLARE
    v_score BIGINT;
  BEGIN
    SELECT total_score INTO v_score
    FROM public.get_season_leaderboard(NULL)
    WHERE profile_id = v_mem1_id;
    ASSERT v_score = 0, 'Pontuação de mem1 após péssimo (-3) no zero deve permanecer 0 (nunca negativa)';

    -- Simula voto positivo seguinte após o negativo e confirma soma a partir de 0
    INSERT INTO public.votes (season_id, voter_id, target_id, weight_key, label, value, extreme_type, created_at)
    VALUES (
      (SELECT id FROM public.seasons WHERE is_active = TRUE LIMIT 1),
      v_adm_id,
      v_mem1_id,
      'muito_boa',
      'Muito Boa',
      2,
      NULL,
      NOW() + INTERVAL '1 second'
    );

    SELECT total_score INTO v_score
    FROM public.get_season_leaderboard(NULL)
    WHERE profile_id = v_mem1_id;
    ASSERT v_score = 2, 'Pontuação após +2 depois de voto negativo no zero deve ir para 2 (sem dívida oculta)';
  END;
  PERFORM set_config('role', 'authenticated', true);

  -- 9. RLS: member NÃO pode ler app_settings (invite_code), mas pode ler public_app_settings, e não pode inserir direto em votes
  SELECT COUNT(*) INTO v_count FROM public.app_settings;
  ASSERT v_count = 0, 'Member comum não pode ler app_settings/invite_code';

  SELECT COUNT(*) INTO v_count FROM public.public_app_settings;
  ASSERT v_count = 1, 'Member ativo deve conseguir ler public_app_settings';

  v_caught := FALSE;
  BEGIN
    INSERT INTO public.votes (season_id, voter_id, target_id, weight_key, label, value)
    VALUES (1, v_mem2_id, v_adm_id, 'excelente', 'Excelente', 3);
  EXCEPTION WHEN OTHERS THEN
    v_caught := TRUE;
  END;
  ASSERT v_caught, 'INSERT direto em votes precisa estar bloqueado para authenticated';

  -- 10. Trava global (voting_locked) bloqueia novos votos
  PERFORM set_config('role', 'postgres', true);
  UPDATE public.app_settings SET voting_locked = TRUE WHERE id = 1;
  PERFORM set_config('role', 'authenticated', true);

  v_caught := FALSE;
  BEGIN
    PERFORM public.cast_vote(v_adm_id, 'ok');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%VOTING_LOCKED%' THEN
      v_caught := TRUE;
    END IF;
  END;
  ASSERT v_caught, 'Esperava VOTING_LOCKED com chave global ativada';

  -- 11. Moderação ADM + leitura de app_settings por ADM + Encerramento de temporada com snapshot
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm_id, 'role', 'authenticated')::text, true);
  SELECT COUNT(*) INTO v_count FROM public.app_settings;
  ASSERT v_count = 1, 'ADM deve conseguir ler app_settings';
  PERFORM public.adm_revoke_vote(v_vote_id);
  v_res := public.adm_close_season('Temporada 2');
  ASSERT (v_res->'closed_season'->>'is_active')::BOOLEAN = FALSE, 'Temporada antiga deve fechar';
  ASSERT (v_res->'next_season'->>'is_active')::BOOLEAN = TRUE, 'Nova temporada deve abrir ativa';
  ASSERT (v_res->'closed_season'->'final_standings_json'->'podium') IS NOT NULL, 'Snapshot deve conter pódio';

  RAISE NOTICE 'TODOS OS TESTES DE INTEGRIDADE PASSARAM COM SUCESSO!';
END $$;

ROLLBACK;
