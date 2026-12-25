-- Immutable seed history, plus a new generation for each reset of the offline demo.
CREATE TABLE import_batch (
    id text PRIMARY KEY,
    digest text NOT NULL,
    loaded boolean NOT NULL DEFAULT false,
    revision bigint NOT NULL DEFAULT 0,
    generation integer NOT NULL DEFAULT 1,
    observed_at timestamp NOT NULL,
    last_error text NOT NULL DEFAULT ''
);
CREATE TABLE connector (id text PRIMARY KEY, platform text NOT NULL UNIQUE, data jsonb NOT NULL);
CREATE TABLE asset (id text PRIMARY KEY, brand_id text NOT NULL, data jsonb NOT NULL);
CREATE TABLE intent (id text PRIMARY KEY, asset_id text NOT NULL UNIQUE REFERENCES asset, data jsonb NOT NULL);
CREATE TABLE expected_task (
    task_key text PRIMARY KEY,
    batch text NOT NULL REFERENCES import_batch,
    asset_id text NOT NULL REFERENCES asset,
    platform text NOT NULL REFERENCES connector(platform),
    business_date date NOT NULL,
    intent_id text NOT NULL REFERENCES intent,
    due_at timestamp NOT NULL,
    data jsonb NOT NULL,
    UNIQUE (asset_id, platform, business_date)
);
CREATE TABLE task_attempt (
    id text PRIMARY KEY,
    task_key text NOT NULL REFERENCES expected_task,
    attempt_no integer NOT NULL CHECK(attempt_no > 0),
    generation integer NOT NULL DEFAULT 0,
    action text NOT NULL DEFAULT 'seed',
    state text NOT NULL,
    queued_at timestamp NOT NULL,
    finished_at timestamp,
    error_code text NOT NULL DEFAULT '',
    before_state text NOT NULL DEFAULT '',
    after_state text NOT NULL DEFAULT '',
    capture_id text NOT NULL DEFAULT '',
    result_version integer,
    history jsonb NOT NULL DEFAULT '[]',
    UNIQUE(task_key,attempt_no),
    UNIQUE(id,task_key)
);
CREATE UNIQUE INDEX task_one_active ON task_attempt(task_key)
    WHERE generation>0 AND finished_at IS NULL;
CREATE TABLE collection_record (
    id text PRIMARY KEY,
    task_key text NOT NULL REFERENCES expected_task,
    generation integer NOT NULL DEFAULT 0,
    attempt_id text,
    captured_at timestamp NOT NULL,
    data jsonb NOT NULL,
    UNIQUE(id,task_key),
    FOREIGN KEY(attempt_id,task_key) REFERENCES task_attempt(id,task_key)
);
CREATE TABLE recovery_fixture (task_key text PRIMARY KEY REFERENCES expected_task, data jsonb NOT NULL);
CREATE TABLE analysis_result (
    id text PRIMARY KEY,
    task_key text NOT NULL REFERENCES expected_task,
    generation integer NOT NULL DEFAULT 0,
    capture_id text NOT NULL,
    result_version integer NOT NULL CHECK (result_version>0),
    analyzed_at timestamp NOT NULL,
    problem text NOT NULL,
    rule_version integer NOT NULL DEFAULT 1,
    data jsonb NOT NULL,
    FOREIGN KEY(capture_id,task_key) REFERENCES collection_record(id,task_key),
    UNIQUE(task_key,result_version)
);
ALTER TABLE analysis_job ADD COLUMN operation text UNIQUE REFERENCES task_attempt(id),
    ADD COLUMN simulate_failure boolean NOT NULL DEFAULT false;
CREATE TABLE metric_snapshot (
    batch text NOT NULL REFERENCES import_batch,
    brand_id text NOT NULL REFERENCES asset,
    platform text NOT NULL REFERENCES connector(platform),
    business_date date NOT NULL,
    generated_at timestamp NOT NULL,
    data jsonb NOT NULL,
    PRIMARY KEY(brand_id,platform,business_date,generated_at)
);
CREATE TABLE audit_run (
    id uuid PRIMARY KEY,
    batch text NOT NULL REFERENCES import_batch,
    generation integer NOT NULL,
    scope text NOT NULL,
    observed_at timestamp NOT NULL,
    revision bigint NOT NULL,
    rule_version integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    state text NOT NULL,
    summary jsonb NOT NULL
);
