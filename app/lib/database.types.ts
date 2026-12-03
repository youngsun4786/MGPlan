export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '14.4'
  }
  public: {
    Tables: {
      call_records: {
        Row: {
          a2ui_messages: Json | null
          audio_storage_path: string | null
          audio_url: string | null
          caller_name: string | null
          caller_phone: string
          created_at: string
          created_by: string | null
          customer_id: string | null
          direction: Database['public']['Enums']['call_direction']
          duration_seconds: number | null
          error_message: string | null
          external_call_id: string | null
          extracted_data: Json | null
          id: string
          processing_status: Database['public']['Enums']['call_processing_status']
          recorded_at: string
          summary: string | null
          task_id: string | null
          transcript: string | null
          updated_at: string
        }
        Insert: {
          a2ui_messages?: Json | null
          audio_storage_path?: string | null
          audio_url?: string | null
          caller_name?: string | null
          caller_phone: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          direction: Database['public']['Enums']['call_direction']
          duration_seconds?: number | null
          error_message?: string | null
          external_call_id?: string | null
          extracted_data?: Json | null
          id?: string
          processing_status?: Database['public']['Enums']['call_processing_status']
          recorded_at?: string
          summary?: string | null
          task_id?: string | null
          transcript?: string | null
          updated_at?: string
        }
        Update: {
          a2ui_messages?: Json | null
          audio_storage_path?: string | null
          audio_url?: string | null
          caller_name?: string | null
          caller_phone?: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          direction?: Database['public']['Enums']['call_direction']
          duration_seconds?: number | null
          error_message?: string | null
          external_call_id?: string | null
          extracted_data?: Json | null
          id?: string
          processing_status?: Database['public']['Enums']['call_processing_status']
          recorded_at?: string
          summary?: string | null
          task_id?: string | null
          transcript?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'call_records_customer_id_fkey'
            columns: ['customer_id']
            isOneToOne: false
            referencedRelation: 'customers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'call_records_task_id_fkey'
            columns: ['task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'call_records_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
        ]
      }
      customers: {
        Row: {
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          identity_key: string
          name: string
          notes: string | null
          phone: string | null
          phone_normalized: string | null
          tags: string[]
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          identity_key?: string
          name: string
          notes?: string | null
          phone?: string | null
          phone_normalized?: string | null
          tags?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          identity_key?: string
          name?: string
          notes?: string | null
          phone?: string | null
          phone_normalized?: string | null
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'customers_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
        ]
      }
      email_records: {
        Row: {
          a2ui_messages: Json | null
          attachment_names: string[]
          body_text: string | null
          category: Database['public']['Enums']['email_category']
          confidence: number | null
          created_at: string
          customer_id: string | null
          error_message: string | null
          extracted_data: Json | null
          gmail_message_id: string
          gmail_thread_id: string | null
          has_attachments: boolean
          id: string
          is_business_relevant: boolean
          received_at: string
          relevance_reason: string | null
          reply_to: string | null
          sender_email: string
          sender_name: string | null
          snippet: string | null
          subject: string
          summary: string | null
          sweep_run_id: string | null
          task_id: string | null
          triage_status: Database['public']['Enums']['email_triage_status']
          updated_at: string
        }
        Insert: {
          a2ui_messages?: Json | null
          attachment_names?: string[]
          body_text?: string | null
          category?: Database['public']['Enums']['email_category']
          confidence?: number | null
          created_at?: string
          customer_id?: string | null
          error_message?: string | null
          extracted_data?: Json | null
          gmail_message_id: string
          gmail_thread_id?: string | null
          has_attachments?: boolean
          id?: string
          is_business_relevant?: boolean
          received_at?: string
          relevance_reason?: string | null
          reply_to?: string | null
          sender_email: string
          sender_name?: string | null
          snippet?: string | null
          subject?: string
          summary?: string | null
          sweep_run_id?: string | null
          task_id?: string | null
          triage_status?: Database['public']['Enums']['email_triage_status']
          updated_at?: string
        }
        Update: {
          a2ui_messages?: Json | null
          attachment_names?: string[]
          body_text?: string | null
          category?: Database['public']['Enums']['email_category']
          confidence?: number | null
          created_at?: string
          customer_id?: string | null
          error_message?: string | null
          extracted_data?: Json | null
          gmail_message_id?: string
          gmail_thread_id?: string | null
          has_attachments?: boolean
          id?: string
          is_business_relevant?: boolean
          received_at?: string
          relevance_reason?: string | null
          reply_to?: string | null
          sender_email?: string
          sender_name?: string | null
          snippet?: string | null
          subject?: string
          summary?: string | null
          sweep_run_id?: string | null
          task_id?: string | null
          triage_status?: Database['public']['Enums']['email_triage_status']
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'email_records_sweep_run_id_fkey'
            columns: ['sweep_run_id']
            isOneToOne: false
            referencedRelation: 'email_sweep_runs'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'email_records_customer_id_fkey'
            columns: ['customer_id']
            isOneToOne: false
            referencedRelation: 'customers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'email_records_task_id_fkey'
            columns: ['task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
        ]
      }
      email_sweep_runs: {
        Row: {
          error_count: number
          error_message: string | null
          finished_at: string | null
          id: string
          messages_scanned: number
          query_used: string
          skipped_count: number
          started_at: string
          status: Database['public']['Enums']['email_sweep_status']
          tasks_created: number
          trigger_type: string
          triggered_by: string | null
        }
        Insert: {
          error_count?: number
          error_message?: string | null
          finished_at?: string | null
          id?: string
          messages_scanned?: number
          query_used?: string
          skipped_count?: number
          started_at?: string
          status?: Database['public']['Enums']['email_sweep_status']
          tasks_created?: number
          trigger_type: string
          triggered_by?: string | null
        }
        Update: {
          error_count?: number
          error_message?: string | null
          finished_at?: string | null
          id?: string
          messages_scanned?: number
          query_used?: string
          skipped_count?: number
          started_at?: string
          status?: Database['public']['Enums']['email_sweep_status']
          tasks_created?: number
          trigger_type?: string
          triggered_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'email_sweep_runs_triggered_by_fkey'
            columns: ['triggered_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          staff_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          staff_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          staff_id: string
        }
        Relationships: []
      }
      staff: {
        Row: {
          created_at: string
          display_name: string
          email: string
          id: string
        }
        Insert: {
          created_at?: string
          display_name: string
          email: string
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          email?: string
          id?: string
        }
        Relationships: []
      }
      store_credit_accounts: {
        Row: {
          balance_cents: number
          created_at: string
          created_by: string | null
          currency: string
          customer_id: string
          external_sheet_row_id: string | null
          external_sheet_workbook_id: string | null
          id: string
          notes: string | null
          requested_at: string
          status: Database['public']['Enums']['store_credit_status']
          updated_at: string
          version: number
        }
        Insert: {
          balance_cents?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_id: string
          external_sheet_row_id?: string | null
          external_sheet_workbook_id?: string | null
          id?: string
          notes?: string | null
          requested_at?: string
          status?: Database['public']['Enums']['store_credit_status']
          updated_at?: string
          version?: number
        }
        Update: {
          balance_cents?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_id?: string
          external_sheet_row_id?: string | null
          external_sheet_workbook_id?: string | null
          id?: string
          notes?: string | null
          requested_at?: string
          status?: Database['public']['Enums']['store_credit_status']
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: 'store_credit_accounts_customer_id_fkey'
            columns: ['customer_id']
            isOneToOne: true
            referencedRelation: 'customers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'store_credit_accounts_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
        ]
      }
      store_credit_transactions: {
        Row: {
          account_id: string
          balance_after_cents: number
          balance_version: number
          created_at: string
          currency: string
          delta_cents: number
          id: string
          occurred_at: string
          performed_by: string | null
          reason: string
          reference_note: string | null
          type: Database['public']['Enums']['store_credit_tx_type']
        }
        Insert: {
          account_id: string
          balance_after_cents: number
          balance_version: number
          created_at?: string
          currency?: string
          delta_cents: number
          id?: string
          occurred_at?: string
          performed_by?: string | null
          reason: string
          reference_note?: string | null
          type: Database['public']['Enums']['store_credit_tx_type']
        }
        Update: {
          account_id?: string
          balance_after_cents?: number
          balance_version?: number
          created_at?: string
          currency?: string
          delta_cents?: number
          id?: string
          occurred_at?: string
          performed_by?: string | null
          reason?: string
          reference_note?: string | null
          type?: Database['public']['Enums']['store_credit_tx_type']
        }
        Relationships: [
          {
            foreignKeyName: 'store_credit_transactions_account_id_fkey'
            columns: ['account_id']
            isOneToOne: false
            referencedRelation: 'store_credit_accounts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'store_credit_transactions_performed_by_fkey'
            columns: ['performed_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
        ]
      }
      tasks: {
        Row: {
          call_record_id: string | null
          client_name: string
          created_at: string
          created_by: string | null
          customer_id: string | null
          email_record_id: string | null
          id: string
          last_updated_by: string | null
          notes: string | null
          phone: string
          preferred_datetime: string | null
          request_type: Database['public']['Enums']['request_type']
          screenshot_url: string | null
          service: string | null
          source: Database['public']['Enums']['task_source']
          status: Database['public']['Enums']['task_status']
          summary: string | null
          updated_at: string
        }
        Insert: {
          call_record_id?: string | null
          client_name: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          email_record_id?: string | null
          id?: string
          last_updated_by?: string | null
          notes?: string | null
          phone?: string
          preferred_datetime?: string | null
          request_type: Database['public']['Enums']['request_type']
          screenshot_url?: string | null
          service?: string | null
          source?: Database['public']['Enums']['task_source']
          status?: Database['public']['Enums']['task_status']
          summary?: string | null
          updated_at?: string
        }
        Update: {
          call_record_id?: string | null
          client_name?: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          email_record_id?: string | null
          id?: string
          last_updated_by?: string | null
          notes?: string | null
          phone?: string
          preferred_datetime?: string | null
          request_type?: Database['public']['Enums']['request_type']
          screenshot_url?: string | null
          service?: string | null
          source?: Database['public']['Enums']['task_source']
          status?: Database['public']['Enums']['task_status']
          summary?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'tasks_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'tasks_last_updated_by_fkey'
            columns: ['last_updated_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'tasks_customer_id_fkey'
            columns: ['customer_id']
            isOneToOne: false
            referencedRelation: 'customers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'tasks_call_record_id_fkey'
            columns: ['call_record_id']
            isOneToOne: false
            referencedRelation: 'call_records'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'tasks_email_record_id_fkey'
            columns: ['email_record_id']
            isOneToOne: false
            referencedRelation: 'email_records'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      record_store_credit_transaction: {
        Args: {
          p_account_id: string
          p_delta_cents: number
          p_expected_version?: number | null
          p_performed_by?: string | null
          p_reason: string
          p_reference_note?: string | null
          p_type: Database['public']['Enums']['store_credit_tx_type']
        }
        Returns: Database['public']['Tables']['store_credit_transactions']['Row']
      }
    }
    Enums: {
      call_direction: 'inbound' | 'outbound'
      call_processing_status:
        | 'pending'
        | 'transcribing'
        | 'summarizing'
        | 'completed'
        | 'failed'
      email_category:
        | 'website_form'
        | 'customer_booking'
        | 'customer_inquiry'
        | 'store_credit'
        | 'purchase_order'
        | 'vendor_ops'
        | 'non_business'
      email_sweep_status: 'running' | 'completed' | 'partial' | 'failed'
      email_triage_status: 'task_created' | 'skipped' | 'promoted' | 'failed'
      request_type:
        | 'new_booking'
        | 'change_time'
        | 'change_therapist'
        | 'store_credit'
        | 'inquiry'
        | 'purchase_order'
        | 'other'
      store_credit_status:
        | 'requested'
        | 'onboarding'
        | 'active'
        | 'paused'
        | 'depleted'
      store_credit_tx_type:
        | 'credit_add'
        | 'credit_redeem'
        | 'adjustment'
        | 'import_opening'
      task_source:
        | 'manual'
        | 'phone_ai'
        | 'kakaotalk'
        | 'store_credit'
        | 'walk_in'
        | 'gmail'
        | 'website_form'
        | 'other'
      task_status: 'open' | 'in_progress' | 'done'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema['Enums']
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      call_direction: ['inbound', 'outbound'],
      call_processing_status: [
        'pending',
        'transcribing',
        'summarizing',
        'completed',
        'failed',
      ],
      email_category: [
        'website_form',
        'customer_booking',
        'customer_inquiry',
        'store_credit',
        'purchase_order',
        'vendor_ops',
        'non_business',
      ],
      email_sweep_status: ['running', 'completed', 'partial', 'failed'],
      email_triage_status: ['task_created', 'skipped', 'promoted', 'failed'],
      request_type: [
        'new_booking',
        'change_time',
        'change_therapist',
        'store_credit',
        'inquiry',
        'purchase_order',
        'other',
      ],
      store_credit_status: ['requested', 'onboarding', 'active', 'paused', 'depleted'],
      store_credit_tx_type: [
        'credit_add',
        'credit_redeem',
        'adjustment',
        'import_opening',
      ],
      task_source: [
        'manual',
        'phone_ai',
        'kakaotalk',
        'store_credit',
        'walk_in',
        'gmail',
        'website_form',
        'other',
      ],
      task_status: ['open', 'in_progress', 'done'],
    },
  },
} as const

export type Task = Database['public']['Tables']['tasks']['Row']
export type TaskInsert = Database['public']['Tables']['tasks']['Insert']
export type TaskUpdate = Database['public']['Tables']['tasks']['Update']
export type Staff = Database['public']['Tables']['staff']['Row']
export type Customer = Database['public']['Tables']['customers']['Row']
export type CustomerInsert = Database['public']['Tables']['customers']['Insert']
export type CustomerUpdate = Database['public']['Tables']['customers']['Update']
export type CallRecord = Database['public']['Tables']['call_records']['Row']
export type CallRecordInsert = Database['public']['Tables']['call_records']['Insert']
export type EmailRecord = Database['public']['Tables']['email_records']['Row']
export type EmailRecordInsert = Database['public']['Tables']['email_records']['Insert']
export type EmailSweepRun = Database['public']['Tables']['email_sweep_runs']['Row']
export type StoreCreditAccount =
  Database['public']['Tables']['store_credit_accounts']['Row']
export type StoreCreditTransaction =
  Database['public']['Tables']['store_credit_transactions']['Row']
