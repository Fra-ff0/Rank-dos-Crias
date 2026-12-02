export type UserRole = "adm" | "co_adm" | "member";

export type ExtremeType = "max" | "min" | null;

export type RevokedReason =
  | "self_undo"
  | "adm_moderation"
  | "adm_season_reset"
  | null;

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
  voting_muted_until: string | null;
  cooldown_reset_at: string | null;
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
  double_points_active: boolean;
  signups_locked: boolean;
  allow_negative_scores: boolean;
  require_note_on_extreme: boolean;
  announcement_text: string | null;
  global_cooldown_reset_at: string | null;
  featured_vote_id: string | null;
  featured_vote_at: string | null;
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
  is_adm_adjustment: boolean;
  is_revoked: boolean;
  revoked_by: string | null;
  revoked_reason: RevokedReason;
  created_at: string;
};

export type AdminAuditLog = {
  id: string;
  actor_id: string | null;
  actor_name: string;
  action: string;
  summary: string;
  metadata: Record<string, unknown>;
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

export type VoteLike = {
  vote_id: string;
  user_id: string;
  created_at?: string;
};

export type BadgeIcon =
  | "award"
  | "crown"
  | "flame"
  | "sparkles"
  | "trophy"
  | "skull"
  | "zap";

export type MemberBadge = {
  id: string;
  profile_id: string;
  title: string;
  description: string | null;
  color: string;
  icon: BadgeIcon;
  granted_by: string | null;
  created_at: string;
};

export type AutoBadge = {
  key: string;
  title: string;
  description: string;
  tier: "gold" | "silver" | "emerald" | "ember" | "sky" | "violet";
  icon: BadgeIcon;
  count: number;
};

export type RecentReceivedVote = {
  id: string;
  label: string;
  value: number;
  note: string | null;
  is_adm_adjustment: boolean;
  created_at: string;
  voter_name: string;
};

export type MemberProfileStats = {
  top_fan: RivalryMember | null;
  top_hater: RivalryMember | null;
  distribution: VoteDistributionItem[];
  votes_cast_count: number;
  notes_written_count: number;
  today_extremes_used: number;
  recent_received_votes: RecentReceivedVote[];
  auto_badges: AutoBadge[];
  custom_badges: MemberBadge[];
};

export type NotificationItem = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
};

export type WeeklySummaryMember = {
  profile_id: string;
  name: string;
  avatar_url: string | null;
  weekly_points?: number;
  votes_received?: number;
  votes_cast?: number;
};

export type WeeklyTopQuote = {
  id: string;
  label: string;
  value: number;
  note: string | null;
  voter_name: string;
  target_name: string;
  likes_count: number;
};

export type WeeklySummary = {
  period_start: string;
  period_end: string;
  season_name: string;
  total_votes: number;
  mvp: WeeklySummaryMember | null;
  lanterna: WeeklySummaryMember | null;
  top_voter: WeeklySummaryMember | null;
  top_quote: WeeklyTopQuote | null;
  top3_week: WeeklySummaryMember[];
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
  | "SIGNUPS_LOCKED"
  | "VOTER_MUTED"
  | "NOTE_REQUIRED_FOR_EXTREME"
  | "INVALID_ADJUSTMENT"
  | "CANNOT_DELETE_SELF"
  | "SEASON_IS_ACTIVE"
  | "PASSWORD_TOO_SHORT"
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
        Insert: Omit<
          Profile,
          "created_at" | "voting_muted_until" | "cooldown_reset_at"
        > & {
          created_at?: string;
          voting_muted_until?: string | null;
          cooldown_reset_at?: string | null;
        };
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
        Insert: Omit<
          Vote,
          | "id"
          | "created_at"
          | "is_adm_adjustment"
          | "is_revoked"
          | "revoked_by"
          | "revoked_reason"
        > & {
          id?: string;
          created_at?: string;
          is_adm_adjustment?: boolean;
          is_revoked?: boolean;
          revoked_by?: string | null;
          revoked_reason?: RevokedReason;
        };
        Update: Partial<Pick<Vote, "is_revoked" | "revoked_by" | "revoked_reason">>;
        Relationships: [];
      };
      admin_audit_logs: {
        Row: AdminAuditLog;
        Insert: Omit<AdminAuditLog, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<AdminAuditLog, "id" | "created_at">>;
        Relationships: [];
      };
      vote_likes: {
        Row: VoteLike;
        Insert: VoteLike;
        Update: Partial<VoteLike>;
        Relationships: [];
      };
      member_badges: {
        Row: MemberBadge;
        Insert: Omit<MemberBadge, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<MemberBadge, "id" | "created_at">>;
        Relationships: [];
      };
      notifications: {
        Row: NotificationItem;
        Insert: Omit<NotificationItem, "id" | "created_at" | "is_read"> & {
          id?: string;
          created_at?: string;
          is_read?: boolean;
        };
        Update: Partial<Pick<NotificationItem, "is_read">>;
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
      adm_adjust_score: {
        Args: {
          p_target_id: string;
          p_points: number;
          p_reason: string;
        };
        Returns: Vote;
      };
      adm_rename_active_season: {
        Args: {
          p_new_name: string;
        };
        Returns: Season;
      };
      adm_reset_active_season: {
        Args: Record<string, never>;
        Returns: {
          season_id: number;
          revoked_count: number;
        };
      };
      adm_delete_archived_season: {
        Args: {
          p_season_id: number;
        };
        Returns: {
          deleted_id: number;
        };
      };
      adm_update_member_profile: {
        Args: {
          p_member_id: string;
          p_name: string;
          p_clear_avatar?: boolean;
        };
        Returns: Profile;
      };
      adm_set_member_mute: {
        Args: {
          p_member_id: string;
          p_minutes: number;
        };
        Returns: Profile;
      };
      adm_reset_cooldown: {
        Args: {
          p_member_id?: string | null;
        };
        Returns: {
          scope: string;
          reset_at: string;
        };
      };
      adm_reset_member_password: {
        Args: {
          p_member_id: string;
          p_new_password: string;
        };
        Returns: {
          updated: boolean;
        };
      };
      adm_delete_member: {
        Args: {
          p_member_id: string;
        };
        Returns: {
          deleted_id: string;
          auth_deleted: boolean;
        };
      };
      toggle_vote_like: {
        Args: {
          p_vote_id: string;
        };
        Returns: {
          liked: boolean;
          likes_count: number;
        };
      };
      adm_set_featured_vote: {
        Args: {
          p_vote_id?: string | null;
        };
        Returns: {
          featured_vote_id: string | null;
        };
      };
      adm_grant_badge: {
        Args: {
          p_member_id: string;
          p_title: string;
          p_description?: string | null;
          p_color?: string;
          p_icon?: string;
        };
        Returns: MemberBadge;
      };
      adm_revoke_badge: {
        Args: {
          p_badge_id: string;
        };
        Returns: {
          deleted_id: string;
        };
      };
      mark_notifications_read: {
        Args: {
          p_notification_id?: string | null;
        };
        Returns: {
          updated_count: number;
        };
      };
      get_member_profile_stats: {
        Args: {
          p_target_id: string;
          p_season_id?: number | null;
        };
        Returns: MemberProfileStats;
      };
      get_weekly_summary: {
        Args: Record<string, never>;
        Returns: WeeklySummary;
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
