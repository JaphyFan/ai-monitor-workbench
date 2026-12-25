-- 工作台空库初始化。表名由 Flyway 当前 schema 解析。

CREATE TABLE analysis_invocation (
    operation_id text NOT NULL,
    model_mode text NOT NULL,
    observed_at timestamp NOT NULL,
    authorization_id uuid,
    grant_digest text,
    input_digest text,
    target_config_id text,
    prompt_version text,
    response_format text,
    invocation_status text DEFAULT 'pending' NOT NULL,
    draft jsonb,
    model_name text,
    duration_ms bigint,
    input_tokens bigint,
    output_tokens bigint,
    error_code text DEFAULT '' NOT NULL,
    created_at timestamptz DEFAULT clock_timestamp() NOT NULL,
    sent_at timestamptz,
    finished_at timestamptz,
    CONSTRAINT analysis_invocation_check CHECK (((draft IS NOT NULL) = (invocation_status = 'draft'))),
    CONSTRAINT analysis_invocation_check1 CHECK (((finished_at IS NOT NULL) = (invocation_status IN ('done', 'failed')))),
    CONSTRAINT analysis_invocation_check3 CHECK (((invocation_status <> 'sending') OR (sent_at IS NOT NULL))),
    CONSTRAINT analysis_invocation_duration_ms_check CHECK (duration_ms >= 0),
    CONSTRAINT analysis_invocation_input_tokens_check CHECK (input_tokens >= 0),
    CONSTRAINT analysis_invocation_invocation_status_check CHECK ((invocation_status IN ('pending', 'sending', 'draft', 'done', 'failed'))),
    CONSTRAINT analysis_invocation_model_mode_check CHECK ((model_mode IN ('mock', 'live'))),
    CONSTRAINT analysis_invocation_output_tokens_check CHECK (output_tokens >= 0),
    CONSTRAINT invocation_request CHECK ((((model_mode = 'mock')
        AND (sent_at IS NULL))
        OR ((model_mode = 'live')
        AND (input_digest IS NOT NULL)
        AND (target_config_id IS NOT NULL)
        AND (prompt_version IS NOT NULL)
        AND (response_format IS NOT NULL)))),
    CONSTRAINT analysis_invocation_pkey PRIMARY KEY (operation_id)
);

CREATE TABLE analysis_job (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_key varchar(128) NOT NULL,
    sample varchar(4096),
    state varchar(12) DEFAULT 'queued' NOT NULL,
    attempt integer DEFAULT 0 NOT NULL,
    available_at timestamptz DEFAULT now() NOT NULL,
    draft varchar(4096),
    operation text,
    created_at timestamptz DEFAULT clock_timestamp(),
    finished_at timestamptz,
    error_code text DEFAULT '' NOT NULL,
    analysis_mode text DEFAULT 'mock' NOT NULL,
    CONSTRAINT analysis_job_attempt_check CHECK (attempt >= 0),
    CONSTRAINT analysis_job_check CHECK ((((state)::text = 'done') = (draft IS NOT NULL))),
    CONSTRAINT analysis_job_check1 CHECK (((operation IS NULL) = (sample IS NOT NULL))),
    CONSTRAINT analysis_job_check2 CHECK (((finished_at IS NULL) OR (state IN ('done', 'failed', 'cancelled')))),
    CONSTRAINT analysis_job_request_key_check CHECK ((length(trim(request_key)) > 0)),
    CONSTRAINT analysis_job_sample_check CHECK ((length(trim(sample)) > 0)),
    CONSTRAINT analysis_job_state_check CHECK ((state IN ('queued', 'running', 'done', 'failed', 'cancelled'))),
    CONSTRAINT job_mode CHECK (((analysis_mode = 'mock') OR ((analysis_mode = 'live') AND (operation IS NOT NULL)))),
    CONSTRAINT analysis_job_operation_key UNIQUE (operation),
    CONSTRAINT analysis_job_pkey PRIMARY KEY (id),
    CONSTRAINT analysis_job_request_key_key UNIQUE (request_key)
);

