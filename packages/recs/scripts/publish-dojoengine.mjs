#!/usr/bin/env node
/**
 * Publish this package to npm as `@dojoengine/recs`.
 *
 * The in-tree `package.json` stays named `@latticexyz/recs` so the monorepo
 * keeps working unchanged. This script builds, stages a copy with a rewritten
 * manifest, and runs `npm publish` from the staging directory.
 *
 * Defaults to `--dry-run`. Pass `--yolo` to actually publish.
 *
 *   node scripts/publish-dojoengine.mjs                    # dry-run
 *   node scripts/publish-dojoengine.mjs --yolo             # real publish (uses ambient npm auth)
 *   node scripts/publish-dojoengine.mjs --yolo --otp 123456
 *   NPM_TOKEN=npm_xxx node scripts/publish-dojoengine.mjs --yolo
 *
 * When NPM_TOKEN is set, a staging-local `.npmrc` is written so the token
 * is used only for this publish and never lands in ~/.npmrc.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PKG_ROOT = resolve(__dirname, "..");

const TARGET_NAME = "@dojoengine/recs";
const TARGET_VERSION = "2.1.0";
const TARGET_REPOSITORY = {
  type: "git",
  url: "git+https://github.com/dojoengine/mud.git",
  directory: "packages/recs",
};
const TARGET_HOMEPAGE = "https://github.com/dojoengine/mud/tree/main/packages/recs#readme";
const TARGET_BUGS = "https://github.com/dojoengine/mud/issues";
const PINNED_DEPS = {
  "@latticexyz/schema-type": "^2.2.23",
  "@latticexyz/utils": "^2.2.23",
};

const yolo = process.argv.includes("--yolo");
const otpIdx = process.argv.indexOf("--otp");
const otp = otpIdx !== -1 ? process.argv[otpIdx + 1] : undefined;

function run(cmd, args, cwd = PKG_ROOT) {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
}

function readPkg() {
  return JSON.parse(readFileSync(join(PKG_ROOT, "package.json"), "utf8"));
}

function buildStagingManifest(src) {
  const deps = { ...src.dependencies };
  for (const [name, pinned] of Object.entries(PINNED_DEPS)) {
    if (deps[name]) deps[name] = pinned;
  }
  const files = Array.from(new Set([...(src.files ?? []), "CHANGELOG.md", "README.md"]));
  const out = {
    ...src,
    name: TARGET_NAME,
    version: TARGET_VERSION,
    repository: TARGET_REPOSITORY,
    homepage: TARGET_HOMEPAGE,
    bugs: TARGET_BUGS,
    files,
    dependencies: deps,
  };
  // Publish artifact shouldn't advertise test/build scripts to consumers.
  delete out.scripts;
  delete out.devDependencies;
  return out;
}

function main() {
  console.log("--- building @latticexyz/recs (tsup) ---");
  run("pnpm", ["run", "build"]);

  const stagingRoot = mkdtempSync(join(tmpdir(), "dojoengine-recs-"));
  console.log(`--- staging to ${stagingRoot} ---`);
  cpSync(join(PKG_ROOT, "dist"), join(stagingRoot, "dist"), { recursive: true });
  copyFileSync(join(PKG_ROOT, "README.md"), join(stagingRoot, "README.md"));
  copyFileSync(join(PKG_ROOT, "CHANGELOG.md"), join(stagingRoot, "CHANGELOG.md"));

  const staged = buildStagingManifest(readPkg());
  writeFileSync(join(stagingRoot, "package.json"), JSON.stringify(staged, null, 2) + "\n");

  // If NPM_TOKEN is provided, write a staging-local .npmrc so it's used only
  // for this publish. Never logged. Leaves ~/.npmrc untouched.
  if (process.env.NPM_TOKEN) {
    writeFileSync(
      join(stagingRoot, ".npmrc"),
      `//registry.npmjs.org/:_authToken=${process.env.NPM_TOKEN}\n` +
        `registry=https://registry.npmjs.org/\n` +
        `always-auth=true\n`,
      { mode: 0o600 },
    );
    console.log("(using NPM_TOKEN from env via staging-local .npmrc)");
  }

  console.log("--- staged package.json ---");
  console.log(JSON.stringify(staged, null, 2));

  const publishArgs = ["publish", "--access", "public"];
  if (!yolo) publishArgs.push("--dry-run");
  if (otp) publishArgs.push("--otp", otp);

  console.log(yolo ? "--- PUBLISHING FOR REAL ---" : "--- npm publish --dry-run ---");
  run("npm", publishArgs, stagingRoot);

  if (yolo) {
    rmSync(stagingRoot, { recursive: true, force: true });
    console.log(`\nPublished ${TARGET_NAME}@${TARGET_VERSION}.`);
  } else {
    console.log(`\nDry-run OK. Tarball contents shown above. Staging dir kept at:\n  ${stagingRoot}\n`);
    console.log("Re-run with --yolo to publish for real.");
  }
}

main();
