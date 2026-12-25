"""Local routing tests. No dependency installs, service startup or network access."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

import verify
from verify_plan import API, GATE, SPEC, WEB, select

JAVA = f"{API}/src/main/java/com/japhy/demo"
DATE = f"{WEB}/src/shared/ui/DateRangePicker.tsx"
SIDEBAR = f"{WEB}/src/features/workbench/Sidebar.tsx"
MERGE = f"{JAVA}/monitoring/domain/Merge.java"


def steps(*paths, profile="check"):
    plan = select(profile, list(paths))
    return {step["id"]: step["command"] for step in plan["steps"]}


class SelectionTest(unittest.TestCase):
    def test_docs_and_gate_do_not_prepare_business_dependencies(self):
        self.assertEqual(["structure"], list(steps("README.md", "apps/web/AGENTS.md")))
        self.assertEqual(["structure", "gate-script", "gate-tests"], list(steps(*GATE)))

    def test_web_consumers_and_build_are_distinct(self):
        self.assertEqual(["structure", "toolchain", "lock", "lint", "typecheck", "test"],
                         list(steps(DATE, "apps/web/src/shared/ui/Controls.tsx")))
        self.assertEqual(["pnpm", "test"], steps(DATE, SIDEBAR, "apps/web/src/app/globals.css")["test"])
        self.assertIn("Range.test.tsx", " ".join(steps(DATE)["test"]))
        self.assertEqual(["pnpm", "test", "src/features/workbench/"], steps(DATE, SIDEBAR)["test"])
        self.assertIn("src/features/dashboard/", steps("apps/web/src/features/dashboard/Trend.tsx")["test"])
        self.assertIn("build", steps("apps/web/next.config.ts"))
        self.assertNotIn("build", steps(DATE))
        self.assertIn("build", steps(SIDEBAR))
        self.assertIn("sidebar", steps(SIDEBAR))
        self.assertNotIn("smoke", steps(SIDEBAR))
        self.assertNotIn("service", steps(SIDEBAR))
        self.assertNotIn("service", steps(profile="web"))

    def test_java_unit_database_and_scheduler_are_distinct(self):
        local = steps(MERGE)
        self.assertEqual(["structure", "service"], list(local))
        self.assertIn("-Dtest=MergeTest,StructureTest", local["service"])
        self.assertNotIn("DatabaseTest", " ".join(steps(profile="backend")["service"]))
        db = steps(f"{API}/src/main/resources/db/migration/V6__example.sql")
        self.assertEqual(["structure", "service"], list(db))
        self.assertIn("-Dtest=DatabaseTest,WorkbenchTest", db["service"])
        baseline = steps(f"{API}/src/main/resources/db/migration/V1__init.sql")
        self.assertIn("-Dtest=DatabaseTest,LivePlaybackTest,WorkbenchTest", baseline["service"])
        worker = steps(f"{JAVA}/analysis/interfaces/ReplayWorker.java")
        self.assertIn("smoke", worker)
        self.assertIn("DatabaseTest", " ".join(worker["service"]))
        self.assertNotIn("contract", worker)
        self.assertIn("service", steps("docs/source/fixtures/seed_all.json"))
        for source, included, excluded in [
            ("analysis/infrastructure/MockAnalysisProvider", "MockAnalysisProviderTest", "LivePlaybackTest"),
            ("audit/Review", "ReviewTest", "DatabaseTest"),
            ("analysis/domain/Evidence", "WorkbenchTest", "DatabaseTest"),
            ("analysis/infrastructure/VersionStore", "WorkbenchTest", "DatabaseTest"),
        ]:
            command = " ".join(steps(f"{JAVA}/{source}.java")["service"])
            self.assertIn(included, command)
            self.assertNotIn(excluded, command)

    def test_live_model_checks_and_isolated_config(self):
        model = steps(f"{JAVA}/analysis/infrastructure/ai/AnalysisPromptFactory.java")
        self.assertIn("LivePlaybackTest", model["service"][-2])
        self.assertIn("AnalysisModelTest", model["service"][-2])
        self.assertIn("EvidenceTest", steps(f"{JAVA}/analysis/domain/Evidence.java")["service"][-2])
        self.assertIn("live-compose", steps("compose.live.yaml"))
        self.assertIn("LivePlaybackTest", steps(str(SPEC))["service"][-2])

    def test_independent_edits_take_union_without_integrating(self):
        selected = steps(MERGE, DATE)
        self.assertIn("service", selected)
        self.assertIn("test", selected)
        self.assertNotIn("contract", selected)
        self.assertNotIn("smoke", selected)

    def test_contract_keeps_both_sides_and_real_chain(self):
        for path in (str(SPEC), "contracts/openapi/web-business/domains/shared.json",
                     "apps/web/src/app/api/workbench/route.ts", "apps/web/src/shared/api/generated/schema.ts",
                     f"{JAVA}/analysis/interfaces/StatusController.java"):
            with self.subTest(path=path):
                chosen = steps(path)
                self.assertEqual(steps(profile="contract"), chosen)
                self.assertTrue({"contract", "test", "service", "build", "smoke"} <= chosen.keys())
                self.assertIn("WorkbenchTest", " ".join(chosen["service"]))
                self.assertEqual("package", chosen["service"][-1])

    def test_unknown_is_blocked_and_complete_opt_in_is_preserved(self):
        with self.assertRaisesRegex(ValueError, "未映射"):
            steps(DATE, "other-app/handler.py")
        full = steps(profile="full")
        self.assertTrue({"gate-tests", "contract", "service", "test", "build", "smoke"} <= full.keys())
        self.assertEqual(["clean", "verify"], full["service"][-2:])
        self.assertNotIn("sidebar", full)  # The full browser suite already includes this file.


class EntrypointTest(unittest.TestCase):
    """Exercise the real CLI and runner in a disposable repository with command recorders."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.trace = self.root / "trace.log"
        self.env = dict(os.environ, TRACE=str(self.trace), PATH=f"{self.root}/bin:{os.environ['PATH']}")
        for key in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY"):
            self.env.pop(key, None)
        self.git("init", "-q")
        self.write(".gitignore", ".quality/\ntrace.log\nbin/\n")
        for name in ("README.md", "AGENTS.md", WEB/"AGENTS.md", API/"AGENTS.md",
                     WEB/"pnpm-lock.yaml", "docs/product/product-overview.md",
                     "docs/architecture/overview.md", "compose.yaml", DATE, SIDEBAR, MERGE):
            self.write(name)
        for name in GATE:
            self.write(name)
            shutil.copy2(Path(__file__).resolve().parent / Path(name).name, self.root/name)
        self.write(WEB/"package.json", '{"dependencies": {}, "devDependencies": {}}')
        self.write(SPEC, '{"paths": {"/api/v1/status": {}}}')
        for name in ("bin/node", "bin/pnpm", API/"mvnw", "scripts/smoke.sh"):
            self.write(name, """#!/bin/sh
echo "${0##*/} $*" >> "$TRACE"
if [ "$1" = "${STOP_AT:-never}" ]; then exit 9; fi
if [ "$1" = "${DRIFT_AT:-never}" ]; then echo drift >> package.json; fi
""")
            (self.root/name).chmod(0o755)

    def write(self, name, data=""):
        path = self.root/name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data)

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, env=self.env).decode().strip()

    def cli(self, *args, expected=0, **env):
        result = subprocess.run(["bash", "scripts/verify.sh", *args], cwd=self.root,
                                env={**self.env, **env}, capture_output=True, text=True)
        self.assertEqual(expected, result.returncode, result.stdout + result.stderr)
        if args and args[0] == "plan":
            return json.loads(result.stdout)
        if expected == 2:
            return result.stdout
        folder = Path(result.stdout.strip().splitlines()[-1].split(" ", 1)[1])
        return json.loads((folder/"result.json").read_text())

    def test_missing_base_or_bad_scope_starts_nothing(self):
        self.assertEqual("BLOCKED", self.cli("plan", expected=2)["status"])
        self.cli("check", expected=2)
        self.cli("check", "--paths", DATE, "not-found", expected=2)
        self.cli("check", "--paths", "../x", expected=2)
        self.cli("check", "--paths", "apps/web", expected=2)
        self.cli("full", "--paths", DATE, expected=2)
        self.assertFalse(self.trace.exists())
        self.assertFalse((self.root/".quality").exists())

    def test_preview_and_executed_web_plan_match_without_java_or_stack(self):
        plan = self.cli("plan", "--paths", SIDEBAR, DATE)
        self.assertFalse((self.root/".quality").exists())
        self.assertFalse(self.trace.exists())
        run = self.cli("check", "--paths", SIDEBAR, DATE)
        self.assertEqual(plan, {key: run[key] for key in plan})
        self.assertEqual("FOCUSED", run["scope"])
        self.assertEqual("MATCH", run["seal"])
        self.assertEqual(["node", "pnpm", "pnpm", "pnpm", "pnpm", "pnpm", "node"],
                         [line.split()[0] for line in self.trace.read_text().splitlines()
                          if line.startswith(("node ", "pnpm ", "mvnw ", "smoke.sh "))])

    def test_backend_only_and_contract_invoke_expected_programs(self):
        self.cli("check", "--paths", MERGE)
        self.assertEqual(["mvnw -B -ntp -Dtest=MergeTest,StructureTest test"],
                         self.trace.read_text().splitlines())
        self.trace.write_text("")
        self.cli("check", "--paths", str(SPEC))
        calls = self.trace.read_text()
        self.assertIn("pnpm contract", calls)
        self.assertIn("mvnw -B", calls)
        self.assertIn("pnpm build", calls)
        self.assertEqual(1, calls.count("smoke.sh"))

    def test_failing_check_stops_without_escalation_or_success_reuse(self):
        result = self.cli("check", "--paths", DATE, expected=1, STOP_AT="lint")
        self.assertEqual("FAIL", result["checks"]["lint"])
        self.assertEqual("NOT_RUN", result["checks"]["test"])
        self.assertNotRegex(self.trace.read_text(), r"mvnw |smoke\.sh |pnpm build")
        result = self.cli("check", "--paths", DATE, expected=1, DRIFT_AT="test")
        self.assertEqual("FAIL", result["checks"]["seal"])

    def test_comparison_covers_rename_deletion_staged_unstaged_and_new(self):
        self.git("add", ".")
        base = self.git("write-tree")
        self.git("mv", SIDEBAR, "apps/web/src/new-name.tsx")
        (self.root / MERGE).unlink()
        self.write(DATE, "unstaged")
        self.write("README.md", "staged")
        self.git("add", "README.md")
        self.write("more.md", "untracked")
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(self.root)
        web = {SIDEBAR, "apps/web/src/new-name.tsx", DATE}
        self.assertEqual(web | {MERGE, "README.md", "more.md"}, verify.changed_paths(base))
        self.assertEqual({MERGE}, verify.task_paths([MERGE], base, {}))
        self.assertEqual(web, verify.task_paths(["apps/web"], base, {}))
        auto = verify.prepare("check", None, {}, base)
        self.assertEqual("AFFECTED", auto["scope"])
        self.assertNotIn("smoke", {item["id"] for item in auto["steps"]})


if __name__ == "__main__":
    unittest.main()
