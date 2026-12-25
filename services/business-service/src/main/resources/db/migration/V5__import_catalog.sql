-- NULL identifies a pre-upgrade batch (or an empty workspace).
ALTER TABLE import_batch ADD COLUMN catalog jsonb;
