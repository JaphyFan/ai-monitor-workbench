-- Flyway runs this PostgreSQL migration in one transaction. Take the locks before
-- comparing the two V5 representations. A mismatch must leave V5 untouched.
LOCK TABLE import_batch, connector, asset, intent, expected_task, task_attempt,
    collection_record, recovery_fixture, analysis_job, analysis_result, metric_snapshot, audit_run
    IN ACCESS EXCLUSIVE MODE;

-- V5 kept command ids inside their own workspace. Reject ambiguous ownership
-- before flattening them. An archived operation cannot resume in a later demo.
DO $$
DECLARE
    current_generation integer;
BEGIN
    SELECT generation INTO current_generation FROM import_batch WHERE id='offline-v1';
    IF EXISTS (SELECT FROM import_batch WHERE id<>'offline-v1' AND
                  (receipts <> '{}' OR catalog IS NOT NULL OR loaded))
       OR EXISTS (SELECT FROM expected_task WHERE batch<>'offline-v1')
       OR EXISTS (SELECT FROM metric_snapshot WHERE batch<>'offline-v1')
       OR EXISTS (SELECT FROM audit_run WHERE batch<>'offline-v1') THEN
        RAISE EXCEPTION 'V6 invalid workspace ownership';
    END IF;
    IF EXISTS (
        SELECT FROM import_batch b CROSS JOIN LATERAL jsonb_each(b.receipts) e
        WHERE e.key !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
           OR NOT e.value ?& ARRAY['generation','request','success','message','scanId']
           OR jsonb_typeof(e.value->'generation') <> 'number'
           OR (e.value->>'generation')::integer NOT BETWEEN 1 AND b.generation
           OR jsonb_typeof(e.value->'success') <> 'boolean'
           OR jsonb_typeof(e.value->'message') <> 'string'
           OR jsonb_typeof(e.value->'scanId') <> 'string'
           OR jsonb_typeof(e.value->'request') <> 'array'
           OR EXISTS (SELECT FROM jsonb_array_elements(e.value->'request') field WHERE jsonb_typeof(field)<>'string')
           OR e.value #>> '{request,0}' NOT IN ('check','import','time','reset','inspect','parse','collect','retry')
           OR jsonb_array_length(e.value->'request') <>
               CASE WHEN e.value #>> '{request,0}'='import' THEN 11 ELSE 10 END
           OR e.value #>> '{request,1}' !~ '^[0-9]+$'
           OR e.value #>> '{request,9}' NOT IN ('true','false')
           OR e.value #>> '{request,10}' = ''
    ) THEN
        RAISE EXCEPTION 'V6 invalid workspace receipt';
    END IF;
    IF EXISTS (SELECT FROM audit_run WHERE generation > current_generation)
       OR EXISTS (SELECT FROM analysis_result WHERE generation > current_generation)
       OR EXISTS (
           SELECT FROM task_attempt a LEFT JOIN analysis_job j ON j.operation=a.id
           WHERE a.generation > current_generation
              OR (a.generation>0 AND a.finished_at IS NULL AND
                  (a.generation<>current_generation OR j.id IS NULL OR j.state NOT IN ('queued','running')))
              OR (j.state IN ('queued','running') AND (a.generation<>current_generation OR a.finished_at IS NOT NULL))
       ) THEN
        RAISE EXCEPTION 'V6 invalid workbench generation';
    END IF;
END $$;

-- The catalog was an unordered union of the offline rows. It never included
-- operations performed during the demo, even those archived by a reset.
DO $$
DECLARE
    seed jsonb;
