-- 0033_admin_scalability_indexes.sql
-- Composite keyset pagination and admin filtering indexes for scalable console operations.

CREATE INDEX IF NOT EXISTS idx_activity_logs_created_id_desc
    ON public.activity_logs (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_alerts_created_id_desc
    ON public.alerts (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_telemetry_readings_recorded_id_desc
    ON public.telemetry_readings (recorded_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_workflow_records_kind_updated_id_desc
    ON public.workflow_records (kind, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_users_role_active_id
    ON public.users (role, is_active, id);

CREATE INDEX IF NOT EXISTS idx_devices_owner_status_seen
    ON public.devices (owner_id, status, last_seen_at DESC);
