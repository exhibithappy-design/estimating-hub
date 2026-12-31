export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string | null
          actor: string | null
          actor_name: string | null
          after: Json | null
          at: string
          batch_id: string | null
          before: Json | null
          dataset: string | null
          id: number
          record_id: string | null
          table_name: string
          tool: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          actor?: string | null
          actor_name?: string | null
          after?: Json | null
          at?: string
          batch_id?: string | null
          before?: Json | null
          dataset?: string | null
          id?: never
          record_id?: string | null
          table_name: string
          tool?: string | null
        }
        Update: {
          action?: string | null
          actor?: string | null
          actor_name?: string | null
          after?: Json | null
          at?: string
          batch_id?: string | null
          before?: Json | null
          dataset?: string | null
          id?: never
          record_id?: string | null
          table_name?: string
          tool?: string | null
        }
        Relationships: []
      }
      capacity_page: {
        Row: {
          doc: NonNullable<Json>
          id: boolean
          photos: Json | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          doc: NonNullable<Json>
          id?: boolean
          photos?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          doc?: NonNullable<Json>
          id?: boolean
          photos?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      capacity_sample_page: {
        Row: {
          doc: NonNullable<Json>
          id: boolean
          photos: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          doc: NonNullable<Json>
          id?: boolean
          photos?: Json | null
          updated_at?: string
        }
        Update: {
          doc?: NonNullable<Json>
          id?: boolean
          photos?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      chip_conversations: {
        Row: {
          about_show: string | null
          about_version: string | null
          created_at: string
          dataset: string | null
          id: string
          is_current: boolean
          project_id: string | null
          title: string
          updated_at: string
          user_id: string
          workbook_id: string | null
        }
        ComputedFields: never
        Insert: {
          about_show?: string | null
          about_version?: string | null
          created_at?: string
          dataset?: string | null
          id?: string
          is_current?: boolean
          project_id?: string | null
          title: string
          updated_at?: string
          user_id?: string
          workbook_id?: string | null
        }
        Update: {
          about_show?: string | null
          about_version?: string | null
          created_at?: string
          dataset?: string | null
          id?: string
          is_current?: boolean
          project_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
          workbook_id?: string | null
        }
        Relationships: []
      }
      chip_messages: {
        Row: {
          body: string
          changes: Json | null
          conversation_id: string
          created_at: string
          files: NonNullable<Json>
          id: string
          position: number
          role: string
          steps: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          changes?: Json | null
          conversation_id: string
          created_at?: string
          files?: NonNullable<Json>
          id?: string
          position: number
          role: string
          steps?: NonNullable<Json>
          user_id?: string
        }
        Update: {
          body?: string
          changes?: Json | null
          conversation_id?: string
          created_at?: string
          files?: NonNullable<Json>
          id?: string
          position?: number
          role?: string
          steps?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chip_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chip_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      chip_usage: {
        Row: {
          created_at: string
          id: number
          input_tokens: number | null
          kind: string
          model: string
          output_tokens: number | null
          turn_id: string
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          input_tokens?: number | null
          kind: string
          model: string
          output_tokens?: number | null
          turn_id: string
          user_id: string
          user_name?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          input_tokens?: number | null
          kind?: string
          model?: string
          output_tokens?: number | null
          turn_id?: string
          user_id?: string
          user_name?: string | null
        }
        Relationships: []
      }
      clients: {
        Row: {
          combined_into: string | null
          created_at: string
          doc: Json | null
          exhibitforce_customer_no: string | null
          hub_client_id: string | null
          id: string
          name: string
          source: string | null
          stream_account_id: string | null
          synced_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          combined_into?: string | null
          created_at?: string
          doc?: Json | null
          exhibitforce_customer_no?: string | null
          hub_client_id?: string | null
          id?: string
          name: string
          source?: string | null
          stream_account_id?: string | null
          synced_at?: string | null
          updated_at?: string
        }
        Update: {
          combined_into?: string | null
          created_at?: string
          doc?: Json | null
          exhibitforce_customer_no?: string | null
          hub_client_id?: string | null
          id?: string
          name?: string
          source?: string | null
          stream_account_id?: string | null
          synced_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_combined_into_fkey"
            columns: ["combined_into"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          dataset: string
          doc: NonNullable<Json>
          id: string
          name: string
          role: string | null
          seq: number
          team: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          dataset?: string
          doc: NonNullable<Json>
          id: string
          name: string
          role?: string | null
          seq?: number
          team?: string | null
          updated_at?: string
        }
        Update: {
          dataset?: string
          doc?: NonNullable<Json>
          id?: string
          name?: string
          role?: string | null
          seq?: number
          team?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      data_gaps: {
        Row: {
          applied: Json | null
          area: string
          created_at: string
          dataset: string
          decided_at: string | null
          decided_by: string | null
          decider_name: string | null
          decision_note: string | null
          field: string
          gap: string
          id: string
          item: string
          item_name: string | null
          job: string | null
          problem: string
          project_id: string | null
          rc_table: string
          reason: string | null
          reported_by: string | null
          reporter_name: string
          source: string
          status: string
          updated_at: string
          used_value: string | null
          workbook_id: string | null
        }
        ComputedFields: never
        Insert: {
          applied?: Json | null
          area: string
          created_at?: string
          dataset?: string
          decided_at?: string | null
          decided_by?: string | null
          decider_name?: string | null
          decision_note?: string | null
          field: string
          gap: string
          id?: string
          item: string
          item_name?: string | null
          job?: string | null
          problem: string
          project_id?: string | null
          rc_table: string
          reason?: string | null
          reported_by?: string | null
          reporter_name?: string
          source?: string
          status?: string
          updated_at?: string
          used_value?: string | null
          workbook_id?: string | null
        }
        Update: {
          applied?: Json | null
          area?: string
          created_at?: string
          dataset?: string
          decided_at?: string | null
          decided_by?: string | null
          decider_name?: string | null
          decision_note?: string | null
          field?: string
          gap?: string
          id?: string
          item?: string
          item_name?: string | null
          job?: string | null
          problem?: string
          project_id?: string | null
          rc_table?: string
          reason?: string | null
          reported_by?: string | null
          reporter_name?: string
          source?: string
          status?: string
          updated_at?: string
          used_value?: string | null
          workbook_id?: string | null
        }
        Relationships: []
      }
      data_health_owners: {
        Row: {
          area: string
          owner: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          area: string
          owner?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          area?: string
          owner?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      data_health_trend: {
        Row: {
          counts: NonNullable<Json>
          published_at: string | null
          recorded_at: string
          recorded_by: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          counts: NonNullable<Json>
          published_at?: string | null
          recorded_at?: string
          recorded_by?: string | null
          version: string
        }
        Update: {
          counts?: NonNullable<Json>
          published_at?: string | null
          recorded_at?: string
          recorded_by?: string | null
          version?: string
        }
        Relationships: []
      }
      feedback: {
        Row: {
          created_at: string
          created_by: string | null
          doc: NonNullable<Json>
          id: string
          seq: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          doc: NonNullable<Json>
          id: string
          seq?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          doc?: NonNullable<Json>
          id?: string
          seq?: number
          updated_at?: string
        }
        Relationships: []
      }
      mcp_changes: {
        Row: {
          actor_name: string | null
          applied_at: string | null
          args_hash: string
          base_updated_at: string
          created_at: string
          dataset: string
          id: string
          patch: NonNullable<Json>
          patch_del: NonNullable<Json>
          report: NonNullable<Json>
          target_id: string
          target_table: string
          tool: string
          undo: NonNullable<Json>
          undoes: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_name?: string | null
          applied_at?: string | null
          args_hash: string
          base_updated_at: string
          created_at?: string
          dataset: string
          id?: string
          patch: NonNullable<Json>
          patch_del?: NonNullable<Json>
          report?: NonNullable<Json>
          target_id: string
          target_table: string
          tool: string
          undo?: NonNullable<Json>
          undoes?: string | null
          user_id?: string
        }
        Update: {
          actor_name?: string | null
          applied_at?: string | null
          args_hash?: string
          base_updated_at?: string
          created_at?: string
          dataset?: string
          id?: string
          patch?: NonNullable<Json>
          patch_del?: NonNullable<Json>
          report?: NonNullable<Json>
          target_id?: string
          target_table?: string
          tool?: string
          undo?: NonNullable<Json>
          undoes?: string | null
          user_id?: string
        }
        Relationships: []
      }
      name_aliases: {
        Row: {
          confirmed_at: string
          confirmed_by: string | null
          kind: string
          name: string
          name_key: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          confirmed_by?: string | null
          kind: string
          name: string
          name_key: string
          target_id: string
        }
        Update: {
          confirmed_at?: string
          confirmed_by?: string | null
          kind?: string
          name?: string
          name_key?: string
          target_id?: string
        }
        Relationships: []
      }
      name_checks: {
        Row: {
          a: string
          a_id: string | null
          b: string
          b_id: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          id: string
          kind: string
          remembered: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          a: string
          a_id?: string | null
          b: string
          b_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          id?: string
          kind: string
          remembered?: Json | null
          status?: string
        }
        Update: {
          a?: string
          a_id?: string | null
          b?: string
          b_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          id?: string
          kind?: string
          remembered?: Json | null
          status?: string
        }
        Relationships: []
      }
      name_combinations: {
        Row: {
          actor: string
          alias_before: Json | null
          created_at: string
          from_id: string
          id: string
          kind: string
          moved: NonNullable<Json>
          to_id: string
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          actor: string
          alias_before?: Json | null
          created_at?: string
          from_id: string
          id?: string
          kind: string
          moved: NonNullable<Json>
          to_id: string
          undone_at?: string | null
        }
        Update: {
          actor?: string
          alias_before?: Json | null
          created_at?: string
          from_id?: string
          id?: string
          kind?: string
          moved?: NonNullable<Json>
          to_id?: string
          undone_at?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          dataset: string
          doc: NonNullable<Json>
          id: string
          kind: string | null
          seq: number
          target: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dataset?: string
          doc: NonNullable<Json>
          id: string
          kind?: string | null
          seq?: number
          target?: string | null
        }
        Update: {
          created_at?: string
          dataset?: string
          doc?: NonNullable<Json>
          id?: string
          kind?: string | null
          seq?: number
          target?: string | null
        }
        Relationships: []
      }
      past_job_reviews: {
        Row: {
          issue_key: string
          reviewed_at: string
          reviewed_by: string
          workbook_id: string
        }
        ComputedFields: never
        Insert: {
          issue_key: string
          reviewed_at?: string
          reviewed_by: string
          workbook_id: string
        }
        Update: {
          issue_key?: string
          reviewed_at?: string
          reviewed_by?: string
          workbook_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "past_job_reviews_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      past_workbook_summaries: {
        Row: {
          concept: string | null
          created: string | null
          dataset: string
          deleted_at: string | null
          id: string
          issued_at: string | null
          past_meta: Json | null
          past_summary: NonNullable<Json>
          phase: string | null
          project_id: string
          rate_card_version: string | null
          round: number | null
          signed_at: string | null
          status: string | null
          updated_at: string
          vno: number | null
        }
        ComputedFields: never
        Insert: {
          concept?: string | null
          created?: string | null
          dataset: string
          deleted_at?: string | null
          id: string
          issued_at?: string | null
          past_meta?: Json | null
          past_summary: NonNullable<Json>
          phase?: string | null
          project_id: string
          rate_card_version?: string | null
          round?: number | null
          signed_at?: string | null
          status?: string | null
          updated_at: string
          vno?: number | null
        }
        Update: {
          concept?: string | null
          created?: string | null
          dataset?: string
          deleted_at?: string | null
          id?: string
          issued_at?: string | null
          past_meta?: Json | null
          past_summary?: NonNullable<Json>
          phase?: string | null
          project_id?: string
          rate_card_version?: string | null
          round?: number | null
          signed_at?: string | null
          status?: string | null
          updated_at?: string
          vno?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "past_workbook_summaries_dataset_id_fkey"
            columns: ["dataset", "id"]
            isOneToOne: true
            referencedRelation: "workbooks"
            referencedColumns: ["dataset", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          email: string
          name: string
          notify: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          created_at?: string
          email: string
          name: string
          notify?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          email?: string
          name?: string
          notify?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          client: string | null
          client_id: string | null
          dataset: string
          deleted_at: string | null
          deleted_by: string | null
          deleted_data: Json | null
          doc: NonNullable<Json>
          due: string | null
          estimator: string | null
          filing_year: number | null
          id: string
          job_no: string | null
          seq: number
          show: string | null
          show_id: string | null
          show_open: string | null
          status: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          client?: string | null
          client_id?: string | null
          dataset?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_data?: Json | null
          doc: NonNullable<Json>
          due?: string | null
          estimator?: string | null
          filing_year?: number | null
          id: string
          job_no?: string | null
          seq?: number
          show?: string | null
          show_id?: string | null
          show_open?: string | null
          status?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client?: string | null
          client_id?: string | null
          dataset?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_data?: Json | null
          doc?: NonNullable<Json>
          due?: string | null
          estimator?: string | null
          filing_year?: number | null
          id?: string
          job_no?: string | null
          seq?: number
          show?: string | null
          show_id?: string | null
          show_open?: string | null
          status?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
        ]
      }
      proposal_names: {
        Row: {
          doc: NonNullable<Json>
          id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          doc: NonNullable<Json>
          id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          doc?: NonNullable<Json>
          id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      push_deliveries: {
        Row: {
          attempts: number
          created_at: string
          event_key: string
          expires_at: string
          id: string
          kind: string
          last_status: number | null
          next_at: string
          payload: NonNullable<Json>
          status: string
          subscription_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          event_key: string
          expires_at?: string
          id?: string
          kind: string
          last_status?: number | null
          next_at?: string
          payload: NonNullable<Json>
          status?: string
          subscription_id: string
          user_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          event_key?: string
          expires_at?: string
          id?: string
          kind?: string
          last_status?: number | null
          next_at?: string
          payload?: NonNullable<Json>
          status?: string
          subscription_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_deliveries_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "push_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_deliveries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      push_preferences: {
        Row: {
          choices: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          choices?: NonNullable<Json>
          user_id: string
        }
        Update: {
          choices?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          device_name: string
          endpoint: string
          id: string
          last_used_at: string
          p256dh: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          device_name: string
          endpoint: string
          id?: string
          last_used_at?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          device_name?: string
          endpoint?: string
          id?: string
          last_used_at?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      rate_cards: {
        Row: {
          doc: NonNullable<Json>
          id: string
          meta: Json | null
          note: string | null
          published_at: string | null
          published_by: string | null
          status: string
          updated_at: string
          updated_by: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          doc: NonNullable<Json>
          id?: string
          meta?: Json | null
          note?: string | null
          published_at?: string | null
          published_by?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          version: string
        }
        Update: {
          doc?: NonNullable<Json>
          id?: string
          meta?: Json | null
          note?: string | null
          published_at?: string | null
          published_by?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          version?: string
        }
        Relationships: []
      }
      rooms: {
        Row: {
          body: NonNullable<Json>
          concept: string
          confirmed: Json | null
          dataset: string
          head: NonNullable<Json>
          offline: boolean
          project_id: string
          slug: string
          updated_at: string
          updated_by: string | null
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          body: NonNullable<Json>
          concept?: string
          confirmed?: Json | null
          dataset?: string
          head: NonNullable<Json>
          offline?: boolean
          project_id: string
          slug: string
          updated_at?: string
          updated_by?: string | null
          valid_until: string
        }
        Update: {
          body?: NonNullable<Json>
          concept?: string
          confirmed?: Json | null
          dataset?: string
          head?: NonNullable<Json>
          offline?: boolean
          project_id?: string
          slug?: string
          updated_at?: string
          updated_by?: string | null
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_dataset_project_id_fkey"
            columns: ["dataset", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["dataset", "id"]
          },
        ]
      }
      settings: {
        Row: {
          dataset: string
          doc: NonNullable<Json>
          key: string
          seq: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          dataset?: string
          doc: NonNullable<Json>
          key: string
          seq?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          dataset?: string
          doc?: NonNullable<Json>
          key?: string
          seq?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      shows: {
        Row: {
          combined_into: string | null
          id: string
          name: string
          name_key: string
        }
        ComputedFields: never
        Insert: {
          combined_into?: string | null
          id?: string
          name: string
          name_key: string
        }
        Update: {
          combined_into?: string | null
          id?: string
          name?: string
          name_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "shows_combined_into_fkey"
            columns: ["combined_into"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_state: {
        Row: {
          doc: NonNullable<Json>
          key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          doc: NonNullable<Json>
          key: string
          updated_at?: string
        }
        Update: {
          doc?: NonNullable<Json>
          key?: string
          updated_at?: string
        }
        Relationships: []
      }
      team: {
        Row: {
          access: string | null
          active: boolean
          dataset: string
          doc: NonNullable<Json>
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access?: string | null
          active?: boolean
          dataset?: string
          doc: NonNullable<Json>
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          access?: string | null
          active?: boolean
          dataset?: string
          doc?: NonNullable<Json>
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      time_off: {
        Row: {
          bamboohr_request_id: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          date_from: string
          date_to: string
          doc: Json | null
          half_day: boolean
          id: string
          person: string
          source: string
        }
        ComputedFields: never
        Insert: {
          bamboohr_request_id?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          date_from: string
          date_to: string
          doc?: Json | null
          half_day?: boolean
          id: string
          person: string
          source?: string
        }
        Update: {
          bamboohr_request_id?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          date_from?: string
          date_to?: string
          doc?: Json | null
          half_day?: boolean
          id?: string
          person?: string
          source?: string
        }
        Relationships: []
      }
      time_off_reasons: {
        Row: {
          reason: string
          time_off_id: string
        }
        ComputedFields: never
        Insert: {
          reason: string
          time_off_id: string
        }
        Update: {
          reason?: string
          time_off_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_off_reasons_time_off_id_fkey"
            columns: ["time_off_id"]
            isOneToOne: true
            referencedRelation: "time_off"
            referencedColumns: ["id"]
          },
        ]
      }
      user_activity: {
        Row: {
          first_seen_at: string
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          first_seen_at?: string
          last_seen_at?: string
          user_id: string
        }
        Update: {
          first_seen_at?: string
          last_seen_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_activity_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_marks: {
        Row: {
          dataset: string
          doc: NonNullable<Json>
          read_notes: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          dataset?: string
          doc: NonNullable<Json>
          read_notes?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          dataset?: string
          doc?: NonNullable<Json>
          read_notes?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      view_time: {
        Row: {
          dataset: string
          entries: NonNullable<Json>
          updated_at: string
          user_id: string
          workbook_id: string
        }
        ComputedFields: never
        Insert: {
          dataset: string
          entries?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          workbook_id: string
        }
        Update: {
          dataset?: string
          entries?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          workbook_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "view_time_dataset_workbook_id_fkey"
            columns: ["dataset", "workbook_id"]
            isOneToOne: false
            referencedRelation: "workbooks"
            referencedColumns: ["dataset", "id"]
          },
        ]
      }
      workbooks: {
        Row: {
          concept: string | null
          dataset: string
          deleted_at: string | null
          deleted_by: string | null
          deleted_data: Json | null
          doc: NonNullable<Json>
          id: string
          is_past: boolean | null
          phase: string | null
          project_id: string
          rate_card_version: string | null
          round: number | null
          seq: number
          status: string
          updated_at: string
          updated_by: string | null
          vno: number | null
        }
        ComputedFields: never
        Insert: {
          concept?: string | null
          dataset?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_data?: Json | null
          doc: NonNullable<Json>
          id: string
          is_past?: never
          phase?: string | null
          project_id: string
          rate_card_version?: string | null
          round?: number | null
          seq?: number
          status?: string
          updated_at?: string
          updated_by?: string | null
          vno?: number | null
        }
        Update: {
          concept?: string | null
          dataset?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_data?: Json | null
          doc?: NonNullable<Json>
          id?: string
          is_past?: never
          phase?: string | null
          project_id?: string
          rate_card_version?: string | null
          round?: number | null
          seq?: number
          status?: string
          updated_at?: string
          updated_by?: string | null
          vno?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workbooks_dataset_project_id_fkey"
            columns: ["dataset", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["dataset", "id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_past_plan: {
        Args: { _hash?: string; _plan: Json; _preview?: string }
        Returns: Json
      }
      apply_project_batch: {
        Args: { _dataset: string; _items: Json }
        Returns: number
      }
      claim_push_delivery: {
        Args: { _id: string }
        Returns: {
          attempts: number
          created_at: string
          event_key: string
          expires_at: string
          id: string
          kind: string
          last_status: number | null
          next_at: string
          payload: NonNullable<Json>
          status: string
          subscription_id: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "push_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      current_profile_name: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      current_room_address: {
        Args: { _project_id: string; _slug: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hub_answer_name: {
        Args: { k: string; n: string; separate?: boolean; target?: string }
        Returns: string
      }
      hub_canonical: { Args: { i: string; k: string }; Returns: string }
      hub_close_name: {
        Args: { a: string; b: string; k: string }
        Returns: boolean
      }
      hub_combine_names: {
        Args: { from_id: string; k: string; to_id: string }
        Returns: string
      }
      hub_delete_restore: { Args: { _request: Json }; Returns: Json }
      hub_deleted_ids: { Args: { _dataset: string }; Returns: Json }
      hub_expired_versions: { Args: Record<PropertyKey, never>; Returns: Json }
      hub_internal_edit: { Args: Record<PropertyKey, never>; Returns: boolean }
      hub_known_name: { Args: { k: string; n: string }; Returns: string }
      hub_name_check: { Args: { k: string; n: string }; Returns: Json }
      hub_name_distance: { Args: { a: string; b: string }; Returns: number }
      hub_name_key: { Args: { n: string }; Returns: string }
      hub_purge_expired_version: { Args: { _id: string }; Returns: boolean }
      hub_undo_names: { Args: { batch: string }; Returns: number }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_name_reviewer: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_team_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      mark_seen: { Args: Record<PropertyKey, never>; Returns: undefined }
      may_publish_room: { Args: { _project_id: string }; Returns: boolean }
      past_job_imports: { Args: { _project: string }; Returns: Json }
      person_delete: { Args: Record<PropertyKey, never>; Returns: boolean }
      public_capacity: { Args: { _token: string }; Returns: Json }
      public_capacity_page: { Args: Record<PropertyKey, never>; Returns: Json }
      public_capacity_sample: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      public_room: { Args: { _slug: string }; Returns: Json }
      room_confirm: {
        Args: { _concept: string; _confirmed: Json; _slug: string }
        Returns: boolean
      }
      room_deck_visible: { Args: { _name: string }; Returns: boolean }
      set_chip_current: { Args: { _id: string }; Returns: undefined }
      set_my_avatar_path: { Args: { _path: string }; Returns: undefined }
      set_my_notify: { Args: { _notify: Json }; Returns: undefined }
      team_activity: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          first_seen_at: string
          last_seen_at: string
        }[]
      }
      update_past_job_details: { Args: { _updates: Json }; Returns: Json }
      upsert_hub_client: {
        Args: { _doc?: Json; _hub_client_id: string; _name: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "team_lead" | "estimator"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "team_lead", "estimator"],
    },
  },
} as const