BEGIN
    IF (SELECT count(*) FROM import_batch WHERE catalog IS NOT NULL) > 1 THEN
        RAISE EXCEPTION 'V6 catalog mismatch: ambiguous workspaces';
    END IF;
    SELECT catalog INTO seed FROM import_batch WHERE catalog IS NOT NULL;
    IF seed IS NULL THEN
        RETURN; -- V1-V4 upgrades and independent reports have no catalog.
    END IF;
    IF jsonb_typeof(seed) <> 'object' OR NOT seed ?& ARRAY[
        'connectors','assets','intents','expected_tasks','task_attempts','collection_records',
        'recovery_fixtures','analysis_results','metric_snapshots'
    ] OR (SELECT count(*) FROM jsonb_object_keys(seed)) <> 9
      OR EXISTS (SELECT FROM jsonb_each(seed) WHERE jsonb_typeof(value) <> 'array') THEN
        RAISE EXCEPTION 'V6 catalog mismatch: incomplete or unknown sections';
    END IF;

    IF EXISTS (
        WITH stored(section, item) AS (
            SELECT 'connectors', data FROM connector
            UNION ALL SELECT 'assets', data FROM asset
            UNION ALL SELECT 'intents', data FROM intent
            UNION ALL SELECT 'expected_tasks', data FROM expected_task
            UNION ALL SELECT 'collection_records', data FROM collection_record WHERE generation = 0
            UNION ALL SELECT 'recovery_fixtures', data FROM recovery_fixture
            UNION ALL SELECT 'analysis_results', data FROM analysis_result WHERE generation = 0
            UNION ALL SELECT 'metric_snapshots', data FROM metric_snapshot
        ), original AS (
            SELECT section.key, elem.item
            FROM jsonb_each(seed) section CROSS JOIN LATERAL jsonb_array_elements(section.value) elem(item)
            WHERE section.key <> 'task_attempts'
        )
        (TABLE stored EXCEPT ALL TABLE original)
        UNION ALL
        (TABLE original EXCEPT ALL TABLE stored)
    ) THEN
        RAISE EXCEPTION 'V6 catalog mismatch: offline rows';
    END IF;

    -- Imported attempts have null operation fields in the input and seed/empty
    -- defaults in the table. Compare their seven original fields as typed values.
    IF EXISTS (
        WITH stored AS (
            SELECT id, task_key, attempt_no, state, queued_at, finished_at, error_code
            FROM task_attempt WHERE generation = 0
        ), original AS (
            SELECT * FROM jsonb_to_recordset(seed->'task_attempts') AS a(
                attempt_id text, task_key text, attempt_no integer, state text,
                queued_at timestamp, finished_at timestamp, error_code text)
        )
        (TABLE stored EXCEPT ALL TABLE original)
        UNION ALL
        (TABLE original EXCEPT ALL TABLE stored)
    ) OR EXISTS (
        SELECT FROM jsonb_array_elements(seed->'task_attempts') a
        WHERE jsonb_strip_nulls(a) ?| ARRAY['action','before_state','after_state','capture_id','result_version']
    ) THEN
        RAISE EXCEPTION 'V6 catalog mismatch: offline attempts';
    END IF;
END $$;

-- Verify the relational keys before removing their JSON copies. The original
-- timestamps must be representable by PostgreSQL without losing precision.
DO $$
BEGIN
    -- A report without tasks is valid. Empty parent placeholders do not tell us
    -- how to restore configuration, and must not be filled from the bundled demo.
    IF EXISTS (SELECT FROM connector WHERE NOT data ?& ARRAY[
                  'connector_id','platform','collection_mode','endpoint','rate_limit_per_minute','enabled'])
       OR EXISTS (SELECT FROM asset WHERE NOT data ?& ARRAY[
                  'asset_id','brand_id','asset_name','brand_name','official_domain','tenant_id','active']) THEN
        RAISE EXCEPTION 'V6 incomplete connector or asset configuration';
    END IF;
    IF EXISTS (SELECT FROM connector WHERE (id,platform) IS DISTINCT FROM
                  (data->>'connector_id',data->>'platform'))
       OR EXISTS (SELECT FROM asset WHERE (id,brand_id) IS DISTINCT FROM
                  (data->>'asset_id',data->>'brand_id')
                  OR data->>'asset_type' <> CASE WHEN id = brand_id THEN 'brand' ELSE 'product' END)
       OR EXISTS (SELECT FROM intent WHERE (id,asset_id) IS DISTINCT FROM
                  (data->>'intent_id',data->>'asset_id'))
       OR EXISTS (SELECT FROM expected_task WHERE
                  (task_key,asset_id,platform,business_date,intent_id,due_at) IS DISTINCT FROM
                  (data->>'task_key',data->>'asset_id',data->>'platform',(data->>'business_date')::date,
                   data->>'intent_id',(data->>'analysis_due_at')::timestamp))
       OR EXISTS (SELECT FROM recovery_fixture WHERE task_key IS DISTINCT FROM data->>'task_key')
       OR EXISTS (SELECT FROM collection_record c JOIN expected_task t USING (task_key) WHERE
                  (c.id,c.task_key,c.captured_at,t.asset_id,t.platform,t.business_date,t.intent_id,t.data->>'question')
                  IS DISTINCT FROM
                  (c.data->>'capture_id',c.data->>'task_key',(c.data->>'captured_at')::timestamp,
                   c.data->>'asset_id',c.data->>'platform',(c.data->>'business_date')::date,
                   c.data->>'intent_id',c.data->>'question'))
       OR EXISTS (SELECT FROM analysis_result WHERE
                  (id,task_key,capture_id,result_version,analyzed_at) IS DISTINCT FROM
                  (data->>'result_id',data->>'task_key',data->>'capture_id',
                   (data->>'result_version')::integer,(data->>'analyzed_at')::timestamp))
       OR EXISTS (SELECT FROM metric_snapshot WHERE
                  (brand_id,platform,business_date,generated_at) IS DISTINCT FROM
                  (data->>'brand_id',data->>'platform',(data->>'business_date')::date,
                   (data->>'generated_at')::timestamp)) THEN
        RAISE EXCEPTION 'V6 relational key mismatch';
    END IF;
    IF EXISTS (
        SELECT FROM (
            SELECT data->>'captured_at' FROM collection_record
            UNION ALL SELECT data->>'analyzed_at' FROM analysis_result
            UNION ALL SELECT data->>'generated_at' FROM metric_snapshot
            UNION ALL SELECT data->>'analysis_due_at' FROM expected_task
            UNION ALL SELECT field.value FROM import_batch b
                CROSS JOIN LATERAL jsonb_array_elements(b.catalog->'task_attempts') a
                CROSS JOIN LATERAL (VALUES (a->>'queued_at'),(a->>'finished_at')) field(value)
        ) timestamps(stamp) WHERE stamp ~ '[.][0-9]{6}[0-9]*[1-9]'
    ) THEN
        RAISE EXCEPTION 'V6 timestamp exceeds microsecond precision';
    END IF;
