# SPEC.md — RESENHOMETRO (Mobile-First PWA)

## 1. Visão Geral e Stack

**RESENHOMETRO** é uma aplicação web progressiva (**PWA**) mobile-first para grupos de amigos competirem e ranquearem piadas em tempo real por meio de voto livre contínuo, com travas automáticas no servidor contra spam e manipulação.

**Stack:**
* **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS + Framer Motion (animações fluidas de reordenação do ranking) + Lucide Icons.
* **Backend e Tempo Real:** Supabase (PostgreSQL + Auth + Realtime via WebSockets + Storage para fotos de perfil).
* **Hospedagem:** Vercel (HTTPS obrigatório para PWA e baixa latência).
* **Distribuição Mobile:** PWA instalável na tela inicial no **Android (Chrome)** e **iPhone (Safari)** em modo `standalone` com sessão persistente.

---

## 2. Regras de Negócio e Anti-Manipulação

Todas as validações críticas abaixo devem ser executadas **no banco de dados (PostgreSQL RPC)**, nunca apenas ocultadas na interface.

### 2.1 Sistema de Notas (Configurável pelo ADM)
Valores padrão iniciais armazenados em JSON no banco:

| Nível | Rótulo Padrão | Pontos | Cor Semântica |
| :--- | :--- | :---: | :--- |
| 1 | Excelente | `+3` | Verde esmeralda (`#10B981`) |
| 2 | Muito Boa | `+2` | Verde vibrante (`#22C55E`) |
| 3 | Boa | `+1` | Verde claro / Lima (`#84CC16`) |
| 4 | Ok | `0` | Cinza neutro (`#94A3B8`) |
| 5 | Ruim | `-1` | Laranja / Âmbar (`#F59E0B`) |
| 6 | Péssimo | `-3` | Vermelho coral (`#EF4444`) |

* O ADM pode editar rótulos, pesos e adicionar/remover níveis (2 a 10) a qualquer momento no Painel ADM.
* Alterações nos pesos valem **apenas para votos futuros** (cada voto grava o valor aplicado no momento do registro).
* A pontuação acumulada na temporada nunca fica negativa (piso mínimo `0`, sem dívida oculta: votos negativos reduzem até `0` e o próximo voto positivo soma a partir de `0`).

### 2.2 Travas de Integridade no Voto Livre
1. **Bloqueio de auto-voto:** Um usuário nunca pode votar em si mesmo (`voter_id !== target_id`).
2. **Cooldown por alvo:** Após votar em um amigo específico, o eleitor aguarda $X$ segundos (padrão: `180s`, configurável pelo ADM) para votar novamente **na mesma pessoa**. Continua livre para votar nos demais participantes imediatamente.
3. **Cota diária de extremos (opcional):** Limite configurável pelo ADM para quantas vezes um usuário pode aplicar a maior ou a menor nota no mesmo dia (`0` = desativado).
4. **Desfazer rápido (5 segundos):** Toast flutuante com botão **"Desfazer"** por 5s na UI (servidor valida janela máxima de 10s para tolerar latência). Ao desfazer, o voto é revogado, o placar reverte e o cooldown para aquele alvo é liberado.
5. **Feed Público de Atividades:** Todo voto aparece em tempo real para o grupo inteiro (*"[Eleitor] deu -3 para [Alvo] · há 1 min"*).
6. **Moderação ADM:** ADMs e Co-ADMs podem anular qualquer voto direto no Feed Público (recalculando o placar automaticamente) e acionar uma chave geral **"Pausar Votações"**.

### 2.3 Critérios de Desempate e Temporadas
* **Ordem do Ranking:**
  1. Maior pontuação acumulada na temporada atual.
  2. Maior quantidade de notas máximas recebidas (`+3`).
  3. Menor quantidade de notas mínimas recebidas (`-3`).
  4. Ordem alfabética do nome.
* **Temporadas (Seasons):** O ADM pode encerrar a temporada atual, salvando um snapshot imutável do pódio e do último colocado no **Hall da Fama**, criando uma nova temporada ativa e zerando o placar visível.

---