CREATE TABLE analysis_result (
    id text NOT NULL,
    task_key text NOT NULL,
    generation integer DEFAULT 0 NOT NULL,
    capture_id text NOT NULL,
    result_version bigint NOT NULL,
    analyzed_at timestamp NOT NULL,
    problem text NOT NULL,
    rule_version integer DEFAULT 1 NOT NULL,
    capture_generation integer NOT NULL,
    model_mode text NOT NULL,
    brand_mentioned boolean NOT NULL,
    recommended boolean NOT NULL,
    citation_urls jsonb NOT NULL,
    evidence_text text NOT NULL,
    summary text NOT NULL,
    risk_flags jsonb NOT NULL,
    import_revision bigint DEFAULT 0 NOT NULL,
    model_name text,
    sentiment text,
    CONSTRAINT analysis_result_check CHECK (((capture_generation = 0) OR (capture_generation = generation))),
    CONSTRAINT analysis_result_check1 CHECK (((result_version <= '9007199254740991'::bigint) AND (rule_version > 0))),
    CONSTRAINT analysis_result_check3 CHECK (((jsonb_typeof(citation_urls) = 'array')
        AND (jsonb_typeof(risk_flags) = 'array'))),
    CONSTRAINT analysis_result_import_revision_check CHECK (import_revision >= 0),
    CONSTRAINT analysis_result_result_version_check CHECK (result_version > 0),
    CONSTRAINT result_origin CHECK ((((generation = 0)
        AND (model_mode = 'seed_mock'))
        OR ((generation > 0)
        AND ((model_mode = 'mock')
        OR ((model_mode = 'live')
        AND (rule_version IN (2, 3, 4))))))),
    CONSTRAINT analysis_result_pkey PRIMARY KEY (id),
    CONSTRAINT analysis_result_task_key_generation_result_version_key UNIQUE (task_key, generation, result_version)
);

CREATE TABLE asset (
    id text NOT NULL,
    brand_id text NOT NULL,
    asset_name text NOT NULL,
    brand_name text NOT NULL,
    official_domain text NOT NULL,
    tenant_id text NOT NULL,
    active boolean NOT NULL,
    asset_type text GENERATED ALWAYS AS (
CASE
    WHEN (id = brand_id) THEN 'brand'
    ELSE 'product'
END) STORED,
    brand_key text GENERATED ALWAYS AS (
CASE
    WHEN (id = brand_id) THEN id
    ELSE NULL::text
END) STORED,
    import_revision bigint DEFAULT 0 NOT NULL,
    industry text,
    reference_claim text,
    CONSTRAINT asset_import_revision_check CHECK (import_revision >= 0),
    CONSTRAINT asset_brand_key_key UNIQUE (brand_key),
    CONSTRAINT asset_brand_key_tenant_id_key UNIQUE (brand_key, tenant_id),
    CONSTRAINT asset_id_brand_id_tenant_id_key UNIQUE (id, brand_id, tenant_id),
    CONSTRAINT asset_pkey PRIMARY KEY (id)
);

CREATE TABLE audit_run (
    id uuid NOT NULL,
    batch text NOT NULL,
    generation integer NOT NULL,
    observed_at timestamp NOT NULL,
    revision bigint NOT NULL,
    rule_version integer DEFAULT 1 NOT NULL,
    created_at timestamptz DEFAULT clock_timestamp() NOT NULL,
    state text NOT NULL,
    summary jsonb NOT NULL,
    scope_asset text,
    scope_platform text,
    scope_from date,
    scope_to date,
    issues jsonb,
    CONSTRAINT audit_run_batch_check CHECK (batch = 'offline-v1'),
    CONSTRAINT audit_run_check CHECK (((generation > 0) AND (revision >= 0) AND (rule_version > 0))),
    CONSTRAINT audit_run_check1 CHECK (((state IN ('completed', 'failed')) AND (jsonb_typeof(summary) = 'object'))),
    CONSTRAINT audit_run_pkey PRIMARY KEY (id)
);

CREATE TABLE collection_record (
    id text NOT NULL,
    task_key text NOT NULL,
    generation integer DEFAULT 0 NOT NULL,
    attempt_id text,
    captured_at timestamp NOT NULL,
    raw_answer text NOT NULL,
    source_url text NOT NULL,
    http_status integer,
    payload_valid boolean NOT NULL,
    import_revision bigint DEFAULT 0 NOT NULL,
    source_kind text,
    CONSTRAINT collection_record_check CHECK (((generation >= 0) AND ((generation = 0) = (attempt_id IS NULL)))),
    CONSTRAINT collection_record_http_status_check CHECK (((http_status >= 100) AND (http_status <= 599))),
    CONSTRAINT collection_record_import_revision_check CHECK (import_revision >= 0),
    CONSTRAINT collection_record_raw_answer_check CHECK (raw_answer !~ '^[[:space:]]*$'),
    CONSTRAINT collection_record_id_task_key_generation_key UNIQUE (id, task_key, generation),
    CONSTRAINT collection_record_pkey PRIMARY KEY (id)
);

