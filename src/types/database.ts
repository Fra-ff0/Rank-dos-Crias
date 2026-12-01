export type UserRole = "adm" | "co_adm" | "member";

export type ExtremeType = "max" | "min" | null;

export type RevokedReason = "self_undo" | "adm_moderation" | null;

export type VoteWeight = {
  key: string;
  label: string;
  value: number;
  color: string;
};

export type Profile = {
  id: string;
  name: string;
  avatar_url: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
};

export type LeaderboardEntry = {
  rank_position: number;
  profile_id: string;
  name: string;
  avatar_url: string | null;
  role: UserRole;
  total_score: number;
  max_votes_received: number;
  min_votes_received: number;
  total_votes_received: number;
};

export type SeasonSnapshot = {
  season_id: number;
  season_name: string;
  closed_at: string;
  closed_by: string;
  total_votes: number;
  standings: LeaderboardEntry[];
  podium: LeaderboardEntry[];
  lanterna: LeaderboardEntry | null;
};

export type Season = {
  id: number;
  name: string;
  is_active: boolean;
  started_at: string;
  ended_at: string | null;
  final_standings_json: SeasonSnapshot | null;
};

export type PublicAppSettings = {
  id: number;
  group_name: string;
  weights_json: VoteWeight[];
  cooldown_seconds: number;
  daily_extreme_limit: number;
  voting_locked: boolean;
  updated_at: string;
};

export type AppSettings = PublicAppSettings & {
  invite_code: string;
};

export type Vote = {
  id: string;
  season_id: number;
  voter_id: string;
  target_id: string;
  weight_key: string;
  label: string;
  value: number;
  extreme_type: ExtremeType;
  note: string | null;
  is_revoked: boolean;
  revoked_by: string | null;
  revoked_reason: RevokedReason;
  created_at: string;
};

export type RivalryMember = {
  profile_id: string;
  name: string;
  avatar_url: string | null;
  extreme_count: number;
  total_points: number;
};

export type VoteDistributionItem = {
  weight_key: string;
  label: string;
  value: number;
  count: number;
};

export type MySeasonStats = {
  top_fan: RivalryMember | null;
  top_hater: RivalryMember | null;
  distribution: VoteDistributionItem[];
  today_extremes_used: number;
};

export type CastVoteResponse = {
  vote: Vote;
  server_now: string;
  cooldown_seconds: number;
  cooldown_ends_at: string;
};

export type CloseSeasonResponse = {
  closed_season: Season;
  next_season: Season;
};

export type RpcErrorCode =
  | "UNAUTHORIZED"
  | "UNAUTHORIZED_MEMBER"
  | "USER_INACTIVE"
  | "INVALID_INVITE_CODE"
  | "SELF_VOTE_FORBIDDEN"
  | "INVALID_TARGET"
  | "SETTINGS_NOT_FOUND"
  | "VOTING_LOCKED"
  | "NO_ACTIVE_SEASON"
  | "INVALID_WEIGHT_KEY"
  | "COOLDOWN_ACTIVE"
  | "DAILY_EXTREME_LIMIT_REACHED"
  | "VOTE_NOT_FOUND"
  | "FORBIDDEN_NOT_OWNER"
  | "VOTE_ALREADY_REVOKED"
  | "SEASON_ALREADY_CLOSED"
  | "UNDO_WINDOW_EXPIRED"
  | "FORBIDDEN_ADM_ONLY"
  | "FORBIDDEN_PROFILE_FIELD"
  | "LAST_ADM_REQUIRED"
  | "INVALID_WEIGHTS_JSON"
  | "UNKNOWN_ERROR";

export const DEFAULT_WEIGHTS: VoteWeight[] = [
  { key: "excelente", label: "Excelente", value: 3, color: "#10B981" },
  { key: "muito_boa", label: "Muito Boa", value: 2, color: "#22C55E" },
  { key: "boa", label: "Boa", value: 1, color: "#84CC16" },
  { key: "ok", label: "Ok", value: 0, color: "#94A3B8" },
  { key: "ruim", label: "Ruim", value: -1, color: "#F59E0B" },
  { key: "pessimo", label: "Péssimo", value: -3, color: "#EF4444" },
];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: Omit<Profile, "created_at"> & { created_at?: string };
        Update: Partial<Omit<Profile, "id" | "created_at">>;
        Relationships: [];
      };
      seasons: {
        Row: Season;
        Insert: {
          name: string;
          is_active?: boolean;
          started_at?: string;
          ended_at?: string | null;
          final_standings_json?: SeasonSnapshot | null;
        };
        Update: Partial<Omit<Season, "id">>;
        Relationships: [];
      };
      app_settings: {
        Row: AppSettings;
        Insert: Partial<AppSettings> & { invite_code: string };
        Update: Partial<Omit<AppSettings, "id">>;
        Relationships: [];
      };
      public_app_settings: {
        Row: PublicAppSettings;
        Insert: PublicAppSettings;
        Update: Partial<Omit<PublicAppSettings, "id">>;
        Relationships: [];
      };
      votes: {
        Row: Vote;
        Insert: Omit<Vote, "id" | "created_at" | "is_revoked" | "revoked_by" | "revoked_reason"> & {
          id?: string;
          created_at?: string;
          is_revoked?: boolean;
          revoked_by?: string | null;
          revoked_reason?: RevokedReason;
        };
        Update: Partial<Pick<Vote, "is_revoked" | "revoked_by" | "revoked_reason">>;
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      complete_onboarding_with_invite: {
        Args: {
          p_invite_code: string;
          p_name: string;
          p_avatar_url?: string | null;
        };
        Returns: Profile;
      };
      get_season_leaderboard: {
        Args: {
          p_season_id?: number | null;
        };
        Returns: LeaderboardEntry[];
      };
      cast_vote: {
        Args: {
          p_target_id: string;
          p_weight_key: string;
          p_note?: string | null;
        };
        Returns: CastVoteResponse;
      };
      get_my_season_stats: {
        Args: {
          p_season_id?: number | null;
        };
        Returns: MySeasonStats;
      };
      undo_own_vote: {
        Args: {
          p_vote_id: string;
        };
        Returns: Vote;
      };
      adm_revoke_vote: {
        Args: {
          p_vote_id: string;
        };
        Returns: Vote;
      };
      adm_close_season: {
        Args: {
          p_next_season_name: string;
        };
        Returns: CloseSeasonResponse;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