END $$;

-- Old rows have no reliable wall-clock creation time. Keep it unknown.
-- Preserve the entire acknowledgement and request fingerprint, one row per
-- command. The workspace row remains the serialization point for writes.
ALTER TABLE import_batch
    ADD COLUMN receipt jsonb,
    ADD CHECK (receipt IS NULL OR id ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'),
    ADD COLUMN command_action text GENERATED ALWAYS AS (receipt #>> '{request,0}') STORED,
    ADD COLUMN import_revision bigint UNIQUE,
    ADD COLUMN added_count integer,
    ADD COLUMN skipped_count integer,
    ADD CHECK ((added_count IS NULL AND skipped_count IS NULL AND import_revision IS NULL)
            OR (added_count IS NOT NULL AND added_count >= 0 AND skipped_count IS NOT NULL AND skipped_count >= 0
                AND receipt IS NOT NULL AND receipt #>> '{request,0}' IS NOT DISTINCT FROM 'import'
                AND receipt->>'success' IS NOT DISTINCT FROM 'true'
                AND (import_revision IS NOT NULL OR added_count = 0))),
    ADD CHECK (import_revision IS NULL OR import_revision = revision + 1),
    ADD COLUMN created_at timestamptz,
    ALTER COLUMN observed_at DROP NOT NULL,
    ADD CHECK (generation > 0 AND revision >= 0),
    ADD CHECK ((receipt IS NULL AND observed_at IS NOT NULL) OR
               (receipt IS NOT NULL AND jsonb_typeof(receipt) = 'object'
                AND (receipt->>'generation')::integer IS NOT DISTINCT FROM generation));
INSERT INTO import_batch(id,digest,revision,generation,receipt)
SELECT entry.key, coalesce(entry.value #>> '{request,10}', ''),
       (entry.value #>> '{request,1}')::bigint,
       (entry.value->>'generation')::integer, entry.value
FROM import_batch b CROSS JOIN LATERAL jsonb_each(b.receipts) entry;
ALTER TABLE import_batch
    ALTER COLUMN created_at SET DEFAULT clock_timestamp(),
    DROP COLUMN receipts;

-- Revision zero means that V5 did not distinguish the constituent imports.
-- Only optional provenance belongs in source_meta.
ALTER TABLE connector
    ADD COLUMN collection_mode text,
    ADD COLUMN endpoint text,
    ADD COLUMN rate_limit_per_minute integer,
    ADD COLUMN enabled boolean,
    ADD COLUMN import_revision bigint NOT NULL DEFAULT 0 CHECK (import_revision >= 0),
    ADD COLUMN source_meta jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(source_meta) = 'object');
UPDATE connector SET
    collection_mode = data->>'collection_mode', endpoint = data->>'endpoint',
    rate_limit_per_minute = (data->>'rate_limit_per_minute')::integer, enabled = (data->>'enabled')::boolean,
    source_meta = data - ARRAY['connector_id','platform','collection_mode','endpoint','rate_limit_per_minute','enabled'];
ALTER TABLE connector
    ALTER COLUMN collection_mode SET NOT NULL,
    ALTER COLUMN endpoint SET NOT NULL,
    ALTER COLUMN rate_limit_per_minute SET NOT NULL,
    ALTER COLUMN enabled SET NOT NULL,
    ADD CHECK (rate_limit_per_minute >= 0),
    ADD CHECK (collection_mode = 'offline_fixture' AND endpoint LIKE 'fixture://%'),
    DROP COLUMN data;

ALTER TABLE asset
    ADD COLUMN asset_name text,
    ADD COLUMN brand_name text,
    ADD COLUMN official_domain text,
    ADD COLUMN tenant_id text,
    ADD COLUMN active boolean,
    ADD COLUMN asset_type text GENERATED ALWAYS AS
        (CASE WHEN id = brand_id THEN 'brand' ELSE 'product' END) STORED,
    ADD COLUMN brand_key text GENERATED ALWAYS AS
        (CASE WHEN id = brand_id THEN id END) STORED,
    ADD COLUMN import_revision bigint NOT NULL DEFAULT 0 CHECK (import_revision >= 0),
    ADD COLUMN source_meta jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(source_meta) = 'object');
UPDATE asset SET
    asset_name = data->>'asset_name', brand_name = data->>'brand_name',
    official_domain = data->>'official_domain', tenant_id = data->>'tenant_id', active = (data->>'active')::boolean,
    source_meta = data - ARRAY['asset_id','asset_type','brand_id','asset_name','brand_name','official_domain','tenant_id','active'];
-- Only a brand has a non-null brand_key, so products cannot parent other products.
-- The FK is deferred because an input file may list products before their brand.
ALTER TABLE asset
    ALTER COLUMN asset_name SET NOT NULL,
    ALTER COLUMN brand_name SET NOT NULL,
    ALTER COLUMN official_domain SET NOT NULL,
    ALTER COLUMN tenant_id SET NOT NULL,
    ALTER COLUMN active SET NOT NULL,
    ADD UNIQUE (brand_key),
    ADD UNIQUE (brand_key,tenant_id),
    ADD UNIQUE (id,brand_id,tenant_id),
    ADD CONSTRAINT asset_brand_fk FOREIGN KEY (brand_id,tenant_id)
        REFERENCES asset(brand_key,tenant_id) DEFERRABLE INITIALLY DEFERRED,
    DROP COLUMN data;
CREATE INDEX asset_brand ON asset (brand_id);

ALTER TABLE intent
    ADD COLUMN question text,
    ADD COLUMN intent_type text,
    ADD COLUMN scenario text,
    ADD COLUMN import_revision bigint NOT NULL DEFAULT 0 CHECK (import_revision >= 0),
    ADD COLUMN source_meta jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(source_meta) = 'object');
UPDATE intent SET
    question = data->>'question', intent_type = data->>'intent_type', scenario = data->>'scenario',
    source_meta = data - ARRAY['intent_id','asset_id','question','intent_type','scenario'];
ALTER TABLE intent
    ALTER COLUMN question SET NOT NULL,
    ALTER COLUMN intent_type SET NOT NULL,
    ALTER COLUMN scenario SET NOT NULL,
    ADD UNIQUE (id,asset_id),
    DROP COLUMN data;

ALTER TABLE expected_task
    ADD CHECK (batch = 'offline-v1'),
    ADD COLUMN brand_id text,
    ADD COLUMN tenant_id text,
    ADD COLUMN question text,
    ADD COLUMN import_revision bigint NOT NULL DEFAULT 0 CHECK (import_revision >= 0),
    ADD COLUMN source_meta jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(source_meta) = 'object');