CREATE TABLE connector (
    id text NOT NULL,
    platform text NOT NULL,
    collection_mode text NOT NULL,
    endpoint text NOT NULL,
    rate_limit_per_minute integer NOT NULL,
    enabled boolean NOT NULL,
    import_revision bigint DEFAULT 0 NOT NULL,
    auth_mode text,
    connector_type text,
    note text,
    CONSTRAINT connector_check CHECK (((collection_mode = 'offline_fixture') AND (endpoint ~~ 'fixture://%'))),
    CONSTRAINT connector_import_revision_check CHECK (import_revision >= 0),
    CONSTRAINT connector_rate_limit_per_minute_check CHECK (rate_limit_per_minute >= 0),
    CONSTRAINT connector_pkey PRIMARY KEY (id),
    CONSTRAINT connector_platform_key UNIQUE (platform)
);

CREATE TABLE expected_task (
    task_key text NOT NULL,
    batch text NOT NULL,
    asset_id text NOT NULL,
    platform text NOT NULL,
    business_date date NOT NULL,
    intent_id text NOT NULL,
    due_at timestamp NOT NULL,
    brand_id text NOT NULL,
    tenant_id text NOT NULL,
    question text NOT NULL,
    import_revision bigint DEFAULT 0 NOT NULL,
    priority text,
    task_no bigint NOT NULL,
    CONSTRAINT expected_task_batch_check CHECK (batch = 'offline-v1'),
    CONSTRAINT expected_task_check CHECK ((task_key = ((((asset_id || '|') || platform) || '|') || to_char((business_date)::timestamptz, 'YYYY-MM-DD')))),
    CONSTRAINT expected_task_check1 CHECK ((due_at = ((business_date + 2) + '12:00:00'::time without time zone))),
    CONSTRAINT expected_task_import_revision_check CHECK (import_revision >= 0),
    CONSTRAINT expected_task_task_no_check CHECK (task_no > 0),
    CONSTRAINT expected_task_asset_id_platform_business_date_key UNIQUE (asset_id, platform, business_date),
    CONSTRAINT expected_task_pkey PRIMARY KEY (task_key),
    CONSTRAINT expected_task_task_key_task_no_key UNIQUE (task_key, task_no),
    CONSTRAINT expected_task_task_no_key UNIQUE (task_no)
);

