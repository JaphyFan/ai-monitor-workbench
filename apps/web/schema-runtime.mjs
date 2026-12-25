import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { bundle, createConfig } from "@redocly/openapi-core";

const root = "../../contracts/openapi/web-business";
const entry = `${root}/openapi.json`;
const { paths, components } = JSON.parse(readFileSync(entry, "utf8"));
const refs = new Set(
  [...Object.values(paths), ...Object.values(components.schemas)].map((v) => v.$ref),
);
// A bundler silently skips declarations missing from the entry document.
for (const file of readdirSync(`${root}/domains`).filter((name) => name.endsWith(".json"))) {
  const domain = JSON.parse(readFileSync(`${root}/domains/${file}`, "utf8"));
  for (const key of Object.keys(domain)) {
    const ref = `./domains/${file}#/${key}`;
    if (!refs.has(ref)) throw new Error(`openapi.json 未引用 ${ref}`);
  }
}

const { bundle: document, problems } = await bundle({
  ref: entry,
  config: await createConfig({}),
});
if (problems.length) {
  const { message, location } = problems[0];
  throw new Error(`${location[0].source.absoluteRef}${location[0].pointer} ${message}`);
}

function generate(target, data) {
  const value = `${JSON.stringify(data, null, 2)}\n`;
  if (!process.argv.includes("--check")) {
    writeFileSync(target, value);
  } else if (readFileSync(target, "utf8") !== value) {
    throw new Error(`${target} 与 OpenAPI 源文件不一致，请运行 pnpm generate`);
  }
}

const spec = document.parsed;
generate(`${root}/api.json`, spec);
const schemas = Object.entries(spec.components.schemas).filter(([name]) => name !== "Problem");
generate("src/shared/api/generated/workbench.json", Object.fromEntries(schemas));
