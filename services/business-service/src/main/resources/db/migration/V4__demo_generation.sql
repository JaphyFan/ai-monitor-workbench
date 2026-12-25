-- Replaying the demo reuses seed numbering. Archived generations keep their history.
ALTER TABLE task_attempt
    ADD UNIQUE (task_key, generation, attempt_no),
    DROP CONSTRAINT task_attempt_task_key_attempt_no_key;
ALTER TABLE analysis_result
    ADD UNIQUE (task_key, generation, result_version),
    DROP CONSTRAINT analysis_result_task_key_result_version_key;