CREATE TABLE import_batch (
    id text NOT NULL,
    digest text NOT NULL,
    loaded boolean DEFAULT false NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    generation integer DEFAULT 1 NOT NULL,
    observed_at timestamp,
    receipt jsonb,
    command_action text GENERATED ALWAYS AS ((receipt #>> '{request,0}'::text[])) STORED,
    import_revision bigint,
    added_count integer,
    skipped_count integer,
    created_at timestamptz DEFAULT clock_timestamp(),
    workspace_id uuid,
    CONSTRAINT import_batch_check CHECK (((receipt IS NULL) OR (id ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'))),
    CONSTRAINT import_batch_check1 CHECK ((((added_count IS NULL)
        AND (skipped_count IS NULL)
        AND (import_revision IS NULL))
        OR ((added_count IS NOT NULL)
        AND (added_count >= 0)
        AND (skipped_count IS NOT NULL)
        AND (skipped_count >= 0)
        AND (receipt IS NOT NULL)
        AND (NOT ((receipt #>> '{request,0}'::text[]) IS DISTINCT FROM 'import'))
        AND (NOT ((receipt ->> 'success') IS DISTINCT FROM 'true'))
        AND ((import_revision IS NOT NULL)
        OR (added_count = 0))))),
    CONSTRAINT import_batch_check2 CHECK (((import_revision IS NULL) OR (import_revision = (revision + 1)))),
    CONSTRAINT import_batch_check3 CHECK (((generation > 0) AND (revision >= 0))),
    CONSTRAINT import_batch_check4 CHECK ((((receipt IS NULL)
        AND (observed_at IS NOT NULL))
        OR ((receipt IS NOT NULL)
        AND (jsonb_typeof(receipt) = 'object')
        AND (NOT (((receipt ->> 'generation'))::integer IS DISTINCT FROM generation))))),
    CONSTRAINT import_batch_import_revision_key UNIQUE (import_revision),
    CONSTRAINT import_batch_pkey PRIMARY KEY (id)
);

CREATE TABLE intent (
    id text NOT NULL,
    asset_id text NOT NULL,
    question text NOT NULL,
    intent_type text NOT NULL,
    scenario text NOT NULL,
    import_revision bigint DEFAULT 0 NOT NULL,
    language text,
    CONSTRAINT intent_import_revision_check CHECK (import_revision >= 0),
    CONSTRAINT intent_asset_id_key UNIQUE (asset_id),
    CONSTRAINT intent_id_asset_id_key UNIQUE (id, asset_id),
    CONSTRAINT intent_pkey PRIMARY KEY (id)
);

CREATE TABLE metric_snapshot (
    batch text NOT NULL,
    brand_id text NOT NULL,
    platform text NOT NULL,
    business_date date NOT NULL,
    generated_at timestamp NOT NULL,
    expected_tasks integer NOT NULL,
    reported_completed integer NOT NULL,
    reported_mention_rate numeric,
    import_revision bigint DEFAULT 0 NOT NULL,
    CONSTRAINT metric_snapshot_batch_check CHECK (batch = 'offline-v1'),
    CONSTRAINT metric_snapshot_check CHECK (((expected_tasks >= 0) AND (reported_completed >= 0))),
    CONSTRAINT metric_snapshot_import_revision_check CHECK (import_revision >= 0),
    CONSTRAINT metric_snapshot_pkey PRIMARY KEY (brand_id, platform, business_date, generated_at)
);

CREATE TABLE recovery_fixture (
    task_key text NOT NULL,
    raw_answer text NOT NULL,
    source_url text NOT NULL,
    import_revision bigint DEFAULT 0 NOT NULL,
    expected_mentioned boolean,
    notes text,
    recovery_mode text,
    CONSTRAINT recovery_fixture_import_revision_check CHECK (import_revision >= 0),
    CONSTRAINT recovery_fixture_raw_answer_check CHECK (raw_answer !~ '^[[:space:]]*$'),
    CONSTRAINT recovery_fixture_pkey PRIMARY KEY (task_key)
);

CREATE TABLE task_attempt (
    id text NOT NULL,
    task_key text NOT NULL,
    attempt_no bigint NOT NULL,
    generation integer DEFAULT 0 NOT NULL,
    action text DEFAULT 'seed' NOT NULL,
    state text NOT NULL,
    queued_at timestamp NOT NULL,
    finished_at timestamp,
    error_code text DEFAULT '' NOT NULL,
    before_state text DEFAULT '' NOT NULL,
    after_state text DEFAULT '' NOT NULL,
    capture_id text,
    result_version bigint,
    history jsonb DEFAULT '[]'::jsonb NOT NULL,
    capture_generation integer,
    import_revision bigint DEFAULT 0 NOT NULL,
    retry_count integer,
    worker_id text,
    source_mode text,
    analysis_mode text,
    task_no bigint NOT NULL,
    attempt_code text GENERATED ALWAYS AS (
        'ATT-' || lpad(task_no::text, greatest(4, length(task_no::text)), '0')
        || '-' || lpad(attempt_no::text, greatest(2, length(attempt_no::text)), '0')
    ) STORED,
    CONSTRAINT attempt_mode CHECK ((((generation = 0)
        AND (analysis_mode IS NULL))
        OR ((generation > 0)
        AND (analysis_mode IS NOT NULL)
        AND ((analysis_mode = 'mock')
        OR ((analysis_mode = 'live')
        AND (action = 'parse')))))),
    CONSTRAINT task_attempt_attempt_no_check CHECK (attempt_no > 0),
    CONSTRAINT task_attempt_attempt_no_check1 CHECK (attempt_no <= '9007199254740991'::bigint),
    CONSTRAINT task_attempt_check CHECK (((finished_at IS NULL) OR (finished_at >= queued_at))),
    CONSTRAINT task_attempt_check1 CHECK (((capture_id IS NULL) = (capture_generation IS NULL))),
    CONSTRAINT task_attempt_check2 CHECK (((capture_generation = 0) OR (capture_generation = generation))),
    CONSTRAINT task_attempt_history_check CHECK ((jsonb_typeof(history) = 'array')),
    CONSTRAINT task_attempt_import_revision_check CHECK (import_revision >= 0),
    CONSTRAINT task_attempt_result_version_check CHECK (((result_version >= 1)
        AND (result_version <= '9007199254740991'::bigint))),
    CONSTRAINT task_attempt_retry_count_check CHECK (retry_count >= 0),
    CONSTRAINT task_attempt_state_check CHECK ((((generation = 0)
        AND (action = 'seed')
        AND (state IN ('queued', 'running', 'completed', 'collection_failed', 'analysis_failed')))
        OR ((generation > 0)
        AND (action IN ('collect', 'parse', 'retry'))
        AND (state IN ('queued', 'collecting', 'parsing', 'validating', 'completed', 'failed'))
        AND ((state IN ('completed', 'failed')) = (finished_at IS NOT NULL))))),
    CONSTRAINT task_attempt_id_task_key_generation_key UNIQUE (id, task_key, generation),
    CONSTRAINT task_attempt_pkey PRIMARY KEY (id),
    CONSTRAINT task_attempt_task_key_generation_attempt_no_key UNIQUE (task_key, generation, attempt_no)
);

-- 保持回执、巡检和队列的写入约束。
ALTER TABLE import_batch
    ADD CONSTRAINT current_command_receipt CHECK (((receipt IS NULL)
        OR ((command_action IS NOT NULL)
        AND (jsonb_typeof((receipt -> 'request')) = 'array')
        AND ((receipt #>> '{request,9}'::text[]) IS NOT NULL)
        AND (jsonb_array_length((receipt -> 'request')) =
CASE
    WHEN (command_action = 'import') THEN 11
    ELSE 10
END) AND
CASE command_action
    WHEN 'parse' THEN ((receipt #>> '{request,9}'::text[]) IN ('mock', 'live'))
    WHEN 'collect' THEN ((receipt #>> '{request,9}'::text[]) = 'mock')
    WHEN 'retry' THEN ((receipt #>> '{request,9}'::text[]) = 'mock')
    WHEN 'import' THEN (((receipt #>> '{request,9}'::text[]) = 'none')
        AND (NOT ((receipt #>> '{request,10}'::text[]) IS DISTINCT FROM digest)))
    ELSE ((command_action IN ('time', 'inspect')) AND ((receipt #>> '{request,9}'::text[]) = 'none'))
END))) NOT VALID;

ALTER TABLE audit_run
    ADD CONSTRAINT structured_inspection_required CHECK (((scope_asset IS NOT NULL)
        AND (scope_platform IS NOT NULL)
        AND (scope_from IS NOT NULL)
        AND (scope_to IS NOT NULL)
        AND (scope_from <= scope_to)
        AND (issues IS NOT NULL)
        AND (jsonb_typeof(issues) = 'array'))) NOT VALID;

ALTER TABLE analysis_job
    ADD CONSTRAINT workbench_operation_required CHECK (operation IS NOT NULL) NOT VALID;

-- 查询与并发控制索引。
CREATE INDEX analysis_job_ready ON analysis_job (available_at, id) WHERE (state IN ('queued', 'running'));

CREATE INDEX asset_brand ON asset (brand_id);

CREATE INDEX capture_by_task ON collection_record (task_key, generation, captured_at, id);

CREATE INDEX completed_observations ON audit_run (generation, observed_at) WHERE (state = 'completed');

CREATE INDEX result_by_task ON analysis_result (task_key, generation, analyzed_at, result_version);

CREATE INDEX snapshot_by_date ON metric_snapshot (business_date, platform, brand_id);

CREATE INDEX task_by_date ON expected_task (business_date, platform, brand_id);

CREATE UNIQUE INDEX task_one_active ON task_attempt (task_key) WHERE ((generation > 0) AND (finished_at IS NULL));

-- 双向关联的表全部建好后再添加外键。
ALTER TABLE analysis_invocation
    ADD CONSTRAINT analysis_invocation_operation_id_fkey FOREIGN KEY (operation_id) REFERENCES task_attempt(id);

ALTER TABLE analysis_job
    ADD CONSTRAINT analysis_job_operation_fkey FOREIGN KEY (operation) REFERENCES task_attempt(id);

ALTER TABLE analysis_result
    ADD CONSTRAINT analysis_result_capture_id_task_key_capture_generation_fkey FOREIGN KEY (capture_id, task_key, capture_generation)
        REFERENCES collection_record(id, task_key, generation);

ALTER TABLE analysis_result
    ADD CONSTRAINT analysis_result_task_key_fkey FOREIGN KEY (task_key) REFERENCES expected_task(task_key);

ALTER TABLE asset
    ADD CONSTRAINT asset_brand_fk FOREIGN KEY (brand_id, tenant_id)
        REFERENCES asset(brand_key, tenant_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE audit_run
    ADD CONSTRAINT audit_run_batch_fkey FOREIGN KEY (batch) REFERENCES import_batch(id);

ALTER TABLE collection_record
    ADD CONSTRAINT collection_record_attempt_id_task_key_generation_fkey FOREIGN KEY (attempt_id, task_key, generation)
        REFERENCES task_attempt(id, task_key, generation);

ALTER TABLE collection_record
    ADD CONSTRAINT collection_record_task_key_fkey FOREIGN KEY (task_key) REFERENCES expected_task(task_key);

ALTER TABLE expected_task
    ADD CONSTRAINT expected_task_asset_fk FOREIGN KEY (asset_id, brand_id, tenant_id)
        REFERENCES asset(id, brand_id, tenant_id);

ALTER TABLE expected_task
    ADD CONSTRAINT expected_task_batch_fkey FOREIGN KEY (batch) REFERENCES import_batch(id);

ALTER TABLE expected_task
    ADD CONSTRAINT expected_task_intent_fk FOREIGN KEY (intent_id, asset_id) REFERENCES intent(id, asset_id);

ALTER TABLE expected_task
    ADD CONSTRAINT expected_task_platform_fkey FOREIGN KEY (platform) REFERENCES connector(platform);

ALTER TABLE intent
    ADD CONSTRAINT intent_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES asset(id);

ALTER TABLE metric_snapshot
    ADD CONSTRAINT metric_snapshot_batch_fkey FOREIGN KEY (batch) REFERENCES import_batch(id);

ALTER TABLE metric_snapshot
    ADD CONSTRAINT metric_snapshot_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES asset(brand_key);

ALTER TABLE metric_snapshot
    ADD CONSTRAINT metric_snapshot_platform_fkey FOREIGN KEY (platform) REFERENCES connector(platform);

ALTER TABLE recovery_fixture
    ADD CONSTRAINT recovery_fixture_task_key_fkey FOREIGN KEY (task_key) REFERENCES expected_task(task_key);

ALTER TABLE task_attempt
    ADD CONSTRAINT task_attempt_capture_id_task_key_capture_generation_fkey FOREIGN KEY (capture_id, task_key, capture_generation)
        REFERENCES collection_record(id, task_key, generation);

ALTER TABLE task_attempt
    ADD CONSTRAINT task_attempt_task_key_fkey FOREIGN KEY (task_key) REFERENCES expected_task(task_key);

ALTER TABLE task_attempt
    ADD CONSTRAINT task_attempt_task_key_generation_result_version_fkey FOREIGN KEY (task_key, generation, result_version)
        REFERENCES analysis_result(task_key, generation, result_version);

ALTER TABLE task_attempt
    ADD CONSTRAINT task_attempt_task_key_task_no_fkey FOREIGN KEY (task_key, task_no)
        REFERENCES expected_task(task_key, task_no);

-- A correction is an immutable edition of one imported snapshot, never a replacement input.
CREATE TABLE report_correction (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    brand_id text NOT NULL,
    platform text NOT NULL,
    business_date date NOT NULL,
    generated_at timestamp NOT NULL,
    rule_version integer NOT NULL CHECK (rule_version > 0),
    preview text NOT NULL CHECK (length(preview) = 64),
    reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 200),
    corrected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    comparison jsonb NOT NULL CHECK (jsonb_typeof(comparison) = 'object'),
    evidence jsonb NOT NULL CHECK (jsonb_typeof(evidence) = 'array'),
    FOREIGN KEY (brand_id, platform, business_date, generated_at)
        REFERENCES metric_snapshot (brand_id, platform, business_date, generated_at),
    UNIQUE (brand_id, platform, business_date, generated_at, rule_version)
);
