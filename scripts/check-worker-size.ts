import { basename } from "node:path";
import { appendFile } from "node:fs/promises";

export const LIMIT_BYTES = 64 * 1024 * 1024;

const ANSI_ESCAPE = /\u001B\[[0-?]*[ -/]*[@-~]/g;
const UNIT_BYTES: Record<string, number> = {
  B: 1,
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
};

export function parseTotalUpload(output: string): number {
  const clean = output.replace(ANSI_ESCAPE, "");
  const match = /Total Upload:\s*([\d,]+(?:\.\d+)?)\s*(B|KiB|MiB|GiB)\b/i.exec(clean);
  if (!match) throw new Error("could not read Total Upload size from wrangler output");
  const unit = Object.keys(UNIT_BYTES).find((key) => key.toLowerCase() === match[2].toLowerCase());
  const bytes = Number(match[1].replaceAll(",", "")) * (unit ? UNIT_BYTES[unit] : 0);
  if (!Number.isFinite(bytes) || bytes <= 0) throw new Error("Total Upload size must be greater than zero");
  return Math.round(bytes);
}

export function checkWorkerSize(bytes: number, limit = LIMIT_BYTES): { ok: boolean; bytes: number; limit: number } {
  return { ok: bytes <= limit, bytes, limit };
}

function formatMiB(bytes: number): string {
  return (bytes / 1024 ** 2).toFixed(2);
}

function formatSize(bytes: number): string {
  const unit = bytes >= 1024 ** 3 ? "GiB" : bytes >= 1024 ** 2 ? "MiB" : bytes >= 1024 ? "KiB" : "B";
  const divisor = UNIT_BYTES[unit];
  return `${(bytes / divisor).toFixed(2)} ${unit}`;
}

function usage(): never {
  throw new Error("usage: bun scripts/check-worker-size.ts workers/<worker> [--limit <bytes>]");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length !== 1 && args.length !== 3) usage();
  const workerPath = args[0];
  if (!workerPath || !/^workers\/[^/]+$/.test(workerPath)) usage();
  let limit = LIMIT_BYTES;
  if (args.length === 3) {
    if (args[1] !== "--limit" || !/^[1-9]\d*$/.test(args[2])) usage();
    limit = Number(args[2]);
    if (!Number.isSafeInteger(limit)) usage();
  }

  const proc = Bun.spawn([process.execPath, "x", "wrangler", "deploy", "--dry-run"], {
    cwd: workerPath,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  const output = stdout + stderr;
  if (exitCode !== 0) {
    if (stdout) process.stdout.write(stdout);
    if (stderr) process.stderr.write(stderr);
    throw new Error(`wrangler deploy --dry-run exited with status ${exitCode}`);
  }

  const bytes = parseTotalUpload(output);
  const gzipMatch = /\/\s*gzip:\s*([^\r\n]+)/i.exec(output.replace(ANSI_ESCAPE, ""));
  const gzip = gzipMatch?.[1]?.trim() ?? "unavailable";
  const result = checkWorkerSize(bytes, limit);
  const worker = basename(workerPath);
  const percent = (bytes / limit * 100).toFixed(2);
  const line = `${worker} total upload ${formatMiB(bytes)} MiB (${percent}% of ${formatMiB(limit)} MiB), gzip ${gzip} (reference)`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const summary = `| Worker | Total upload | Limit | Gzip (reference) |\n|---|---:|---:|---:|\n| ${worker} | ${formatSize(bytes)} | ${formatSize(limit)} | ${gzip} |\n`;
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  }
  if (!result.ok) {
    console.error("EXCEEDS the Worker size limit");
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
