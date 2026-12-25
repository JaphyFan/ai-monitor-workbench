CREATE TABLE analysis_job (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    request_key varchar(128) NOT NULL UNIQUE CHECK (length(trim(request_key)) > 0),
    sample varchar(4096) NOT NULL CHECK (length(trim(sample)) > 0),
    state varchar(12) NOT NULL DEFAULT 'queued'
        CHECK (state IN ('queued', 'running', 'done', 'failed', 'cancelled')),
    attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0),
    available_at timestamptz NOT NULL DEFAULT now(),
    draft varchar(4096),
    CHECK ((state = 'done') = (draft IS NOT NULL))
);

CREATE INDEX analysis_job_ready ON analysis_job (available_at, id)
    WHERE state IN ('queued', 'running');
