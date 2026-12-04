-- ============================================================================
-- Add the 'counselor' value to the user_role enum.
-- Creating staff with the title "Counselor" returned HTTP 500 because profiles.role
-- (enum user_role) had no 'counselor' value. Safe to run again.
-- Run this statement ALONE in the Supabase SQL editor (an enum value added in a
-- transaction cannot be used in that same transaction).
-- ============================================================================
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'counselor';
