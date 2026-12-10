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
      challenge_alarm_runs: {
        Row: {
          alarm_id: string;
          created_at: string;
          day_key: string;
          id: string;
          next_at: string | null;
          sent_count: number;
          stopped: string | null;
          user_id: string;
        };
        Insert: {
          alarm_id: string;
          created_at?: string;
          day_key: string;
          id?: string;
          next_at?: string | null;
          sent_count: number;
          stopped?: string | null;
          user_id: string;
        };
        Update: {
          alarm_id?: string;
          created_at?: string;
          day_key?: string;
          id?: string;
          next_at?: string | null;
          sent_count?: number;
          stopped?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'challenge_alarm_runs_alarm_id_fkey';
            columns: ['alarm_id'];
            isOneToOne: false;
            referencedRelation: 'challenge_alarms';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenge_alarm_runs_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'challenge_alarm_runs_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      challenge_alarms: {
        Row: {
          at_time: string;
          challenge_id: string;
          created_at: string;
          id: string;
          weekdays: number[];
        };
        Insert: {
          at_time: string;
          challenge_id: string;
          created_at?: string;
          id?: string;
          weekdays: number[];
        };
        Update: {
          at_time?: string;
          challenge_id?: string;
          created_at?: string;
          id?: string;
          weekdays?: number[];
        };
        Relationships: [
          {
            foreignKeyName: 'challenge_alarms_challenge_id_fkey';
            columns: ['challenge_id'];
            isOneToOne: false;
            referencedRelation: 'challenges';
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
          alarm_repeat_count: number | null;
          alarm_repeat_interval_min: number | null;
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
          alarm_repeat_count?: number | null;
          alarm_repeat_interval_min?: number | null;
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
          alarm_repeat_count?: number | null;
          alarm_repeat_interval_min?: number | null;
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
      direct_room_names: {
        Row: {
          group_id: string;
          name: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          group_id: string;
          name: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          group_id?: string;
          name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'direct_room_names_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'direct_room_names_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'direct_room_names_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      direct_rooms: {
        Row: {
          closed_at: string | null;
          created_at: string;
          group_id: string;
          user_high: string | null;
          user_low: string | null;
        };
        Insert: {
          closed_at?: string | null;
          created_at?: string;
          group_id: string;
          user_high?: string | null;
          user_low?: string | null;
        };
        Update: {
          closed_at?: string | null;
          created_at?: string;
          group_id?: string;
          user_high?: string | null;
          user_low?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'direct_rooms_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: true;
            referencedRelation: 'groups';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'direct_rooms_user_high_fkey';
            columns: ['user_high'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'direct_rooms_user_high_fkey';
            columns: ['user_high'];
            isOneToOne: false;
            referencedRelation: 'public_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'direct_rooms_user_low_fkey';
            columns: ['user_low'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'direct_rooms_user_low_fkey';
            columns: ['user_low'];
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
          activity_muted: boolean;
          chat_muted: boolean;
          group_id: string;
          joined_at: string;
          last_read_at: string;
          left_at: string | null;
          role: string;
          user_id: string;
        };
        Insert: {
          activity_muted?: boolean;
          chat_muted?: boolean;
          group_id: string;
          joined_at?: string;
          last_read_at?: string;
          left_at?: string | null;
          role?: string;
          user_id: string;
        };
        Update: {
          activity_muted?: boolean;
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
          kind: string;
          name: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: string;
          name?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: string;
          name?: string | null;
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
          note_id: string | null;
          ref_id: string | null;
          ref_type: string | null;
          reply_kind: string | null;
          reply_to_message_id: string | null;
          reply_to_record_id: string | null;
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
          note_id?: string | null;
          ref_id?: string | null;
          ref_type?: string | null;
          reply_kind?: string | null;
          reply_to_message_id?: string | null;
          reply_to_record_id?: string | null;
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
          note_id?: string | null;
          ref_id?: string | null;
          ref_type?: string | null;
          reply_kind?: string | null;
          reply_to_message_id?: string | null;
          reply_to_record_id?: string | null;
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
            foreignKeyName: 'messages_reply_to_message_id_fkey';
            columns: ['reply_to_message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_reply_to_record_id_fkey';
            columns: ['reply_to_record_id'];
            isOneToOne: false;
            referencedRelation: 'records';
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
      note_recipients: {
        Row: {
          captured_at: string | null;
          client_id: string | null;
          media_expired_at: string | null;
          memo: string | null;
          note_id: string;
          recipient_id: string;
          replied_at: string | null;
          reply_message_id: string | null;
          video_path: string | null;
        };
        Insert: {
          captured_at?: string | null;
          client_id?: string | null;
          media_expired_at?: string | null;
          memo?: string | null;
          note_id: string;
          recipient_id: string;
          replied_at?: string | null;
          reply_message_id?: string | null;
          video_path?: string | null;
        };
        Update: {
          captured_at?: string | null;
          client_id?: string | null;
          media_expired_at?: string | null;
          memo?: string | null;
          note_id?: string;
          recipient_id?: string;
          replied_at?: string | null;
          reply_message_id?: string | null;
          video_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'note_recipients_note_id_fkey';
            columns: ['note_id'];
            isOneToOne: false;
            referencedRelation: 'notes';
            referencedColumns: ['id'];
          },
        ];
      };
      notes: {
        Row: {
          audience: string;
          body: string;
          created_at: string;
          expires_at: string;
          id: string;
          message_id: string | null;
          room_id: string;
          sender_id: string;
        };
        Insert: {
          audience: string;
          body: string;
          created_at: string;
          expires_at: string;
          id?: string;
          message_id?: string | null;
          room_id: string;
          sender_id: string;
        };
        Update: {
          audience?: string;
          body?: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          message_id?: string | null;
          room_id?: string;
          sender_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notes_room_id_fkey';
            columns: ['room_id'];
            isOneToOne: false;
            referencedRelation: 'groups';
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
          notify_activity: boolean;
          notify_challenge: boolean;
          notify_chat: boolean;
          notify_note: boolean;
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
          notify_activity?: boolean;
          notify_challenge?: boolean;
          notify_chat?: boolean;
          notify_note?: boolean;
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
          notify_activity?: boolean;
          notify_challenge?: boolean;
          notify_chat?: boolean;
          notify_note?: boolean;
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
          note_id: string | null;
          is_blocked_sender: boolean | null;
          ref_id: string | null;
          ref_type: string | null;
          reply_kind: string | null;
          reply_to_message_id: string | null;
          reply_to_record_id: string | null;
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
          note_id?: string | null;
          is_blocked_sender?: boolean | null;
          ref_id?: string | null;
          ref_type?: string | null;
          reply_kind?: string | null;
          reply_to_message_id?: string | null;
          reply_to_record_id?: string | null;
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
          note_id?: string | null;
          is_blocked_sender?: boolean | null;
          ref_id?: string | null;
          ref_type?: string | null;
          reply_kind?: string | null;
          reply_to_message_id?: string | null;
          reply_to_record_id?: string | null;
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
      alarm_weekdays_valid: { Args: { p: number[] }; Returns: boolean };
      app_now: { Args: never; Returns: string };
      avatar_folder_readable: { Args: { p_name: string }; Returns: boolean };
      block_user: { Args: { p_user_id: string }; Returns: undefined };
      can_manage_challenge: {
        Args: { p_challenge_id: string };
        Returns: boolean;
      };
      challenge_alarm_block: {
        Args: {
          p_challenge_id: string;
          p_day_key: string;
          p_now: string;
          p_user_id: string;
        };
        Returns: string;
      };
      challenge_alarm_push: { Args: { p_run_id: string }; Returns: undefined };
      challenge_alarm_tick: { Args: never; Returns: Json };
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
      create_note: {
        Args: {
          p_audience: string;
          p_body: string;
          p_now: string;
          p_recipients: string[];
          p_room_id: string;
          p_sender: string;
        };
        Returns: string;
      };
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
      delete_group: { Args: { p_group_id: string }; Returns: undefined };
      delete_group_rows: { Args: { p_group_id: string }; Returns: undefined };
      delete_record: { Args: { p_record_id: string }; Returns: undefined };
      direct_room_name_for: {
        Args: { p_group_id: string; p_user_id: string };
        Returns: string;
      };
      dismiss_challenge_alarm: { Args: { p_run_id: string }; Returns: undefined };
      enqueue_operator_notice: {
        Args: {
          p_body: string;
          p_operator_id: string;
          p_report_id: string;
          p_title: string;
        };
        Returns: boolean;
      };
      ensure_direct_room: { Args: { p_other: string }; Returns: string };
      expire_record_media: { Args: never; Returns: number };
      find_direct_room: { Args: { p_other: string }; Returns: string };
      forget_push_token: {
        Args: { p_token: string; p_user_id: string };
        Returns: undefined;
      };
      group_of_challenge: { Args: { cid: string }; Returns: string };
      has_blocked: {
        Args: { p_blocked: string; p_blocker: string };
        Returns: boolean;
      };
      is_blocked_by_me: { Args: { p_user_id: string }; Returns: boolean };
      is_blocked_record_owner: {
        Args: { p_record_id: string };
        Returns: boolean;
      };
      is_closed_direct_room: { Args: { gid: string }; Returns: boolean };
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
      note_reply_object_path_ok: { Args: { p_name: string }; Returns: boolean };
      notify_media_expiring: { Args: never; Returns: number };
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
      push_allowed: { Args: { p_kind: string; p_user: string }; Returns: boolean };
      push_preview: { Args: { p_body: string }; Returns: string };
      queue_orphan_record_media: { Args: never; Returns: number };
      random_code: { Args: { len: number }; Returns: string };
      receiver_title: {
        Args: { p_challenge_id: string; p_user_id: string };
        Returns: string;
      };
      record_limit_full: {
        Args: { p_at: string; p_challenge_id: string; p_user_id: string };
        Returns: boolean;
      };
      record_media_referenced: { Args: { p_path: string }; Returns: boolean };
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
      retry_operator_notices: { Args: never; Returns: number };
      retry_push_devices: {
        Args: { p_ids: number[]; p_tokens: string[] };
        Returns: undefined;
      };
      send_note: {
        Args: { p_body: string; p_recipient_ids: string[]; p_room_id: string };
        Returns: Json;
      };
      set_activity_muted: {
        Args: { p_group_id: string; p_muted: boolean };
        Returns: undefined;
      };
      set_challenge_alarms: {
        Args: {
          p_alarms: Json;
          p_challenge_id: string;
          p_repeat_count: number;
          p_repeat_interval_min: number;
        };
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
      set_direct_room_name: {
        Args: { p_group_id: string; p_name: string };
        Returns: undefined;
      };
      set_notify_settings: {
        Args: { p_activity?: boolean; p_challenge: boolean; p_chat: boolean; p_note: boolean };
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
      submit_note_reply: {
        Args: {
          p_captured_at: string;
          p_client_id: string;
          p_memo: string;
          p_note_id: string;
          p_video_path: string;
        };
        Returns: string;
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
