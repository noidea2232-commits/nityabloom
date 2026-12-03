-- Migration 001: Add rider approval_status column to existing D1 databases
ALTER TABLE riders ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending', 'approved', 'suspended'));