UPDATE expected_task SET
    brand_id = data->>'brand_id', tenant_id = data->>'tenant_id', question = data->>'question',
    source_meta = data - ARRAY['task_key','asset_id','brand_id','tenant_id','platform','business_date',
                               'intent_id','question','analysis_due_at'];
ALTER TABLE expected_task
    ALTER COLUMN brand_id SET NOT NULL,
    ALTER COLUMN tenant_id SET NOT NULL,
    ALTER COLUMN question SET NOT NULL,
    DROP CONSTRAINT expected_task_asset_id_fkey,
    DROP CONSTRAINT expected_task_intent_id_fkey,
    ADD CONSTRAINT expected_task_asset_fk FOREIGN KEY (asset_id,brand_id,tenant_id) REFERENCES asset(id,brand_id,tenant_id),
    ADD CONSTRAINT expected_task_intent_fk FOREIGN KEY (intent_id,asset_id) REFERENCES intent(id,asset_id),
    ADD CHECK (task_key = asset_id || '|' || platform || '|' || to_char(business_date,'YYYY-MM-DD')),
    ADD CHECK (due_at = (business_date + 2) + time '12:00'),
    DROP COLUMN data;
CREATE INDEX task_by_date ON expected_task (business_date,platform,brand_id);

ALTER TABLE task_attempt
    ALTER COLUMN attempt_no TYPE bigint,
    ALTER COLUMN result_version TYPE bigint,
    ALTER COLUMN capture_id DROP NOT NULL,
    ALTER COLUMN capture_id DROP DEFAULT,
    ADD COLUMN capture_generation integer,
    ADD COLUMN import_revision bigint NOT NULL DEFAULT 0 CHECK (import_revision >= 0),
    ADD COLUMN source_meta jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(source_meta) = 'object');
