export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      findings: {
        Row: {
          id: string;
          audit_id: string;
          title: string;
          description: string;
          risk_rating: string;
          category: string;
          department: string;
          repeat_finding: boolean;
          action_owner: string;
          assignee_profile_id: string | null;
          management_response: string;
          agreed_action: string;
          due_date: string | null;
          status: string;
          closure_evidence: string;
          closed_at: string | null;
          verified_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          audit_id?: string;
          title?: string;
          description?: string;
          risk_rating?: string;
          category?: string;
          department?: string;
          repeat_finding?: boolean;
          action_owner?: string;
          assignee_profile_id?: string | null;
          management_response?: string;
          agreed_action?: string;
          due_date?: string | null;
          status?: string;
          closure_evidence?: string;
          closed_at?: string | null;
          verified_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          audit_id?: string;
          title?: string;
          description?: string;
          risk_rating?: string;
          category?: string;
          department?: string;
          repeat_finding?: boolean;
          action_owner?: string;
          assignee_profile_id?: string | null;
          management_response?: string;
          agreed_action?: string;
          due_date?: string | null;
          status?: string;
          closure_evidence?: string;
          closed_at?: string | null;
          verified_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      stage_schedules: {
        Row: {
          id: string;
          audit_id: string;
          stage: Database["public"]["Enums"]["audit_stage"];
          planned_start: string | null;
          target_date: string | null;
          actual_start: string | null;
          actual_end: string | null;
        };
        Insert: {
          id?: string;
          audit_id?: string;
          stage?: Database["public"]["Enums"]["audit_stage"];
          planned_start?: string | null;
          target_date?: string | null;
          actual_start?: string | null;
          actual_end?: string | null;
        };
        Update: {
          id?: string;
          audit_id?: string;
          stage?: Database["public"]["Enums"]["audit_stage"];
          planned_start?: string | null;
          target_date?: string | null;
          actual_start?: string | null;
          actual_end?: string | null;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          profile_id: string;
          audit_id: string | null;
          source_type: string;
          source_id: string;
          message: string;
          reminder_date: string;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          profile_id?: string;
          audit_id?: string | null;
          source_type?: string;
          source_id?: string;
          message?: string;
          reminder_date?: string;
          read_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          profile_id?: string;
          audit_id?: string | null;
          source_type?: string;
          source_id?: string;
          message?: string;
          reminder_date?: string;
          read_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      system_events: {
        Row: {
          id: string;
          actor_profile_id: string | null;
          event_type: string;
          details: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_profile_id?: string | null;
          event_type?: string;
          details?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor_profile_id?: string | null;
          event_type?: string;
          details?: Json;
          created_at?: string;
        };
        Relationships: [];
      };

      audit_events: {
        Row: {
          actor_profile_id: string | null;
          audit_id: string;
          created_at: string;
          event_type: string;
          from_stage: Database["public"]["Enums"]["audit_stage"] | null;
          id: string;
          note: string | null;
          to_stage: Database["public"]["Enums"]["audit_stage"] | null;
        };
        Insert: {
          actor_profile_id?: string | null;
          audit_id: string;
          created_at?: string;
          event_type: string;
          from_stage?: Database["public"]["Enums"]["audit_stage"] | null;
          id?: string;
          note?: string | null;
          to_stage?: Database["public"]["Enums"]["audit_stage"] | null;
        };
        Update: {
          actor_profile_id?: string | null;
          audit_id?: string;
          created_at?: string;
          event_type?: string;
          from_stage?: Database["public"]["Enums"]["audit_stage"] | null;
          id?: string;
          note?: string | null;
          to_stage?: Database["public"]["Enums"]["audit_stage"] | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_events_actor_profile_id_fkey";
            columns: ["actor_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_events_audit_id_fkey";
            columns: ["audit_id"];
            isOneToOne: false;
            referencedRelation: "audits";
            referencedColumns: ["id"];
          },
        ];
      };
      audits: {
        Row: {
          area: string | null;
          reviewed_date: string | null;
          comments_received_date: string | null;
          follow_up_date: string | null;
          closure_meeting_date: string | null;
          bac_presented_date: string | null;
          risk_assessed: boolean;
          risk_score: number | null;
          frequency_months: number;
          estimated_staff_days: number;
          report_issued_date: string | null;
          closed_at: string | null;
          code: string;
          company_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          lead_profile_id: string | null;
          planned_start: string | null;
          priority: Database["public"]["Enums"]["audit_priority"];
          program_approved: boolean;
          quarter: number;
          report_approved: boolean;
          scope: string | null;
          stage: Database["public"]["Enums"]["audit_stage"];
          target_date: string | null;
          title: string;
          updated_at: string;
          year: number;
        };
        Insert: {
          area?: string | null;
          reviewed_date?: string | null;
          comments_received_date?: string | null;
          follow_up_date?: string | null;
          closure_meeting_date?: string | null;
          bac_presented_date?: string | null;
          risk_assessed?: boolean;
          risk_score?: number | null;
          frequency_months?: number;
          estimated_staff_days?: number;
          report_issued_date?: string | null;
          closed_at?: string | null;
          code: string;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lead_profile_id?: string | null;
          planned_start?: string | null;
          priority?: Database["public"]["Enums"]["audit_priority"];
          program_approved?: boolean;
          quarter: number;
          report_approved?: boolean;
          scope?: string | null;
          stage?: Database["public"]["Enums"]["audit_stage"];
          target_date?: string | null;
          title: string;
          updated_at?: string;
          year: number;
        };
        Update: {
          area?: string | null;
          reviewed_date?: string | null;
          comments_received_date?: string | null;
          follow_up_date?: string | null;
          closure_meeting_date?: string | null;
          bac_presented_date?: string | null;
          risk_assessed?: boolean;
          risk_score?: number | null;
          frequency_months?: number;
          estimated_staff_days?: number;
          report_issued_date?: string | null;
          closed_at?: string | null;
          code?: string;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lead_profile_id?: string | null;
          planned_start?: string | null;
          priority?: Database["public"]["Enums"]["audit_priority"];
          program_approved?: boolean;
          quarter?: number;
          report_approved?: boolean;
          scope?: string | null;
          stage?: Database["public"]["Enums"]["audit_stage"];
          target_date?: string | null;
          title?: string;
          updated_at?: string;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: "audits_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audits_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audits_lead_profile_id_fkey";
            columns: ["lead_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      companies: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          id: string;
          name: string;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      documents: {
        Row: {
          audit_id: string;
          created_at: string;
          id: string;
          kind: Database["public"]["Enums"]["doc_kind"];
          notes: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database["public"]["Enums"]["doc_status"];
          storage_path: string;
          task_id: string | null;
          title: string;
          uploaded_by: string | null;
          version: number;
        };
        Insert: {
          audit_id: string;
          created_at?: string;
          id?: string;
          kind: Database["public"]["Enums"]["doc_kind"];
          notes?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database["public"]["Enums"]["doc_status"];
          storage_path: string;
          task_id?: string | null;
          title: string;
          uploaded_by?: string | null;
          version?: number;
        };
        Update: {
          audit_id?: string;
          created_at?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["doc_kind"];
          notes?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database["public"]["Enums"]["doc_status"];
          storage_path?: string;
          task_id?: string | null;
          title?: string;
          uploaded_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "documents_audit_id_fkey";
            columns: ["audit_id"];
            isOneToOne: false;
            referencedRelation: "audits";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "documents_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "documents_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "documents_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      feedback: {
        Row: {
          audit_id: string;
          author_profile_id: string | null;
          body: string;
          created_at: string;
          document_id: string | null;
          id: string;
          task_id: string | null;
        };
        Insert: {
          audit_id: string;
          author_profile_id?: string | null;
          body: string;
          created_at?: string;
          document_id?: string | null;
          id?: string;
          task_id?: string | null;
        };
        Update: {
          audit_id?: string;
          author_profile_id?: string | null;
          body?: string;
          created_at?: string;
          document_id?: string | null;
          id?: string;
          task_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "feedback_audit_id_fkey";
            columns: ["audit_id"];
            isOneToOne: false;
            referencedRelation: "audits";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feedback_author_profile_id_fkey";
            columns: ["author_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feedback_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feedback_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      member_company_allocations: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          profile_id: string;
        };
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          profile_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          profile_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_company_allocations_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_company_allocations_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string;
          full_name: string;
          id: string;
          invite_accepted_at: string | null;
          invited_at: string | null;
          job_title: string | null;
          revoked_at: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          full_name: string;
          id?: string;
          invite_accepted_at?: string | null;
          invited_at?: string | null;
          job_title?: string | null;
          revoked_at?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          full_name?: string;
          id?: string;
          invite_accepted_at?: string | null;
          invited_at?: string | null;
          job_title?: string | null;
          revoked_at?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          assignee_profile_id: string | null;
          audit_id: string;
          completed_at: string | null;
          created_at: string;
          description: string | null;
          due_date: string | null;
          id: string;
          status: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at: string;
        };
        Insert: {
          assignee_profile_id?: string | null;
          audit_id: string;
          completed_at?: string | null;
          created_at?: string;
          description?: string | null;
          due_date?: string | null;
          id?: string;
          status?: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at?: string;
        };
        Update: {
          assignee_profile_id?: string | null;
          audit_id?: string;
          completed_at?: string | null;
          created_at?: string;
          description?: string | null;
          due_date?: string | null;
          id?: string;
          status?: Database["public"]["Enums"]["task_status"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_profile_id_fkey";
            columns: ["assignee_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_audit_id_fkey";
            columns: ["audit_id"];
            isOneToOne: false;
            referencedRelation: "audits";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          profile_id: string;
          role: Database["public"]["Enums"]["app_role"];
        };
        Insert: {
          created_at?: string;
          id?: string;
          profile_id: string;
          role: Database["public"]["Enums"]["app_role"];
        };
        Update: {
          created_at?: string;
          id?: string;
          profile_id?: string;
          role?: Database["public"]["Enums"]["app_role"];
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      can_view_audit: { Args: { _audit_id: string }; Returns: boolean };
      current_profile_id: { Args: never; Returns: string };
      is_admin: { Args: never; Returns: boolean };
      is_allocated: { Args: { _company_id: string }; Returns: boolean };
    };
    Enums: {
      app_role: "admin" | "member";
      audit_priority: "Low" | "Medium" | "High" | "Critical";
      audit_stage:
        | "Planned"
        | "Planning"
        | "Program review"
        | "Fieldwork"
        | "Review"
        | "Draft report"
        | "Report review"
        | "Management response"
        | "Final report"
        | "Follow-up"
        | "Closed";
      doc_kind: "program" | "working_paper" | "draft_report" | "final_report" | "other";
      doc_status: "Pending review" | "Approved" | "Rejected";
      task_status: "Pending" | "In progress" | "Blocked" | "Completed";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "member"],
      audit_priority: ["Low", "Medium", "High", "Critical"],
      audit_stage: [
        "Planned",
        "Planning",
        "Program review",
        "Fieldwork",
        "Review",
        "Draft report",
        "Report review",
        "Management response",
        "Final report",
        "Follow-up",
        "Closed",
      ],
      doc_kind: ["program", "working_paper", "draft_report", "final_report", "other"],
      doc_status: ["Pending review", "Approved", "Rejected"],
      task_status: ["Pending", "In progress", "Blocked", "Completed"],
    },
  },
} as const;
