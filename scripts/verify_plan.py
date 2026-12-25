"""Map project paths to checks. Planning never runs a toolchain or starts a service."""
from pathlib import Path

WEB = Path("apps/web")
API = Path("services/business-service")
SPEC = Path("contracts/openapi/web-business/api.json")
PROFILES = ("check", "docs", "web", "backend", "contract", "full")
UNIT = {"ReviewTest", "MergeTest", "StatusTest", "StructureTest"}
POSTGRES = {"DatabaseTest", "WorkbenchTest"}
AI_TESTS = {"AnalysisModelTest", "ChatCompletionsAdapterTest", "LivePlaybackTest", "EvidenceTest"}
GATE = {"scripts/verify.py", "scripts/verify.sh", "scripts/verify_plan.py", "scripts/test_verify.py"}
BUILD_CONFIG = {"package.json", "pnpm-lock.yaml", "next.config.ts", "postcss.config.mjs", "tsconfig.json"}
STACK = {"compose.yaml", "scripts/smoke.sh", "scripts/smoke.yaml",
         "apps/web/Dockerfile", "apps/web/.dockerignore",
         "services/business-service/Dockerfile", "services/business-service/.dockerignore"}


# A scope is a set of requirements, not a list of commands. Union before resolving prerequisites.
def impact(name):
    path = Path(name)
    if name in GATE:
        return "验证入口或选测规则", {"gate"}
    if name == "scripts/reset-db.sh":
        return "清库脚本语法，执行效果用专用库另验", {"reset-script"}
    if name == "scripts/dev.sh":
        return "本地启动脚本语法", {"dev-script"}
    if name == "compose.live.yaml":
        return "Live 启动配置与默认离线隔离", {"smoke", "LivePlaybackTest", "live-compose"}
    if name in STACK:
        return "隔离栈或容器制品", {"smoke"}
    if name in {".env.example", ".env.local.example", ".gitignore"}:
        return "环境样例或文件清单", {"structure"}
    if name.startswith("docs/source/") and path.name == "seed_all.json":
        return "服务打包的演示数据", {"WorkbenchTest"}
    if name.startswith("docs/") or path.suffix == ".md":
        return "文档或项目指令", {"structure"}
    if name.startswith("contracts/openapi/web-business/"):
        return "共享 HTTP 契约", {"contract"}
    if WEB in path.parents:
        rel = path.relative_to(WEB).as_posix()
        if rel == "e2e/sidebar.spec.ts" or rel == "e2e/sidebar-server.mjs":
            return "侧栏浏览器测试及其本地数据", {"sidebar"}
        if rel in {"src/features/workbench/Sidebar.tsx", "src/shared/ui/sidebar.tsx",
                   "src/shared/ui/sidebar.css"}:
            return "侧栏交互和端内消费者", {"sidebar", "test:src/features/workbench/"}
        if rel in {"src/features/workbench/Range.tsx", "src/shared/ui/DateRangePicker.tsx"}:
            return "业务日期和范围筛选", {"test:src/features/workbench/Range.test.tsx",
                                     "test:src/features/workbench/Workbench.test.tsx"}
        if rel in {"e2e/workbench.spec.ts", "e2e/status.spec.ts", "playwright.config.ts"}:
            return "真实调用链浏览器回归", {"smoke"}
        if rel.endswith((".test.ts", ".test.tsx")):
            return "前端单元或组件测试", {"test:" + rel}
        if (rel.startswith(("src/shared/api/", "src/app/api/"))
                or rel in {"schema-runtime.mjs", "src/features/status/queryStatus.ts"}):
            return "Web HTTP 消费、代理或生成边界", {"contract"}
        if rel in BUILD_CONFIG or (rel.startswith("src/app/") and path.suffix in {".ts", ".tsx"}):
            return "Web 构建、路由或依赖", {"web", "build"}
        if rel.startswith("src/features/status/"):
            return "状态面板和工作台设置", {"test:src/features/status/",
                                      "test:src/features/workbench/Workbench.test.tsx"}
        for feature in ("dashboard", "tasks"):
            prefix = f"src/features/{feature}/"
            if rel.startswith(prefix):
                return f"Web {feature} 页面", {"test:" + prefix}
        if rel.startswith("src/") or rel in {"biome.json", "components.json", "vitest.config.ts"}:
            return "Web 组件及端内消费者", {"web"}
    if API in path.parents:
        rel = path.relative_to(API).as_posix()
        if "/com/japhy/demo/analysis/" in rel and path.suffix == ".java" and not path.exists():
            return "移除分析组件或测试，检查剩余调用方", AI_TESTS | {"StructureTest", "WorkbenchTest"}
        if rel.startswith("src/test/") and path.stem in AI_TESTS | {"MockAnalysisProviderTest"}:
            return "AI 模型或证据测试", {path.stem}
        if rel.startswith("src/test/") and path.stem in UNIT | POSTGRES:
            return "Java 测试类", {path.stem}
        if rel in {"pom.xml", "mvnw", "mvnw.cmd"} or rel.startswith(".mvn/"):
            return "Java 依赖、打包或构建工具", {"verify"}
        if rel == "src/main/resources/db/migration/V1__init.sql":
            return "Live 调用与迁移", POSTGRES | {"LivePlaybackTest"}
        if rel.startswith("src/main/resources/db/"):
            return "数据库迁移与真实 PostgreSQL", POSTGRES
        if rel.startswith("src/main/resources/prompts/answer-analysis/"):
            return "模型提示词、Schema 和输入校验", AI_TESTS
        if rel.startswith("src/main/resources/prompts/"):
            return "Mock 解析提示和队列结果", {"DatabaseTest"}
        if rel == "src/main/resources/application.properties" or path.name == "MonitorApplication.java":
            return "服务启动配置和运行链路", {"smoke", *POSTGRES}
        if rel.startswith("src/main/java/") and path.suffix == ".java":
            if path.stem.endswith("Controller"):
                return "HTTP 提供方", {"contract"}
            if path.stem.endswith("Worker"):
                return "定时调度、事务和恢复", {"smoke", *POSTGRES}
            if path.stem == "Merge":
                return "合并规则", {"MergeTest", "StructureTest"}
            if "/analysis/infrastructure/ai/" in rel:
                return "Spring AI 协议与模型适配", AI_TESTS | {"StructureTest"}
            if path.stem == "MockAnalysisProvider":
                return "本地正文与草稿生成", {"MockAnalysisProviderTest", "WorkbenchTest", "StructureTest"}
            if path.stem in {"AnalysisDraft", "AnalysisInput", "AnalysisOutcome", "AnalysisDraftProvider",
                             "LiveProvider", "LiveConfiguration", "AnalysisProviderRouter",
                             "Playback", "Evidence", "ReplayService", "VersionStore",
                             "Results", "WorkPort"}:
                return "重放、模式选择、证据校验和版本留存", {"WorkbenchTest", "StructureTest", "LivePlaybackTest", "EvidenceTest", "MockAnalysisProviderTest"}
            if path.stem in {"Catalog", "Imports"}:
                return "导入与合并", {"MergeTest", "WorkbenchTest", "StructureTest"}
            if path.stem == "Review":
                return "巡检分类与工作台恢复", {"ReviewTest", "WorkbenchTest", "StructureTest"}
            if path.stem == "AuditStore":
                return "巡检快照与升级读取", POSTGRES | {"StructureTest"}
            if any(f"/{area}/" in rel for area in ("audit", "monitoring", "workbench")):
                return "导入、巡检、工作台及其数据", {"WorkbenchTest", "StructureTest"}
    return "影响范围未映射", {"unknown"}