## 3. Arquitetura de Dados (Supabase / PostgreSQL)

### 3.1 Tabelas Principais

```sql
-- 1. Perfis dos participantes
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('adm', 'co_adm', 'member')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Temporadas e histórico do Hall da Fama
CREATE TABLE seasons (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL, -- Ex: "Temporada 1"
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  final_standings_json JSONB -- Snapshot salvo ao encerrar a temporada
);

-- 3. Configurações globais gerenciadas pelo Painel ADM (linha única id = 1)
CREATE TABLE app_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  group_name TEXT NOT NULL DEFAULT 'RESENHOMETRO',
  invite_code TEXT NOT NULL,
  weights_json JSONB NOT NULL DEFAULT '[
    {"key": "excelente", "label": "Excelente", "value": 3, "color": "#10B981"},
    {"key": "muito_boa", "label": "Muito Boa", "value": 1, "color": "#84CC16"},
    {"key": "ok", "label": "Ok", "value": 0, "color": "#94A3B8"},
    {"key": "ruim", "label": "Ruim", "value": -1, "color": "#F59E0B"},
    {"key": "pessimo", "label": "Péssimo", "value": -3, "color": "#EF4444"}
  ]'::jsonb,
  cooldown_seconds INT NOT NULL DEFAULT 180,
  daily_extreme_limit INT NOT NULL DEFAULT 0, -- 0 = ilimitado
  voting_locked BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Registro de votos (fonte única da verdade)
CREATE TABLE votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id INT NOT NULL REFERENCES seasons(id),
  voter_id UUID NOT NULL REFERENCES profiles(id),
  target_id UUID NOT NULL REFERENCES profiles(id),
  label TEXT NOT NULL,
  value INT NOT NULL,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_by UUID REFERENCES profiles(id),
  revoked_reason TEXT, -- 'self_undo' | 'adm_moderation'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (voter_id <> target_id)
);

CREATE INDEX idx_votes_season_active ON votes(season_id, is_revoked, target_id);
CREATE INDEX idx_votes_cooldown ON votes(voter_id, target_id, created_at DESC) WHERE is_revoked = FALSE;
```

### 3.2 Funções RPC Obrigatórias (Server-Side)
* `cast_vote(p_target_id UUID, p_weight_key TEXT)`:
  1. Verifica se `voting_locked` é `false`.
  2. Verifica se `auth.uid() <> p_target_id`.
  3. Valida `cooldown_seconds` desde o último voto não revogado de `auth.uid()` para `p_target_id`. Se ainda em recarga, retorna erro com segundos restantes.
  4. Valida `daily_extreme_limit` se a nota for o maior ou menor peso configurado.
  5. Insere o voto na temporada ativa e retorna o registro.
* `undo_own_vote(p_vote_id UUID)`:
  * Permite ao próprio `voter_id` marcar `is_revoked = true` apenas se `NOW() - created_at <= interval '10 seconds'`.
* `adm_revoke_vote(p_vote_id UUID)`:
  * Verifica `role IN ('adm', 'co_adm')` e marca `is_revoked = true`.
* `adm_close_season(p_next_season_name TEXT)`:
  * Salva o snapshot do ranking em `seasons.final_standings_json`, encerra a temporada atual e cria a próxima ativa.

### 3.3 Segurança (Row Level Security — RLS)
* `votes`: leitura liberada para membros autenticados; `INSERT` e `UPDATE` diretos bloqueados (mutações apenas via RPC `SECURITY DEFINER`).
* `app_settings`: leitura para autenticados (campo `invite_code` restrito a ADMs via view/RPC); `UPDATE` restrito a `role = 'adm'`.
* `profiles`: cada usuário edita apenas seu próprio `name` e `avatar_url`; `role` e `is_active` restritos a `role = 'adm'`.

---

## 4. Interface, Fluxos e Diretrizes de UI/UX (Mobile-First)

**Direção visual:** Minimalista inspirado no iOS, superfícies com *glassmorphism* sutil na navegação inferior e gavetas, números tabulares (`tabular-nums`) para evitar saltos visuais no placar e botões grandes na zona de alcance do polegar.

