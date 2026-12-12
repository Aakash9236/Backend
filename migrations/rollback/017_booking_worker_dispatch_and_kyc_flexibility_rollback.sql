-- =====================================================================
-- ROLLBACK: 017_booking_worker_dispatch_and_kyc_flexibility_rollback.sql
-- =====================================================================

BEGIN;

DROP INDEX IF EXISTS public.idx_assignment_worker_status;
DROP INDEX IF EXISTS public.uq_booking_worker_assignment;

ALTER TABLE public.booking_assignments
    DROP CONSTRAINT IF EXISTS chk_assignment_assignee;

ALTER TABLE public.booking_assignments
    DROP CONSTRAINT IF EXISTS fk_assignment_worker;

ALTER TABLE public.booking_assignments
    DROP COLUMN IF EXISTS worker_id;

DELETE FROM public.schema_migrations
WHERE migration_name = '017_booking_worker_dispatch_and_kyc_flexibility.sql';

COMMIT;
