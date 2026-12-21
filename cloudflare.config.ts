import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { bindings, defineConfig } from "@cloudflare/config/public";
import { parse } from "jsonc-parser";

const config = parse(readFileSync("wrangler.jsonc", "utf8"));
const [database] = config.d1_databases;

export default defineConfig(({ mode }) => {
  const overrides =
    mode === "development" && existsSync(".dev.vars")
      ? parseEnv(readFileSync(".dev.vars", "utf8"))
      : {};
  for (const key of ["TURNSTILE_SECRET_KEY", "SLACK_WEBHOOK_URL"]) {
    if (overrides[key]) process.env[key] ??= overrides[key];
  }
  return {
    worker: {
      name: config.name,
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      env: {
        ASSETS: bindings.assets(),
        TURNSTILE_SECRET_KEY: bindings.secret(),
        SLACK_WEBHOOK_URL: bindings.secret(),
        DB: bindings.d1({
          id: database.database_id,
          name: database.database_name,
          dev: { remote: database.remote === true },
        }),
        ...Object.fromEntries(
          Object.entries<string>(config.vars).map(([key, value]) => [
            key,
            bindings.text(overrides[key] ?? value),
          ]),
        ),
      },
    },
  };
});
