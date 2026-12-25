import { existsSync } from "node:fs";
import { cp, rm } from "node:fs/promises";
import * as path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const outdir = path.resolve(root, process.argv[2] ?? "dist");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

await rm(path.join(outdir, "index.aot.ts"), { force: true });
await rm(path.join(outdir, "aot"), { recursive: true, force: true });

const build = Bun.spawn(
  [
    process.execPath,
    "build",
    "--library",
    "--target=bun",
    "./src/index.ts",
    "--outdir",
    outdir,
  ],
  { cwd: root, stdout: "inherit", stderr: "inherit" },
);
const code = await build.exited;
if (code !== 0) {
  process.exit(code);
}

if (existsSync(path.join(outdir, "index.aot.ts"))) {
  console.log("\nExisting AOT entry found: index.aot.ts");
  process.exit(0);
}

await cp(path.join(root, "src"), path.join(outdir, "aot", "src"), {
  recursive: true,
});

const manifestPath = path.join(outdir, "package.json");
const manifest: unknown = await Bun.file(manifestPath).json();
if (!isRecord(manifest) || !isRecord(manifest["exports"])) {
  throw new Error(`${manifestPath} has no exports`);
}
const entry = manifest["exports"]["."];
if (!isRecord(entry)) {
  throw new Error(`${manifestPath} has no conditions under exports["."]`);
}
const files: unknown = manifest["files"];
if (!Array.isArray(files)) {
  throw new Error(`${manifestPath} has no files list`);
}
const conditions = { aot: "", ...entry };
conditions.aot = "./aot/src/index.ts";
const output = {
  ...manifest,
  exports: {
    ...manifest["exports"],
    ".": conditions,
  },
  files: [...(files as unknown[]), "aot"],
  compilerOptions: {
    strict: true,
    noUncheckedIndexedAccess: true,
    lib: ["esnext"],
  },
};
await Bun.write(manifestPath, `${JSON.stringify(output, null, 2)}\n`);

console.log("\nAOT entry: aot/src/index.ts");
