-- V53.11 REVIEW ONLY: Apply separately after approval; do not backfill by assumption.
ALTER TABLE public.v53_duty_rosters
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS v53_duty_rosters_company_id_idx ON public.v53_duty_rosters(company_id);
-- Existing assignments remain NULL until an administrator maps them in Daily Duty Management.
-- Keep nullable to preserve existing historical records. New assignments require a company in the application.
