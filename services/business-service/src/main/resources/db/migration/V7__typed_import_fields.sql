-- Replace the V6 field bags in one Flyway transaction. Only recognized values
-- of the original input type are carried forward. Missing values stay NULL.
LOCK TABLE connector, asset, intent, expected_task, task_attempt, collection_record,
    recovery_fixture, analysis_result, metric_snapshot IN ACCESS EXCLUSIVE MODE;
SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE connector ADD COLUMN auth_mode text, ADD COLUMN connector_type text, ADD COLUMN note text;
UPDATE connector SET
    auth_mode = CASE WHEN jsonb_typeof(source_meta->'auth_mode') = 'string' THEN source_meta->>'auth_mode' END,
    connector_type = CASE WHEN jsonb_typeof(source_meta->'connector_type') = 'string' THEN source_meta->>'connector_type' END,
    note = CASE WHEN jsonb_typeof(source_meta->'note') = 'string' THEN source_meta->>'note' END
WHERE source_meta <> '{}';
ALTER TABLE connector DROP COLUMN source_meta;

ALTER TABLE asset ADD COLUMN industry text, ADD COLUMN reference_claim text;
UPDATE asset SET
    industry = CASE WHEN jsonb_typeof(source_meta->'industry') = 'string' THEN source_meta->>'industry' END,
    reference_claim = CASE WHEN jsonb_typeof(source_meta->'reference_claim') = 'string' THEN source_meta->>'reference_claim' END
WHERE source_meta <> '{}';
ALTER TABLE asset DROP COLUMN source_meta;

ALTER TABLE intent ADD COLUMN language text;
UPDATE intent SET language = source_meta->>'language'
WHERE jsonb_typeof(source_meta->'language') = 'string';
ALTER TABLE intent DROP COLUMN source_meta;

ALTER TABLE expected_task ADD COLUMN priority text;
UPDATE expected_task SET priority = source_meta->>'priority'
WHERE jsonb_typeof(source_meta->'priority') = 'string';
ALTER TABLE expected_task DROP COLUMN source_meta;

ALTER TABLE task_attempt
    ADD COLUMN retry_count integer CHECK (retry_count >= 0),
    ADD COLUMN worker_id text,
    ADD COLUMN source_mode text;
UPDATE task_attempt SET
    retry_count = CASE WHEN jsonb_typeof(source_meta->'retry_count') = 'number'
                           AND source_meta->>'retry_count' ~ '^[0-9]+$'
                           AND source_meta->'retry_count' <= '2147483647'::jsonb
                       THEN (source_meta->>'retry_count')::integer END,
    worker_id = CASE WHEN jsonb_typeof(source_meta->'worker_id') = 'string' THEN source_meta->>'worker_id' END,
    source_mode = CASE WHEN jsonb_typeof(source_meta->'source_mode') = 'string' THEN source_meta->>'source_mode' END
WHERE source_meta <> '{}';
ALTER TABLE task_attempt DROP COLUMN source_meta;

ALTER TABLE collection_record ADD COLUMN source_kind text;
UPDATE collection_record SET source_kind = source_meta->>'source_kind'
WHERE jsonb_typeof(source_meta->'source_kind') = 'string';
ALTER TABLE collection_record DROP COLUMN source_meta;

ALTER TABLE analysis_result ADD COLUMN model_name text, ADD COLUMN sentiment text;
UPDATE analysis_result SET
    model_name = CASE WHEN jsonb_typeof(source_meta->'model_name') = 'string' THEN source_meta->>'model_name' END,
    sentiment = CASE WHEN jsonb_typeof(source_meta->'sentiment') = 'string' THEN source_meta->>'sentiment' END
WHERE source_meta <> '{}';
ALTER TABLE analysis_result DROP COLUMN source_meta;

ALTER TABLE recovery_fixture ADD COLUMN expected_mentioned boolean, ADD COLUMN notes text, ADD COLUMN recovery_mode text;
UPDATE recovery_fixture SET
    expected_mentioned = CASE WHEN jsonb_typeof(source_meta->'expected_mentioned') = 'boolean'
                              THEN (source_meta->>'expected_mentioned')::boolean END,
    notes = CASE WHEN jsonb_typeof(source_meta->'notes') = 'string' THEN source_meta->>'notes' END,
    recovery_mode = CASE WHEN jsonb_typeof(source_meta->'recovery_mode') = 'string' THEN source_meta->>'recovery_mode' END
WHERE source_meta <> '{}';
ALTER TABLE recovery_fixture DROP COLUMN source_meta;

-- All seven snapshot fields already have dedicated columns.
ALTER TABLE metric_snapshot DROP COLUMN source_meta;