UPDATE task_attempt SET capture_id = NULL WHERE capture_id = '';
UPDATE task_attempt a SET capture_generation = c.generation FROM collection_record c WHERE a.capture_id=c.id;
UPDATE task_attempt t SET source_meta = a - ARRAY[
    'attempt_id','task_key','attempt_no','state','queued_at','finished_at','error_code',
    'action','before_state','after_state','capture_id','result_version'
]
FROM import_batch b CROSS JOIN LATERAL jsonb_array_elements(b.catalog->'task_attempts') a
WHERE t.generation = 0 AND t.id = a->>'attempt_id';
ALTER TABLE task_attempt
    ADD CHECK (attempt_no <= 9007199254740991),
    ADD CHECK (result_version BETWEEN 1 AND 9007199254740991),
    ADD CHECK (finished_at IS NULL OR finished_at >= queued_at),
    ADD CHECK (jsonb_typeof(history) = 'array'),
    ADD CONSTRAINT task_attempt_state_check CHECK (
        (generation = 0 AND action = 'seed' AND
            state IN ('queued','running','completed','collection_failed','analysis_failed'))
        OR (generation > 0 AND action IN ('collect','parse','retry') AND
            state IN ('queued','collecting','parsing','validating','completed','failed') AND
            (state IN ('completed','failed')) = (finished_at IS NOT NULL))
    ),
    ADD UNIQUE (id,task_key,generation);

ALTER TABLE collection_record
    ADD COLUMN raw_answer text,
    ADD COLUMN source_url text,
    ADD COLUMN http_status integer,
    ADD COLUMN payload_valid boolean,
    ADD COLUMN import_revision bigint NOT NULL DEFAULT 0 CHECK (import_revision >= 0),
    ADD COLUMN source_meta jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(source_meta) = 'object');
UPDATE collection_record SET
    raw_answer = data->>'raw_answer', source_url = data->>'source_url',
    http_status = (data->>'http_status')::integer, payload_valid = (data->>'payload_valid')::boolean,
    source_meta = data - ARRAY['capture_id','task_key','asset_id','platform','business_date','intent_id',
                               'question','raw_answer','source_url','captured_at','http_status','payload_valid'];
ALTER TABLE collection_record
    ALTER COLUMN raw_answer SET NOT NULL,
    ADD CHECK (raw_answer !~ '^[[:space:]]*$'),
    ALTER COLUMN source_url SET NOT NULL,
    ALTER COLUMN payload_valid SET NOT NULL,
    ADD CHECK (http_status BETWEEN 100 AND 599),
    ADD CHECK (generation >= 0 AND (generation = 0) = (attempt_id IS NULL)),
    DROP CONSTRAINT collection_record_attempt_id_task_key_fkey,
    ADD FOREIGN KEY (attempt_id,task_key,generation) REFERENCES task_attempt(id,task_key,generation),
    DROP COLUMN data;
