-- PainterTrack worker-login rate limiting (v2)
-- Creates a private counter table and an atomic service-role-only RPC.
-- Safe to run once; it does not alter existing worker/payroll/attendance records.

CREATE TABLE IF NOT EXISTS public.worker_login_rate_limits (
  scope_key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.worker_login_rate_limits ENABLE ROW LEVEL SECURITY;

-- No policies are created: browser roles cannot read or write this table.
REVOKE ALL ON TABLE public.worker_login_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.worker_login_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.worker_login_rate_limit(
  p_scope_key text,
  p_action text,
  p_max_attempts integer DEFAULT 5
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_row public.worker_login_rate_limits%ROWTYPE;
  v_now timestamptz := now();
  v_window interval := interval '15 minutes';
  v_lock interval := interval '15 minutes';
BEGIN
  IF p_scope_key IS NULL OR length(p_scope_key) <> 64
     OR p_action NOT IN ('check', 'fail', 'success')
     OR p_max_attempts < 1 OR p_max_attempts > 100 THEN
    RAISE EXCEPTION 'Invalid rate-limit arguments';
  END IF;

  IF p_action = 'success' THEN
    DELETE FROM public.worker_login_rate_limits
    WHERE scope_key = p_scope_key;
    RETURN jsonb_build_object('allowed', true, 'retry_after_seconds', 0);
  END IF;

  INSERT INTO public.worker_login_rate_limits(scope_key)
  VALUES (p_scope_key)
  ON CONFLICT (scope_key) DO NOTHING;

  SELECT * INTO v_row
  FROM public.worker_login_rate_limits
  WHERE scope_key = p_scope_key
  FOR UPDATE;

  IF v_row.window_started_at <= v_now - v_window THEN
    UPDATE public.worker_login_rate_limits
    SET window_started_at = v_now,
        attempt_count = 0,
        locked_until = NULL,
        updated_at = v_now
    WHERE scope_key = p_scope_key
    RETURNING * INTO v_row;
  END IF;

  IF v_row.locked_until IS NOT NULL AND v_row.locked_until > v_now THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.locked_until - v_now)))::integer)
    );
  END IF;

  IF p_action = 'fail' THEN
    UPDATE public.worker_login_rate_limits
    SET attempt_count = attempt_count + 1,
        locked_until = CASE
          WHEN attempt_count + 1 >= p_max_attempts THEN v_now + v_lock
          ELSE locked_until
        END,
        updated_at = v_now
    WHERE scope_key = p_scope_key
    RETURNING * INTO v_row;
  END IF;

  IF v_row.locked_until IS NOT NULL AND v_row.locked_until > v_now THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.locked_until - v_now)))::integer)
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', (v_row.attempt_count < p_max_attempts),
    'attempts', v_row.attempt_count,
    'retry_after_seconds', 0
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.worker_login_rate_limit(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.worker_login_rate_limit(text, text, integer) TO service_role;
