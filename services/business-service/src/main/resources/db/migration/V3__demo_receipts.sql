-- Bound to the offline batch. The command and acknowledgement commit together.
ALTER TABLE import_batch ADD COLUMN receipts jsonb NOT NULL DEFAULT '{}';