-- A replay may use a seed answer or one collected in its own generation.
ALTER TABLE collection_record ADD UNIQUE (id,task_key,generation);
ALTER TABLE task_attempt
    DROP CONSTRAINT task_attempt_id_task_key_key,
    ADD CHECK ((capture_id IS NULL) = (capture_generation IS NULL)),
    ADD CHECK (capture_generation IN (0,generation)),
    ADD FOREIGN KEY (capture_id,task_key,capture_generation) REFERENCES collection_record(id,task_key,generation);
CREATE INDEX capture_by_task ON collection_record (task_key,generation,captured_at,id);

ALTER TABLE recovery_fixture
    ADD COLUMN raw_answer text,
    ADD COLUMN source_url text,
    ADD COLUMN import_revision bigint NOT NULL DEFAULT 0 CHECK (import_revision >= 0),
    ADD COLUMN source_meta jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(source_meta) = 'object');
UPDATE recovery_fixture SET
    raw_answer = data->>'raw_answer', source_url = data->>'source_url',
    source_meta = data - ARRAY['task_key','raw_answer','source_url'];
ALTER TABLE recovery_fixture
    ALTER COLUMN raw_answer SET NOT NULL,
    ADD CHECK (raw_answer !~ '^[[:space:]]*$'),
    ALTER COLUMN source_url SET NOT NULL,
    DROP COLUMN data;

ALTER TABLE analysis_result
    ALTER COLUMN result_version TYPE bigint,
    ADD COLUMN capture_generation integer,
    ADD COLUMN model_mode text,
    ADD COLUMN brand_mentioned boolean,
    ADD COLUMN recommended boolean,
    ADD COLUMN citation_urls jsonb,
    ADD COLUMN evidence_text text,
    ADD COLUMN summary text,
    ADD COLUMN risk_flags jsonb,
    ADD COLUMN import_revision bigint NOT NULL DEFAULT 0 CHECK (import_revision >= 0),
    ADD COLUMN source_meta jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(source_meta) = 'object');
UPDATE analysis_result r SET capture_generation = c.generation FROM collection_record c WHERE r.capture_id=c.id;
UPDATE analysis_result SET
    model_mode = data->>'model_mode', brand_mentioned = (data->>'brand_mentioned')::boolean,
    recommended = (data->>'recommended')::boolean, citation_urls = data->'citation_urls',
    evidence_text = data->>'evidence_text', summary = data->>'summary', risk_flags = data->'risk_flags',
    source_meta = data - ARRAY['result_id','task_key','capture_id','model_mode','brand_mentioned','recommended',
                               'citation_urls','evidence_text','summary','risk_flags','analyzed_at','result_version'];
ALTER TABLE analysis_result
    ALTER COLUMN capture_generation SET NOT NULL,
    DROP CONSTRAINT analysis_result_capture_id_task_key_fkey,
    ADD CHECK (capture_generation IN (0,generation)),
    ADD FOREIGN KEY (capture_id,task_key,capture_generation) REFERENCES collection_record(id,task_key,generation),
    ALTER COLUMN model_mode SET NOT NULL,
    ALTER COLUMN brand_mentioned SET NOT NULL,
    ALTER COLUMN recommended SET NOT NULL,
    ALTER COLUMN citation_urls SET NOT NULL,
    ALTER COLUMN evidence_text SET NOT NULL,
    ALTER COLUMN summary SET NOT NULL,
    ALTER COLUMN risk_flags SET NOT NULL,
    ADD CHECK (result_version <= 9007199254740991 AND rule_version > 0),
    ADD CHECK ((generation = 0 AND model_mode = 'seed_mock') OR (generation > 0 AND model_mode = 'mock')),
    ADD CHECK (jsonb_typeof(citation_urls) = 'array' AND jsonb_typeof(risk_flags) = 'array'),
    DROP COLUMN data;
ALTER TABLE collection_record DROP CONSTRAINT collection_record_id_task_key_key;
ALTER TABLE task_attempt ADD FOREIGN KEY (task_key,generation,result_version)
    REFERENCES analysis_result(task_key,generation,result_version);
CREATE INDEX result_by_task ON analysis_result (task_key,generation,analyzed_at,result_version);

