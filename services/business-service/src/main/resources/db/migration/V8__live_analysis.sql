-- Stop older writers before upgrading. Pre-V8 jobs have no durable intermediate draft.
LOCK TABLE analysis_job, task_attempt, analysis_result, import_batch IN ACCESS EXCLUSIVE MODE;
DO $$
DECLARE mode_check name;
BEGIN
    IF EXISTS (SELECT FROM analysis_job WHERE operation IS NOT NULL AND state IN ('queued', 'running'))
        OR EXISTS (SELECT FROM task_attempt WHERE generation > 0 AND finished_at IS NULL) THEN
        RAISE EXCEPTION 'Finish active workbench jobs before upgrading analysis';
    END IF;
    -- V6 used an anonymous constraint whose generated suffix varies with prior schema history.
    SELECT conname INTO STRICT mode_check FROM pg_constraint
    WHERE conrelid = 'analysis_result'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%model_mode%';
    EXECUTE format('ALTER TABLE analysis_result DROP CONSTRAINT %I', mode_check);
END $$;

ALTER TABLE analysis_result ADD CONSTRAINT result_origin CHECK (
    (generation = 0 AND model_mode = 'seed_mock') OR
    (generation > 0 AND (model_mode = 'mock' OR (model_mode = 'live' AND rule_version = 2)))
);
-- An authorization issued before a full workspace wipe cannot be reused against the recreated batch.
ALTER TABLE import_batch ADD COLUMN workspace_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE task_attempt ADD COLUMN analysis_mode text;
UPDATE task_attempt SET analysis_mode = 'mock' WHERE generation > 0;
ALTER TABLE task_attempt ADD CONSTRAINT attempt_mode CHECK (
    (generation = 0 AND analysis_mode IS NULL) OR
    (generation > 0 AND analysis_mode IS NOT NULL AND
         (analysis_mode = 'mock' OR (analysis_mode = 'live' AND action = 'parse')))
);
ALTER TABLE analysis_job ADD COLUMN analysis_mode text NOT NULL DEFAULT 'mock',
    ADD CONSTRAINT job_mode CHECK (analysis_mode = 'mock' OR
        (analysis_mode = 'live' AND operation IS NOT NULL AND NOT simulate_failure));

CREATE TABLE analysis_invocation (
    operation_id text PRIMARY KEY REFERENCES task_attempt(id),
    model_mode text NOT NULL CHECK (model_mode IN ('mock', 'live')),
    observed_at timestamp NOT NULL,
    authorization_id uuid,
    grant_digest text,
    input_digest text,
    target_config_id text,
    prompt_version text,
    response_format text,
    invocation_status text NOT NULL DEFAULT 'pending'
        CHECK (invocation_status IN ('pending', 'sending', 'draft', 'done', 'failed')),
    draft jsonb,
    model_name text,
    duration_ms bigint CHECK (duration_ms >= 0),
    input_tokens bigint CHECK (input_tokens >= 0),
    output_tokens bigint CHECK (output_tokens >= 0),
    error_code text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    sent_at timestamptz,
    finished_at timestamptz,
    CHECK ((draft IS NOT NULL) = (invocation_status = 'draft')),
    CHECK ((finished_at IS NOT NULL) = (invocation_status IN ('done','failed'))),
    CHECK ((model_mode = 'mock' AND authorization_id IS NULL AND sent_at IS NULL)
        OR (model_mode = 'live' AND authorization_id IS NOT NULL AND grant_digest IS NOT NULL
            AND input_digest IS NOT NULL AND target_config_id IS NOT NULL
            AND prompt_version IS NOT NULL AND response_format IS NOT NULL)),
    CHECK (invocation_status <> 'sending' OR sent_at IS NOT NULL)
);
-- A failed preflight does not consume a grant. A committed send intent consumes it even after a crash.
CREATE UNIQUE INDEX one_send_per_grant ON analysis_invocation(authorization_id) WHERE sent_at IS NOT NULL;
