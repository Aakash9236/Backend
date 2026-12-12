-- =====================================================================
-- MIGRATION: 017_booking_worker_dispatch_and_kyc_flexibility.sql
-- DESCRIPTION: Allow flexible custom KYC document types on partner_documents
--              and support direct worker assignments on booking_assignments.
-- =====================================================================

BEGIN;

-- 1. Drop hardcoded document_type CHECK constraint on partner_documents
--    so admin-configured kyc_document_types work dynamically.
ALTER TABLE public.partner_documents
    DROP CONSTRAINT IF EXISTS chk_document_type;

-- 2. Extend booking_assignments to support both PartnerProfile and direct WorkerProfile assignments
ALTER TABLE public.booking_assignments
    ALTER COLUMN partner_id DROP NOT NULL;

ALTER TABLE public.booking_assignments
    ADD COLUMN IF NOT EXISTS worker_id bigint NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_assignment_worker'
    ) THEN
        ALTER TABLE public.booking_assignments
            ADD CONSTRAINT fk_assignment_worker
            FOREIGN KEY (worker_id) REFERENCES public.worker_profiles(id) ON DELETE RESTRICT;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_assignment_assignee'
    ) THEN
        ALTER TABLE public.booking_assignments
            ADD CONSTRAINT chk_assignment_assignee
            CHECK (partner_id IS NOT NULL OR worker_id IS NOT NULL);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_worker_assignment
    ON public.booking_assignments (booking_id, worker_id)
    WHERE worker_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_assignment_worker_status
    ON public.booking_assignments (worker_id, assignment_status)
    WHERE worker_id IS NOT NULL;

COMMIT;
