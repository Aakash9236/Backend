-- =====================================================================
-- MIGRATION: 016_configurable_kyc_rules.sql
-- DESCRIPTION: Phase 6F - Configurable KYC Document Types, Rules & Granular Permissions
-- =====================================================================

BEGIN;

-- 1. KYC Document Types Registry
CREATE TABLE IF NOT EXISTS public.kyc_document_types (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    type_code varchar(60) NOT NULL UNIQUE,
    type_name varchar(120) NOT NULL,
    description text NULL,
    requires_expiry_date boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Dynamic Role/Profile-Based KYC Requirement Rules
CREATE TABLE IF NOT EXISTS public.kyc_requirement_rules (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role_name varchar(30) NOT NULL,
    profile_type varchar(60) NOT NULL DEFAULT 'DEFAULT',
    document_type_id bigint NOT NULL,
    is_mandatory boolean NOT NULL DEFAULT true,
    validity_days integer NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_kyc_rule_doc_type
        FOREIGN KEY (document_type_id) REFERENCES public.kyc_document_types(id) ON DELETE RESTRICT,
    CONSTRAINT uq_kyc_rule_role_profile_doc
        UNIQUE (role_name, profile_type, document_type_id),
    CONSTRAINT chk_kyc_rule_role
        CHECK (role_name IN ('PARTNER', 'DRIVER', 'WORKER', 'VEHICLE')),
    CONSTRAINT chk_kyc_rule_validity
        CHECK (validity_days IS NULL OR validity_days > 0)
);

CREATE INDEX IF NOT EXISTS idx_kyc_rules_role_profile
    ON public.kyc_requirement_rules (role_name, profile_type, is_active);

-- 3. Granular Permissions & Role-Permission Mappings
CREATE TABLE IF NOT EXISTS public.permissions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    permission_code varchar(100) NOT NULL UNIQUE,
    description text NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role_id bigint NOT NULL,
    permission_id bigint NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE,
    CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE,
    CONSTRAINT uq_role_permission UNIQUE (role_id, permission_id)
);

-- Seed baseline document types idempotently
INSERT INTO public.kyc_document_types (type_code, type_name, description, requires_expiry_date)
VALUES
    ('IDENTITY_PROOF', 'Government Identity Proof', 'Aadhaar, Passport, or Voter ID', true),
    ('PROFILE_PHOTO', 'Profile Photograph', 'Clear frontal portrait photo', false),
    ('POLICE_VERIFICATION', 'Police Clearance Certificate', 'Background verification certificate', true),
    ('DRIVING_LICENCE', 'Commercial/Private Driving Licence', 'Valid motor vehicle driving licence', true),
    ('SKILL_CERTIFICATE', 'Trade Skill Certificate', 'Certified trade qualification', false),
    ('MEDICAL_FITNESS', 'Medical Fitness Certificate', 'Physical fitness certificate', true),
    ('ADDRESS_PROOF', 'Address Proof', 'Utility bill or official address proof', false),
    ('RC_BOOK', 'Vehicle Registration Certificate', 'Motor vehicle RC document', true),
    ('INSURANCE', 'Vehicle Commercial Insurance', 'Active third-party or comprehensive policy', true),
    ('FITNESS_CERTIFICATE', 'Vehicle Fitness Certificate', 'RTO commercial fitness certificate', true)
ON CONFLICT (type_code) DO NOTHING;

-- Seed baseline RBAC permissions idempotently
INSERT INTO public.permissions (permission_code, description)
VALUES
    ('kyc:rules:manage', 'Configure dynamic KYC document types and rules'),
    ('partners:review', 'Review, approve, reject, or suspend partners'),
    ('vehicles:review', 'Review, approve, or reject vehicles'),
    ('drivers:review', 'Review, approve, reject, or suspend drivers'),
    ('workers:review', 'Review, approve, reject, or suspend workers'),
    ('bookings:manage', 'Manage and override bookings and dispatch'),
    ('payments:refund', 'Process customer refunds and wallet adjustments')
ON CONFLICT (permission_code) DO NOTHING;

COMMIT;
