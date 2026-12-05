export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '14.18';
  };
  public: {
    Tables: {
      blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
        };
        Insert: {
          blocked_id: string;
          blocker_id: string;
          created_at?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'blocks_blocked_id_fkey';
            columns: ['blocked_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'blocks_blocked_id_fkey';
            columns: ['blocked_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'blocks_blocker_id_fkey';
            columns: ['blocker_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'blocks_blocker_id_fkey';
            columns: ['blocker_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      care_reminders: {
        Row: {
          acknowledged_at: string | null;
          created_at: string;
          emoji: string | null;
          group_id: string;
          id: string;
          last_sent_at: string | null;
          max_repeats: number;
          message: string;
          receiver_id: string;
          repeat_interval_min: number;
          sender_id: string;
          sent_count: number;
          status: string;
        };
        Insert: {
          acknowledged_at?: string | null;
          created_at?: string;
          emoji?: string | null;
          group_id: string;
          id?: string;
          last_sent_at?: string | null;
          max_repeats: number;
          message: string;
          receiver_id: string;
          repeat_interval_min: number;
          sender_id: string;
          sent_count?: number;
          status?: string;
        };
        Update: {
          acknowledged_at?: string | null;
          created_at?: string;
          emoji?: string | null;
          group_id?: string;
          id?: string;
          last_sent_at?: string | null;
          max_repeats?: number;
          message?: string;
          receiver_id?: string;
          repeat_interval_min?: number;
          sender_id?: string;
          sent_count?: number;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'care_reminders_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_reminders_receiver_id_fkey';
            columns: ['receiver_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_reminders_receiver_id_fkey';
            columns: ['receiver_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_reminders_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_reminders_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      care_stops: {
        Row: {
          created_at: string;
          group_id: string;
          receiver_id: string;
          sender_id: string;
        };
        Insert: {
          created_at?: string;
          group_id: string;
          receiver_id: string;
          sender_id: string;
        };
        Update: {
          created_at?: string;
          group_id?: string;
          receiver_id?: string;
          sender_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'care_stops_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_stops_receiver_id_fkey';
            columns: ['receiver_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_stops_receiver_id_fkey';
            columns: ['receiver_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_stops_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_stops_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      challenge_fields: {
        Row: {
          challenge_id: string;
          id: string;
          key: string;
          kind: string;
          label: string;
          options: Json | null;
          required: boolean;
          sort_order: number;
          unit: string | null;
        };
        Insert: {
          challenge_id: string;
          id?: string;
          key: string;
          kind: string;
          label: string;
          options?: Json | null;
          required?: boolean;
          sort_order?: number;
          unit?: string | null;
        };
        Update: {
          challenge_id?: string;
          id?: string;
          key?: string;
          kind?: string;
          label?: string;
          options?: Json | null;
          required?: boolean;
          sort_order?: number;
          unit?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'challenge_fields_challenge_id_fkey';
            columns: ['challenge_id'];
            isOneToOne: false;
            referencedRelation: 'challenges';
            referencedColumns: ['id'];
          },
        ];
      };
      challenge_participants: {
        Row: {
          challenge_id: string;
          custom_title: string | null;
          joined_at: string;
          user_id: string;
        };
        Insert: {
          challenge_id: string;
          custom_title?: string | null;
          joined_at?: string;
          user_id: string;
        };
        Update: {
          challenge_id?: string;
          custom_title?: string | null;
          joined_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'challenge_participants_challenge_id_fkey';
            columns: ['challenge_id'];
            isOneToOne: false;
            referencedRelation: 'challenges';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenge_participants_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenge_participants_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      challenges: {
        Row: {
          budget_amount: number | null;
          created_at: string;
          created_by: string | null;
          end_date: string;
          goal_value: number | null;
          group_id: string;
          icon: string | null;
          id: string;
          metric_field_id: string | null;
          ranking_enabled: boolean;
          record_limit: Json;
          start_date: string;
          title: string;
          type: string;
          updated_at: string;
        };
        Insert: {
          budget_amount?: number | null;
          created_at?: string;
          created_by?: string | null;
          end_date: string;
          goal_value?: number | null;
          group_id: string;
          icon?: string | null;
          id?: string;
          metric_field_id?: string | null;
          ranking_enabled?: boolean;
          record_limit?: Json;
          start_date: string;
          title: string;
          type: string;
          updated_at?: string;
        };
        Update: {
          budget_amount?: number | null;
          created_at?: string;
          created_by?: string | null;
          end_date?: string;
          goal_value?: number | null;
          group_id?: string;
          icon?: string | null;
          id?: string;
          metric_field_id?: string | null;
          ranking_enabled?: boolean;
          record_limit?: Json;
          start_date?: string;
          title?: string;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'challenges_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenges_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenges_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenges_metric_field_fk';
            columns: ['metric_field_id'];
            isOneToOne: false;
            referencedRelation: 'challenge_fields';
            referencedColumns: ['id'];
          },
        ];
      };
      comments: {
        Row: {
          author_deleted: boolean;
          body: string;
          created_at: string;
          deleted_at: string | null;
          group_id: string;
          id: string;
          message_id: string | null;
          record_id: string | null;
          reel_challenge_id: string | null;
          reel_day_key: string | null;
          reel_user_id: string | null;
          target_type: string;
          user_id: string | null;
        };
        Insert: {
          author_deleted?: boolean;
          body: string;
          created_at?: string;
          deleted_at?: string | null;
          group_id: string;
          id?: string;
          message_id?: string | null;
          record_id?: string | null;
          reel_challenge_id?: string | null;
          reel_day_key?: string | null;
          reel_user_id?: string | null;
          target_type: string;
          user_id?: string | null;
        };
        Update: {
          author_deleted?: boolean;
          body?: string;
          created_at?: string;
          deleted_at?: string | null;
          group_id?: string;
          id?: string;
          message_id?: string | null;
          record_id?: string | null;
          reel_challenge_id?: string | null;
          reel_day_key?: string | null;
          reel_user_id?: string | null;
          target_type?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'comments_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'comments_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'comments_record_id_fkey';
            columns: ['record_id'];
            isOneToOne: false;
            referencedRelation: 'records';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'comments_reel_challenge_id_fkey';
            columns: ['reel_challenge_id'];
            isOneToOne: false;
            referencedRelation: 'challenges';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'comments_reel_user_id_fkey';
            columns: ['reel_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'comments_reel_user_id_fkey';
            columns: ['reel_user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'comments_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'comments_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      group_bans: {
        Row: {
          banned_by: string | null;
          created_at: string;
          group_id: string;
          user_id: string;
        };
        Insert: {
          banned_by?: string | null;
          created_at?: string;
          group_id: string;
          user_id: string;
        };
        Update: {
          banned_by?: string | null;
          created_at?: string;
          group_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'group_bans_banned_by_fkey';
            columns: ['banned_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'group_bans_banned_by_fkey';
            columns: ['banned_by'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'group_bans_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'group_bans_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'group_bans_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      group_invites: {
        Row: {
          code: string;
          created_at: string;
          created_by: string | null;
          expires_at: string;
          group_id: string;
          id: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          created_by?: string | null;
          expires_at: string;
          group_id: string;
          id?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          group_id?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'group_invites_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'group_invites_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'group_invites_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
        ];
      };
      group_members: {
        Row: {
          chat_muted: boolean;
          group_id: string;
          joined_at: string;
          last_read_at: string;
          left_at: string | null;
          role: string;
          user_id: string;
        };
        Insert: {
          chat_muted?: boolean;
          group_id: string;
          joined_at?: string;
          last_read_at?: string;
          left_at?: string | null;
          role?: string;
          user_id: string;
        };
        Update: {
          chat_muted?: boolean;
          group_id?: string;
          joined_at?: string;
          last_read_at?: string;
          left_at?: string | null;
          role?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'group_members_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'group_members_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'group_members_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      groups: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'groups_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'groups_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      hidden_contents: {
        Row: {
          hidden_at: string;
          reason: string;
          target_id: string;
          target_type: string;
        };
        Insert: {
          hidden_at?: string;
          reason: string;
          target_id: string;
          target_type: string;
        };
        Update: {
          hidden_at?: string;
          reason?: string;
          target_id?: string;
          target_type?: string;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          author_deleted: boolean;
          body: string | null;
          created_at: string;
          group_id: string;
          id: string;
          image_path: string | null;
          ref_id: string | null;
          ref_type: string | null;
          sender_id: string | null;
          system_kind: string | null;
          type: string;
        };
        Insert: {
          author_deleted?: boolean;
          body?: string | null;
          created_at?: string;
          group_id: string;
          id?: string;
          image_path?: string | null;
          ref_id?: string | null;
          ref_type?: string | null;
          sender_id?: string | null;
          system_kind?: string | null;
          type: string;
        };
        Update: {
          author_deleted?: boolean;
          body?: string | null;
          created_at?: string;
          group_id?: string;
          id?: string;
          image_path?: string | null;
          ref_id?: string | null;
          ref_type?: string | null;
          sender_id?: string | null;
          system_kind?: string | null;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      nudges: {
        Row: {
          challenge_id: string;
          created_at: string;
          from_user_id: string;
          id: string;
          to_user_id: string;
        };
        Insert: {
          challenge_id: string;
          created_at?: string;
          from_user_id: string;
          id?: string;
          to_user_id: string;
        };
        Update: {
          challenge_id?: string;
          created_at?: string;
          from_user_id?: string;
          id?: string;
          to_user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'nudges_challenge_id_fkey';
            columns: ['challenge_id'];
            isOneToOne: false;
            referencedRelation: 'challenges';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'nudges_from_user_id_fkey';
            columns: ['from_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'nudges_from_user_id_fkey';
            columns: ['from_user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'nudges_to_user_id_fkey';
            columns: ['to_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'nudges_to_user_id_fkey';
            columns: ['to_user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          activity_status: Json | null;
          age_confirmed_at: string | null;
          avatar: Json | null;
          avatar_url: string | null;
          created_at: string;
          id: string;
          large_text: boolean;
          last_seen_at: string | null;
          nickname: string | null;
          updated_at: string;
        };
        Insert: {
          activity_status?: Json | null;
          age_confirmed_at?: string | null;
          avatar?: Json | null;
          avatar_url?: string | null;
          created_at?: string;
          id: string;
          large_text?: boolean;
          last_seen_at?: string | null;
          nickname?: string | null;
          updated_at?: string;
        };
        Update: {
          activity_status?: Json | null;
          age_confirmed_at?: string | null;
          avatar?: Json | null;
          avatar_url?: string | null;
          created_at?: string;
          id?: string;
          large_text?: boolean;
          last_seen_at?: string | null;
          nickname?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_outbox: {
        Row: {
          attempts: number;
          body: string;
          category_id: string | null;
          created_at: string;
          data: Json;
          group_id: string | null;
          id: number;
          kind: string;
          message_id: string | null;
          sent_at: string | null;
          target_tokens: string[] | null;
          thread_id: string | null;
          title: string;
          user_id: string;
        };
        Insert: {
          attempts?: number;
          body: string;
          category_id?: string | null;
          created_at?: string;
          data: Json;
          group_id?: string | null;
          id?: number;
          kind: string;
          message_id?: string | null;
          sent_at?: string | null;
          target_tokens?: string[] | null;
          thread_id?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          attempts?: number;
          body?: string;
          category_id?: string | null;
          created_at?: string;
          data?: Json;
          group_id?: string | null;
          id?: number;
          kind?: string;
          message_id?: string | null;
          sent_at?: string | null;
          target_tokens?: string[] | null;
          thread_id?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_outbox_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'push_outbox_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'push_outbox_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'push_outbox_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      push_tokens: {
        Row: {
          platform: string;
          token: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          platform: string;
          token: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          platform?: string;
          token?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'push_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      reactions: {
        Row: {
          created_at: string;
          group_id: string;
          id: string;
          kind: string;
          message_id: string | null;
          record_id: string | null;
          reel_challenge_id: string | null;
          reel_day_key: string | null;
          reel_user_id: string | null;
          target_type: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          group_id: string;
          id?: string;
          kind: string;
          message_id?: string | null;
          record_id?: string | null;
          reel_challenge_id?: string | null;
          reel_day_key?: string | null;
          reel_user_id?: string | null;
          target_type: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          group_id?: string;
          id?: string;
          kind?: string;
          message_id?: string | null;
          record_id?: string | null;
          reel_challenge_id?: string | null;
          reel_day_key?: string | null;
          reel_user_id?: string | null;
          target_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reactions_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reactions_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reactions_record_id_fkey';
            columns: ['record_id'];
            isOneToOne: false;
            referencedRelation: 'records';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reactions_reel_challenge_id_fkey';
            columns: ['reel_challenge_id'];
            isOneToOne: false;
            referencedRelation: 'challenges';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reactions_reel_user_id_fkey';
            columns: ['reel_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reactions_reel_user_id_fkey';
            columns: ['reel_user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reactions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reactions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      records: {
        Row: {
          captured_at: string;
          challenge_id: string;
          created_at: string;
          day_key: string;
          duration_ms: number;
          id: string;
          media_expired_at: string | null;
          memo: string | null;
          thumb_path: string | null;
          user_id: string;
          values: Json;
          video_path: string | null;
        };
        Insert: {
          captured_at: string;
          challenge_id: string;
          created_at?: string;
          day_key: string;
          duration_ms: number;
          id?: string;
          media_expired_at?: string | null;
          memo?: string | null;
          thumb_path?: string | null;
          user_id?: string;
          values?: Json;
          video_path?: string | null;
        };
        Update: {
          captured_at?: string;
          challenge_id?: string;
          created_at?: string;
          day_key?: string;
          duration_ms?: number;
          id?: string;
          media_expired_at?: string | null;
          memo?: string | null;
          thumb_path?: string | null;
          user_id?: string;
          values?: Json;
          video_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'records_challenge_id_fkey';
            columns: ['challenge_id'];
            isOneToOne: false;
            referencedRelation: 'challenges';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'records_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'records_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      report_hides: {
        Row: {
          created_at: string;
          target_id: string;
          target_type: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          target_id: string;
          target_type: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          target_id?: string;
          target_type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'report_hides_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'report_hides_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      reports: {
        Row: {
          created_at: string;
          detail: string | null;
          group_id: string | null;
          id: string;
          last_notify_attempt_at: string | null;
          notified_at: string | null;
          reason: string;
          reporter_id: string;
          target_author_id: string | null;
          target_id: string;
          target_type: string;
        };
        Insert: {
          created_at?: string;
          detail?: string | null;
          group_id?: string | null;
          id?: string;
          last_notify_attempt_at?: string | null;
          notified_at?: string | null;
          reason: string;
          reporter_id: string;
          target_author_id?: string | null;
          target_id: string;
          target_type: string;
        };
        Update: {
          created_at?: string;
          detail?: string | null;
          group_id?: string | null;
          id?: string;
          last_notify_attempt_at?: string | null;
          notified_at?: string | null;
          reason?: string;
          reporter_id?: string;
          target_author_id?: string | null;
          target_id?: string;
          target_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reports_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_target_author_id_fkey';
            columns: ['target_author_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_target_author_id_fkey';
            columns: ['target_author_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      storage_deletions: {
        Row: {
          attempts: number;
          bucket: string;
          created_at: string;
          done_at: string | null;
          id: number;
          is_prefix: boolean;
          last_error: string | null;
          path: string;
        };
        Insert: {
          attempts?: number;
          bucket: string;
          created_at?: string;
          done_at?: string | null;
          id?: number;
          is_prefix?: boolean;
          last_error?: string | null;
          path: string;
        };
        Update: {
          attempts?: number;
          bucket?: string;
          created_at?: string;
          done_at?: string | null;
          id?: number;
          is_prefix?: boolean;
          last_error?: string | null;
          path?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      challenge_participants_public: {
        Row: {
          challenge_id: string | null;
          joined_at: string | null;
          user_id: string | null;
        };
        Insert: {
          challenge_id?: string | null;
          joined_at?: string | null;
          user_id?: string | null;
        };
        Update: {
          challenge_id?: string | null;
          joined_at?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'challenge_participants_challenge_id_fkey';
            columns: ['challenge_id'];
            isOneToOne: false;
            referencedRelation: 'challenges';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenge_participants_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenge_participants_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      chat_messages: {
        Row: {
          author_deleted: boolean | null;
          body: string | null;
          created_at: string | null;
          group_id: string | null;
          id: string | null;
          image_path: string | null;
          is_blocked_sender: boolean | null;
          ref_id: string | null;
          ref_type: string | null;
          sender_id: string | null;
          system_kind: string | null;
          type: string | null;
        };
        Insert: {
          author_deleted?: boolean | null;
          body?: string | null;
          created_at?: string | null;
          group_id?: string | null;
          id?: string | null;
          image_path?: string | null;
          is_blocked_sender?: boolean | null;
          ref_id?: string | null;
          ref_type?: string | null;
          sender_id?: string | null;
          system_kind?: string | null;
          type?: string | null;
        };
        Update: {
          author_deleted?: boolean | null;
          body?: string | null;
          created_at?: string | null;
          group_id?: string | null;
          id?: string | null;
          image_path?: string | null;
          is_blocked_sender?: boolean | null;
          ref_id?: string | null;
          ref_type?: string | null;
          sender_id?: string | null;
          system_kind?: string | null;
          type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      public_profiles: {
        Row: {
          avatar_url: string | null;
          id: string | null;
          nickname: string | null;
        };
        Insert: {
          avatar_url?: string | null;
          id?: string | null;
          nickname?: string | null;
        };
        Update: {
          avatar_url?: string | null;
          id?: string | null;
          nickname?: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      accept_invite: { Args: { p_code: string }; Returns: string };
      acknowledge_reminder: {
        Args: { p_reminder_id: string };
        Returns: undefined;
      };
      add_comment: {
        Args: {
          p_body: string;
          p_id: string;
          p_reel_challenge_id: string;
          p_reel_day_key: string;
          p_reel_user_id: string;
          p_target_id: string;
          p_target_type: string;
        };
        Returns: string;
      };
      app_now: { Args: never; Returns: string };
      avatar_folder_readable: { Args: { p_name: string }; Returns: boolean };
      block_user: { Args: { p_user_id: string }; Returns: undefined };
      can_manage_challenge: {
        Args: { p_challenge_id: string };
        Returns: boolean;
      };
      cancel_care: { Args: { p_reminder_id: string }; Returns: undefined };
      care_blocked: {
        Args: { p_receiver: string; p_sender: string };
        Returns: boolean;
      };
      care_dispatch_due: { Args: { p_limit?: number }; Returns: number };
      care_list: {
        Args: { p_group_id: string; p_limit?: number };
        Returns: {
          acknowledged_at: string;
          created_at: string;
          emoji: string;
          max_repeats: number;
          message: string;
          receiver_id: string;
          receiver_nickname: string;
          reminder_id: string;
          repeat_interval_min: number;
          role: string;
          sender_id: string;
          sender_nickname: string;
          sent_count: number;
          status: string;
        }[];
      };
      care_mark_missed: { Args: { p_limit?: number }; Returns: number };
      care_notify: {
        Args: {
          p_event: string;
          p_group_id: string;
          p_receiver_id: string;
          p_reminder_id?: string;
          p_sender_id: string;
        };
        Returns: undefined;
      };
      care_push_round: { Args: { p_reminder_id: string }; Returns: undefined };
      care_receiver_reachable: {
        Args: { p_group_id: string; p_receiver_id: string };
        Returns: boolean;
      };
      care_receiver_unreachable: {
        Args: { p_receiver: string };
        Returns: boolean;
      };
      care_tick: { Args: never; Returns: Json };
      challenge_progress: {
        Args: { p_challenge_id: string };
        Returns: {
          days: number;
          rate: number;
          remaining: number;
          spent: number;
          streak: number;
          total: number;
          user_id: string;
        }[];
      };
      challenge_ranking: {
        Args: { p_challenge_id: string };
        Returns: {
          days: number;
          over_budget: boolean;
          rank: number;
          rate: number;
          remaining: number;
          remaining_ratio: number;
          spent: number;
          streak: number;
          total: number;
          user_id: string;
        }[];
      };
      challenge_streak: {
        Args: { p_challenge_id: string; p_user_id: string };
        Returns: number;
      };
      claim_push_batch: {
        Args: never;
        Returns: {
          body: string;
          category_id: string;
          data: Json;
          outbox_ids: number[];
          target_tokens: string[];
          thread_id: string;
          title: string;
          user_id: string;
        }[];
      };
      complete_onboarding: {
        Args: { p_avatar_url: string; p_nickname: string };
        Returns: undefined;
      };
      countable_records: {
        Args: { p_challenge_id: string; p_user_id: string };
        Returns: {
          day_key: string;
          metric: number;
          row_key: string;
        }[];
      };
      create_challenge: { Args: { p: Json }; Returns: string };
      create_group: { Args: { p_name: string }; Returns: string };
      create_invite: { Args: { p_group_id: string }; Returns: string };
      current_day_key: { Args: never; Returns: string };
      day_key_of: { Args: { ts: string }; Returns: string };
      day_reel: {
        Args: { p_challenge_id: string; p_day_key: string; p_user_id: string };
        Returns: {
          captured_at: string;
          duration_ms: number;
          memo: string;
          record_id: string;
          thumb_path: string;
          values: Json;
          video_expired: boolean;
          video_path: string;
        }[];
      };
      delete_account_data: { Args: { p_user_id: string }; Returns: undefined };
      delete_challenge: { Args: { p_challenge_id: string }; Returns: undefined };
      delete_comment: { Args: { p_id: string }; Returns: undefined };
      delete_group: { Args: { p_group_id: string }; Returns: undefined };
      delete_group_rows: { Args: { p_group_id: string }; Returns: undefined };
      delete_record: { Args: { p_record_id: string }; Returns: undefined };
      end_care_for_member: {
        Args: { p_group_id: string; p_user_id: string };
        Returns: number;
      };
      enqueue_operator_notice: {
        Args: {
          p_body: string;
          p_operator_id: string;
          p_report_id: string;
          p_title: string;
        };
        Returns: boolean;
      };
      expire_record_media: { Args: never; Returns: number };
      forget_push_token: {
        Args: { p_token: string; p_user_id: string };
        Returns: undefined;
      };
      group_of_challenge: { Args: { cid: string }; Returns: string };
      has_blocked: {
        Args: { p_blocked: string; p_blocker: string };
        Returns: boolean;
      };
      is_active_member: { Args: { gid: string; uid: string }; Returns: boolean };
      is_blocked_by_me: { Args: { p_user_id: string }; Returns: boolean };
      is_blocked_record_owner: {
        Args: { p_record_id: string };
        Returns: boolean;
      };
      is_current_participant: {
        Args: { p_challenge_id: string; p_user_id: string };
        Returns: boolean;
      };
      is_group_member: { Args: { gid: string }; Returns: boolean };
      is_group_owner: { Args: { gid: string }; Returns: boolean };
      is_hidden_for_me: {
        Args: { p_id: string; p_type: string };
        Returns: boolean;
      };
      is_valid_field_options: {
        Args: { kind: string; options: Json };
        Returns: boolean;
      };
      is_valid_record_limit: { Args: { rl: Json }; Returns: boolean };
      join_challenge: { Args: { p_challenge_id: string }; Returns: undefined };
      kick_member: {
        Args: { p_group_id: string; p_user_id: string };
        Returns: undefined;
      };
      kick_notify_operator: {
        Args: { p_report_id: string };
        Returns: undefined;
      };
      kick_purge_storage: { Args: never; Returns: undefined };
      kick_send_push: { Args: never; Returns: undefined };
      leave_challenge: { Args: { p_challenge_id: string }; Returns: undefined };
      leave_group: { Args: { p_group_id: string }; Returns: undefined };
      list_group_bans: {
        Args: { p_group_id: string };
        Returns: {
          avatar_url: string;
          banned_at: string;
          nickname: string;
          user_id: string;
        }[];
      };
      lock_group_as_owner: { Args: { p_group_id: string }; Returns: undefined };
      mark_read: { Args: { p_group_id: string }; Returns: undefined };
      member_day_clips: {
        Args: { p_challenge_id: string | null; p_day_key: string; p_group_id: string };
        Returns: {
          captured_at: string | null;
          challenge_icon: string | null;
          challenge_id: string | null;
          challenge_title: string | null;
          display_name: string | null;
          fields: Json | null;
          left: boolean;
          memo: string | null;
          record_id: string | null;
          thumb_path: string | null;
          user_id: string;
          values: Json | null;
          video_path: string | null;
        }[];
      };
      my_blocks: {
        Args: never;
        Returns: {
          avatar_url: string;
          blocked_at: string;
          nickname: string;
          user_id: string;
        }[];
      };
      my_challenge_cards: {
        Args: never;
        Returns: {
          budget_amount: number;
          challenge_id: string;
          custom_title: string;
          days: number;
          end_date: string;
          goal_value: number;
          group_id: string;
          group_name: string;
          icon: string;
          rate: number;
          record_limit: Json;
          remaining: number;
          spent: number;
          start_date: string;
          streak: number;
          title: string;
          today_amount: number;
          today_count: number;
          today_records: Json;
          total: number;
          type: string;
          unit: string;
        }[];
      };
      my_day_clips: {
        Args: { p_day: string };
        Returns: {
          captured_at: string;
          challenge_id: string;
          custom_title: string;
          duration_ms: number;
          fields: Json;
          group_id: string;
          group_name: string;
          icon: string;
          memo: string;
          record_id: string;
          thumb_path: string;
          title: string;
          values: Json;
          video_expired: boolean;
          video_path: string;
        }[];
      };
      my_records_by_month: {
        Args: { p_month: string };
        Returns: {
          challenge_id: string;
          day_key: string;
          icon: string;
          record_count: number;
        }[];
      };
      my_records_fields_of: { Args: { p_challenge_id: string }; Returns: Json };
      my_records_page: {
        Args: {
          p_cursor_captured_at: string;
          p_cursor_id: string;
          p_limit: number;
        };
        Returns: {
          captured_at: string;
          challenge_id: string;
          custom_title: string;
          day_key: string;
          fields: Json;
          group_id: string;
          group_name: string;
          icon: string;
          record_id: string;
          thumb_path: string;
          title: string;
          values: Json;
        }[];
      };
      nickname_of: { Args: { uid: string }; Returns: string };
      notify_media_expiring: { Args: never; Returns: number };
      nudge_targets: {
        Args: { p_challenge_id: string };
        Returns: {
          cooldown_until: string;
          recorded_today: boolean;
          user_id: string;
        }[];
      };
      post_system_message: {
        Args: {
          body: string;
          gid: string;
          kind: string;
          ref_id: string;
          ref_type: string;
        };
        Returns: string;
      };
      preview_invite: {
        Args: { p_code: string };
        Returns: {
          expired: boolean;
          group_id: string;
          member_count: number;
          name: string;
        }[];
      };
      progress_row: {
        Args: { p_challenge_id: string; p_user_id: string };
        Returns: {
          days: number;
          rate: number;
          remaining: number;
          spent: number;
          streak: number;
          total: number;
        }[];
      };
      purge_empty_day_reel: {
        Args: { p_challenge_id: string; p_day_key: string; p_user_id: string };
        Returns: undefined;
      };
      purge_old_reports: { Args: never; Returns: number };
      push_preview: { Args: { p_body: string }; Returns: string };
      random_code: { Args: { len: number }; Returns: string };
      receiver_title: {
        Args: { p_challenge_id: string; p_user_id: string };
        Returns: string;
      };
      record_media_saved: { Args: { p_name: string }; Returns: boolean };
      records_object_path_ok: { Args: { p_name: string }; Returns: boolean };
      register_cron_jobs: { Args: never; Returns: number };
      register_push_token: {
        Args: { p_platform: string; p_previous_token?: string; p_token: string };
        Returns: undefined;
      };
      rename_group: {
        Args: { p_group_id: string; p_name: string };
        Returns: undefined;
      };
      report_content: {
        Args: {
          p_detail: string;
          p_reason: string;
          p_target_id: string;
          p_target_type: string;
        };
        Returns: undefined;
      };
      resume_care_from: {
        Args: { p_group_id: string; p_sender_id: string };
        Returns: undefined;
      };
      retry_operator_notices: { Args: never; Returns: number };
      retry_push_devices: {
        Args: { p_ids: number[]; p_tokens: string[] };
        Returns: undefined;
      };
      send_care: {
        Args: {
          p_emoji: string;
          p_group_id: string;
          p_max_repeats: number;
          p_message: string;
          p_receiver_id: string;
          p_repeat_interval_min: number;
        };
        Returns: {
          may_not_receive: boolean;
          reminder_id: string;
        }[];
      };
      send_nudge: {
        Args: { p_challenge_id: string; p_to_user_id: string };
        Returns: undefined;
      };
      set_chat_muted: {
        Args: { p_group_id: string; p_muted: boolean };
        Returns: undefined;
      };
      set_custom_title: {
        Args: { p_challenge_id: string; p_title: string };
        Returns: undefined;
      };
      shares_group_with: { Args: { uid: string }; Returns: boolean };
      social_target_group: {
        Args: {
          p_reel_challenge_id: string;
          p_reel_day_key: string;
          p_reel_user_id: string;
          p_target_id: string;
          p_target_type: string;
        };
        Returns: string;
      };
      stop_care_from: {
        Args: { p_group_id: string; p_sender_id: string };
        Returns: undefined;
      };
      succeed_owner: { Args: { p_group_id: string }; Returns: undefined };
      toggle_reaction: {
        Args: {
          p_kind: string;
          p_reel_challenge_id: string;
          p_reel_day_key: string;
          p_reel_user_id: string;
          p_target_id: string;
          p_target_type: string;
        };
        Returns: boolean;
      };
      transfer_owner: {
        Args: { p_group_id: string; p_new_owner: string };
        Returns: undefined;
      };
      unban_member: {
        Args: { p_group_id: string; p_user_id: string };
        Returns: undefined;
      };
      unblock_user: { Args: { p_user_id: string }; Returns: undefined };
      unclaim_push: { Args: { p_ids: number[] }; Returns: undefined };
      unread_counts: {
        Args: never;
        Returns: {
          group_id: string;
          unread: number;
        }[];
      };
      update_challenge: {
        Args: { p_challenge_id: string; p_patch: Json };
        Returns: undefined;
      };
      validate_record_values: {
        Args: { p_challenge_id: string; p_values: Json };
        Returns: boolean;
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    keyof (DefaultSchema['Tables'] & DefaultSchema['Views']) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
