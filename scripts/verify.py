"""Local diagnostics. No checkout, index changes, remote services or result reuse."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import uuid

from verify_plan import API, GATE, PROFILES, SPEC, WEB, select

ROOT = Path.cwd()


def inputs():
    names = subprocess.check_output(["git", "ls-files", "-co", "--exclude-standard", "-z"])
    result = {}
    for raw in names.split(b"\0"):
        if not raw:
            continue
        path = Path(os.fsdecode(raw))
        if path.resolve() != ROOT / path:
            raise ValueError(f"unsupported link: {path}")
        if path.exists():
            result[str(path)] = fingerprint(path)
    return result


def fingerprint(path):
    return f"{path.stat().st_mode & 0o777}:" + hashlib.sha256(path.read_bytes()).hexdigest()


def verify_tree(base, source):
    for name, digest in source.items():
        if fingerprint(base / name) != digest:
            raise RuntimeError(f"source drift: {name}")


def structure(base, source):
    for item in ["README.md", "AGENTS.md", WEB/"AGENTS.md", API/"AGENTS.md",
                 WEB/"pnpm-lock.yaml", SPEC, *sorted(GATE), "docs/product/product-overview.md",
                 "docs/architecture/overview.md", "compose.yaml", "scripts/smoke.sh"]:
        if not (base/item).is_file():
            raise ValueError(f"missing: {item}")
    for name in source:
        if name.startswith("docs/source/") or name.endswith(("mvnw", "mvnw.cmd")):
            continue
        path = base / name
        if path.name == ".env" or path.suffix in {".key", ".pem", ".p12"}:
            raise ValueError(f"sensitive file: {name}")
        text = path.read_text()
        if any(s.rstrip() != s for s in text.splitlines()):
            raise ValueError(f"trailing whitespace: {name}")
        if re.search(r"-----BEGIN (RSA |EC )?PRIVATE KEY-----|sk-[a-zA-Z0-9]{32,}", text):
            raise ValueError(f"possible secret: {name}")
        if path.suffix == ".md":
            for link in re.findall(r"\]\(([^)#]+)(?:#[^)]*)?\)", text):
                if "://" not in link and not (path.parent / link).exists():
                    raise ValueError(f"{name}: missing {link}")
    pkg = json.loads((base/WEB/"package.json").read_text())
    for k in ("dependencies", "devDependencies"):
        for spec in pkg[k].values():
            if not re.fullmatch(r"\d+\.\d+\.\d+", spec):
                raise ValueError(f"unpinned dependency: {spec}")
    if json.loads((base/SPEC).read_text())["paths"].get("/api/v1/status") is None:
        raise ValueError("missing status contract")


def current_head():
    ref = subprocess.run(["git", "rev-parse", "--verify", "--quiet", "HEAD"],
                         stdout=subprocess.PIPE, text=True)
    if ref.returncode not in (0, 1):
        raise ValueError("无法确定 Git 比较基线")
    return ref.stdout.strip() or None


def git_paths(*args):
    raw = subprocess.check_output(["git", *args])
    return {os.fsdecode(name) for name in raw.split(b"\0") if name}


def changed_paths(head):
    if not head:
        raise ValueError("仓库尚无 HEAD，请用 check --paths 文件... 指定本次范围，或选择组件入口")
    # Comparing the final worktree with the pinned tree covers index and unstaged changes.
    tracked = git_paths("diff", "--no-ext-diff", "--no-renames", "--name-only", "-z", head, "--")
    return tracked | git_paths("ls-files", "--others", "--exclude-standard", "-z")


def task_paths(paths, head, source):
    changed = changed_paths(head) if head else set()
    selected = set()
    for raw in paths:
        path = Path(raw)
        if path.is_absolute() or ".." in path.parts or not path.parts:
            raise ValueError(f"请提供仓库内的文件或子目录: {raw}")
        name = path.as_posix()
        if name in source or name in changed:
            selected.add(name)
            continue
        if not head:
            raise ValueError(f"无 HEAD，需指定现有文件，不能推定目录内的变更: {raw}")
        matches = {p for p in changed if p.startswith(name + "/")}
        if not matches:
            raise ValueError(f"未找到受管文件或目录内的变更: {raw}")
        selected.update(matches)
    return selected


def prepare(profile, paths, source, head):
    if paths:
        changed = task_paths(paths, head, source)
        scope = "FOCUSED"
    elif profile == "check":
        changed = changed_paths(head)
        scope = "AFFECTED"
    else:
        changed = set()
        scope = "FULL" if profile == "full" else "FOCUSED"
    plan = select(profile, sorted(changed))
    plan.update(scope=scope, head=head, candidate=hashlib.sha256(
        json.dumps(source, sort_keys=True).encode()).hexdigest())
    return plan


def run(plan, source):
    run_id = uuid.uuid4().hex
    reports = ROOT / ".quality/runs"
    reports.mkdir(parents=True, exist_ok=True)
    stage = reports / ("." + run_id)
    stage.mkdir()
    result = {**plan, "trusted": "NOT_RUN", "files": source,
              "checks": {step["id"]: "NOT_RUN" for step in plan["steps"]}}
    key = "setup"
    try:
        with tempfile.TemporaryDirectory(prefix="monitor-verify-") as td:
            base = Path(td)
            for name in source:
                (base/name).parent.mkdir(exist_ok=True, parents=True)
                shutil.copy2(ROOT/name, base/name)
            verify_tree(base, source)
            for step in plan["steps"]:
                key, folder, command = step["id"], step["cwd"], step["command"]
                print(key, flush=True)
                if key == "structure":
                    structure(base, source)
                else:
                    with (stage/f"{key}.log").open("w") as log:
                        print(folder, command, file=log, flush=True)
                        subprocess.run(command, cwd=base/folder, check=True, stdout=log,
                                       stderr=subprocess.STDOUT)
                result["checks"][key] = "PASS"
            key = "seal"
            verify_tree(base, source)
            if source != inputs() or plan["head"] != current_head():
                raise ValueError("development source drift")
            result["seal"] = "MATCH"
        result["status"] = "PASS"
    except Exception as error:
        result["status"] = "BLOCKED_ENVIRONMENT" if isinstance(error, FileNotFoundError) else "FAIL"
        result["checks"][key] = result["status"]
        result["error"] = str(error)
        print(error)
    (stage/"result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n")
    stage.rename(reports / run_id)
    print(result["status"], reports / run_id)
    return int(result["status"] != "PASS")


def main():
    parser = argparse.ArgumentParser(description="本地按影响验证。plan 仅打印计划，full 显式运行完整集合。")
    parser.add_argument("action", choices=("plan", *PROFILES), default="check", nargs="?")
    parser.add_argument("--profile", choices=PROFILES, help="仅供 plan 预览，默认 check")
    parser.add_argument("--paths", nargs="+", help="仅供 check，指定仓库相对文件，有 HEAD 时也可指定变更目录")
    args = parser.parse_args()
    preview = args.action == "plan"
    if args.profile and not preview:
        parser.error("--profile 仅用于 plan")
    profile = (args.profile or "check") if preview else args.action
    if args.paths and profile != "check":
        parser.error("--paths 仅用于 check 或 plan --profile check")
    try:
        head = current_head()
        source = inputs()
        plan = prepare(profile, args.paths, source, head)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(json.dumps({"status": "BLOCKED", "profile": profile, "error": str(error)},
                         ensure_ascii=False))
        return 2
    if preview:
        print(json.dumps(plan, ensure_ascii=False, indent=2))
        return 0
    print(profile, plan["scope"], " ".join(s["id"] for s in plan["steps"]), flush=True)
    return run(plan, source)


if __name__ == "__main__":
    raise SystemExit(main())