-- Ordinary evidence jobs retain their input. A workbench job already references
-- its selected answer or its recovery fixture through the attempt.
DO $$
BEGIN
    IF EXISTS (
        SELECT FROM analysis_job j JOIN task_attempt a ON a.id = j.operation
        LEFT JOIN collection_record c ON c.id = a.capture_id AND c.task_key = a.task_key
        LEFT JOIN recovery_fixture f ON f.task_key = a.task_key
        WHERE j.sample IS DISTINCT FROM c.raw_answer
          AND (a.action = 'parse' OR j.sample IS DISTINCT FROM f.raw_answer)
    ) THEN
        RAISE EXCEPTION 'V6 workbench queue input mismatch';
    END IF;
END $$;
ALTER TABLE analysis_job
    ALTER COLUMN sample DROP NOT NULL,
    ADD COLUMN created_at timestamptz,
    ADD COLUMN finished_at timestamptz,
    ADD COLUMN error_code text NOT NULL DEFAULT '';
UPDATE analysis_job SET sample = NULL WHERE operation IS NOT NULL;
ALTER TABLE analysis_job
    ALTER COLUMN created_at SET DEFAULT clock_timestamp(),
    ADD CHECK ((operation IS NULL) = (sample IS NOT NULL)),
    ADD CHECK (finished_at IS NULL OR state IN ('done','failed','cancelled'));

ALTER TABLE metric_snapshot
    ADD CHECK (batch = 'offline-v1'),
    ADD COLUMN expected_tasks integer,
    ADD COLUMN reported_completed integer,
    ADD COLUMN reported_mention_rate numeric,
    ADD COLUMN import_revision bigint NOT NULL DEFAULT 0 CHECK (import_revision >= 0),
    ADD COLUMN source_meta jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(source_meta) = 'object');
UPDATE metric_snapshot SET
    expected_tasks = (data->>'expected_tasks')::integer,
    reported_completed = (data->>'reported_completed')::integer,
    reported_mention_rate = nullif(data->>'reported_mention_rate','')::numeric,
    source_meta = data - ARRAY['brand_id','platform','business_date','expected_tasks','reported_completed',
                               'reported_mention_rate','generated_at'];
-- A snapshot is an independent assertion. Do not reject reporting discrepancies
-- such as a completed count that exceeds the number of expected tasks.
ALTER TABLE metric_snapshot
    ALTER COLUMN expected_tasks SET NOT NULL,
    ALTER COLUMN reported_completed SET NOT NULL,
    ADD CHECK (expected_tasks >= 0 AND reported_completed >= 0),
    DROP CONSTRAINT metric_snapshot_brand_id_fkey,
    ADD FOREIGN KEY (brand_id) REFERENCES asset(brand_key),
    DROP COLUMN data;
CREATE INDEX snapshot_by_date ON metric_snapshot (business_date,platform,brand_id);

-- A V5 summary is evidence, but it cannot identify which tasks were missing.
-- Do not infer those identities from today's history or parse Java toString().
ALTER TABLE audit_run RENAME COLUMN scope TO legacy_scope;
ALTER TABLE audit_run
    ADD CHECK (batch = 'offline-v1'),
    ALTER COLUMN legacy_scope DROP NOT NULL,
    ADD COLUMN scope_asset text,
    ADD COLUMN scope_platform text,
    ADD COLUMN scope_from date,
    ADD COLUMN scope_to date,
    ADD COLUMN issues jsonb,
    ADD CHECK (generation > 0 AND revision >= 0 AND rule_version > 0),
    ADD CHECK (state IN ('completed','failed') AND jsonb_typeof(summary) = 'object'),
    ADD CHECK (
        (legacy_scope IS NOT NULL AND scope_asset IS NULL AND scope_platform IS NULL
            AND scope_from IS NULL AND scope_to IS NULL AND issues IS NULL)
        OR (legacy_scope IS NULL AND scope_asset IS NOT NULL AND scope_platform IS NOT NULL
            AND scope_from IS NOT NULL AND scope_to IS NOT NULL AND scope_from <= scope_to
            AND issues IS NOT NULL AND jsonb_typeof(issues) = 'array')
    );

CREATE INDEX completed_observations ON audit_run (generation,observed_at)
    WHERE state='completed';

ALTER TABLE import_batch DROP COLUMN catalog;
