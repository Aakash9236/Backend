-- =====================================================================
-- ROLLBACK: 016_configurable_kyc_rules_rollback.sql
-- DESCRIPTION: Reverts Phase 6F - Configurable KYC & Granular Permissions
-- =====================================================================

BEGIN;

DROP TABLE IF EXISTS public.role_permissions CASCADE;
DROP TABLE IF EXISTS public.permissions CASCADE;
DROP TABLE IF EXISTS public.kyc_requirement_rules CASCADE;
DROP TABLE IF EXISTS public.kyc_document_types CASCADE;

DELETE FROM public.schema_migrations WHERE migration_name = '016_configurable_kyc_rules.sql';

COMMIT;