def select(profile, paths):
    selected = {
        "check": set(), "docs": set(), "web": {"web"}, "backend": set(UNIT),
        "contract": {"contract"}, "full": {"gate", "dev-script", "contract", "verify", "live-compose"},
    }[profile]
    reasons = {}
    unknown = []
    for name in paths:
        reason, requirements = impact(name)
        reasons[name] = reason
        selected.update(requirements)
        if "unknown" in requirements:
            unknown.append(name)
    if unknown:
        raise ValueError("影响范围未映射，请核对规则或显式选择 full: " + ", ".join(unknown))

    if "contract" in selected:
        selected.update({"web", "smoke", "StatusTest", "StructureTest", "LivePlaybackTest", *POSTGRES})
    if selected & {"smoke", "sidebar"}:
        selected.add("build")
    requested = {x[5:] for x in selected if x.startswith("test:")}
    directories = {f for f in requested if f.endswith("/")}
    filters = sorted(f for f in requested
                     if not any(f != folder and f.startswith(folder) for folder in directories))
    if "web" in selected or any(not (WEB / f).exists() for f in filters):
        # A removed test cannot be passed as a positive Vitest filter.
        filters = []
        selected.add("web")
    needs_web = bool(filters or selected & {"web", "build", "sidebar"})
    java = sorted(selected & (UNIT | POSTGRES | AI_TESTS | {"MockAnalysisProviderTest"}))
    commands = []

    def add(key, cwd, *argv):
        commands.append({"id": key, "cwd": str(cwd), "command": list(argv)})

    add("structure", ".")
    if "gate" in selected:
        add("gate-script", ".", "bash", "-n", "scripts/verify.sh")
        add("gate-tests", ".", "python3", "-B", "-m", "unittest", "discover",
            "-s", "scripts", "-p", "test_verify.py")
    if "reset-script" in selected or profile == "full":
        add("reset-script", ".", "bash", "-n", "scripts/reset-db.sh")
    if "dev-script" in selected:
        add("dev-script", ".", "bash", "-n", "scripts/dev.sh")
    if "live-compose" in selected:
        add("live-compose", ".", "env", "DB_PASSWORD=test-only", "AI_BASE_URL=https://gateway.invalid/v1",
            "AI_MODEL=test-model", "AI_API_KEY=test-only",
            "docker", "compose", "-f", "compose.yaml", "-f", "compose.live.yaml", "config", "--quiet")
    if needs_web:
        add("toolchain", WEB, "node", "-e", """const p = require('./package.json');
      if (p.engines.node !== process.versions.node ||
        p.packageManager !== 'pnpm@'+require('node:child_process').execSync('pnpm --version').toString().trim())
        throw Error('Toolchain drift')""")
        add("lock", WEB, "pnpm", "install", "--frozen-lockfile", "--ignore-scripts")
        if "web" in selected or filters or "sidebar" in selected:
            add("lint", WEB, "pnpm", "lint")
            add("typecheck", WEB, "pnpm", "typecheck")
        if "contract" in selected:
            add("contract", WEB, "pnpm", "contract")
        if "web" in selected or filters:
            add("test", WEB, "pnpm", "test", *filters)
    if "verify" in selected:
        add("service", API, "./mvnw", "-B", "-ntp", "clean", "verify")
    elif java or "smoke" in selected:
        tests = "-Dtest=" + ",".join(java) if java else "-DskipTests"
        goal = "package" if "smoke" in selected else "test"
        add("service", API, "./mvnw", "-B", "-ntp", tests, goal)
    if "build" in selected:
        add("build", WEB, "pnpm", "build")
    if "smoke" in selected:
        add("smoke", ".", "scripts/smoke.sh")
    elif "sidebar" in selected:
        add("sidebar", WEB, "node", "e2e/sidebar-server.mjs")

    excluded = {}
    if not needs_web:
        excluded["web"] = "没有选中 Web 检查或制品"
    if not (java or selected & {"verify", "smoke"}):
        excluded["service"] = "没有命中 Java 代码、共享契约或运行链路"
    if not (selected & (POSTGRES | {"LivePlaybackTest"}) or "verify" in selected):
        excluded["testcontainers"] = "没有命中需真实数据库的服务测试"
    if "smoke" not in selected:
        excluded["smoke"] = "没有命中须运行隔离整栈的检查"
    if "contract" not in selected:
        excluded["contract"] = "未选择 HTTP 契约验证"
    if "build" not in selected:
        excluded["build"] = "未选择 Web 构建或隔离整栈"
    return {"profile": profile, "paths": paths, "reasons": reasons, "excluded": excluded,
            "steps": commands}