### 4.1 Telas e Componentes
1. **Acesso e Entrada (`/login` e `/onboarding`)**
   * Login rápido via Google OAuth (ou E-mail com Magic Link).
   * Primeiro acesso pede Código de Convite, nome de exibição e upload opcional de foto (corte circular + compressão client-side para máx. `256x256px`).
2. **Ranking Principal (`/` — Aba 1)**
   * **Cabeçalho fixo compacto:** "RESENHOMETRO", nome da temporada ativa e atalho para o Painel ADM (apenas ADMs). Banner fixo quando `voting_locked = true`.
   * **Lista horizontal de participantes:** `[Posição] [Foto Circular] [Nome + Cooldown individual opcional] [Pontuação Total]`.
     * Destaque dourado/coroa para o `#1` e selo bem-humorado (`Lanterna`) para o último lugar.
   * **Fluxo de Voto (2 Toques):**
     * Tocar na linha de um amigo abre um **Bottom Sheet** com foto/nome do alvo e os 5 botões grandes (`Rótulo + Valor`).
     * Ao tocar na nota: atualização otimista, fechamento imediato, reordenação animada (`Framer Motion layout`), vibração curta no Android (`navigator.vibrate(25)`), pulso visual no placar e toast de **"Desfazer"** por 5 segundos.
   * **Ação na própria linha:** Abre modal de **Minhas Estatísticas** (nunca abre botões de voto).
3. **Feed Público (`/feed` — Aba 2)**
   * Lista em tempo real dos últimos votos da temporada ativa com opção de anulação em 1 toque (com confirmação) para ADMs e Co-ADMs.
4. **Hall da Fama (`/hall` — Aba 3)**
   * Histórico das temporadas encerradas destacando o pódio (`#1`, `#2`, `#3`) e o lanterna de cada temporada.
5. **Painel ADM (`/admin`)**
   * Switch `Pausar / Liberar Votações`, editor dos 5 níveis de pontuação, campos de Cooldown (segundos) e Cota Diária de Extremos, Código de Convite, gestão de papéis (`adm`/`co_adm`/`member`) e botão para encerrar temporada.

---

## 5. Requisitos de PWA (Android + iOS)

* **`manifest.json`:** `name: "RESENHOMETRO"`, `short_name: "RESENHOMETRO"`, `display: "standalone"`, ícones `192x192` e `512x512` (`any` e `maskable`).
* **Meta tags iOS Safari:** `apple-mobile-web-app-capable="yes"`, `apple-mobile-web-app-status-bar-style="black-translucent"`, `apple-touch-icon` (`180x180`), `viewport-fit=cover` e espaçamento com `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)`.
* **Interação tátil:** `touch-action: manipulation` nos botões de voto (sem atraso de 300ms e sem zoom por toque duplo no iOS).
* **Instalação guiada:** Botão "Instalar App" via `beforeinstallprompt` no Android e banner educativo dispensável para iOS Safari fora do modo `standalone`.
* **Realtime resiliente:** Assinatura Supabase Realtime em `votes` e `app_settings` com ressincronização automática no evento `visibilitychange`.

---

## 6. Roadmap de Implementação

1. **Fase 1 — Fundação e Banco:** Setup Next.js + Tailwind + PWA (`manifest.json` e meta tags iOS) e script SQL completo do Supabase (tabelas, índices, RLS e 4 funções RPC).
2. **Fase 2 — Loop Principal de Votação:** Auth + validação de Código de Convite, Ranking horizontal em tempo real, Bottom Sheet com os 5 pesos dinâmicos, trava de auto-voto, cooldown visual/servidor e toast "Desfazer" (5s).
3. **Fase 3 — Feed Público e Painel ADM:** Feed em tempo real com anulação por ADM e tela `/admin` completa (pesos, cooldown, cota diária, pausa global e gestão de membros).
4. **Fase 4 — Temporadas e Polimento Mobile:** Encerramento de temporada + Hall da Fama, compressão de avatar, animações `layout` (Framer Motion), safe areas do iOS e prompt de instalação PWA.