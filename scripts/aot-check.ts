const args = Bun.argv.slice(2);
const entries = args.length > 0 ? args : ["./src/index.ts"];

const child = Bun.spawn(
  [
    process.execPath,
    "check",
    "--no-script",
    "--aot",
    "--explain=json",
    ...entries,
  ],
  {
    stdout: "pipe",
    stderr: "inherit",
  },
);
const [output, exitCode] = await Promise.all([
  child.stdout.text(),
  child.exited,
]);

if (exitCode !== 0) {
  console.error(output);
  process.exit(exitCode);
}

let warnings = 0;
for (const line of output.split("\n")) {
  if (!line.startsWith("{")) {
    continue;
  }
  const entry: unknown = JSON.parse(line);
  if (
    typeof entry !== "object" ||
    entry === null ||
    !("level" in entry) ||
    entry.level !== "warn"
  ) {
    continue;
  }
  warnings += 1;
  const {
    file,
    line: row,
    column,
    message,
    fix,
    url,
  } = entry as Record<string, unknown>;
  console.error(
    `${String(file)}:${String(row)}:${String(column)} ${String(message)}\n  fix: ${String(fix)}\n  ${String(url)}\n`,
  );
}

if (warnings > 0) {
  console.error(`AOT: ${String(warnings)} slow code warning(s).`);
  process.exit(1);
}
console.log("AOT: no slow code warnings.");
