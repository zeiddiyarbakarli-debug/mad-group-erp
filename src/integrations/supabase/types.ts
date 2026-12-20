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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          is_public: boolean
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          is_public?: boolean
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Update: {
          is_public?: boolean
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_key: string | null
          entity_type: string
          id: string
          new_values: Json | null
          old_values: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_key?: string | null
          entity_type: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_key?: string | null
          entity_type?: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
        }
        Relationships: []
      }
      blueprint_comments: {
        Row: {
          author_id: string
          blueprint_id: string
          body: string
          created_at: string
          id: string
          is_internal: boolean
        }
        ComputedFields: never
        Insert: {
          author_id: string
          blueprint_id: string
          body: string
          created_at?: string
          id?: string
          is_internal?: boolean
        }
        Update: {
          author_id?: string
          blueprint_id?: string
          body?: string
          created_at?: string
          id?: string
          is_internal?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "blueprint_comments_blueprint_id_fkey"
            columns: ["blueprint_id"]
            isOneToOne: false
            referencedRelation: "blueprints"
            referencedColumns: ["id"]
          },
        ]
      }
      blueprints: {
        Row: {
          approved_at: string | null
          client_comment: string | null
          created_at: string
          decided_by: string | null
          discipline: string
          file_name: string | null
          file_path: string | null
          id: string
          is_current: boolean
          mime_type: string | null
          status: Database["public"]["Enums"]["approval_status"]
          supersedes_id: string | null
          title_ar: string
          title_en: string
          unit_id: string
          updated_at: string
          uploaded_by: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          client_comment?: string | null
          created_at?: string
          decided_by?: string | null
          discipline: string
          file_name?: string | null
          file_path?: string | null
          id?: string
          is_current?: boolean
          mime_type?: string | null
          status?: Database["public"]["Enums"]["approval_status"]
          supersedes_id?: string | null
          title_ar: string
          title_en: string
          unit_id: string
          updated_at?: string
          uploaded_by?: string | null
          version: string
        }
        Update: {
          approved_at?: string | null
          client_comment?: string | null
          created_at?: string
          decided_by?: string | null
          discipline?: string
          file_name?: string | null
          file_path?: string | null
          id?: string
          is_current?: boolean
          mime_type?: string | null
          status?: Database["public"]["Enums"]["approval_status"]
          supersedes_id?: string | null
          title_ar?: string
          title_en?: string
          unit_id?: string
          updated_at?: string
          uploaded_by?: string | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "blueprints_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "blueprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blueprints_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      boq_categories: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          name_ar: string
          name_en: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name_ar: string
          name_en: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name_ar?: string
          name_en?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      boq_option_costs: {
        Row: {
          cost_syp: number | null
          cost_usd: number | null
          option_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cost_syp?: number | null
          cost_usd?: number | null
          option_id: string
          updated_at?: string
        }
        Update: {
          cost_syp?: number | null
          cost_usd?: number | null
          option_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "boq_option_costs_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: true
            referencedRelation: "boq_options"
            referencedColumns: ["id"]
          },
        ]
      }
      boq_options: {
        Row: {
          active: boolean
          category_id: string
          cost_syp: number | null
          cost_usd: number | null
          created_at: string
          id: string
          name_ar: string
          name_en: string
          sort_order: number
          technical_description: string | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category_id: string
          cost_syp?: number | null
          cost_usd?: number | null
          created_at?: string
          id?: string
          name_ar: string
          name_en: string
          sort_order?: number
          technical_description?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category_id?: string
          cost_syp?: number | null
          cost_usd?: number | null
          created_at?: string
          id?: string
          name_ar?: string
          name_en?: string
          sort_order?: number
          technical_description?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "boq_options_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "boq_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      change_orders: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          client_comment: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency_code"]
          decided_at: string | null
          decided_by: string | null
          description: string | null
          id: string
          override_reason: string | null
          payment_due_date: string | null
          payment_id: string | null
          requested_by: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["approval_status"]
          title_ar: string
          title_en: string
          unit_id: string
          updated_at: string
          workflow_status: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          client_comment?: string | null
          created_at?: string
          currency: Database["public"]["Enums"]["currency_code"]
          decided_at?: string | null
          decided_by?: string | null
          description?: string | null
          id?: string
          override_reason?: string | null
          payment_due_date?: string | null
          payment_id?: string | null
          requested_by?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["approval_status"]
          title_ar: string
          title_en: string
          unit_id: string
          updated_at?: string
          workflow_status?: string
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          client_comment?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency_code"]
          decided_at?: string | null
          decided_by?: string | null
          description?: string | null
          id?: string
          override_reason?: string | null
          payment_due_date?: string | null
          payment_id?: string | null
          requested_by?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["approval_status"]
          title_ar?: string
          title_en?: string
          unit_id?: string
          updated_at?: string
          workflow_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "change_orders_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      config_snapshots: {
        Row: {
          configuration: NonNullable<Json>
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          configuration: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          configuration?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      contractor_extract_items: {
        Row: {
          amount_syp: number
          amount_usd: number
          completion_percentage: number
          created_at: string
          extract_id: string
          id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          amount_syp?: number
          amount_usd?: number
          completion_percentage: number
          created_at?: string
          extract_id: string
          id?: string
          task_id: string
        }
        Update: {
          amount_syp?: number
          amount_usd?: number
          completion_percentage?: number
          created_at?: string
          extract_id?: string
          id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contractor_extract_items_extract_id_fkey"
            columns: ["extract_id"]
            isOneToOne: false
            referencedRelation: "contractor_extracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_extract_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      contractor_extracts: {
        Row: {
          amount_syp: number
          amount_usd: number
          approved_at: string | null
          approved_by: string | null
          contractor_id: string
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          paid_at: string | null
          paid_by: string | null
          paid_fx_rate: number | null
          period_end: string
          period_start: string
          project_id: string
          status: string
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_syp?: number
          amount_usd?: number
          approved_at?: string | null
          approved_by?: string | null
          contractor_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_fx_rate?: number | null
          period_end: string
          period_start: string
          project_id: string
          status?: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          amount_syp?: number
          amount_usd?: number
          approved_at?: string | null
          approved_by?: string | null
          contractor_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_fx_rate?: number | null
          period_end?: string
          period_start?: string
          project_id?: string
          status?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contractor_extracts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_extracts_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      file_attachments: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          file_name: string
          file_path: string
          id: string
          mime_type: string | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          file_name: string
          file_path: string
          id?: string
          mime_type?: string | null
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          file_name?: string
          file_path?: string
          id?: string
          mime_type?: string | null
          uploaded_by?: string | null
        }
        Relationships: []
      }
      file_cleanup_queue: {
        Row: {
          bucket: string
          created_at: string
          id: string
          path: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
          id?: string
          path: string
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: string
          path?: string
        }
        Relationships: []
      }
      labor_logs: {
        Row: {
          amount: number
          created_at: string
          currency: Database["public"]["Enums"]["currency_code"]
          hours: number
          id: string
          manual_fx_rate: number | null
          notes: string | null
          project_id: string
          recorded_by: string | null
          unit_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          work_date: string
          worker_name: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency: Database["public"]["Enums"]["currency_code"]
          hours: number
          id?: string
          manual_fx_rate?: number | null
          notes?: string | null
          project_id: string
          recorded_by?: string | null
          unit_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          work_date: string
          worker_name: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency_code"]
          hours?: number
          id?: string
          manual_fx_rate?: number | null
          notes?: string | null
          project_id?: string
          recorded_by?: string | null
          unit_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          work_date?: string
          worker_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "labor_logs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labor_logs_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_activities: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          kind: string
          lead_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          id?: string
          kind?: string
          lead_id: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          kind?: string
          lead_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          archived_at: string | null
          assigned_to: string | null
          converted_client_id: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          interested_unit_id: string | null
          next_follow_up: string | null
          notes: string | null
          phone: string | null
          source: string | null
          stage: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          assigned_to?: string | null
          converted_client_id?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          interested_unit_id?: string | null
          next_follow_up?: string | null
          notes?: string | null
          phone?: string | null
          source?: string | null
          stage?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          assigned_to?: string | null
          converted_client_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          interested_unit_id?: string | null
          next_follow_up?: string | null
          notes?: string | null
          phone?: string | null
          source?: string | null
          stage?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_interested_unit_id_fkey"
            columns: ["interested_unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger_entries: {
        Row: {
          amount: number
          category: string
          counterparty_id: string | null
          counterparty_name: string | null
          counterparty_type: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency_code"]
          description_ar: string
          description_en: string
          direction: string
          id: string
          manual_fx_rate: number | null
          project_id: string | null
          recorded_by: string | null
          reference_id: string | null
          reference_type: string | null
          reversal_reason: string | null
          reverses_id: string | null
          transaction_date: string
          unit_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          counterparty_id?: string | null
          counterparty_name?: string | null
          counterparty_type?: string | null
          created_at?: string
          currency: Database["public"]["Enums"]["currency_code"]
          description_ar: string
          description_en: string
          direction: string
          id?: string
          manual_fx_rate?: number | null
          project_id?: string | null
          recorded_by?: string | null
          reference_id?: string | null
          reference_type?: string | null
          reversal_reason?: string | null
          reverses_id?: string | null
          transaction_date: string
          unit_id?: string | null
        }
        Update: {
          amount?: number
          category?: string
          counterparty_id?: string | null
          counterparty_name?: string | null
          counterparty_type?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency_code"]
          description_ar?: string
          description_en?: string
          direction?: string
          id?: string
          manual_fx_rate?: number | null
          project_id?: string | null
          recorded_by?: string | null
          reference_id?: string | null
          reference_type?: string | null
          reversal_reason?: string | null
          reverses_id?: string | null
          transaction_date?: string
          unit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "ledger_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_documents: {
        Row: {
          created_at: string
          document_type: string
          expiry_date: string | null
          file_name: string | null
          file_path: string
          id: string
          is_current: boolean
          mime_type: string | null
          notes: string | null
          project_id: string | null
          shared_with_client: boolean
          supersedes_id: string | null
          title: string
          unit_id: string | null
          uploaded_by: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_type: string
          expiry_date?: string | null
          file_name?: string | null
          file_path: string
          id?: string
          is_current?: boolean
          mime_type?: string | null
          notes?: string | null
          project_id?: string | null
          shared_with_client?: boolean
          supersedes_id?: string | null
          title: string
          unit_id?: string | null
          uploaded_by?: string | null
          version?: string
        }
        Update: {
          created_at?: string
          document_type?: string
          expiry_date?: string | null
          file_name?: string | null
          file_path?: string
          id?: string
          is_current?: boolean
          mime_type?: string | null
          notes?: string | null
          project_id?: string | null
          shared_with_client?: boolean
          supersedes_id?: string | null
          title?: string
          unit_id?: string | null
          uploaded_by?: string | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_documents_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "legal_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_documents_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      material_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          material_id: string
          needed_by: string | null
          notes: string | null
          project_id: string | null
          quantity: number
          requested_by: string | null
          status: string
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          material_id: string
          needed_by?: string | null
          notes?: string | null
          project_id?: string | null
          quantity: number
          requested_by?: string | null
          status?: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          material_id?: string
          needed_by?: string | null
          notes?: string | null
          project_id?: string | null
          quantity?: number
          requested_by?: string | null
          status?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_requests_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_requests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_requests_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      materials: {
        Row: {
          created_at: string
          id: string
          name_ar: string
          name_en: string
          reorder_level: number
          sku: string
          stock_quantity: number
          supplier_id: string | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name_ar: string
          name_en: string
          reorder_level?: number
          sku: string
          stock_quantity?: number
          supplier_id?: string | null
          unit: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name_ar?: string
          name_en?: string
          reorder_level?: number
          sku?: string
          stock_quantity?: number
          supplier_id?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "materials_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body_ar: string | null
          body_en: string | null
          created_at: string
          dedupe_key: string
          entity_id: string | null
          entity_type: string | null
          id: string
          kind: string
          link: string | null
          read_at: string | null
          recipient_id: string
          title_ar: string
          title_en: string
        }
        ComputedFields: never
        Insert: {
          body_ar?: string | null
          body_en?: string | null
          created_at?: string
          dedupe_key: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind: string
          link?: string | null
          read_at?: string | null
          recipient_id: string
          title_ar: string
          title_en: string
        }
        Update: {
          body_ar?: string | null
          body_en?: string | null
          created_at?: string
          dedupe_key?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          recipient_id?: string
          title_ar?: string
          title_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_schedule_templates: {
        Row: {
          active: boolean
          created_at: string
          id: string
          milestones: NonNullable<Json>
          name_ar: string
          name_en: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          milestones?: NonNullable<Json>
          name_ar: string
          name_en: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          milestones?: NonNullable<Json>
          name_ar?: string
          name_en?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          client_id: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency_code"]
          due_date: string
          id: string
          kind: string
          label_ar: string
          label_en: string
          manual_fx_rate: number | null
          notes: string | null
          paid_at: string | null
          paid_by: string | null
          paid_fx_rate: number | null
          recorded_by: string | null
          replaces_payment_id: string | null
          source_id: string | null
          status: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id?: string | null
          created_at?: string
          currency: Database["public"]["Enums"]["currency_code"]
          due_date: string
          id?: string
          kind?: string
          label_ar: string
          label_en: string
          manual_fx_rate?: number | null
          notes?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_fx_rate?: number | null
          recorded_by?: string | null
          replaces_payment_id?: string | null
          source_id?: string | null
          status?: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency_code"]
          due_date?: string
          id?: string
          kind?: string
          label_ar?: string
          label_en?: string
          manual_fx_rate?: number | null
          notes?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_fx_rate?: number | null
          recorded_by?: string | null
          replaces_payment_id?: string | null
          source_id?: string | null
          status?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_replaces_payment_id_fkey"
            columns: ["replaces_payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_replaces_payment_id_fkey"
            columns: ["replaces_payment_id"]
            isOneToOne: false
            referencedRelation: "payments_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_overrides: {
        Row: {
          action: string
          allowed: boolean
          configuration: NonNullable<Json>
          id: string
          resource: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          allowed: boolean
          configuration?: NonNullable<Json>
          id?: string
          resource: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          action?: string
          allowed?: boolean
          configuration?: NonNullable<Json>
          id?: string
          resource?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      petty_cash_logs: {
        Row: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency_code"]
          description: string
          entry_date: string
          entry_type: string
          holder_id: string | null
          id: string
          manual_fx_rate: number | null
          project_id: string | null
          recorded_by: string | null
          status: string
          unit_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          currency: Database["public"]["Enums"]["currency_code"]
          description: string
          entry_date: string
          entry_type: string
          holder_id?: string | null
          id?: string
          manual_fx_rate?: number | null
          project_id?: string | null
          recorded_by?: string | null
          status?: string
          unit_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency_code"]
          description?: string
          entry_date?: string
          entry_type?: string
          holder_id?: string | null
          id?: string
          manual_fx_rate?: number | null
          project_id?: string | null
          recorded_by?: string | null
          status?: string
          unit_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "petty_cash_logs_holder_id_fkey"
            columns: ["holder_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "petty_cash_logs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "petty_cash_logs_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          deleted_at: string | null
          full_name: string
          full_name_ar: string | null
          id: string
          phone: string | null
          preferred_language: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          deleted_at?: string | null
          full_name: string
          full_name_ar?: string | null
          id: string
          phone?: string | null
          preferred_language?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          deleted_at?: string | null
          full_name?: string
          full_name_ar?: string | null
          id?: string
          phone?: string | null
          preferred_language?: string
          updated_at?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          archived_at: string | null
          code: string
          completion_percentage: number
          created_at: string
          created_by: string | null
          description_ar: string | null
          description_en: string | null
          id: string
          location_ar: string
          location_en: string
          name_ar: string
          name_en: string
          start_date: string | null
          status: string
          target_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          code: string
          completion_percentage?: number
          created_at?: string
          created_by?: string | null
          description_ar?: string | null
          description_en?: string | null
          id?: string
          location_ar?: string
          location_en?: string
          name_ar: string
          name_en: string
          start_date?: string | null
          status?: string
          target_date?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          code?: string
          completion_percentage?: number
          created_at?: string
          created_by?: string | null
          description_ar?: string | null
          description_en?: string | null
          id?: string
          location_ar?: string
          location_en?: string
          name_ar?: string
          name_en?: string
          start_date?: string | null
          status?: string
          target_date?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      quotation_counters: {
        Row: {
          last_value: number
          year: number
        }
        ComputedFields: never
        Insert: {
          last_value: number
          year: number
        }
        Update: {
          last_value?: number
          year?: number
        }
        Relationships: []
      }
      quotation_financials: {
        Row: {
          internal_cost_per_sqm: number
          item_costs: NonNullable<Json>
          net_profit_syp: number
          net_profit_usd: number
          profit_margin_percentage: number
          quotation_id: string
          total_internal_cost: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          internal_cost_per_sqm?: number
          item_costs?: NonNullable<Json>
          net_profit_syp?: number
          net_profit_usd?: number
          profit_margin_percentage?: number
          quotation_id: string
          total_internal_cost?: number
          updated_at?: string
        }
        Update: {
          internal_cost_per_sqm?: number
          item_costs?: NonNullable<Json>
          net_profit_syp?: number
          net_profit_usd?: number
          profit_margin_percentage?: number
          quotation_id?: string
          total_internal_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotation_financials_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: true
            referencedRelation: "quotation_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotation_financials_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: true
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
        ]
      }
      quotation_items: {
        Row: {
          category_ar: string | null
          category_en: string | null
          created_at: string
          id: string
          name_ar: string | null
          name_en: string | null
          option_id: string | null
          price_overridden: boolean
          quantity: number
          quotation_id: string
          sort_order: number
          specification: string | null
          unit: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          category_ar?: string | null
          category_en?: string | null
          created_at?: string
          id?: string
          name_ar?: string | null
          name_en?: string | null
          option_id?: string | null
          price_overridden?: boolean
          quantity?: number
          quotation_id: string
          sort_order?: number
          specification?: string | null
          unit?: string | null
          unit_price?: number
        }
        Update: {
          category_ar?: string | null
          category_en?: string | null
          created_at?: string
          id?: string
          name_ar?: string | null
          name_en?: string | null
          option_id?: string | null
          price_overridden?: boolean
          quantity?: number
          quotation_id?: string
          sort_order?: number
          specification?: string | null
          unit?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotation_items_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "boq_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotation_items_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotation_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotation_items_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
        ]
      }
      quotations: {
        Row: {
          area_sqm: number
          client_id: string | null
          client_name: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency_code"]
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          design_preferences: string | null
          id: string
          is_current: boolean
          manual_fx_rate: number
          payment_schedule: NonNullable<Json>
          pdf_path: string | null
          quotation_number: string
          quote_date: string
          root_id: string | null
          schedule_created_at: string | null
          selling_price_per_sqm: number
          selling_total: number
          sent_at: string | null
          status: string
          supersedes_id: string | null
          terms: string | null
          unit_id: string
          updated_at: string
          valid_until: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          area_sqm: number
          client_id?: string | null
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency_code"]
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          design_preferences?: string | null
          id?: string
          is_current?: boolean
          manual_fx_rate: number
          payment_schedule?: NonNullable<Json>
          pdf_path?: string | null
          quotation_number?: string
          quote_date?: string
          root_id?: string | null
          schedule_created_at?: string | null
          selling_price_per_sqm?: number
          selling_total?: number
          sent_at?: string | null
          status?: string
          supersedes_id?: string | null
          terms?: string | null
          unit_id: string
          updated_at?: string
          valid_until?: string | null
          version?: number
        }
        Update: {
          area_sqm?: number
          client_id?: string | null
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency_code"]
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          design_preferences?: string | null
          id?: string
          is_current?: boolean
          manual_fx_rate?: number
          payment_schedule?: NonNullable<Json>
          pdf_path?: string | null
          quotation_number?: string
          quote_date?: string
          root_id?: string | null
          schedule_created_at?: string | null
          selling_price_per_sqm?: number
          selling_total?: number
          sent_at?: string | null
          status?: string
          supersedes_id?: string | null
          terms?: string | null
          unit_id?: string
          updated_at?: string
          valid_until?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotations_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "quotation_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      sample_records: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
        }
        Relationships: []
      }
      site_photos: {
        Row: {
          caption_ar: string | null
          caption_en: string | null
          created_at: string
          file_path: string
          id: string
          is_client_visible: boolean
          taken_at: string
          unit_id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          caption_ar?: string | null
          caption_en?: string | null
          created_at?: string
          file_path: string
          id?: string
          is_client_visible?: boolean
          taken_at?: string
          unit_id: string
          uploaded_by?: string | null
        }
        Update: {
          caption_ar?: string | null
          caption_en?: string | null
          created_at?: string
          file_path?: string
          id?: string
          is_client_visible?: boolean
          taken_at?: string
          unit_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_photos_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      snag_items: {
        Row: {
          archived_at: string | null
          assignee_id: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          stage_id: string | null
          status: string
          title_ar: string
          title_en: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          assignee_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          stage_id?: string | null
          status?: string
          title_ar: string
          title_en: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          assignee_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          stage_id?: string | null
          status?: string
          title_ar?: string
          title_en?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "snag_items_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "snag_items_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_template_stages: {
        Row: {
          default_duration_days: number | null
          id: string
          name_ar: string
          name_en: string
          sort_order: number
          template_id: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          default_duration_days?: number | null
          id?: string
          name_ar: string
          name_en: string
          sort_order?: number
          template_id: string
          weight?: number
        }
        Update: {
          default_duration_days?: number | null
          id?: string
          name_ar?: string
          name_en?: string
          sort_order?: number
          template_id?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "stage_template_stages_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "stage_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_template_tasks: {
        Row: {
          completion_weight: number
          id: string
          sort_order: number
          template_stage_id: string
          title_ar: string
          title_en: string
        }
        ComputedFields: never
        Insert: {
          completion_weight?: number
          id?: string
          sort_order?: number
          template_stage_id: string
          title_ar: string
          title_en: string
        }
        Update: {
          completion_weight?: number
          id?: string
          sort_order?: number
          template_stage_id?: string
          title_ar?: string
          title_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "stage_template_tasks_template_stage_id_fkey"
            columns: ["template_stage_id"]
            isOneToOne: false
            referencedRelation: "stage_template_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_templates: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          kind: Database["public"]["Enums"]["stage_kind"]
          name_ar: string
          name_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["stage_kind"]
          name_ar: string
          name_en: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["stage_kind"]
          name_ar?: string
          name_en?: string
          updated_at?: string
        }
        Relationships: []
      }
      stages: {
        Row: {
          completion_percentage: number
          created_at: string
          due_date: string | null
          id: string
          kind: Database["public"]["Enums"]["stage_kind"]
          name_ar: string
          name_en: string
          project_id: string
          sort_order: number
          start_date: string | null
          unit_id: string | null
          updated_at: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          completion_percentage?: number
          created_at?: string
          due_date?: string | null
          id?: string
          kind: Database["public"]["Enums"]["stage_kind"]
          name_ar: string
          name_en: string
          project_id: string
          sort_order?: number
          start_date?: string | null
          unit_id?: string | null
          updated_at?: string
          weight?: number
        }
        Update: {
          completion_percentage?: number
          created_at?: string
          due_date?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["stage_kind"]
          name_ar?: string
          name_en?: string
          project_id?: string
          sort_order?: number
          start_date?: string | null
          unit_id?: string | null
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "stages_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stages_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          confirms_movement_id: string | null
          created_at: string
          id: string
          material_id: string
          movement_type: string
          notes: string | null
          project_id: string | null
          quantity: number
          recorded_by: string | null
          request_id: string | null
          supplier_id: string | null
          task_id: string | null
          unit_id: string | null
        }
        ComputedFields: never
        Insert: {
          confirms_movement_id?: string | null
          created_at?: string
          id?: string
          material_id: string
          movement_type: string
          notes?: string | null
          project_id?: string | null
          quantity: number
          recorded_by?: string | null
          request_id?: string | null
          supplier_id?: string | null
          task_id?: string | null
          unit_id?: string | null
        }
        Update: {
          confirms_movement_id?: string | null
          created_at?: string
          id?: string
          material_id?: string
          movement_type?: string
          notes?: string | null
          project_id?: string | null
          quantity?: number
          recorded_by?: string | null
          request_id?: string | null
          supplier_id?: string | null
          task_id?: string | null
          unit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_confirms_movement_id_fkey"
            columns: ["confirms_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_bills: {
        Row: {
          amount: number
          bill_date: string
          bill_number: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency_code"]
          description: string
          due_date: string | null
          id: string
          manual_fx_rate: number | null
          paid_at: string | null
          paid_by: string | null
          paid_fx_rate: number | null
          project_id: string | null
          recorded_by: string | null
          status: string
          supplier_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          bill_date?: string
          bill_number?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          currency: Database["public"]["Enums"]["currency_code"]
          description: string
          due_date?: string | null
          id?: string
          manual_fx_rate?: number | null
          paid_at?: string | null
          paid_by?: string | null
          paid_fx_rate?: number | null
          project_id?: string | null
          recorded_by?: string | null
          status?: string
          supplier_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          bill_date?: string
          bill_number?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency_code"]
          description?: string
          due_date?: string | null
          id?: string
          manual_fx_rate?: number | null
          paid_at?: string | null
          paid_by?: string | null
          paid_fx_rate?: number | null
          project_id?: string | null
          recorded_by?: string | null
          status?: string
          supplier_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_bills_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_bills_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          active: boolean
          contact_name: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          specialty: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          specialty?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          specialty?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      task_activity: {
        Row: {
          author_id: string | null
          created_at: string
          id: string
          new_status: Database["public"]["Enums"]["task_status"]
          note: string | null
          previous_status: Database["public"]["Enums"]["task_status"] | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          created_at?: string
          id?: string
          new_status: Database["public"]["Enums"]["task_status"]
          note?: string | null
          previous_status?: Database["public"]["Enums"]["task_status"] | null
          task_id: string
        }
        Update: {
          author_id?: string | null
          created_at?: string
          id?: string
          new_status?: Database["public"]["Enums"]["task_status"]
          note?: string | null
          previous_status?: Database["public"]["Enums"]["task_status"] | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_activity_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_costs: {
        Row: {
          contractor_rate_syp: number | null
          contractor_rate_usd: number | null
          cost_syp: number | null
          cost_usd: number | null
          created_at: string
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contractor_rate_syp?: number | null
          contractor_rate_usd?: number | null
          cost_syp?: number | null
          cost_usd?: number | null
          created_at?: string
          task_id: string
          updated_at?: string
        }
        Update: {
          contractor_rate_syp?: number | null
          contractor_rate_usd?: number | null
          cost_syp?: number | null
          cost_usd?: number | null
          created_at?: string
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_costs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string | null
          completed_at: string | null
          completion_weight: number
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          sort_order: number
          stage_id: string
          status: Database["public"]["Enums"]["task_status"]
          title_ar: string
          title_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          completed_at?: string | null
          completion_weight?: number
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          sort_order?: number
          stage_id: string
          status?: Database["public"]["Enums"]["task_status"]
          title_ar: string
          title_en: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          completed_at?: string | null
          completion_weight?: number
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          sort_order?: number
          stage_id?: string
          status?: Database["public"]["Enums"]["task_status"]
          title_ar?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "stages"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_clients: {
        Row: {
          client_id: string
          created_at: string
          id: string
          linked_by: string | null
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          linked_by?: string | null
          unit_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          linked_by?: string | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_clients_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: true
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          archived_at: string | null
          area_sqm: number
          completion_percentage: number
          created_at: string
          floor: number
          id: string
          orientation_ar: string | null
          orientation_en: string | null
          price_syp: number | null
          price_usd: number | null
          project_id: string
          status: Database["public"]["Enums"]["unit_status"]
          unit_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          area_sqm: number
          completion_percentage?: number
          created_at?: string
          floor: number
          id?: string
          orientation_ar?: string | null
          orientation_en?: string | null
          price_syp?: number | null
          price_usd?: number | null
          project_id: string
          status?: Database["public"]["Enums"]["unit_status"]
          unit_number: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          area_sqm?: number
          completion_percentage?: number
          created_at?: string
          floor?: number
          id?: string
          orientation_ar?: string | null
          orientation_en?: string | null
          price_syp?: number | null
          price_usd?: number | null
          project_id?: string
          status?: Database["public"]["Enums"]["unit_status"]
          unit_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "units_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          assigned_by: string | null
          created_at: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          created_at?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      contractor_payable: {
        Row: {
          contractor_id: string | null
          payable_syp: number | null
          payable_usd: number | null
          project_id: string | null
          task_count: number | null
          unit_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "stages_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stages_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboard_cash_flow: {
        Row: {
          currency: Database["public"]["Enums"]["currency_code"] | null
          direction: string | null
          month: string | null
          total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      payments_status: {
        Row: {
          amount: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          client_id: string | null
          computed_status: string | null
          created_at: string | null
          currency: Database["public"]["Enums"]["currency_code"] | null
          due_date: string | null
          id: string | null
          kind: string | null
          label_ar: string | null
          label_en: string | null
          manual_fx_rate: number | null
          notes: string | null
          paid_at: string | null
          paid_by: string | null
          paid_fx_rate: number | null
          recorded_by: string | null
          replaces_payment_id: string | null
          source_id: string | null
          status: string | null
          unit_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id?: string | null
          computed_status?: never
          created_at?: string | null
          currency?: Database["public"]["Enums"]["currency_code"] | null
          due_date?: string | null
          id?: string | null
          kind?: string | null
          label_ar?: string | null
          label_en?: string | null
          manual_fx_rate?: number | null
          notes?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_fx_rate?: number | null
          recorded_by?: string | null
          replaces_payment_id?: string | null
          source_id?: string | null
          status?: string | null
          unit_id?: string | null
          updated_at?: string | null
        }
        Update: {
          amount?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id?: string | null
          computed_status?: never
          created_at?: string | null
          currency?: Database["public"]["Enums"]["currency_code"] | null
          due_date?: string | null
          id?: string | null
          kind?: string | null
          label_ar?: string | null
          label_en?: string | null
          manual_fx_rate?: number | null
          notes?: string | null
          paid_at?: string | null
          paid_by?: string | null
          paid_fx_rate?: number | null
          recorded_by?: string | null
          replaces_payment_id?: string | null
          source_id?: string | null
          status?: string | null
          unit_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_replaces_payment_id_fkey"
            columns: ["replaces_payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_replaces_payment_id_fkey"
            columns: ["replaces_payment_id"]
            isOneToOne: false
            referencedRelation: "payments_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      quotation_documents: {
        Row: {
          area_sqm: number | null
          client_id: string | null
          client_name: string | null
          currency: Database["public"]["Enums"]["currency_code"] | null
          design_preferences: string | null
          floor: number | null
          id: string | null
          items: Json | null
          location_ar: string | null
          location_en: string | null
          manual_fx_rate: number | null
          payment_schedule: Json | null
          project_name_ar: string | null
          project_name_en: string | null
          quotation_number: string | null
          quote_date: string | null
          selling_price_per_sqm: number | null
          selling_total: number | null
          status: string | null
          terms: string | null
          unit_id: string | null
          unit_number: string | null
          valid_until: string | null
          version: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "quotations_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      apply_config: { Args: { _cfg: Json }; Returns: undefined }
      apply_stage_template: {
        Args: { _project_id: string; _template_id: string; _unit_id?: string }
        Returns: number
      }
      approve_contractor_extract: { Args: { _id: string }; Returns: undefined }
      assert_other_super_admin: {
        Args: { _excluding: string }
        Returns: undefined
      }
      assert_payout_manager: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      assignable_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          full_name_ar: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
        }[]
      }
      attachment_access: {
        Args: {
          _entity_id: string
          _entity_type: string
          _user_id: string
          _write: boolean
        }
        Returns: boolean
      }
      build_config_snapshot: { Args: Record<PropertyKey, never>; Returns: Json }
      can_access_project: {
        Args: { _project_id: string; _user_id: string }
        Returns: boolean
      }
      can_access_unit: {
        Args: { _unit_id: string; _user_id: string }
        Returns: boolean
      }
      cancel_change_order: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      cancel_supplier_bill: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      copy_quotation: {
        Args: { _id: string; _revise: boolean }
        Returns: string
      }
      create_config_snapshot: { Args: { _name: string }; Returns: string }
      create_schedule_from_quotation: {
        Args: { _id: string; _start: string }
        Returns: number
      }
      decide_change_order: {
        Args: {
          _approve: boolean
          _comment?: string
          _id: string
          _override_reason?: string
        }
        Returns: undefined
      }
      decide_petty_cash: {
        Args: { _approve: boolean; _id: string }
        Returns: undefined
      }
      delete_contractor_extract: { Args: { _id: string }; Returns: undefined }
      display_names: {
        Args: { _ids: string[] }
        Returns: {
          full_name: string
          full_name_ar: string
          id: string
        }[]
      }
      generate_contractor_extract: {
        Args: {
          _contractor: string
          _end: string
          _project: string
          _start: string
          _unit: string
        }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_active_user: { Args: { _user_id: string }; Returns: boolean }
      is_back_office: { Args: { _user_id: string }; Returns: boolean }
      is_field_role: { Args: { _user_id: string }; Returns: boolean }
      is_finance: { Args: { _user_id: string }; Returns: boolean }
      is_manager: { Args: { _user_id: string }; Returns: boolean }
      is_office_staff: { Args: { _user_id: string }; Returns: boolean }
      is_unit_client: {
        Args: { _unit_id: string; _user_id: string }
        Returns: boolean
      }
      ledger_summary: {
        Args: {
          _category?: string
          _cp_id?: string
          _cp_type?: string
          _direction?: string
          _from?: string
          _project?: string
          _to?: string
          _unit?: string
        }
        Returns: {
          currency: Database["public"]["Enums"]["currency_code"]
          entry_count: number
          total_in: number
          total_out: number
        }[]
      }
      link_client_to_unit: {
        Args: { _client_id: string; _replace?: boolean; _unit_id: string }
        Returns: string
      }
      module_allowed: {
        Args: { _resource: string; _user_id: string }
        Returns: boolean
      }
      my_payout_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          approved: number
          currency: string
          earned: number
          in_review: number
          not_extracted: number
          paid: number
        }[]
      }
      my_task_materials: {
        Args: Record<PropertyKey, never>
        Returns: {
          confirmed: boolean
          material_ar: string
          material_en: string
          quantity: number
          task_id: string
          task_title_ar: string
          task_title_en: string
          unit: string
        }[]
      }
      notify_users: {
        Args: {
          _body_ar: string
          _body_en: string
          _dedupe: string
          _entity_id: string
          _entity_type: string
          _include_actor?: boolean
          _kind: string
          _link: string
          _recipients: string[]
          _title_ar: string
          _title_en: string
        }
        Returns: undefined
      }
      pay_contractor_extract: {
        Args: { _fx_rate: number; _id: string; _paid_at: string }
        Returns: undefined
      }
      pay_supplier_bill: {
        Args: { _fx_rate?: number; _id: string; _paid_at: string }
        Returns: undefined
      }
      post_ledger: {
        Args: {
          _amount: number
          _category: string
          _cp_id: string
          _cp_name: string
          _cp_type: string
          _currency: Database["public"]["Enums"]["currency_code"]
          _date: string
          _desc_ar: string
          _desc_en: string
          _direction: string
          _fx: number
          _project: string
          _ref_id: string
          _ref_type: string
          _unit: string
        }
        Returns: string
      }
      recalculate_parent: {
        Args: { _project_id: string; _unit_id: string }
        Returns: undefined
      }
      recalculate_stage: { Args: { _stage_id: string }; Returns: undefined }
      record_payment: {
        Args: {
          _fx_rate?: number
          _notes?: string
          _paid_at: string
          _payment_id: string
        }
        Returns: undefined
      }
      refresh_due_notifications: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      remove_sample_data: { Args: Record<PropertyKey, never>; Returns: Json }
      reverse_ledger_entry: {
        Args: { _entry_id: string; _reason: string }
        Returns: string
      }
      reverse_ledger_ref: {
        Args: { _reason: string; _ref_id: string; _ref_type: string }
        Returns: number
      }
      reverse_payment: {
        Args: { _payment_id: string; _reason: string }
        Returns: string
      }
      role_user_ids: {
        Args: { _roles: Database["public"]["Enums"]["app_role"][] }
        Returns: string[]
      }
      save_quotation: {
        Args: { _financials: Json; _header: Json; _id: string; _items: Json }
        Returns: string
      }
      send_change_order: { Args: { _id: string }; Returns: undefined }
      set_material_request_status: {
        Args: { _id: string; _note?: string; _status: string }
        Returns: undefined
      }
      set_quotation_pdf: {
        Args: { _id: string; _path: string }
        Returns: undefined
      }
      set_quotation_status: {
        Args: { _id: string; _note?: string; _status: string }
        Returns: undefined
      }
      unit_client_ids: { Args: { _unit_id: string }; Returns: string[] }
      update_task_status: {
        Args: {
          _note?: string
          _status: Database["public"]["Enums"]["task_status"]
          _task_id: string
        }
        Returns: undefined
      }
      void_labor_log: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      void_petty_cash: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "super_admin"
        | "accountant"
        | "engineering_supervisor"
        | "site_engineer"
        | "contractor"
        | "craftsman"
        | "client"
      approval_status: "pending" | "approved" | "rejected"
      currency_code: "USD" | "SYP"
      stage_kind: "construction" | "finishing"
      task_status: "pending" | "in_progress" | "done" | "issue"
      unit_status: "available" | "reserved" | "sold"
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
      app_role: [
        "super_admin",
        "accountant",
        "engineering_supervisor",
        "site_engineer",
        "contractor",
        "craftsman",
        "client",
      ],
      approval_status: ["pending", "approved", "rejected"],
      currency_code: ["USD", "SYP"],
      stage_kind: ["construction", "finishing"],
      task_status: ["pending", "in_progress", "done", "issue"],
      unit_status: ["available", "reserved", "sold"],
    },
  },
} as const
