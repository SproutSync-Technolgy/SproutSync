-- Supabase Auth assigns the PKCE flow's user_id in the same transaction as
-- provider account creation. Reject an unknown subject before it can commit.
-- Scope this to the app callback. Web signup and password recovery stay separate.
CREATE FUNCTION public.sproutsync_mobile_google_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.users AS u
    WHERE u.google_subject = NEW.user_id::text
      AND u.is_active AND u.role IN ('operator', 'evaluator')
  ) OR EXISTS (
    SELECT 1 FROM public.admins AS a WHERE a.auth_user_id = NEW.user_id::text
  ) THEN
    RAISE EXCEPTION 'Mobile Google sign-in requires an approved staff account'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sproutsync_mobile_google_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER sproutsync_mobile_google_guard
  BEFORE UPDATE OF user_id ON auth.flow_state
  FOR EACH ROW
  WHEN (
    NEW.user_id IS NOT NULL AND OLD.user_id IS DISTINCT FROM NEW.user_id
    AND NEW.provider_type = 'google'
    AND split_part(NEW.referrer, '?', 1) IN (
      'io.sproutsync.app://login-callback/', 'io.sproutsync.app://login-callback'
    )
  )
  EXECUTE FUNCTION public.sproutsync_mobile_google_guard();
