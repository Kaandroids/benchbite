export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      account_deletion_codes: {
        Row: {
          code_hash: string;
          email: string;
          expires_at: string;
          sent_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          code_hash: string;
          email: string;
          expires_at: string;
          sent_at?: string;
          user_id: string;
        };
        Update: {
          code_hash?: string;
          email?: string;
          expires_at?: string;
          sent_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      account_deletion_links: {
        Row: {
          created_at: string;
          email: string;
          expires_at: string;
          token_hash: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          expires_at: string;
          token_hash: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          expires_at?: string;
          token_hash?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      account_deletion_requests: {
        Row: {
          created_at: string;
          email_hash: string;
          ip_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email_hash: string;
          ip_hash: string;
        };
        Update: {
          created_at?: string;
          email_hash?: string;
          ip_hash?: string;
        };
        Relationships: [];
      };
      account_deletion_tries: {
        Row: {
          created_at: string;
          kind: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          kind: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          kind?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      agreement_versions: {
        Row: {
          agreement: Database['public']['Enums']['agreement'];
          applies_at: string;
          summary: NonNullable<Json>;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          agreement: Database['public']['Enums']['agreement'];
          applies_at: string;
          summary?: NonNullable<Json>;
          version: string;
        };
        Update: {
          agreement?: Database['public']['Enums']['agreement'];
          applies_at?: string;
          summary?: NonNullable<Json>;
          version?: string;
        };
        Relationships: [];
      };
      ai_calls_in_flight: {
        Row: {
          call_id: string;
          counted: boolean;
          feature: Database['public']['Enums']['ai_feature'];
          free: boolean;
          model: string;
          reserved_usd: number;
          started_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          call_id?: string;
          counted?: boolean;
          feature: Database['public']['Enums']['ai_feature'];
          free?: boolean;
          model: string;
          reserved_usd: number;
          started_at?: string;
          user_id: string;
        };
        Update: {
          call_id?: string;
          counted?: boolean;
          feature?: Database['public']['Enums']['ai_feature'];
          free?: boolean;
          model?: string;
          reserved_usd?: number;
          started_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      ai_consent_withdrawals: {
        Row: {
          id: number;
          user_id: string;
          withdrawn_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          user_id?: string;
          withdrawn_at?: string;
        };
        Update: {
          id?: never;
          user_id?: string;
          withdrawn_at?: string;
        };
        Relationships: [];
      };
      ai_consents: {
        Row: {
          consent_version: string;
          granted_at: string;
          id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          consent_version: string;
          granted_at?: string;
          id?: never;
          user_id?: string;
        };
        Update: {
          consent_version?: string;
          granted_at?: string;
          id?: never;
          user_id?: string;
        };
        Relationships: [];
      };
      ai_feature_limits: {
        Row: {
          feature: Database['public']['Enums']['ai_feature'];
          max_input_tokens: number;
          max_output_tokens: number;
        };
        ComputedFields: never;
        Insert: {
          feature: Database['public']['Enums']['ai_feature'];
          max_input_tokens: number;
          max_output_tokens: number;
        };
        Update: {
          feature?: Database['public']['Enums']['ai_feature'];
          max_input_tokens?: number;
          max_output_tokens?: number;
        };
        Relationships: [];
      };
      ai_model_prices: {
        Row: {
          cached_input_usd: number;
          input_usd: number;
          model: string;
          output_usd: number;
          valid_from: string;
        };
        ComputedFields: never;
        Insert: {
          cached_input_usd: number;
          input_usd: number;
          model: string;
          output_usd: number;
          valid_from: string;
        };
        Update: {
          cached_input_usd?: number;
          input_usd?: number;
          model?: string;
          output_usd?: number;
          valid_from?: string;
        };
        Relationships: [];
      };
      ai_spend_limit: {
        Row: {
          alert_share: number;
          id: boolean;
          monthly_cap_usd: number;
        };
        ComputedFields: never;
        Insert: {
          alert_share: number;
          id?: boolean;
          monthly_cap_usd: number;
        };
        Update: {
          alert_share?: number;
          id?: boolean;
          monthly_cap_usd?: number;
        };
        Relationships: [];
      };
      ai_spend_months: {
        Row: {
          cost_usd: number;
          month: string;
        };
        ComputedFields: never;
        Insert: {
          cost_usd?: number;
          month: string;
        };
        Update: {
          cost_usd?: number;
          month?: string;
        };
        Relationships: [];
      };
      ai_usage: {
        Row: {
          cached_input_tokens: number;
          call_id: string;
          cost_usd: number;
          created_at: string;
          estimated: boolean;
          failure: Database['public']['Enums']['ai_failure'] | null;
          feature: Database['public']['Enums']['ai_feature'];
          free: boolean;
          given: boolean | null;
          id: number;
          input_tokens: number;
          model: string;
          output_tokens: number;
          thinking_tokens: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          cached_input_tokens: number;
          call_id: string;
          cost_usd: number;
          created_at?: string;
          estimated?: boolean;
          failure?: Database['public']['Enums']['ai_failure'] | null;
          feature: Database['public']['Enums']['ai_feature'];
          free?: boolean;
          given?: boolean | null;
          id?: never;
          input_tokens: number;
          model: string;
          output_tokens: number;
          thinking_tokens: number;
          user_id: string;
        };
        Update: {
          cached_input_tokens?: number;
          call_id?: string;
          cost_usd?: number;
          created_at?: string;
          estimated?: boolean;
          failure?: Database['public']['Enums']['ai_failure'] | null;
          feature?: Database['public']['Enums']['ai_feature'];
          free?: boolean;
          given?: boolean | null;
          id?: never;
          input_tokens?: number;
          model?: string;
          output_tokens?: number;
          thinking_tokens?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      applied_plans: {
        Row: {
          choice_open: boolean;
          plan: Database['public']['Enums']['plan'];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          choice_open?: boolean;
          plan: Database['public']['Enums']['plan'];
          user_id: string;
        };
        Update: {
          choice_open?: boolean;
          plan?: Database['public']['Enums']['plan'];
          user_id?: string;
        };
        Relationships: [];
      };
      assistant_consent_withdrawals: {
        Row: {
          client_id: string;
          client_name: string | null;
          id: number;
          user_id: string;
          withdrawn_at: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          client_name?: string | null;
          id?: never;
          user_id: string;
          withdrawn_at?: string;
        };
        Update: {
          client_id?: string;
          client_name?: string | null;
          id?: never;
          user_id?: string;
          withdrawn_at?: string;
        };
        Relationships: [];
      };
      assistant_consents: {
        Row: {
          client_id: string;
          client_name: string | null;
          consent_version: string;
          granted_at: string;
          id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          client_id: string;
          client_name?: string | null;
          consent_version: string;
          granted_at?: string;
          id?: never;
          user_id: string;
        };
        Update: {
          client_id?: string;
          client_name?: string | null;
          consent_version?: string;
          granted_at?: string;
          id?: never;
          user_id?: string;
        };
        Relationships: [];
      };
      auth_email_sends: {
        Row: {
          address_hash: string;
          id: number;
          sent_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          address_hash: string;
          id?: never;
          sent_at?: string;
          user_id: string;
        };
        Update: {
          address_hash?: string;
          id?: never;
          sent_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      blocks: {
        Row: {
          blocked_id: string;
          created_at: string;
          name: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_id: string;
          created_at?: string;
          name?: string | null;
          user_id: string;
        };
        Update: {
          blocked_id?: string;
          created_at?: string;
          name?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      body_measurements: {
        Row: {
          assistant_client_id: string | null;
          created_at: string;
          from_health: boolean;
          kind: Database['public']['Enums']['body_measurement'];
          measured_on: string;
          source: string | null;
          updated_at: string;
          user_id: string;
          value: number;
        };
        ComputedFields: never;
        Insert: {
          assistant_client_id?: string | null;
          created_at?: string;
          from_health?: boolean;
          kind: Database['public']['Enums']['body_measurement'];
          measured_on: string;
          source?: string | null;
          updated_at?: string;
          user_id?: string;
          value: number;
        };
        Update: {
          assistant_client_id?: string | null;
          created_at?: string;
          from_health?: boolean;
          kind?: Database['public']['Enums']['body_measurement'];
          measured_on?: string;
          source?: string | null;
          updated_at?: string;
          user_id?: string;
          value?: number;
        };
        Relationships: [];
      };
      coach_answer_reports: {
        Row: {
          created_at: string;
          id: number;
          message_id: number;
          note: string | null;
          reason: Database['public']['Enums']['coach_answer_report_reason'];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          message_id: number;
          note?: string | null;
          reason: Database['public']['Enums']['coach_answer_report_reason'];
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          message_id?: number;
          note?: string | null;
          reason?: Database['public']['Enums']['coach_answer_report_reason'];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'coach_answer_reports_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: true;
            referencedRelation: 'coach_messages';
            referencedColumns: ['id'];
          },
        ];
      };
      coach_meal_cards: {
        Row: {
          created_at: string;
          day: string;
          entry_ids: number[] | null;
          food_ids: number[] | null;
          id: number;
          items: NonNullable<Json>;
          kcal: number | null;
          logged: Json | null;
          logged_at: string | null;
          meal: Database['public']['Enums']['meal'];
          status: Database['public']['Enums']['coach_meal_card_status'];
          thread_id: number;
          undone_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          day: string;
          entry_ids?: number[] | null;
          food_ids?: number[] | null;
          id?: never;
          items: NonNullable<Json>;
          kcal?: number | null;
          logged?: Json | null;
          logged_at?: string | null;
          meal: Database['public']['Enums']['meal'];
          status?: Database['public']['Enums']['coach_meal_card_status'];
          thread_id: number;
          undone_at?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          day?: string;
          entry_ids?: number[] | null;
          food_ids?: number[] | null;
          id?: never;
          items?: NonNullable<Json>;
          kcal?: number | null;
          logged?: Json | null;
          logged_at?: string | null;
          meal?: Database['public']['Enums']['meal'];
          status?: Database['public']['Enums']['coach_meal_card_status'];
          thread_id?: number;
          undone_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'coach_meal_cards_thread_id_fkey';
            columns: ['thread_id'];
            isOneToOne: false;
            referencedRelation: 'coach_threads';
            referencedColumns: ['id'];
          },
        ];
      };
      coach_media_deletions: {
        Row: {
          attempts: number;
          queued_at: string;
          thread_id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          queued_at?: string;
          thread_id: number;
          user_id: string;
        };
        Update: {
          attempts?: number;
          queued_at?: string;
          thread_id?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      coach_media_purge_requests: {
        Row: {
          request_id: number;
          requested_at: string;
        };
        ComputedFields: never;
        Insert: {
          request_id: number;
          requested_at?: string;
        };
        Update: {
          request_id?: number;
          requested_at?: string;
        };
        Relationships: [];
      };
      coach_messages: {
        Row: {
          cached_input_tokens: number | null;
          content: NonNullable<Json>;
          created_at: string;
          expression: Database['public']['Enums']['bite_expression'] | null;
          id: number;
          input_tokens: number | null;
          interrupted: Database['public']['Enums']['coach_interruption'] | null;
          message_key: string | null;
          model: string | null;
          output_tokens: number | null;
          role: Database['public']['Enums']['coach_role'];
          thinking_tokens: number | null;
          thread_id: number;
        };
        ComputedFields: never;
        Insert: {
          cached_input_tokens?: number | null;
          content: NonNullable<Json>;
          created_at?: string;
          expression?: Database['public']['Enums']['bite_expression'] | null;
          id?: never;
          input_tokens?: number | null;
          interrupted?: Database['public']['Enums']['coach_interruption'] | null;
          message_key?: string | null;
          model?: string | null;
          output_tokens?: number | null;
          role: Database['public']['Enums']['coach_role'];
          thinking_tokens?: number | null;
          thread_id: number;
        };
        Update: {
          cached_input_tokens?: number | null;
          content?: NonNullable<Json>;
          created_at?: string;
          expression?: Database['public']['Enums']['bite_expression'] | null;
          id?: never;
          input_tokens?: number | null;
          interrupted?: Database['public']['Enums']['coach_interruption'] | null;
          message_key?: string | null;
          model?: string | null;
          output_tokens?: number | null;
          role?: Database['public']['Enums']['coach_role'];
          thinking_tokens?: number | null;
          thread_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'coach_messages_thread_id_fkey';
            columns: ['thread_id'];
            isOneToOne: false;
            referencedRelation: 'coach_threads';
            referencedColumns: ['id'];
          },
        ];
      };
      coach_notes: {
        Row: {
          archive_reason: string | null;
          archived_at: string | null;
          asked: boolean;
          category: Database['public']['Enums']['coach_note_category'];
          created_at: string;
          id: number;
          message_id: number | null;
          review_on: string | null;
          source: Database['public']['Enums']['coach_note_source'];
          text: string;
          thread_id: number | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          archive_reason?: string | null;
          archived_at?: string | null;
          asked?: boolean;
          category: Database['public']['Enums']['coach_note_category'];
          created_at?: string;
          id?: never;
          message_id?: number | null;
          review_on?: string | null;
          source?: Database['public']['Enums']['coach_note_source'];
          text: string;
          thread_id?: number | null;
          user_id?: string;
        };
        Update: {
          archive_reason?: string | null;
          archived_at?: string | null;
          asked?: boolean;
          category?: Database['public']['Enums']['coach_note_category'];
          created_at?: string;
          id?: never;
          message_id?: number | null;
          review_on?: string | null;
          source?: Database['public']['Enums']['coach_note_source'];
          text?: string;
          thread_id?: number | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'coach_notes_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'coach_messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'coach_notes_thread_id_fkey';
            columns: ['thread_id'];
            isOneToOne: false;
            referencedRelation: 'coach_threads';
            referencedColumns: ['id'];
          },
        ];
      };
      coach_proposals: {
        Row: {
          after: Json | null;
          before: Json | null;
          change: NonNullable<Json>;
          created_at: string;
          decided_at: string | null;
          expires_at: string;
          id: number;
          kind: Database['public']['Enums']['coach_proposal_kind'];
          status: Database['public']['Enums']['coach_proposal_status'];
          thread_id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          after?: Json | null;
          before?: Json | null;
          change: NonNullable<Json>;
          created_at?: string;
          decided_at?: string | null;
          expires_at?: string;
          id?: never;
          kind: Database['public']['Enums']['coach_proposal_kind'];
          status?: Database['public']['Enums']['coach_proposal_status'];
          thread_id: number;
          user_id: string;
        };
        Update: {
          after?: Json | null;
          before?: Json | null;
          change?: NonNullable<Json>;
          created_at?: string;
          decided_at?: string | null;
          expires_at?: string;
          id?: never;
          kind?: Database['public']['Enums']['coach_proposal_kind'];
          status?: Database['public']['Enums']['coach_proposal_status'];
          thread_id?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'coach_proposals_thread_id_fkey';
            columns: ['thread_id'];
            isOneToOne: false;
            referencedRelation: 'coach_threads';
            referencedColumns: ['id'];
          },
        ];
      };
      coach_stops: {
        Row: {
          created_at: string;
          request_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          request_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          request_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      coach_threads: {
        Row: {
          archived_at: string | null;
          created_at: string;
          id: number;
          last_message_at: string;
          title: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          id?: never;
          last_message_at?: string;
          title?: string | null;
          user_id: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          id?: never;
          last_message_at?: string;
          title?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      consent_withdrawal_links: {
        Row: {
          consent: string;
          created_at: string;
          email: string;
          expires_at: string;
          token_hash: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          consent: string;
          created_at?: string;
          email: string;
          expires_at: string;
          token_hash: string;
          user_id: string;
        };
        Update: {
          consent?: string;
          created_at?: string;
          email?: string;
          expires_at?: string;
          token_hash?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      consent_withdrawal_requests: {
        Row: {
          created_at: string;
          email_hash: string;
          ip_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email_hash: string;
          ip_hash: string;
        };
        Update: {
          created_at?: string;
          email_hash?: string;
          ip_hash?: string;
        };
        Relationships: [];
      };
      contact_message_sends: {
        Row: {
          address_hash: string;
          id: number;
          ip_hash: string | null;
          sent_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          address_hash: string;
          id?: never;
          ip_hash?: string | null;
          sent_at?: string;
          user_id?: string | null;
        };
        Update: {
          address_hash?: string;
          id?: never;
          ip_hash?: string | null;
          sent_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      custom_foods: {
        Row: {
          archived_at: string | null;
          carbs_g: number;
          created_at: string;
          fat_g: number;
          id: number;
          kcal: number;
          name: string;
          portion_grams: number | null;
          portion_unit: Database['public']['Enums']['portion_unit'] | null;
          protein_g: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          carbs_g: number;
          created_at?: string;
          fat_g: number;
          id?: never;
          kcal: number;
          name: string;
          portion_grams?: number | null;
          portion_unit?: Database['public']['Enums']['portion_unit'] | null;
          protein_g: number;
          user_id?: string;
        };
        Update: {
          archived_at?: string | null;
          carbs_g?: number;
          created_at?: string;
          fat_g?: number;
          id?: never;
          kcal?: number;
          name?: string;
          portion_grams?: number | null;
          portion_unit?: Database['public']['Enums']['portion_unit'] | null;
          protein_g?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      data_export_links: {
        Row: {
          created_at: string;
          email: string;
          expires_at: string;
          token_hash: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          expires_at: string;
          token_hash: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          expires_at?: string;
          token_hash?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      data_export_requests: {
        Row: {
          created_at: string;
          email_hash: string;
          ip_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email_hash: string;
          ip_hash: string;
        };
        Update: {
          created_at?: string;
          email_hash?: string;
          ip_hash?: string;
        };
        Relationships: [];
      };
      data_export_runs: {
        Row: {
          created_at: string;
          id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          user_id?: string;
        };
        Relationships: [];
      };
      day_nutrition_targets: {
        Row: {
          calories: number;
          carbs_g: number;
          day: string;
          fat_g: number;
          protein_g: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          calories: number;
          carbs_g: number;
          day: string;
          fat_g: number;
          protein_g: number;
          user_id: string;
        };
        Update: {
          calories?: number;
          carbs_g?: number;
          day?: string;
          fat_g?: number;
          protein_g?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      exercise_instruction_translations: {
        Row: {
          exercise_id: string;
          instructions: string[];
          language: string;
        };
        ComputedFields: never;
        Insert: {
          exercise_id: string;
          instructions: string[];
          language: string;
        };
        Update: {
          exercise_id?: string;
          instructions?: string[];
          language?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'exercise_instruction_translations_exercise_id_fkey';
            columns: ['exercise_id'];
            isOneToOne: false;
            referencedRelation: 'exercises';
            referencedColumns: ['id'];
          },
        ];
      };
      exercise_translations: {
        Row: {
          exercise_id: string;
          language: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          exercise_id: string;
          language: string;
          name: string;
        };
        Update: {
          exercise_id?: string;
          language?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'exercise_translations_exercise_id_fkey';
            columns: ['exercise_id'];
            isOneToOne: false;
            referencedRelation: 'exercises';
            referencedColumns: ['id'];
          },
        ];
      };
      exercise_videos: {
        Row: {
          created_at: string;
          exercise_id: string;
          poster_path: string;
          video_path: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          exercise_id: string;
          poster_path: string;
          video_path: string;
        };
        Update: {
          created_at?: string;
          exercise_id?: string;
          poster_path?: string;
          video_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'exercise_videos_exercise_id_fkey';
            columns: ['exercise_id'];
            isOneToOne: true;
            referencedRelation: 'exercises';
            referencedColumns: ['id'];
          },
        ];
      };
      exercises: {
        Row: {
          archived_at: string | null;
          category: Database['public']['Enums']['exercise_category'];
          equipment: Database['public']['Enums']['equipment'] | null;
          force: Database['public']['Enums']['exercise_force'] | null;
          id: string;
          image_paths: string[];
          instructions: string[];
          level: Database['public']['Enums']['exercise_level'];
          mechanic: Database['public']['Enums']['exercise_mechanic'] | null;
          metrics: Database['public']['Enums']['exercise_metric'][];
          name: string;
          owner_id: string | null;
          primary_muscles: Database['public']['Enums']['muscle'][];
          secondary_muscles: Database['public']['Enums']['muscle'][];
          target_kind: string | null;
        };
        ComputedFields: 'target_kind';
        Insert: {
          archived_at?: string | null;
          category: Database['public']['Enums']['exercise_category'];
          equipment?: Database['public']['Enums']['equipment'] | null;
          force?: Database['public']['Enums']['exercise_force'] | null;
          id: string;
          image_paths: string[];
          instructions: string[];
          level: Database['public']['Enums']['exercise_level'];
          mechanic?: Database['public']['Enums']['exercise_mechanic'] | null;
          metrics: Database['public']['Enums']['exercise_metric'][];
          name: string;
          owner_id?: string | null;
          primary_muscles: Database['public']['Enums']['muscle'][];
          secondary_muscles: Database['public']['Enums']['muscle'][];
        };
        Update: {
          archived_at?: string | null;
          category?: Database['public']['Enums']['exercise_category'];
          equipment?: Database['public']['Enums']['equipment'] | null;
          force?: Database['public']['Enums']['exercise_force'] | null;
          id?: string;
          image_paths?: string[];
          instructions?: string[];
          level?: Database['public']['Enums']['exercise_level'];
          mechanic?: Database['public']['Enums']['exercise_mechanic'] | null;
          metrics?: Database['public']['Enums']['exercise_metric'][];
          name?: string;
          owner_id?: string | null;
          primary_muscles?: Database['public']['Enums']['muscle'][];
          secondary_muscles?: Database['public']['Enums']['muscle'][];
        };
        Relationships: [];
      };
      favourite_foods: {
        Row: {
          created_at: string;
          custom_food_id: number | null;
          food_id: string | null;
          id: number;
          recipe_id: number | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          custom_food_id?: number | null;
          food_id?: string | null;
          id?: never;
          recipe_id?: number | null;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          custom_food_id?: number | null;
          food_id?: string | null;
          id?: never;
          recipe_id?: number | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'favourite_foods_custom_food_id_fkey';
            columns: ['custom_food_id'];
            isOneToOne: false;
            referencedRelation: 'custom_foods';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'favourite_foods_food_id_fkey';
            columns: ['food_id'];
            isOneToOne: false;
            referencedRelation: 'foods';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'favourite_foods_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipe_values';
            referencedColumns: ['recipe_id'];
          },
          {
            foreignKeyName: 'favourite_foods_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
        ];
      };
      feed_seen: {
        Row: {
          seen_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          seen_at?: string;
          user_id: string;
        };
        Update: {
          seen_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      food_names: {
        Row: {
          food_id: string;
          language: string;
          name: string;
          name_key: string | null;
        };
        ComputedFields: never;
        Insert: {
          food_id: string;
          language: string;
          name: string;
          name_key?: never;
        };
        Update: {
          food_id?: string;
          language?: string;
          name?: string;
          name_key?: never;
        };
        Relationships: [
          {
            foreignKeyName: 'food_names_food_id_fkey';
            columns: ['food_id'];
            isOneToOne: false;
            referencedRelation: 'foods';
            referencedColumns: ['id'];
          },
        ];
      };
      food_portions: {
        Row: {
          food_id: string;
          grams: number;
          is_default: boolean;
          unit: Database['public']['Enums']['portion_unit'];
        };
        ComputedFields: never;
        Insert: {
          food_id: string;
          grams: number;
          is_default?: boolean;
          unit: Database['public']['Enums']['portion_unit'];
        };
        Update: {
          food_id?: string;
          grams?: number;
          is_default?: boolean;
          unit?: Database['public']['Enums']['portion_unit'];
        };
        Relationships: [
          {
            foreignKeyName: 'food_portions_food_id_fkey';
            columns: ['food_id'];
            isOneToOne: false;
            referencedRelation: 'foods';
            referencedColumns: ['id'];
          },
        ];
      };
      foods: {
        Row: {
          archived_at: string | null;
          carbs_g: number;
          fat_g: number;
          fiber_g: number | null;
          food_group: Database['public']['Enums']['food_group'];
          id: string;
          kcal: number;
          protein_g: number;
          salt_g: number | null;
          saturated_fat_g: number | null;
          source: Database['public']['Enums']['food_source'];
          sugar_g: number | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          carbs_g: number;
          fat_g: number;
          fiber_g?: number | null;
          food_group: Database['public']['Enums']['food_group'];
          id: string;
          kcal: number;
          protein_g: number;
          salt_g?: number | null;
          saturated_fat_g?: number | null;
          source: Database['public']['Enums']['food_source'];
          sugar_g?: number | null;
        };
        Update: {
          archived_at?: string | null;
          carbs_g?: number;
          fat_g?: number;
          fiber_g?: number | null;
          food_group?: Database['public']['Enums']['food_group'];
          id?: string;
          kcal?: number;
          protein_g?: number;
          salt_g?: number | null;
          saturated_fat_g?: number | null;
          source?: Database['public']['Enums']['food_source'];
          sugar_g?: number | null;
        };
        Relationships: [];
      };
      friend_code_tries: {
        Row: {
          id: number;
          tried_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          tried_at?: string;
          user_id: string;
        };
        Update: {
          id?: never;
          tried_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      friend_codes: {
        Row: {
          code: string;
          created_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          user_id: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      friend_request_sends: {
        Row: {
          id: number;
          sent_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          sent_at?: string;
          user_id: string;
        };
        Update: {
          id?: never;
          sent_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      friend_requests: {
        Row: {
          created_at: string;
          friend_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          friend_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          friend_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      friends_consent_withdrawals: {
        Row: {
          id: number;
          user_id: string;
          withdrawn_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          user_id: string;
          withdrawn_at?: string;
        };
        Update: {
          id?: never;
          user_id?: string;
          withdrawn_at?: string;
        };
        Relationships: [];
      };
      friends_consents: {
        Row: {
          consent_version: string;
          granted_at: string;
          id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          consent_version: string;
          granted_at?: string;
          id?: never;
          user_id: string;
        };
        Update: {
          consent_version?: string;
          granted_at?: string;
          id?: never;
          user_id?: string;
        };
        Relationships: [];
      };
      friendships: {
        Row: {
          created_at: string;
          friend_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          friend_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          friend_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      goals: {
        Row: {
          created_at: string;
          kind: Database['public']['Enums']['goal_kind'];
          target_weight_kg: number | null;
          updated_at: string;
          user_id: string;
          weekly_pace_kg: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          kind: Database['public']['Enums']['goal_kind'];
          target_weight_kg?: number | null;
          updated_at?: string;
          user_id: string;
          weekly_pace_kg?: number | null;
        };
        Update: {
          created_at?: string;
          kind?: Database['public']['Enums']['goal_kind'];
          target_weight_kg?: number | null;
          updated_at?: string;
          user_id?: string;
          weekly_pace_kg?: number | null;
        };
        Relationships: [];
      };
      health_app_consent_withdrawals: {
        Row: {
          id: number;
          user_id: string;
          withdrawn_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          user_id?: string;
          withdrawn_at?: string;
        };
        Update: {
          id?: never;
          user_id?: string;
          withdrawn_at?: string;
        };
        Relationships: [];
      };
      health_app_consents: {
        Row: {
          consent_version: string;
          granted_at: string;
          id: number;
          store: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          consent_version: string;
          granted_at?: string;
          id?: never;
          store: string;
          user_id?: string;
        };
        Update: {
          consent_version?: string;
          granted_at?: string;
          id?: never;
          store?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      health_data_consent_withdrawals: {
        Row: {
          id: number;
          user_id: string;
          withdrawn_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          user_id?: string;
          withdrawn_at?: string;
        };
        Update: {
          id?: never;
          user_id?: string;
          withdrawn_at?: string;
        };
        Relationships: [];
      };
      health_data_consents: {
        Row: {
          granted_at: string;
          id: number;
          policy_version: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          granted_at?: string;
          id?: never;
          policy_version: string;
          user_id: string;
        };
        Update: {
          granted_at?: string;
          id?: never;
          policy_version?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      high_fives: {
        Row: {
          created_at: string;
          entry_key: string;
          owner_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          entry_key: string;
          owner_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          entry_key?: string;
          owner_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      logged_sets: {
        Row: {
          done_at: string | null;
          exercise_id: string;
          exercise_position: number;
          id: number;
          log_id: number;
          meters: number | null;
          reps: number | null;
          seconds: number | null;
          set_position: number;
          superset: number | null;
          user_id: string;
          weight_kg: number | null;
        };
        ComputedFields: never;
        Insert: {
          done_at?: string | null;
          exercise_id: string;
          exercise_position: number;
          id?: never;
          log_id: number;
          meters?: number | null;
          reps?: number | null;
          seconds?: number | null;
          set_position: number;
          superset?: number | null;
          user_id: string;
          weight_kg?: number | null;
        };
        Update: {
          done_at?: string | null;
          exercise_id?: string;
          exercise_position?: number;
          id?: never;
          log_id?: number;
          meters?: number | null;
          reps?: number | null;
          seconds?: number | null;
          set_position?: number;
          superset?: number | null;
          user_id?: string;
          weight_kg?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'logged_sets_exercise_id_fkey';
            columns: ['exercise_id'];
            isOneToOne: false;
            referencedRelation: 'exercises';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'logged_sets_log_id_fkey';
            columns: ['log_id'];
            isOneToOne: false;
            referencedRelation: 'workout_log_summaries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'logged_sets_log_id_fkey';
            columns: ['log_id'];
            isOneToOne: false;
            referencedRelation: 'workout_logs';
            referencedColumns: ['id'];
          },
        ];
      };
      meal_entries: {
        Row: {
          assistant_client_id: string | null;
          carbs_g: number | null;
          carbs_per_100g: number;
          created_at: string;
          custom_food_id: number | null;
          day: string;
          fat_g: number | null;
          fat_per_100g: number;
          food_id: string | null;
          grams: number;
          id: number;
          kcal: number | null;
          kcal_per_100g: number;
          meal: Database['public']['Enums']['meal'];
          portion_count: number | null;
          portion_unit: Database['public']['Enums']['portion_unit'] | null;
          protein_g: number | null;
          protein_per_100g: number;
          recipe_id: number | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          assistant_client_id?: string | null;
          carbs_g?: never;
          carbs_per_100g?: number;
          created_at?: string;
          custom_food_id?: number | null;
          day: string;
          fat_g?: never;
          fat_per_100g?: number;
          food_id?: string | null;
          grams: number;
          id?: never;
          kcal?: never;
          kcal_per_100g?: number;
          meal: Database['public']['Enums']['meal'];
          portion_count?: number | null;
          portion_unit?: Database['public']['Enums']['portion_unit'] | null;
          protein_g?: never;
          protein_per_100g?: number;
          recipe_id?: number | null;
          user_id?: string;
        };
        Update: {
          assistant_client_id?: string | null;
          carbs_g?: never;
          carbs_per_100g?: number;
          created_at?: string;
          custom_food_id?: number | null;
          day?: string;
          fat_g?: never;
          fat_per_100g?: number;
          food_id?: string | null;
          grams?: number;
          id?: never;
          kcal?: never;
          kcal_per_100g?: number;
          meal?: Database['public']['Enums']['meal'];
          portion_count?: number | null;
          portion_unit?: Database['public']['Enums']['portion_unit'] | null;
          protein_g?: never;
          protein_per_100g?: number;
          recipe_id?: number | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'meal_entries_custom_food_id_fkey';
            columns: ['custom_food_id'];
            isOneToOne: false;
            referencedRelation: 'custom_foods';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meal_entries_food_id_fkey';
            columns: ['food_id'];
            isOneToOne: false;
            referencedRelation: 'foods';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meal_entries_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipe_values';
            referencedColumns: ['recipe_id'];
          },
          {
            foreignKeyName: 'meal_entries_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
        ];
      };
      outside_workouts: {
        Row: {
          active_kcal: number | null;
          activity: string;
          ended_at: string;
          heart_rate_avg: number | null;
          imported_at: string;
          source: string | null;
          source_id: string;
          started_at: string;
          started_on: string;
          store: Database['public']['Enums']['health_store'];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active_kcal?: number | null;
          activity: string;
          ended_at: string;
          heart_rate_avg?: number | null;
          imported_at?: string;
          source?: string | null;
          source_id: string;
          started_at: string;
          started_on: string;
          store: Database['public']['Enums']['health_store'];
          user_id: string;
        };
        Update: {
          active_kcal?: number | null;
          activity?: string;
          ended_at?: string;
          heart_rate_avg?: number | null;
          imported_at?: string;
          source?: string | null;
          source_id?: string;
          started_at?: string;
          started_on?: string;
          store?: Database['public']['Enums']['health_store'];
          user_id?: string;
        };
        Relationships: [];
      };
      own_nutrition_targets: {
        Row: {
          assistant_client_id: string | null;
          calories: number;
          carbs_g: number;
          fat_g: number;
          in_use: boolean;
          protein_g: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          assistant_client_id?: string | null;
          calories: number;
          carbs_g: number;
          fat_g: number;
          in_use?: boolean;
          protein_g: number;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          assistant_client_id?: string | null;
          calories?: number;
          carbs_g?: number;
          fat_g?: number;
          in_use?: boolean;
          protein_g?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      password_changes: {
        Row: {
          changed_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          changed_at?: string;
          user_id: string;
        };
        Update: {
          changed_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      plan_slot_exercises: {
        Row: {
          exercise_id: string;
          min_experience: Database['public']['Enums']['experience'];
          priority: number;
          requires: Database['public']['Enums']['training_setup'];
          slot: Database['public']['Enums']['plan_slot'];
        };
        ComputedFields: never;
        Insert: {
          exercise_id: string;
          min_experience: Database['public']['Enums']['experience'];
          priority: number;
          requires: Database['public']['Enums']['training_setup'];
          slot: Database['public']['Enums']['plan_slot'];
        };
        Update: {
          exercise_id?: string;
          min_experience?: Database['public']['Enums']['experience'];
          priority?: number;
          requires?: Database['public']['Enums']['training_setup'];
          slot?: Database['public']['Enums']['plan_slot'];
        };
        Relationships: [
          {
            foreignKeyName: 'plan_slot_exercises_exercise_id_fkey';
            columns: ['exercise_id'];
            isOneToOne: false;
            referencedRelation: 'exercises';
            referencedColumns: ['id'];
          },
        ];
      };
      planned_days: {
        Row: {
          day: string;
          id: number;
          name: string | null;
          type: Database['public']['Enums']['workout_type'] | null;
          user_id: string;
          workout_id: number;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          id?: never;
          name?: string | null;
          type?: Database['public']['Enums']['workout_type'] | null;
          user_id: string;
          workout_id: number;
        };
        Update: {
          day?: string;
          id?: never;
          name?: string | null;
          type?: Database['public']['Enums']['workout_type'] | null;
          user_id?: string;
          workout_id?: number;
        };
        Relationships: [];
      };
      planned_days_kept: {
        Row: {
          started_on: string | null;
          through: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          started_on?: string | null;
          through: string;
          user_id: string;
        };
        Update: {
          started_on?: string | null;
          through?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      plans: {
        Row: {
          added_alternatives: number | null;
          archive: boolean;
          budget_usd: number;
          exercises: number;
          plan: Database['public']['Enums']['plan'];
          versions: number;
          weekly_budget_usd: number | null;
          weekly_free_usd: number | null;
          weekly_photos: number | null;
          workouts: number;
        };
        ComputedFields: never;
        Insert: {
          added_alternatives?: number | null;
          archive: boolean;
          budget_usd: number;
          exercises: number;
          plan: Database['public']['Enums']['plan'];
          versions: number;
          weekly_budget_usd?: number | null;
          weekly_free_usd?: number | null;
          weekly_photos?: number | null;
          workouts: number;
        };
        Update: {
          added_alternatives?: number | null;
          archive?: boolean;
          budget_usd?: number;
          exercises?: number;
          plan?: Database['public']['Enums']['plan'];
          versions?: number;
          weekly_budget_usd?: number | null;
          weekly_free_usd?: number | null;
          weekly_photos?: number | null;
          workouts?: number;
        };
        Relationships: [];
      };
      profile_removals: {
        Row: {
          created_at: string;
          id: number;
          note: string | null;
          parts: string[];
          photo_path: string | null;
          reason: Database['public']['Enums']['profile_report_reason'];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          note?: string | null;
          parts: string[];
          photo_path?: string | null;
          reason: Database['public']['Enums']['profile_report_reason'];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          note?: string | null;
          parts?: string[];
          photo_path?: string | null;
          reason?: Database['public']['Enums']['profile_report_reason'];
          user_id?: string;
        };
        Relationships: [];
      };
      profile_reports: {
        Row: {
          about: string | null;
          created_at: string;
          id: number;
          name: string | null;
          photo_path: string | null;
          reason: Database['public']['Enums']['profile_report_reason'];
          reported_id: string;
          user_id: string | null;
          username: string | null;
        };
        ComputedFields: never;
        Insert: {
          about?: string | null;
          created_at?: string;
          id?: never;
          name?: string | null;
          photo_path?: string | null;
          reason: Database['public']['Enums']['profile_report_reason'];
          reported_id: string;
          user_id?: string | null;
          username?: string | null;
        };
        Update: {
          about?: string | null;
          created_at?: string;
          id?: never;
          name?: string | null;
          photo_path?: string | null;
          reason?: Database['public']['Enums']['profile_report_reason'];
          reported_id?: string;
          user_id?: string | null;
          username?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          activity_level: Database['public']['Enums']['activity_level'];
          birth_year: number;
          coach_saves_notes: boolean;
          created_at: string;
          display_name: string | null;
          experience: Database['public']['Enums']['experience'];
          height_cm: number;
          height_unit: Database['public']['Enums']['height_unit'];
          onboarding_completed_at: string | null;
          pregnant_or_breastfeeding: boolean;
          session_minutes: number;
          sex: Database['public']['Enums']['sex'];
          training_days: number[];
          training_setup: Database['public']['Enums']['training_setup'];
          updated_at: string;
          user_id: string;
          water_goal_ml: number;
          weight_unit: Database['public']['Enums']['weight_unit'];
          calorie_floor: number | null;
        };
        ComputedFields: 'calorie_floor';
        Insert: {
          activity_level: Database['public']['Enums']['activity_level'];
          birth_year: number;
          coach_saves_notes?: boolean;
          created_at?: string;
          display_name?: string | null;
          experience: Database['public']['Enums']['experience'];
          height_cm: number;
          height_unit: Database['public']['Enums']['height_unit'];
          onboarding_completed_at?: string | null;
          pregnant_or_breastfeeding?: boolean;
          session_minutes: number;
          sex: Database['public']['Enums']['sex'];
          training_days: number[];
          training_setup: Database['public']['Enums']['training_setup'];
          updated_at?: string;
          user_id: string;
          water_goal_ml?: number;
          weight_unit: Database['public']['Enums']['weight_unit'];
        };
        Update: {
          activity_level?: Database['public']['Enums']['activity_level'];
          birth_year?: number;
          coach_saves_notes?: boolean;
          created_at?: string;
          display_name?: string | null;
          experience?: Database['public']['Enums']['experience'];
          height_cm?: number;
          height_unit?: Database['public']['Enums']['height_unit'];
          onboarding_completed_at?: string | null;
          pregnant_or_breastfeeding?: boolean;
          session_minutes?: number;
          sex?: Database['public']['Enums']['sex'];
          training_days?: number[];
          training_setup?: Database['public']['Enums']['training_setup'];
          updated_at?: string;
          user_id?: string;
          water_goal_ml?: number;
          weight_unit?: Database['public']['Enums']['weight_unit'];
        };
        Relationships: [];
      };
      recipe_ingredients: {
        Row: {
          custom_food_id: number | null;
          food_id: string | null;
          grams: number;
          portion_count: number | null;
          portion_unit: Database['public']['Enums']['portion_unit'] | null;
          position: number;
          recipe_id: number;
        };
        ComputedFields: never;
        Insert: {
          custom_food_id?: number | null;
          food_id?: string | null;
          grams: number;
          portion_count?: number | null;
          portion_unit?: Database['public']['Enums']['portion_unit'] | null;
          position: number;
          recipe_id: number;
        };
        Update: {
          custom_food_id?: number | null;
          food_id?: string | null;
          grams?: number;
          portion_count?: number | null;
          portion_unit?: Database['public']['Enums']['portion_unit'] | null;
          position?: number;
          recipe_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'recipe_ingredients_custom_food_id_fkey';
            columns: ['custom_food_id'];
            isOneToOne: false;
            referencedRelation: 'custom_foods';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recipe_ingredients_food_id_fkey';
            columns: ['food_id'];
            isOneToOne: false;
            referencedRelation: 'foods';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recipe_ingredients_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipe_values';
            referencedColumns: ['recipe_id'];
          },
          {
            foreignKeyName: 'recipe_ingredients_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
        ];
      };
      recipes: {
        Row: {
          archived_at: string | null;
          created_at: string;
          id: number;
          name: string;
          serving_unit: Database['public']['Enums']['portion_unit'];
          servings: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          id?: never;
          name: string;
          serving_unit: Database['public']['Enums']['portion_unit'];
          servings: number;
          user_id?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          id?: never;
          name?: string;
          serving_unit?: Database['public']['Enums']['portion_unit'];
          servings?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      removed_meal_entries: {
        Row: {
          carbs_per_100g: number;
          created_at: string;
          custom_food_id: number | null;
          day: string;
          fat_per_100g: number;
          food_id: string | null;
          grams: number;
          id: number;
          kcal_per_100g: number;
          meal: Database['public']['Enums']['meal'];
          portion_count: number | null;
          portion_unit: Database['public']['Enums']['portion_unit'] | null;
          protein_per_100g: number;
          recipe_id: number | null;
          removed_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          carbs_per_100g: number;
          created_at: string;
          custom_food_id?: number | null;
          day: string;
          fat_per_100g: number;
          food_id?: string | null;
          grams: number;
          id: number;
          kcal_per_100g: number;
          meal: Database['public']['Enums']['meal'];
          portion_count?: number | null;
          portion_unit?: Database['public']['Enums']['portion_unit'] | null;
          protein_per_100g: number;
          recipe_id?: number | null;
          removed_at?: string;
          user_id: string;
        };
        Update: {
          carbs_per_100g?: number;
          created_at?: string;
          custom_food_id?: number | null;
          day?: string;
          fat_per_100g?: number;
          food_id?: string | null;
          grams?: number;
          id?: number;
          kcal_per_100g?: number;
          meal?: Database['public']['Enums']['meal'];
          portion_count?: number | null;
          portion_unit?: Database['public']['Enums']['portion_unit'] | null;
          protein_per_100g?: number;
          recipe_id?: number | null;
          removed_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'removed_meal_entries_custom_food_id_fkey';
            columns: ['custom_food_id'];
            isOneToOne: false;
            referencedRelation: 'custom_foods';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'removed_meal_entries_food_id_fkey';
            columns: ['food_id'];
            isOneToOne: false;
            referencedRelation: 'foods';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'removed_meal_entries_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipe_values';
            referencedColumns: ['recipe_id'];
          },
          {
            foreignKeyName: 'removed_meal_entries_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
        ];
      };
      share_defaults: {
        Row: {
          created_at: string;
          scope: Database['public']['Enums']['share_scope'];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          scope: Database['public']['Enums']['share_scope'];
          user_id: string;
        };
        Update: {
          created_at?: string;
          scope?: Database['public']['Enums']['share_scope'];
          user_id?: string;
        };
        Relationships: [];
      };
      share_exceptions: {
        Row: {
          created_at: string;
          friend_id: string;
          scope: Database['public']['Enums']['share_scope'];
          shared: boolean;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          friend_id: string;
          scope: Database['public']['Enums']['share_scope'];
          shared: boolean;
          user_id: string;
        };
        Update: {
          created_at?: string;
          friend_id?: string;
          scope?: Database['public']['Enums']['share_scope'];
          shared?: boolean;
          user_id?: string;
        };
        Relationships: [];
      };
      social_profiles: {
        Row: {
          about: string | null;
          created_at: string;
          photo_path: string | null;
          updated_at: string;
          user_id: string;
          username: string | null;
        };
        ComputedFields: never;
        Insert: {
          about?: string | null;
          created_at?: string;
          photo_path?: string | null;
          updated_at?: string;
          user_id?: string;
          username?: string | null;
        };
        Update: {
          about?: string | null;
          created_at?: string;
          photo_path?: string | null;
          updated_at?: string;
          user_id?: string;
          username?: string | null;
        };
        Relationships: [];
      };
      step_days: {
        Row: {
          day: string;
          steps: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          steps: number;
          user_id: string;
        };
        Update: {
          day?: string;
          steps?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      streak_days: {
        Row: {
          day: string;
          result: Database['public']['Enums']['streak_state'];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          result: Database['public']['Enums']['streak_state'];
          user_id: string;
        };
        Update: {
          day?: string;
          result?: Database['public']['Enums']['streak_state'];
          user_id?: string;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          billing: Database['public']['Enums']['billing_period'];
          period_end: string;
          period_start: string;
          plan: Database['public']['Enums']['plan'];
          source: Database['public']['Enums']['subscription_source'];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          billing: Database['public']['Enums']['billing_period'];
          period_end: string;
          period_start: string;
          plan: Database['public']['Enums']['plan'];
          source: Database['public']['Enums']['subscription_source'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          billing?: Database['public']['Enums']['billing_period'];
          period_end?: string;
          period_start?: string;
          plan?: Database['public']['Enums']['plan'];
          source?: Database['public']['Enums']['subscription_source'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      supported_app_versions: {
        Row: {
          lowest_version: string;
          platform: Database['public']['Enums']['app_platform'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          lowest_version: string;
          platform: Database['public']['Enums']['app_platform'];
          updated_at?: string;
        };
        Update: {
          lowest_version?: string;
          platform?: Database['public']['Enums']['app_platform'];
          updated_at?: string;
        };
        Relationships: [];
      };
      terms_acceptances: {
        Row: {
          accepted_at: string;
          id: number;
          terms_version: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string;
          id?: never;
          terms_version: string;
          user_id: string;
        };
        Update: {
          accepted_at?: string;
          id?: never;
          terms_version?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      trials: {
        Row: {
          channel: Database['public']['Enums']['trial_channel'];
          created_at: string;
          id: number;
          started_at: string;
          store_transaction: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          channel: Database['public']['Enums']['trial_channel'];
          created_at?: string;
          id?: never;
          started_at: string;
          store_transaction?: string | null;
          user_id: string;
        };
        Update: {
          channel?: Database['public']['Enums']['trial_channel'];
          created_at?: string;
          id?: never;
          started_at?: string;
          store_transaction?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      user_streaks: {
        Row: {
          answered_through: string | null;
          count: number | null;
          count_on: string | null;
          freezes: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          answered_through?: string | null;
          count?: number | null;
          count_on?: string | null;
          freezes?: number;
          user_id: string;
        };
        Update: {
          answered_through?: string | null;
          count?: number | null;
          count_on?: string | null;
          freezes?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      water_days: {
        Row: {
          day: string;
          ml: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          ml: number;
          user_id?: string;
        };
        Update: {
          day?: string;
          ml?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      weight_entries: {
        Row: {
          assistant_client_id: string | null;
          created_at: string;
          from_health: boolean;
          id: number;
          measured_on: string;
          source: string | null;
          user_id: string;
          weight_kg: number;
        };
        ComputedFields: never;
        Insert: {
          assistant_client_id?: string | null;
          created_at?: string;
          from_health?: boolean;
          id?: never;
          measured_on?: string;
          source?: string | null;
          user_id: string;
          weight_kg: number;
        };
        Update: {
          assistant_client_id?: string | null;
          created_at?: string;
          from_health?: boolean;
          id?: never;
          measured_on?: string;
          source?: string | null;
          user_id?: string;
          weight_kg?: number;
        };
        Relationships: [];
      };
      workout_alternatives: {
        Row: {
          exercises: Json | null;
          held: boolean;
          id: number;
          in_use: boolean;
          last_used_at: string | null;
          name: string | null;
          position: number;
          user_id: string;
          workout_id: number;
        };
        ComputedFields: never;
        Insert: {
          exercises?: Json | null;
          held?: boolean;
          id?: never;
          in_use?: never;
          last_used_at?: string | null;
          name?: string | null;
          position: number;
          user_id: string;
          workout_id: number;
        };
        Update: {
          exercises?: Json | null;
          held?: boolean;
          id?: never;
          in_use?: never;
          last_used_at?: string | null;
          name?: string | null;
          position?: number;
          user_id?: string;
          workout_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'workout_alternatives_workout_id_fkey';
            columns: ['workout_id'];
            isOneToOne: false;
            referencedRelation: 'workouts';
            referencedColumns: ['id'];
          },
        ];
      };
      workout_exercises: {
        Row: {
          exercise_id: string;
          id: number;
          position: number;
          rest_seconds: number;
          set_targets: Json | null;
          sets: number;
          slot: Database['public']['Enums']['plan_slot'] | null;
          superset: number | null;
          target_meters: number | null;
          target_reps_max: number | null;
          target_reps_min: number | null;
          target_seconds: number | null;
          user_id: string;
          workout_id: number;
        };
        ComputedFields: never;
        Insert: {
          exercise_id: string;
          id?: never;
          position: number;
          rest_seconds: number;
          set_targets?: Json | null;
          sets: number;
          slot?: Database['public']['Enums']['plan_slot'] | null;
          superset?: number | null;
          target_meters?: number | null;
          target_reps_max?: number | null;
          target_reps_min?: number | null;
          target_seconds?: number | null;
          user_id: string;
          workout_id: number;
        };
        Update: {
          exercise_id?: string;
          id?: never;
          position?: number;
          rest_seconds?: number;
          set_targets?: Json | null;
          sets?: number;
          slot?: Database['public']['Enums']['plan_slot'] | null;
          superset?: number | null;
          target_meters?: number | null;
          target_reps_max?: number | null;
          target_reps_min?: number | null;
          target_seconds?: number | null;
          user_id?: string;
          workout_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'workout_exercises_exercise_id_fkey';
            columns: ['exercise_id'];
            isOneToOne: false;
            referencedRelation: 'exercises';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'workout_exercises_workout_id_fkey';
            columns: ['workout_id'];
            isOneToOne: false;
            referencedRelation: 'workouts';
            referencedColumns: ['id'];
          },
        ];
      };
      workout_logs: {
        Row: {
          active_kcal: number | null;
          alternative_name: string | null;
          alternative_position: number | null;
          client_id: string | null;
          created_at: string;
          estimated_kcal: number | null;
          finished_at: string;
          health_source: string | null;
          heart_rate_avg: number | null;
          heart_rate_kcal: number | null;
          heart_rate_max: number | null;
          heart_rate_samples: number[] | null;
          id: number;
          name: string | null;
          planned_exercise_ids: string[] | null;
          planned_exercises: number | null;
          planned_sets: number | null;
          source_workout_id: number | null;
          started_at: string;
          started_on: string;
          type: Database['public']['Enums']['workout_type'] | null;
          user_id: string;
          workout_id: number | null;
        };
        ComputedFields: never;
        Insert: {
          active_kcal?: number | null;
          alternative_name?: string | null;
          alternative_position?: number | null;
          client_id?: string | null;
          created_at?: string;
          estimated_kcal?: number | null;
          finished_at: string;
          health_source?: string | null;
          heart_rate_avg?: number | null;
          heart_rate_kcal?: number | null;
          heart_rate_max?: number | null;
          heart_rate_samples?: number[] | null;
          id?: never;
          name?: string | null;
          planned_exercise_ids?: string[] | null;
          planned_exercises?: number | null;
          planned_sets?: number | null;
          source_workout_id?: number | null;
          started_at: string;
          started_on: string;
          type?: Database['public']['Enums']['workout_type'] | null;
          user_id: string;
          workout_id?: number | null;
        };
        Update: {
          active_kcal?: number | null;
          alternative_name?: string | null;
          alternative_position?: number | null;
          client_id?: string | null;
          created_at?: string;
          estimated_kcal?: number | null;
          finished_at?: string;
          health_source?: string | null;
          heart_rate_avg?: number | null;
          heart_rate_kcal?: number | null;
          heart_rate_max?: number | null;
          heart_rate_samples?: number[] | null;
          id?: never;
          name?: string | null;
          planned_exercise_ids?: string[] | null;
          planned_exercises?: number | null;
          planned_sets?: number | null;
          source_workout_id?: number | null;
          started_at?: string;
          started_on?: string;
          type?: Database['public']['Enums']['workout_type'] | null;
          user_id?: string;
          workout_id?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'workout_logs_workout_id_fkey';
            columns: ['workout_id'];
            isOneToOne: false;
            referencedRelation: 'workouts';
            referencedColumns: ['id'];
          },
        ];
      };
      workout_moves: {
        Row: {
          created_at: string;
          from_on: string;
          id: number;
          settled: boolean;
          to_on: string | null;
          user_id: string;
          workout_id: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          from_on: string;
          id?: never;
          settled?: boolean;
          to_on?: string | null;
          user_id: string;
          workout_id: number;
        };
        Update: {
          created_at?: string;
          from_on?: string;
          id?: never;
          settled?: boolean;
          to_on?: string | null;
          user_id?: string;
          workout_id?: number;
        };
        Relationships: [];
      };
      workouts: {
        Row: {
          active: boolean;
          assistant_client_id: string | null;
          created_at: string;
          estimated_minutes: number;
          held: boolean;
          held_at: string | null;
          id: number;
          name: string | null;
          type: Database['public']['Enums']['workout_type'] | null;
          user_id: string;
          weekdays: number[];
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          assistant_client_id?: string | null;
          created_at?: string;
          estimated_minutes: number;
          held?: boolean;
          held_at?: string | null;
          id?: never;
          name?: string | null;
          type?: Database['public']['Enums']['workout_type'] | null;
          user_id: string;
          weekdays?: number[];
        };
        Update: {
          active?: boolean;
          assistant_client_id?: string | null;
          created_at?: string;
          estimated_minutes?: number;
          held?: boolean;
          held_at?: string | null;
          id?: never;
          name?: string | null;
          type?: Database['public']['Enums']['workout_type'] | null;
          user_id?: string;
          weekdays?: number[];
        };
        Relationships: [];
      };
    };
    Views: {
      ai_call_outcomes: {
        Row: {
          calls: number | null;
          cost_usd: number | null;
          day: string | null;
          feature: Database['public']['Enums']['ai_feature'];
          model: string;
          outcome: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      outside_workout_list: {
        Row: {
          active_kcal: number | null;
          activity: string;
          ended_at: string;
          heart_rate_avg: number | null;
          source: string | null;
          source_id: string;
          started_at: string;
          started_on: string;
          store: Database['public']['Enums']['health_store'];
        };
        ComputedFields: never;
        Insert: {
          active_kcal?: number | null;
          activity?: string | null;
          ended_at?: string | null;
          heart_rate_avg?: number | null;
          source?: string | null;
          source_id?: string | null;
          started_at?: string | null;
          started_on?: string | null;
          store?: Database['public']['Enums']['health_store'] | null;
        };
        Update: {
          active_kcal?: number | null;
          activity?: string | null;
          ended_at?: string | null;
          heart_rate_avg?: number | null;
          source?: string | null;
          source_id?: string | null;
          started_at?: string | null;
          started_on?: string | null;
          store?: Database['public']['Enums']['health_store'] | null;
        };
        Relationships: [];
      };
      recipe_values: {
        Row: {
          carbs_g: number | null;
          fat_g: number | null;
          grams: number | null;
          kcal: number | null;
          protein_g: number | null;
          recipe_id: number;
          serving_grams: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      workout_log_summaries: {
        Row: {
          active_kcal: number | null;
          alternative_name: string | null;
          alternative_position: number | null;
          estimated_kcal: number | null;
          exercises: number | null;
          finished_at: string;
          health_source: string | null;
          heart_rate_avg: number | null;
          heart_rate_max: number | null;
          id: number;
          kcal: number | null;
          kcal_source: Database['public']['Enums']['kcal_source'] | null;
          kilograms: number | null;
          name: string | null;
          planned_exercise_ids: string[] | null;
          planned_exercises: number | null;
          planned_sets: number | null;
          sets: number | null;
          started_at: string;
          type: Database['public']['Enums']['workout_type'] | null;
          workout_id: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'workout_logs_workout_id_fkey';
            columns: ['workout_id'];
            isOneToOne: false;
            referencedRelation: 'workouts';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Functions: {
      accept_friend_request: { Args: { requester: string }; Returns: boolean };
      accept_terms: { Args: { terms_version: string }; Returns: undefined };
      account_deletion_tries_since: {
        Args: { p_kind: string; p_since: string; p_user: string };
        Returns: number;
      };
      account_deletion_user: { Args: { p_token_hash: string }; Returns: string };
      account_has_password: { Args: Record<PropertyKey, never>; Returns: boolean };
      achievable_weekly_pace_kg: {
        Args: {
          activity_level: Database['public']['Enums']['activity_level'];
          age: number;
          goal: Database['public']['Enums']['goal_kind'];
          height_cm: number;
          pregnant_or_breastfeeding?: boolean;
          sex: Database['public']['Enums']['sex'];
          target_weight_kg?: number;
          training_days_per_week: number;
          weekly_pace_kg?: number;
          weight_kg: number;
        };
        Returns: number;
      };
      add_assistant_consent: {
        Args: { client_id: string; granted_at: string; user_id: string };
        Returns: undefined;
      };
      add_assistant_consent_withdrawal: {
        Args: { client_id: string; user_id: string; withdrawn_at: string };
        Returns: undefined;
      };
      add_coach_meal_card: {
        Args: {
          day: string;
          items: Json;
          meal: Database['public']['Enums']['meal'];
          thread_id: number;
        };
        Returns: number;
      };
      add_water: { Args: { amount_ml: number; on_day: string }; Returns: number };
      add_workout_alternative: {
        Args: {
          exercises?: Json;
          name?: string;
          source_alternative_id?: number;
          today: string;
          workout_id: number;
        };
        Returns: number;
      };
      added_alternative_count: { Args: { user_id: string }; Returns: number };
      age_in_years: { Args: { birth_year: number }; Returns: number };
      ai_access: {
        Args: { feature?: Database['public']['Enums']['ai_feature'] };
        Returns: Database['public']['CompositeTypes']['ai_access'];
        SetofOptions: {
          from: '*';
          to: 'ai_access';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      ai_call_refusal: {
        Args: {
          budget_usd: number;
          by_count: boolean;
          input_tokens: number;
          limits: Omit<
            Database['public']['Tables']['ai_feature_limits']['Row'],
            Database['public']['Tables']['ai_feature_limits']['ComputedFields']
          >;
          other_used_usd: number;
          price: Omit<
            Database['public']['Tables']['ai_model_prices']['Row'],
            Database['public']['Tables']['ai_model_prices']['ComputedFields']
          >;
        };
        Returns: Database['public']['Enums']['ai_access_reason'];
      };
      ai_consent_is_current: { Args: { user_id: string }; Returns: boolean };
      ai_cost: {
        Args: {
          cached_input_tokens: number;
          input_tokens: number;
          output_tokens: number;
          price: Omit<
            Database['public']['Tables']['ai_model_prices']['Row'],
            Database['public']['Tables']['ai_model_prices']['ComputedFields']
          >;
        };
        Returns: number;
      };
      ai_counted_feature: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['Enums']['ai_feature'];
      };
      ai_model_price: {
        Args: { at: string; model: string };
        Returns: {
          cached_input_usd: number;
          input_usd: number;
          model: string;
          output_usd: number;
          valid_from: string;
        };
        SetofOptions: {
          from: '*';
          to: 'ai_model_prices';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      ai_month_spend_usd: { Args: Record<PropertyKey, never>; Returns: number };
      ai_spend_paused: { Args: { spend?: number }; Returns: boolean };
      ai_spend_status: {
        Args: Record<PropertyKey, never>;
        Returns: {
          alert_percent: number;
          healthy: boolean;
          paused: boolean;
          used_percent: number;
        }[];
      };
      ai_windows: {
        Args: { user_id: string };
        Returns: Database['public']['CompositeTypes']['ai_windows'];
        SetofOptions: {
          from: '*';
          to: 'ai_windows';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      alternative_in_use: { Args: { state: Json }; Returns: number };
      answer_breaks_through: { Args: { through: string; today: string }; Returns: string };
      answer_streak_break: { Args: { today: string; use_freezes: boolean }; Returns: undefined };
      app_requirements: {
        Args: { app_version: string; platform: Database['public']['Enums']['app_platform'] };
        Returns: Json;
      };
      app_version_supported: { Args: { app_version: string; platform: string }; Returns: boolean };
      apply_alternative_limits: {
        Args: {
          limits: Omit<
            Database['public']['Tables']['plans']['Row'],
            Database['public']['Tables']['plans']['ComputedFields']
          >;
          owner: string;
        };
        Returns: undefined;
      };
      apply_assistant_change: {
        Args: {
          change: Json;
          kind: Database['public']['Enums']['coach_proposal_kind'];
          today: string;
        };
        Returns: undefined;
      };
      apply_changed_plan_limits: { Args: Record<PropertyKey, never>; Returns: undefined };
      apply_coach_change: {
        Args: {
          change: Json;
          kind: Database['public']['Enums']['coach_proposal_kind'];
          today: string;
        };
        Returns: undefined;
      };
      apply_food_log_change: { Args: { change: Json }; Returns: undefined };
      apply_plan_limits: { Args: { owner: string }; Returns: undefined };
      apply_store_plan: {
        Args: {
          billing: Database['public']['Enums']['billing_period'];
          ends: string;
          plan: Database['public']['Enums']['plan'];
          starts: string;
          user_id: string;
        };
        Returns: boolean;
      };
      apply_workout_limits: {
        Args: {
          limits: Omit<
            Database['public']['Tables']['plans']['Row'],
            Database['public']['Tables']['plans']['ComputedFields']
          >;
          owner: string;
        };
        Returns: undefined;
      };
      archive_exercise: { Args: { archived: boolean; exercise_id: string }; Returns: undefined };
      are_friends: { Args: { a: string; b: string }; Returns: boolean };
      assert_device_today: { Args: { today: string }; Returns: undefined };
      assistant_client_name: { Args: { client_id: string }; Returns: string };
      assistant_consent_version: { Args: Record<PropertyKey, never>; Returns: string };
      block_user: { Args: { blocked: string }; Returns: undefined };
      body_fat_days: {
        Args: { from_day: string; to_day: string };
        Returns: {
          day: string;
          estimated: boolean;
          value: number;
        }[];
      };
      body_fat_on_days: {
        Args: { from_day: string; lengths: Json; to_day: string };
        Returns: {
          day: string;
          estimated: boolean;
          value: number;
        }[];
      };
      body_fat_preview: {
        Args: { day: string; lengths: Json };
        Returns: {
          estimated: boolean;
          value: number;
        }[];
      };
      budget_period: {
        Args: {
          at: string;
          billing: Database['public']['Enums']['billing_period'];
          ends: string;
          starts: string;
        };
        Returns: unknown;
      };
      calculate_nutrition_targets: {
        Args: {
          activity_level: Database['public']['Enums']['activity_level'];
          age: number;
          goal: Database['public']['Enums']['goal_kind'];
          height_cm: number;
          pregnant_or_breastfeeding?: boolean;
          sex: Database['public']['Enums']['sex'];
          target_weight_kg?: number;
          training_days_per_week: number;
          weekly_pace_kg?: number;
          weight_kg: number;
        };
        Returns: Database['public']['CompositeTypes']['nutrition_targets'];
        SetofOptions: {
          from: '*';
          to: 'nutrition_targets';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      calculated_nutrition_targets: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['CompositeTypes']['nutrition_targets'];
        SetofOptions: {
          from: '*';
          to: 'nutrition_targets';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      calculated_nutrition_targets_of: {
        Args: { owner: string };
        Returns: Database['public']['CompositeTypes']['nutrition_targets'];
        SetofOptions: {
          from: '*';
          to: 'nutrition_targets';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      call_scheduled_function: {
        Args: { p_body?: Json; p_name: string; p_timeout_ms?: number };
        Returns: number;
      };
      calorie_floor:
        | {
            Args: {
              profile: Omit<
                Database['public']['Tables']['profiles']['Row'],
                Database['public']['Tables']['profiles']['ComputedFields']
              >;
            };
            Returns: number;
          }
        | { Args: { sex: Database['public']['Enums']['sex'] }; Returns: number };
      calorie_floor_of: { Args: { user_id: string }; Returns: number };
      calories_count: { Args: { kcal: number; target: number }; Returns: boolean };
      can_be_logged: {
        Args: { custom_food_id: number; food_id: string; recipe_id: number };
        Returns: boolean;
      };
      can_see_profile: { Args: { owner: string }; Returns: boolean };
      can_upload_exercise_photo: { Args: Record<PropertyKey, never>; Returns: boolean };
      can_upload_profile_photo: { Args: Record<PropertyKey, never>; Returns: boolean };
      cancel_friend_request: { Args: { friend: string }; Returns: undefined };
      card_alternative: { Args: { alternative: Json }; Returns: Json };
      change_workout: {
        Args: { change: Json; today: string; workout_id: number };
        Returns: number;
      };
      changed_workout: { Args: { change: Json; workout: Json }; Returns: Json };
      check_account_deletion_code: {
        Args: { p_code_hash: string; p_user: string };
        Returns: string;
      };
      check_app_version: { Args: Record<PropertyKey, never>; Returns: undefined };
      check_coach_foods: { Args: { foods: Json }; Returns: undefined };
      check_coach_targets: { Args: { change: Json }; Returns: undefined };
      check_food_log_days: { Args: { entries: Json }; Returns: undefined };
      check_set_targets: { Args: { items: Json }; Returns: undefined };
      check_sets: { Args: { log: Json }; Returns: undefined };
      check_superset_numbers: { Args: { exercises: Json }; Returns: undefined };
      check_supersets: { Args: { exercises: Json }; Returns: undefined };
      checked_coach_change: {
        Args: {
          change: Json;
          kind: Database['public']['Enums']['coach_proposal_kind'];
          thread_id: number;
          today: string;
        };
        Returns: Json;
      };
      choose_what_stays: {
        Args: { alternatives: number[]; today: string; workouts: number[] };
        Returns: undefined;
      };
      clear_own_nutrition_targets: { Args: { today: string }; Returns: undefined };
      coach_alternatives_state: { Args: { workout_id: number }; Returns: Json };
      coach_favourites_change: { Args: { change: Json }; Returns: Json };
      coach_favourites_state: { Args: { change: Json }; Returns: Json };
      coach_meal_card_entries: { Args: { entry_ids: number[] }; Returns: Json };
      coach_meal_card_foods: { Args: { food_ids: number[] }; Returns: Json };
      coach_media_purge_stalled: { Args: Record<PropertyKey, never>; Returns: boolean };
      coach_media_purge_status: {
        Args: Record<PropertyKey, never>;
        Returns: {
          failed_responses: number;
          failed_statuses: number[];
          healthy: boolean;
          latest_status: number;
          oldest_queued_minutes: number;
          queued: number;
          responses: number;
        }[];
      };
      coach_message_photos: { Args: { content: Json }; Returns: number };
      coach_message_text: { Args: { content: Json }; Returns: string };
      coach_message_voice: { Args: { content: Json }; Returns: boolean };
      coach_proposal_state: {
        Args: { change: Json; kind: Database['public']['Enums']['coach_proposal_kind'] };
        Returns: Json;
      };
      coach_proposal_workout_ids: {
        Args: { change: Json; kind: Database['public']['Enums']['coach_proposal_kind'] };
        Returns: number[];
      };
      coach_recipe_change: { Args: { change: Json }; Returns: Json };
      coach_recipe_of: { Args: { recipe_id: number }; Returns: Json };
      coach_recipe_state: { Args: { change: Json }; Returns: Json };
      coach_thread_title: { Args: { message: string }; Returns: string };
      complete_onboarding: { Args: { answers: Json; plan: Json }; Returns: undefined };
      copy_meal_entries: {
        Args: { entry_ids: number[]; to_day: string; to_meal: Database['public']['Enums']['meal'] };
        Returns: number;
      };
      count_ai_call: {
        Args: { call_id: string; input_tokens: number };
        Returns: Database['public']['CompositeTypes']['ai_call'];
        SetofOptions: {
          from: '*';
          to: 'ai_call';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      count_auth_emails: { Args: { p_addresses: string[]; p_user_id: string }; Returns: number[] };
      count_contact_message: {
        Args: { p_email: string; p_ip_hash?: string; p_user_id?: string };
        Returns: number;
      };
      counted_workouts: { Args: { user_id: string }; Returns: number };
      counts_on_plan: {
        Args: {
          limits: Omit<
            Database['public']['Tables']['plans']['Row'],
            Database['public']['Tables']['plans']['ComputedFields']
          >;
          workout: Omit<
            Database['public']['Tables']['workouts']['Row'],
            Database['public']['Tables']['workouts']['ComputedFields']
          >;
        };
        Returns: boolean;
      };
      create_exercise: { Args: { exercise: Json }; Returns: string };
      current_agreement: {
        Args: { agreement: Database['public']['Enums']['agreement'] };
        Returns: {
          agreement: Database['public']['Enums']['agreement'];
          applies_at: string;
          summary: NonNullable<Json>;
          version: string;
        }[];
        SetofOptions: {
          from: '*';
          to: 'agreement_versions';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      custom_access_token_hook: { Args: { event: Json }; Returns: Json };
      custom_exercise_fields: {
        Args: { exercise: Json };
        Returns: {
          equipment: Database['public']['Enums']['equipment'];
          image_paths: string[];
          instructions: string[];
          level: Database['public']['Enums']['exercise_level'];
          metrics: Database['public']['Enums']['exercise_metric'][];
          name: string;
          primary_muscles: Database['public']['Enums']['muscle'][];
          secondary_muscles: Database['public']['Enums']['muscle'][];
        }[];
      };
      custom_exercise_limit: { Args: Record<PropertyKey, never>; Returns: number };
      data_export_link_user: { Args: { p_token_hash: string }; Returns: string };
      day_calories: {
        Args: { from_day: string; to_day: string };
        Returns: {
          carbs_g: number;
          day: string;
          entries: number;
          fat_g: number;
          kcal: number;
          protein_g: number;
        }[];
      };
      day_nutrition: {
        Args: { from_day: string; to_day: string; today: string };
        Returns: {
          carbs_g: number;
          day: string;
          entries: number;
          fat_g: number;
          kcal: number;
          kept_target: boolean;
          protein_g: number;
          target_calories: number;
          target_carbs_g: number;
          target_fat_g: number;
          target_protein_g: number;
        }[];
      };
      day_training: {
        Args: { from_day: string; to_day: string; today: string };
        Returns: {
          day: string;
          done: number;
          lifted_kg: number;
          minutes: number;
          missed: number;
        }[];
      };
      day_workouts: {
        Args: { from_day: string; to_day: string; today: string };
        Returns: {
          counts: boolean;
          day: string;
          done: boolean;
          name: string;
          skipped: boolean;
          type: Database['public']['Enums']['workout_type'];
          workout_id: number;
        }[];
      };
      decide_coach_proposal: {
        Args: {
          decision: Database['public']['Enums']['coach_proposal_decision'];
          proposal_id: number;
          today: string;
        };
        Returns: Database['public']['Enums']['coach_proposal_status'];
      };
      decline_friend_request: { Args: { requester: string }; Returns: undefined };
      delete_workout: { Args: { today: string; workout_id: number }; Returns: undefined };
      delete_workout_alternative: { Args: { alternative_id: number }; Returns: undefined };
      dev_set_plan: {
        Args: { plan: Database['public']['Enums']['plan'] };
        Returns: Database['public']['Enums']['plan'];
      };
      device_today_or_server: { Args: { sent: string }; Returns: string };
      done_at_within: {
        Args: { done_at: string; finished: string; started: string };
        Returns: string;
      };
      edit_exercise: { Args: { exercise: Json; exercise_id: string }; Returns: undefined };
      edit_workout_log: { Args: { log: Json; log_id: number }; Returns: undefined };
      edited_workout_exercises: { Args: { edit: Json; workout: Json }; Returns: Json };
      end_ai_consent: { Args: { user_id: string }; Returns: undefined };
      end_friends_sharing: { Args: { person: string }; Returns: undefined };
      end_friendship: { Args: { a: string; b: string }; Returns: undefined };
      end_health_app_consent: { Args: { user_id: string }; Returns: undefined };
      end_store_plan: { Args: { user_id: string }; Returns: boolean };
      exercise_bests: {
        Args: { exercise_ids: string[] };
        Returns: {
          exercise_id: string;
          kind: string;
          value: number;
        }[];
      };
      exercise_progress: {
        Args: { exercise_id: string };
        Returns: {
          best_pace: number;
          heaviest_kg: number;
          log_id: number;
          longest_meters: number;
          longest_seconds: number;
          most_reps: number;
          one_rep_max_kg: number;
          started_at: string;
          total_reps: number;
          total_seconds: number;
          volume_kg: number;
        }[];
      };
      exercise_records: {
        Args: { exercise_id: string };
        Returns: {
          achieved_at: string;
          exercise_position: number;
          kind: string;
          log_id: number;
          meters: number;
          reps: number;
          seconds: number;
          set_position: number;
          value: number;
          weight_kg: number;
        }[];
      };
      exercise_seconds: { Args: { exercise: Json }; Returns: number };
      expiring_coach_media: {
        Args: { p_limit: number };
        Returns: {
          message_id: number;
          path: string;
        }[];
      };
      export_buckets: { Args: Record<PropertyKey, never>; Returns: string[] };
      export_data_by_link: { Args: { p_token_hash: string }; Returns: Json };
      export_left_out: { Args: Record<PropertyKey, never>; Returns: string[] };
      export_left_out_buckets: { Args: Record<PropertyKey, never>; Returns: string[] };
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json };
      export_nested: { Args: Record<PropertyKey, never>; Returns: string[] };
      export_tables: {
        Args: Record<PropertyKey, never>;
        Returns: {
          name: string;
          order_by: string;
        }[];
      };
      export_user_data: { Args: { user_id: string }; Returns: Json };
      feed_entry: {
        Args: { at: string; details: Json; entry_key: string; owner: string };
        Returns: Json;
      };
      feed_summary: { Args: { today: string }; Returns: Json };
      first_day_of_break: { Args: { today: string }; Returns: string };
      fitted_food_values: {
        Args: {
          given_carbs_g: number;
          given_fat_g: number;
          given_kcal: number;
          given_protein_g: number;
        };
        Returns: Record<string, unknown>;
      };
      food_log_change: { Args: { change: Json }; Returns: Json };
      food_log_entries: { Args: { entry_ids: number[] }; Returns: Json };
      food_log_entry_ids: { Args: { change: Json }; Returns: number[] };
      food_name_key: { Args: { name: string }; Returns: string };
      food_name_pattern: { Args: { term: string }; Returns: string };
      food_search_term: { Args: { query: string }; Returns: string };
      forget_coach_media: { Args: { p_message_ids: number[] }; Returns: undefined };
      free_count_left: {
        Args: { windows: Database['public']['CompositeTypes']['ai_windows'] };
        Returns: number;
      };
      frequent_foods: {
        Args: { for_meal: Database['public']['Enums']['meal']; language: string };
        Returns: {
          carbs_g: number;
          custom_food_id: number;
          fat_g: number;
          food_id: string;
          grams: number;
          kcal: number;
          name: string;
          portion_count: number;
          portion_unit: Database['public']['Enums']['portion_unit'];
          protein_g: number;
          recipe_id: number;
          times: number;
        }[];
      };
      friend_card: { Args: { person: string; since: string }; Returns: Json };
      friend_entries: {
        Args: { caller_id: string };
        Returns: {
          arrived_at: string;
          at: string;
          details: Json;
          entry_key: string;
          owner_id: string;
        }[];
      };
      friend_profile: { Args: { friend: string; today: string }; Returns: Json };
      friends_caller: { Args: Record<PropertyKey, never>; Returns: string };
      friends_consent_given_at: { Args: { person: string }; Returns: string };
      friends_consent_version: { Args: Record<PropertyKey, never>; Returns: string };
      friends_feed: {
        Args: { before_at?: string; before_key?: string; page_size?: number };
        Returns: Json;
      };
      friends_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      give_friends_consent: { Args: Record<PropertyKey, never>; Returns: undefined };
      give_health_app_consent: {
        Args: { consent_version: string; store: string };
        Returns: undefined;
      };
      give_health_consent: { Args: { policy_version: string }; Returns: undefined };
      give_plan: {
        Args: {
          billing?: Database['public']['Enums']['billing_period'];
          email: string;
          ends: string;
          plan?: Database['public']['Enums']['plan'];
          starts: string;
        };
        Returns: string;
      };
      give_plan_by_hand: {
        Args: {
          billing: Database['public']['Enums']['billing_period'];
          ends: string;
          plan: Database['public']['Enums']['plan'];
          starts: string;
          user_id: string;
        };
        Returns: undefined;
      };
      guest_inactivity_period: { Args: Record<PropertyKey, never>; Returns: string };
      guest_still_inactive: { Args: { p_user: string }; Returns: boolean };
      has_ai_consent: { Args: { user_id: string }; Returns: boolean };
      has_health_app_consent: { Args: { user_id: string }; Returns: boolean };
      has_health_consent: { Args: { user_id: string }; Returns: boolean };
      has_no_duplicates: { Args: { items: number[] }; Returns: boolean };
      has_premium: { Args: Record<PropertyKey, never>; Returns: boolean };
      has_waiting_choices: { Args: { owner: string }; Returns: boolean };
      health_consent_withdrawn: { Args: { user_id: string }; Returns: boolean };
      health_source_name: { Args: { source: string }; Returns: string };
      heart_rate_kcal: {
        Args: {
          age: number;
          heart_rate: number;
          minutes: number;
          sex: Database['public']['Enums']['sex'];
          weight_kg: number;
        };
        Returns: number;
      };
      heart_rate_kcal_of: {
        Args: {
          average: number;
          log: Omit<
            Database['public']['Tables']['workout_logs']['Row'],
            Database['public']['Tables']['workout_logs']['ComputedFields']
          >;
        };
        Returns: number;
      };
      heart_rate_or_none: { Args: { heart_rate: number }; Returns: number };
      heart_rate_samples_of: {
        Args: { finished: string; samples: number[]; started: string };
        Returns: number[];
      };
      import_body_measurements: { Args: { measurements: Json; today: string }; Returns: number };
      import_outside_workouts: {
        Args: {
          health_store: Database['public']['Enums']['health_store'];
          since: string;
          today: string;
          until: string;
          workouts: Json;
        };
        Returns: number;
      };
      import_steps: { Args: { days: Json; today: string }; Returns: number };
      import_weights: { Args: { today: string; weights: Json }; Returns: number };
      in_grace: {
        Args: { windows: Database['public']['CompositeTypes']['ai_windows'] };
        Returns: boolean;
      };
      in_use_alternative: { Args: { state: Json }; Returns: Json };
      inactive_guest_overdue_before: { Args: Record<PropertyKey, never>; Returns: string };
      inactive_guest_removal_stalled: { Args: Record<PropertyKey, never>; Returns: boolean };
      inactive_guest_removal_status: {
        Args: Record<PropertyKey, never>;
        Returns: {
          healthy: boolean;
          latest_run_minutes: number;
          latest_run_status: string;
          overdue_guests: number;
        }[];
      };
      inactive_guests: { Args: { p_limit: number }; Returns: string[] };
      inactive_guests_since: { Args: { p_before: string; p_user?: string }; Returns: string[] };
      insert_workout_exercises: {
        Args: { items: Json; user_id: string; workout_id: number };
        Returns: undefined;
      };
      is_blocked_between: { Args: { a: string; b: string }; Returns: boolean };
      is_coach_food_ref: { Args: { ref: Json }; Returns: boolean };
      is_guest: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_held_workout: { Args: { workout_id: number }; Returns: boolean };
      is_loggable_day: { Args: { day: string }; Returns: boolean };
      is_own_coach_thread_message: {
        Args: { message_id: number; thread_id: number };
        Returns: boolean;
      };
      is_planned_by_weekdays: {
        Args: {
          day: string;
          workout: Omit<
            Database['public']['Tables']['workouts']['Row'],
            Database['public']['Tables']['workouts']['ComputedFields']
          >;
        };
        Returns: boolean;
      };
      is_whole_workout: { Args: { workout: Json }; Returns: boolean };
      keep_planned_days: { Args: { today: string }; Returns: undefined };
      keep_streak_days: { Args: { through: string; today: string }; Returns: string };
      keep_user_planned_days: { Args: { owner: string; through: string }; Returns: string };
      kept_through: { Args: { latest: string; owner: string }; Returns: string };
      last_day_closed_to_logging: { Args: Record<PropertyKey, never>; Returns: string };
      last_day_past_everywhere: { Args: Record<PropertyKey, never>; Returns: string };
      last_sets: {
        Args: { exercise_ids: string[] };
        Returns: {
          done_at: string | null;
          exercise_id: string;
          exercise_position: number;
          id: number;
          log_id: number;
          meters: number | null;
          reps: number | null;
          seconds: number | null;
          set_position: number;
          superset: number | null;
          user_id: string;
          weight_kg: number | null;
        }[];
        SetofOptions: {
          from: '*';
          to: 'logged_sets';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      list_favourite_foods: {
        Args: { language: string };
        Returns: {
          carbs_g: number;
          custom_food_id: number;
          fat_g: number;
          food_id: string;
          kcal: number;
          name: string;
          portion_grams: number;
          portion_unit: Database['public']['Enums']['portion_unit'];
          protein_g: number;
          recipe_id: number;
        }[];
      };
      list_recipes: {
        Args: Record<PropertyKey, never>;
        Returns: {
          carbs_g: number;
          custom_food_id: number;
          fat_g: number;
          food_id: string;
          kcal: number;
          name: string;
          portion_grams: number;
          portion_unit: Database['public']['Enums']['portion_unit'];
          protein_g: number;
          recipe_id: number;
        }[];
      };
      lock_ai_consent: { Args: { user_id: string }; Returns: undefined };
      lock_coach_recipes: { Args: { change: Json; user_id: string }; Returns: undefined };
      lock_health_consent: { Args: { user_id: string }; Returns: undefined };
      lock_own_alternative: {
        Args: { alternative_id: number };
        Returns: {
          exercises: Json | null;
          held: boolean;
          id: number;
          in_use: boolean;
          last_used_at: string | null;
          name: string | null;
          position: number;
          user_id: string;
          workout_id: number;
        };
        SetofOptions: {
          from: '*';
          to: 'workout_alternatives';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      lock_own_workout: { Args: { workout_id: number }; Returns: undefined };
      lock_pair: { Args: { a: string; b: string }; Returns: undefined };
      lock_planned_days: { Args: { owner: string }; Returns: undefined };
      lock_sharing: { Args: { person: string }; Returns: undefined };
      lock_user_limits: { Args: { user_id: string }; Returns: undefined };
      lock_user_streak: {
        Args: { today: string };
        Returns: {
          answered_through: string | null;
          count: number | null;
          count_on: string | null;
          freezes: number;
          user_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'user_streaks';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      log_coach_meal_card: {
        Args: { card_id: number; grams?: number[] };
        Returns: {
          created_at: string;
          day: string;
          entry_ids: number[] | null;
          food_ids: number[] | null;
          id: number;
          items: NonNullable<Json>;
          kcal: number | null;
          logged: Json | null;
          logged_at: string | null;
          meal: Database['public']['Enums']['meal'];
          status: Database['public']['Enums']['coach_meal_card_status'];
          thread_id: number;
          undone_at: string | null;
          user_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'coach_meal_cards';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      log_meal_estimate: {
        Args: { day: string; items: Json; meal: Database['public']['Enums']['meal'] };
        Returns: {
          created_food: boolean;
          custom_food_id: number;
          entry_id: number;
          kcal: number;
        }[];
      };
      log_weight: { Args: { day?: string; today: string; weight_kg: number }; Returns: undefined };
      log_workout: { Args: { log: Json }; Returns: number };
      loggable_foods: {
        Args: { language: string };
        Returns: {
          carbs_g: number;
          custom_food_id: number;
          fat_g: number;
          food_id: string;
          kcal: number;
          name: string;
          portion_grams: number;
          portion_unit: Database['public']['Enums']['portion_unit'];
          protein_g: number;
          recipe_id: number;
        }[];
      };
      logged_set_at: {
        Args: { exercise_id: string; log_id: number; set_position: number };
        Returns: {
          done_at: string | null;
          exercise_id: string;
          exercise_position: number;
          id: number;
          log_id: number;
          meters: number | null;
          reps: number | null;
          seconds: number | null;
          set_position: number;
          superset: number | null;
          user_id: string;
          weight_kg: number | null;
        };
        SetofOptions: {
          from: '*';
          to: 'logged_sets';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      make_friends: { Args: { a: string; b: string }; Returns: undefined };
      mark_feed_seen: { Args: Record<PropertyKey, never>; Returns: undefined };
      max_heart_rate: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bpm: number;
          measured: boolean;
        }[];
      };
      metric_target_kind: {
        Args: { metrics: Database['public']['Enums']['exercise_metric'][] };
        Returns: string;
      };
      metrics_valid: {
        Args: { metrics: Database['public']['Enums']['exercise_metric'][] };
        Returns: boolean;
      };
      move_fits: {
        Args: {
          from_on: string;
          on_day: string;
          source: Omit<
            Database['public']['Tables']['workouts']['Row'],
            Database['public']['Tables']['workouts']['ComputedFields']
          >;
          to_on: string;
        };
        Returns: boolean;
      };
      move_workout: {
        Args: { from_on: string; to_on: string; workout_id: number };
        Returns: undefined;
      };
      my_achievable_weekly_pace_kg: { Args: Record<PropertyKey, never>; Returns: number };
      my_coach_threads: {
        Args: { before_at?: string; before_id?: number; page_size?: number; search?: string };
        Returns: {
          expression: Database['public']['Enums']['bite_expression'];
          first_photos: number;
          first_voice: boolean;
          id: number;
          last_message: string;
          last_message_at: string;
          last_photos: number;
          last_voice: boolean;
          title: string;
        }[];
      };
      my_consents: {
        Args: Record<PropertyKey, never>;
        Returns: {
          ai_given_at: string;
          health_given_at: string;
        }[];
      };
      my_friend_code: { Args: Record<PropertyKey, never>; Returns: string };
      my_health_app_consent: { Args: Record<PropertyKey, never>; Returns: boolean };
      my_high_fives: { Args: { page_size?: number }; Returns: Json };
      my_latest_weight_kg: { Args: Record<PropertyKey, never>; Returns: number };
      my_nutrition_targets: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['CompositeTypes']['nutrition_targets'];
        SetofOptions: {
          from: '*';
          to: 'nutrition_targets';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      my_plan: { Args: Record<PropertyKey, never>; Returns: Database['public']['Enums']['plan'] };
      my_sharing: { Args: Record<PropertyKey, never>; Returns: Json };
      my_streak_states: {
        Args: { first_open: string; today: string };
        Returns: {
          day: string;
          state: Database['public']['Enums']['streak_state'];
        }[];
      };
      my_strength_kcal_per_minute: { Args: Record<PropertyKey, never>; Returns: number };
      navy_body_fat: {
        Args: {
          height_cm: number;
          hips_cm: number;
          neck_cm: number;
          sex: Database['public']['Enums']['sex'];
          waist_cm: number;
        };
        Returns: number;
      };
      new_account_deletion_code: {
        Args: { p_code_hash: string; p_email: string; p_user: string };
        Returns: string;
      };
      new_friend_code: { Args: Record<PropertyKey, never>; Returns: string };
      nutrition_targets_basis: {
        Args: Record<PropertyKey, never>;
        Returns: {
          activity_level: Database['public']['Enums']['activity_level'];
          calories: number;
          carbs_g: number;
          fat_g: number;
          goal: Database['public']['Enums']['goal_kind'];
          own: boolean;
          protein_g: number;
          target_weight_kg: number;
          weekly_pace_kg: number;
        }[];
      };
      nutrition_targets_of: {
        Args: { owner: string };
        Returns: Database['public']['CompositeTypes']['nutrition_targets'];
        SetofOptions: {
          from: '*';
          to: 'nutrition_targets';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      one_rep_max: { Args: { reps: number; weight_kg: number }; Returns: number };
      outside_workout_limit: { Args: Record<PropertyKey, never>; Returns: number };
      password_changed_lately: { Args: { p_user: string }; Returns: boolean };
      plan_by_weekdays: {
        Args: { from_day: string; owner: string; to_day: string };
        Returns: {
          day: string;
          name: string;
          type: Database['public']['Enums']['workout_type'];
          workout_id: number;
        }[];
      };
      plan_grace: { Args: Record<PropertyKey, never>; Returns: string };
      plan_limits: {
        Args: { user_id: string };
        Returns: {
          added_alternatives: number | null;
          archive: boolean;
          budget_usd: number;
          exercises: number;
          plan: Database['public']['Enums']['plan'];
          versions: number;
          weekly_budget_usd: number | null;
          weekly_free_usd: number | null;
          weekly_photos: number | null;
          workouts: number;
        };
        SetofOptions: {
          from: '*';
          to: 'plans';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      plan_numbers: {
        Args: Record<PropertyKey, never>;
        Returns: {
          added_alternatives: number;
          plan: Database['public']['Enums']['plan'];
          versions: number;
          weekly_photos: number;
          workouts: number;
        }[];
      };
      plan_of: { Args: { user_id: string }; Returns: Database['public']['Enums']['plan'] };
      plan_summary: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['CompositeTypes']['plan_summary'];
        SetofOptions: {
          from: '*';
          to: 'plan_summary';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      planned_workouts: {
        Args: { from_day: string; to_day: string; today: string };
        Returns: {
          day: string;
          exercise_count: number;
          name: string;
          type: Database['public']['Enums']['workout_type'];
          workout_id: number;
        }[];
      };
      plans_workout_on: {
        Args: {
          day: string;
          on_day: string;
          workout: Omit<
            Database['public']['Tables']['workouts']['Row'],
            Database['public']['Tables']['workouts']['ComputedFields']
          >;
        };
        Returns: boolean;
      };
      preview_nutrition_targets: {
        Args: {
          activity_level: Database['public']['Enums']['activity_level'];
          goal: Database['public']['Enums']['goal_kind'];
          target_weight_kg: number;
          weekly_pace_kg: number;
        };
        Returns: Database['public']['CompositeTypes']['nutrition_targets'];
        SetofOptions: {
          from: '*';
          to: 'nutrition_targets';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      propose_coach_alternative: {
        Args: {
          current_name: string;
          edit: Json;
          name: string;
          thread_id: number;
          today: string;
          workout_id: number;
        };
        Returns: Json;
      };
      propose_coach_alternative_switch: {
        Args: { alternative_id: number; thread_id: number; today: string };
        Returns: Json;
      };
      propose_coach_change: {
        Args: {
          change: Json;
          kind: Database['public']['Enums']['coach_proposal_kind'];
          thread_id: number;
          today: string;
        };
        Returns: number;
      };
      propose_coach_swaps: {
        Args: { swaps: Json; thread_id: number; today: string; workout_id: number };
        Returns: number;
      };
      propose_coach_workouts: {
        Args: { edits: Json; thread_id: number; today: string };
        Returns: number;
      };
      put_back_meal_entry: { Args: { removed: Json }; Returns: undefined };
      recalculate_nutrition_targets: {
        Args: {
          activity_level: Database['public']['Enums']['activity_level'];
          goal: Database['public']['Enums']['goal_kind'];
          target_weight_kg: number;
          today?: string;
          weekly_pace_kg: number;
        };
        Returns: undefined;
      };
      record_ai_usage: {
        Args: {
          cached_input_tokens: number;
          call_id: string;
          failure?: Database['public']['Enums']['ai_failure'];
          given?: boolean;
          input_tokens: number;
          known?: boolean;
          output_tokens: number;
          thinking_tokens: number;
        };
        Returns: number;
      };
      record_candidates: {
        Args: { exercise_id: string };
        Returns: {
          exercise_position: number;
          kind: string;
          log_id: number;
          lower_is_better: boolean;
          meters: number;
          reps: number;
          seconds: number;
          set_position: number;
          started_at: string;
          value: number;
          weight_kg: number;
        }[];
      };
      record_history: {
        Args: Record<PropertyKey, never>;
        Returns: {
          achieved_on: string;
          exercise_id: string;
          kind: string;
          log_id: number;
          meters: number;
          previous: number;
          reps: number;
          seconds: number;
          value: number;
          weight_kg: number;
        }[];
      };
      record_trial: {
        Args: {
          channel: Database['public']['Enums']['trial_channel'];
          started_at: string;
          store_transaction?: string;
          user_id: string;
        };
        Returns: boolean;
      };
      refresh_day_nutrition_targets: { Args: { from_day: string }; Returns: undefined };
      remove_friend: { Args: { friend: string }; Returns: undefined };
      remove_old_account_deletions: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_old_auth_email_sends: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_old_coach_chats: { Args: { p_limit?: number }; Returns: number };
      remove_old_consent_withdrawals: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_old_contact_message_sends: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_old_data_exports: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_old_friend_limit_rows: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_old_profile_reports: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_profile_content: {
        Args: {
          note?: string;
          parts: string[];
          reason: Database['public']['Enums']['profile_report_reason'];
          target: string;
        };
        Returns: number;
      };
      remove_unconfirmed_users: { Args: Record<PropertyKey, never>; Returns: undefined };
      rename_workout_alternative: {
        Args: { alternative_id: number; name: string };
        Returns: undefined;
      };
      renew_friend_code: { Args: Record<PropertyKey, never>; Returns: string };
      reorder_workout_alternatives: {
        Args: { alternative_ids: number[]; workout_id: number };
        Returns: undefined;
      };
      replace_friend_code: { Args: { caller_id: string }; Returns: string };
      report_profile: {
        Args: {
          also_block?: boolean;
          reason: Database['public']['Enums']['profile_report_reason'];
          reported: string;
        };
        Returns: boolean;
      };
      request_coach_media_expiry: { Args: Record<PropertyKey, never>; Returns: number };
      request_coach_media_purge: { Args: Record<PropertyKey, never>; Returns: number };
      request_data_exports_purge: { Args: Record<PropertyKey, never>; Returns: number };
      request_inactive_guest_removal: { Args: Record<PropertyKey, never>; Returns: number };
      require_friends_consent: { Args: { caller_id: string }; Returns: undefined };
      require_username: { Args: { caller_id: string }; Returns: undefined };
      reset_share_exceptions: { Args: { friend: string }; Returns: undefined };
      restore_meal_entry: { Args: { entry_id: number }; Returns: undefined };
      save_coach_recipe: {
        Args: { change: Json; kept: Json; recipe_id: number };
        Returns: undefined;
      };
      save_move: {
        Args: {
          from_on: string;
          on_day: string;
          source: Omit<
            Database['public']['Tables']['workouts']['Row'],
            Database['public']['Tables']['workouts']['ComputedFields']
          >;
          to_on: string;
        };
        Returns: boolean;
      };
      save_own_nutrition_targets: { Args: { targets: Json; today: string }; Returns: undefined };
      save_own_targets_within_floor: { Args: { targets: Json; today: string }; Returns: undefined };
      save_profile: {
        Args: {
          about?: string;
          name?: string;
          photo_path?: string;
          username?: string;
          with_social: boolean;
        };
        Returns: undefined;
      };
      save_recipe: {
        Args: {
          ingredients: Json;
          name: string;
          recipe_id: number;
          serving_unit: Database['public']['Enums']['portion_unit'];
          servings: number;
        };
        Returns: number;
      };
      save_workout: { Args: { today: string; workout: Json }; Returns: number };
      saved_workout: { Args: { workout_id: number }; Returns: Json };
      search_foods: {
        Args: { language: string; query: string; recipes?: boolean };
        Returns: {
          carbs_g: number;
          custom_food_id: number;
          fat_g: number;
          food_id: string;
          kcal: number;
          name: string;
          portion_grams: number;
          portion_unit: Database['public']['Enums']['portion_unit'];
          protein_g: number;
          recipe_id: number;
        }[];
      };
      send_friend_request: { Args: { code: string }; Returns: string };
      set_high_five: {
        Args: { entry_key: string; given: boolean; owner: string };
        Returns: undefined;
      };
      set_share_default: {
        Args: { scope: Database['public']['Enums']['share_scope']; shared: boolean };
        Returns: undefined;
      };
      set_share_exception: {
        Args: {
          friend: string;
          scope: Database['public']['Enums']['share_scope'];
          shared: boolean;
        };
        Returns: undefined;
      };
      set_suits: {
        Args: {
          meters: number;
          metrics: Database['public']['Enums']['exercise_metric'][];
          reps: number;
          seconds: number;
          weight_kg: number;
        };
        Returns: boolean;
      };
      set_targets:
        | {
            Args: { workout_id: number };
            Returns: {
              exercise_id: string;
              exercise_position: number;
              own: boolean;
              reps: number;
              seconds: number;
              set_position: number;
              weight_kg: number;
            }[];
          }
        | {
            Args: { unit: Database['public']['Enums']['weight_unit']; workout_id: number };
            Returns: {
              exercise_id: string;
              exercise_position: number;
              own: boolean;
              reps: number;
              seconds: number;
              set_position: number;
              weight_kg: number;
            }[];
          };
      set_workout_active: {
        Args: { active: boolean; today: string; workout_id: number };
        Returns: undefined;
      };
      set_workout_health: {
        Args: {
          active_kcal?: number;
          heart_rate_avg?: number;
          heart_rate_max?: number;
          heart_rate_samples?: number[];
          log_id: number;
          source?: string;
        };
        Returns: boolean;
      };
      sets_of: {
        Args: { log: Json };
        Returns: {
          done_at: string;
          exercise_id: string;
          exercise_position: number;
          meters: number;
          reps: number;
          seconds: number;
          set_position: number;
          weight_kg: number;
        }[];
      };
      settle_moves: {
        Args: {
          deleted: boolean;
          kept: string;
          workout: Omit<
            Database['public']['Tables']['workouts']['Row'],
            Database['public']['Tables']['workouts']['ComputedFields']
          >;
        };
        Returns: undefined;
      };
      share_left: { Args: { budget: number; used: number }; Returns: number };
      shared_scopes: {
        Args: { owner: string; viewer: string };
        Returns: Database['public']['Enums']['share_scope'][];
      };
      shares: {
        Args: { owner: string; scope: Database['public']['Enums']['share_scope']; viewer: string };
        Returns: boolean;
      };
      stale_data_exports: { Args: { p_limit: number }; Returns: string[] };
      star_coach_foods: { Args: { foods: Json; starred: boolean }; Returns: undefined };
      start_account_deletion: {
        Args: { p_email: string; p_ip_hash: string; p_token_hash: string };
        Returns: string;
      };
      start_ai_call: {
        Args: {
          feature: Database['public']['Enums']['ai_feature'];
          input_tokens: number;
          model: string;
        };
        Returns: Database['public']['CompositeTypes']['ai_call'];
        SetofOptions: {
          from: '*';
          to: 'ai_call';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      start_consent_withdrawal: {
        Args: { p_consent: string; p_email: string; p_ip_hash: string; p_token_hash: string };
        Returns: string;
      };
      start_data_export: {
        Args: { p_email: string; p_ip_hash: string; p_token_hash: string };
        Returns: string;
      };
      start_user_plan: { Args: { owner: string; today: string }; Returns: undefined };
      stop_coach_request: { Args: { request_id: string }; Returns: undefined };
      streak: {
        Args: { today: string };
        Returns: {
          count: number;
          counted_today: boolean;
          freezes: number;
          missed: string[];
          saved_count: number;
        }[];
      };
      streak_break_days: {
        Args: { days: string[]; today: string };
        Returns: {
          calories_count: boolean;
          day: string;
          eaten: number;
          target: number;
          workouts: Database['public']['CompositeTypes']['break_workout'][];
        }[];
      };
      streak_counts: {
        Args: { today: string };
        Returns: {
          count: number;
          counted_today: boolean;
          freezes: number;
          missed: string[];
          saved_count: number;
        }[];
      };
      streak_start: { Args: Record<PropertyKey, never>; Returns: string };
      streak_states: {
        Args: { from_day: string; to_day: string; today: string };
        Returns: {
          day: string;
          state: Database['public']['Enums']['streak_state'];
        }[];
      };
      strength_kcal_per_minute: { Args: { weight_kg: number }; Returns: number };
      superset_of: { Args: { exercise_position: number; log: Json }; Returns: number };
      take_back_account_deletion_code: {
        Args: { p_code_hash: string; p_user: string };
        Returns: undefined;
      };
      take_back_auth_emails: { Args: { p_ids: number[] }; Returns: undefined };
      take_back_contact_message: { Args: { p_id: number }; Returns: undefined };
      take_data_export: { Args: { p_user: string }; Returns: boolean };
      target_kind: {
        Args: {
          exercise: Omit<
            Database['public']['Tables']['exercises']['Row'],
            Database['public']['Tables']['exercises']['ComputedFields']
          >;
        };
        Returns: string;
      };
      target_suits: {
        Args: { metrics: Database['public']['Enums']['exercise_metric'][]; target: Json };
        Returns: boolean;
      };
      targets_of_day: {
        Args: { on_day: string; today: string };
        Returns: Database['public']['CompositeTypes']['nutrition_targets'];
        SetofOptions: {
          from: '*';
          to: 'nutrition_targets';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      training_history: {
        Args: { from_day: string; to_day: string; today: string };
        Returns: {
          day: string;
          name: string;
          planned_for: string;
          status: string;
          type: Database['public']['Enums']['workout_type'];
          workout_id: number;
        }[];
      };
      unblock_user: { Args: { blocked: string }; Returns: undefined };
      undo_coach_change: {
        Args: {
          after: Json;
          before: Json;
          change: Json;
          kind: Database['public']['Enums']['coach_proposal_kind'];
          today: string;
        };
        Returns: undefined;
      };
      undo_coach_meal_card: {
        Args: { card_id: number };
        Returns: {
          created_at: string;
          day: string;
          entry_ids: number[] | null;
          food_ids: number[] | null;
          id: number;
          items: NonNullable<Json>;
          kcal: number | null;
          logged: Json | null;
          logged_at: string | null;
          meal: Database['public']['Enums']['meal'];
          status: Database['public']['Enums']['coach_meal_card_status'];
          thread_id: number;
          undone_at: string | null;
          user_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'coach_meal_cards';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      undo_food_log_change: { Args: { before: Json; change: Json }; Returns: undefined };
      undo_meal_estimate: { Args: { entry_ids: number[]; food_ids: number[] }; Returns: undefined };
      use_calculated_nutrition_targets: { Args: { today: string }; Returns: undefined };
      use_workout_alternative: {
        Args: { alternative_id: number; today: string };
        Returns: undefined;
      };
      username_available: { Args: { username: string }; Returns: boolean };
      version_number: { Args: { version: string }; Returns: number[] };
      week_of: { Args: { at: string; period: unknown }; Returns: unknown };
      week_room: {
        Args: { windows: Database['public']['CompositeTypes']['ai_windows'] };
        Returns: number;
      };
      weekly_loss_kg: { Args: { kept: number; target: number }; Returns: number };
      weight_on: { Args: { day: string; user_id: string }; Returns: number };
      weight_step:
        | { Args: { equipment: Database['public']['Enums']['equipment'] }; Returns: number }
        | {
            Args: {
              equipment: Database['public']['Enums']['equipment'];
              unit: Database['public']['Enums']['weight_unit'];
            };
            Returns: number;
          };
      with_grace: {
        Args: {
          span: unknown;
          subscription: Omit<
            Database['public']['Tables']['subscriptions']['Row'],
            Database['public']['Tables']['subscriptions']['ComputedFields']
          >;
        };
        Returns: unknown;
      };
      withdraw_ai_consent: { Args: Record<PropertyKey, never>; Returns: undefined };
      withdraw_ai_consent_of: { Args: { user_id: string }; Returns: undefined };
      withdraw_consent_by_link: {
        Args: { p_consent: string; p_token_hash: string };
        Returns: boolean;
      };
      withdraw_friends_consent: { Args: Record<PropertyKey, never>; Returns: undefined };
      withdraw_health_app_consent: { Args: Record<PropertyKey, never>; Returns: undefined };
      withdraw_health_consent: { Args: Record<PropertyKey, never>; Returns: undefined };
      withdraw_health_consent_of: { Args: { user_id: string }; Returns: undefined };
      workout_limits: {
        Args: Record<PropertyKey, never>;
        Returns: {
          added_alternatives: number;
          alternative_name_length: number;
          alternatives: number;
          alternatives_added: number;
          archive: boolean;
          choice_open: boolean;
          exercises: number;
          workouts: number;
          workouts_counted: number;
        }[];
      };
      workout_minutes: { Args: { items: Json }; Returns: number };
      workout_to_propose: { Args: { workout_id: number }; Returns: Json };
      workouts_last_trained: {
        Args: Record<PropertyKey, never>;
        Returns: {
          started_on: string;
          workout_id: number;
        }[];
      };
    };
    Enums: {
      activity_level: 'sedentary' | 'light' | 'moderate' | 'active';
      agreement: 'terms' | 'health_consent' | 'ai_consent';
      ai_access_reason:
        | 'account_required'
        | 'plan_required'
        | 'limit_reached'
        | 'request_too_large'
        | 'unpriced_model'
        | 'call_in_progress'
        | 'service_paused'
        | 'consent_required';
      ai_failure: 'rate_limited' | 'stalled' | 'unavailable' | 'stopped' | 'refused' | 'error';
      ai_feature: 'coach_chat' | 'coach_voice' | 'meal_photo' | 'review';
      app_platform: 'ios' | 'android';
      billing_period: 'monthly' | 'yearly';
      bite_expression: 'neutral' | 'happy' | 'sad' | 'angry' | 'surprised';
      body_measurement:
        'waist' | 'hips' | 'chest' | 'neck' | 'upper_arm' | 'thigh' | 'calf' | 'body_fat';
      coach_answer_report_reason: 'harmful' | 'wrong' | 'offensive' | 'other';
      coach_interruption: 'failed' | 'refused' | 'stopped' | 'cut';
      coach_meal_card_status: 'pending' | 'logged' | 'undone';
      coach_note_category:
        'allergy' | 'health' | 'injury' | 'training' | 'food' | 'goal' | 'lifestyle';
      coach_note_source: 'chat' | 'user' | 'onboarding';
      coach_proposal_decision: 'apply' | 'keep' | 'undo';
      coach_proposal_kind:
        | 'workout'
        | 'targets'
        | 'food_log'
        | 'workouts'
        | 'alternative'
        | 'alternative_switch'
        | 'note'
        | 'note_archive'
        | 'recipe'
        | 'favourites'
        | 'weight'
        | 'new_workout'
        | 'workout_archive'
        | 'recipe_change'
        | 'measurements';
      coach_proposal_status: 'pending' | 'applied' | 'kept' | 'undone' | 'replaced';
      coach_role: 'user' | 'bite';
      equipment:
        | 'barbell'
        | 'dumbbell'
        | 'body only'
        | 'cable'
        | 'machine'
        | 'kettlebells'
        | 'bands'
        | 'medicine ball'
        | 'exercise ball'
        | 'foam roll'
        | 'e-z curl bar'
        | 'other';
      exercise_category:
        | 'strength'
        | 'stretching'
        | 'plyometrics'
        | 'powerlifting'
        | 'olympic weightlifting'
        | 'strongman'
        | 'cardio';
      exercise_force: 'push' | 'pull' | 'static';
      exercise_level: 'beginner' | 'intermediate' | 'expert';
      exercise_mechanic: 'compound' | 'isolation';
      exercise_metric: 'weight' | 'reps' | 'duration' | 'distance';
      experience: 'beginner' | 'intermediate' | 'advanced';
      food_group:
        | 'bread'
        | 'cereals'
        | 'pastries'
        | 'eggs_and_pasta'
        | 'fruit'
        | 'vegetables'
        | 'legumes_nuts_seeds'
        | 'potatoes_mushrooms'
        | 'dairy'
        | 'drinks'
        | 'alcoholic_drinks'
        | 'fats'
        | 'condiments'
        | 'sweets'
        | 'fish'
        | 'meat'
        | 'poultry_game_offal'
        | 'sausages'
        | 'dishes';
      food_source: 'bls';
      goal_kind: 'lose_fat' | 'build_muscle' | 'get_stronger' | 'stay_healthy';
      health_store: 'appleHealth' | 'healthConnect';
      height_unit: 'cm' | 'ft';
      kcal_source: 'watch' | 'heart_rate' | 'minutes';
      meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
      muscle:
        | 'abdominals'
        | 'abductors'
        | 'adductors'
        | 'biceps'
        | 'calves'
        | 'chest'
        | 'forearms'
        | 'glutes'
        | 'hamstrings'
        | 'lats'
        | 'lower back'
        | 'middle back'
        | 'neck'
        | 'quadriceps'
        | 'shoulders'
        | 'traps'
        | 'triceps';
      plan: 'free' | 'trial' | 'premium';
      plan_slot:
        | 'squat'
        | 'hinge'
        | 'lunge'
        | 'horizontal_push'
        | 'incline_push'
        | 'vertical_push'
        | 'horizontal_pull'
        | 'vertical_pull'
        | 'biceps'
        | 'triceps'
        | 'shoulders'
        | 'calves'
        | 'core'
        | 'conditioning';
      portion_unit:
        | 'piece'
        | 'slice'
        | 'cup'
        | 'glass'
        | 'bowl'
        | 'plate'
        | 'tablespoon'
        | 'teaspoon'
        | 'handful'
        | 'serving'
        | 'can'
        | 'bottle';
      profile_report_reason: 'photo' | 'text' | 'impersonation' | 'spam' | 'other';
      sex: 'female' | 'male' | 'unspecified';
      share_scope: 'workouts' | 'records' | 'body' | 'meals' | 'meal_nutrition' | 'targets';
      streak_state: 'done' | 'frozen' | 'missed' | 'open';
      subscription_source: 'manual' | 'revenuecat';
      training_setup: 'gym' | 'dumbbells' | 'bodyweight';
      trial_channel: 'app_store' | 'play_store' | 'by_hand';
      weight_unit: 'kg' | 'lb';
      workout_type: 'full_body' | 'upper' | 'lower' | 'push' | 'pull' | 'legs';
    };
    CompositeTypes: {
      ai_access: {
        allowed: boolean | null;
        reason: Database['public']['Enums']['ai_access_reason'] | null;
        budget_usd: number | null;
        used_usd: number | null;
        resets_at: string | null;
        by_count: boolean | null;
        left_count: number | null;
      };
      ai_call: {
        allowed: boolean | null;
        reason: Database['public']['Enums']['ai_access_reason'] | null;
        call_id: string | null;
        max_output_tokens: number | null;
      };
      ai_windows: {
        plan: Database['public']['Enums']['plan'] | null;
        period: unknown;
        week: unknown;
        budget_usd: number | null;
        weekly_budget_usd: number | null;
        period_used_usd: number | null;
        week_used_usd: number | null;
        free_week: unknown;
        weekly_count: number | null;
        count_used: number | null;
        free_budget_usd: number | null;
        free_used_usd: number | null;
      };
      break_workout: {
        id: number | null;
        name: string | null;
        type: Database['public']['Enums']['workout_type'] | null;
        skipped: boolean | null;
      };
      nutrition_targets: {
        calories: number | null;
        protein_g: number | null;
        carbs_g: number | null;
        fat_g: number | null;
      };
      plan_summary: {
        plan: Database['public']['Enums']['plan'] | null;
        account_required: boolean | null;
        had_trial: boolean | null;
        billing: Database['public']['Enums']['billing_period'] | null;
        period_end: string | null;
        week_left: number | null;
        week_resets_at: string | null;
        period_left: number | null;
        period_resets_at: string | null;
        photos_per_week: number | null;
        photos_left: number | null;
        photos_reset_at: string | null;
      };
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      activity_level: ['sedentary', 'light', 'moderate', 'active'],
      agreement: ['terms', 'health_consent', 'ai_consent'],
      ai_access_reason: [
        'account_required',
        'plan_required',
        'limit_reached',
        'request_too_large',
        'unpriced_model',
        'call_in_progress',
        'service_paused',
        'consent_required',
      ],
      ai_failure: ['rate_limited', 'stalled', 'unavailable', 'stopped', 'refused', 'error'],
      ai_feature: ['coach_chat', 'coach_voice', 'meal_photo', 'review'],
      app_platform: ['ios', 'android'],
      billing_period: ['monthly', 'yearly'],
      bite_expression: ['neutral', 'happy', 'sad', 'angry', 'surprised'],
      body_measurement: [
        'waist',
        'hips',
        'chest',
        'neck',
        'upper_arm',
        'thigh',
        'calf',
        'body_fat',
      ],
      coach_answer_report_reason: ['harmful', 'wrong', 'offensive', 'other'],
      coach_interruption: ['failed', 'refused', 'stopped', 'cut'],
      coach_meal_card_status: ['pending', 'logged', 'undone'],
      coach_note_category: ['allergy', 'health', 'injury', 'training', 'food', 'goal', 'lifestyle'],
      coach_note_source: ['chat', 'user', 'onboarding'],
      coach_proposal_decision: ['apply', 'keep', 'undo'],
      coach_proposal_kind: [
        'workout',
        'targets',
        'food_log',
        'workouts',
        'alternative',
        'alternative_switch',
        'note',
        'note_archive',
        'recipe',
        'favourites',
        'weight',
        'new_workout',
        'workout_archive',
        'recipe_change',
        'measurements',
      ],
      coach_proposal_status: ['pending', 'applied', 'kept', 'undone', 'replaced'],
      coach_role: ['user', 'bite'],
      equipment: [
        'barbell',
        'dumbbell',
        'body only',
        'cable',
        'machine',
        'kettlebells',
        'bands',
        'medicine ball',
        'exercise ball',
        'foam roll',
        'e-z curl bar',
        'other',
      ],
      exercise_category: [
        'strength',
        'stretching',
        'plyometrics',
        'powerlifting',
        'olympic weightlifting',
        'strongman',
        'cardio',
      ],
      exercise_force: ['push', 'pull', 'static'],
      exercise_level: ['beginner', 'intermediate', 'expert'],
      exercise_mechanic: ['compound', 'isolation'],
      exercise_metric: ['weight', 'reps', 'duration', 'distance'],
      experience: ['beginner', 'intermediate', 'advanced'],
      food_group: [
        'bread',
        'cereals',
        'pastries',
        'eggs_and_pasta',
        'fruit',
        'vegetables',
        'legumes_nuts_seeds',
        'potatoes_mushrooms',
        'dairy',
        'drinks',
        'alcoholic_drinks',
        'fats',
        'condiments',
        'sweets',
        'fish',
        'meat',
        'poultry_game_offal',
        'sausages',
        'dishes',
      ],
      food_source: ['bls'],
      goal_kind: ['lose_fat', 'build_muscle', 'get_stronger', 'stay_healthy'],
      health_store: ['appleHealth', 'healthConnect'],
      height_unit: ['cm', 'ft'],
      kcal_source: ['watch', 'heart_rate', 'minutes'],
      meal: ['breakfast', 'lunch', 'dinner', 'snack'],
      muscle: [
        'abdominals',
        'abductors',
        'adductors',
        'biceps',
        'calves',
        'chest',
        'forearms',
        'glutes',
        'hamstrings',
        'lats',
        'lower back',
        'middle back',
        'neck',
        'quadriceps',
        'shoulders',
        'traps',
        'triceps',
      ],
      plan: ['free', 'trial', 'premium'],
      plan_slot: [
        'squat',
        'hinge',
        'lunge',
        'horizontal_push',
        'incline_push',
        'vertical_push',
        'horizontal_pull',
        'vertical_pull',
        'biceps',
        'triceps',
        'shoulders',
        'calves',
        'core',
        'conditioning',
      ],
      portion_unit: [
        'piece',
        'slice',
        'cup',
        'glass',
        'bowl',
        'plate',
        'tablespoon',
        'teaspoon',
        'handful',
        'serving',
        'can',
        'bottle',
      ],
      profile_report_reason: ['photo', 'text', 'impersonation', 'spam', 'other'],
      sex: ['female', 'male', 'unspecified'],
      share_scope: ['workouts', 'records', 'body', 'meals', 'meal_nutrition', 'targets'],
      streak_state: ['done', 'frozen', 'missed', 'open'],
      subscription_source: ['manual', 'revenuecat'],
      training_setup: ['gym', 'dumbbells', 'bodyweight'],
      trial_channel: ['app_store', 'play_store', 'by_hand'],
      weight_unit: ['kg', 'lb'],
      workout_type: ['full_body', 'upper', 'lower', 'push', 'pull', 'legs'],
    },
  },
} as const;
