-- REVIEW ONLY: Apply before application deployment. Does not modify passwords or historical audits.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;
-- Only Supabase Auth password updates should set this timestamp.
CREATE OR REPLACE FUNCTION private.auditnexa_stamp_password_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password THEN
    UPDATE public.profiles SET password_changed_at = now() WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS auditnexa_password_change ON auth.users;
CREATE TRIGGER auditnexa_password_change AFTER UPDATE OF encrypted_password ON auth.users
FOR EACH ROW EXECUTE FUNCTION private.auditnexa_stamp_password_change();
REVOKE ALL ON FUNCTION private.auditnexa_stamp_password_change() FROM PUBLIC;
NOTIFY pgrst, 'reload schema';
