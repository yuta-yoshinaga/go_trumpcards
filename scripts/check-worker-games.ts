import { basename, join } from "node:path";
import { appendFile, readFile } from "node:fs/promises";

const TIMEOUT_MS = 20_000;
const CONCURRENCY = 4;
const REGISTRY = new URL("../internal/infrastructure/games/registry.go", import.meta.url);

type ResetResponse = { status: number; body: string };
type GameResult = { game: string; response?: ResetResponse; logs: string[]; error?: string; timedOut?: boolean };

export function gamesForWorker(source: string, worker: string): string[] {
  const games = [...source.matchAll(/^\s*\{Name: "([a-z0-9]+)", Category: Category([A-Za-z0-9]+)\}/gm)]
    .filter((match) => match[2].toLowerCase() === worker.toLowerCase())
    .map((match) => match[1]);
  if (games.length === 0) throw new Error(`no games found for worker ${worker}`);
  return games;
}

export function judgeReset({ status, body }: ResetResponse): string | null {
  if (status !== 200) return `HTTP ${status}`;
  if (!body.trim()) return "empty response body";
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return "response body is not valid JSON";
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) return "response JSON is not an object";
  return null;
}

async function runChild(workerPath: string, game: string): Promise<void> {
  const build = join(workerPath, "build");
  const logs: string[] = [];
  const capture = (...values: unknown[]) => logs.push(values.map(String).join(" "));
  console.log = capture;
  console.info = capture;
  console.warn = capture;
  console.error = capture;
  try {
    await import(`${new URL(join(build, "wasm_exec.js"), `file://${process.cwd()}/`).href}`);
    const wasm = await readFile(join(build, "app.wasm"));
    globalThis.tryCatch = (fn: () => unknown) => {
      try { return { result: fn() }; } catch (error) { return { error }; }
    };
    const go = new Go();
    let ready!: () => void;
    const readyPromise = new Promise<void>((resolve) => { ready = resolve; });
    const instance = new WebAssembly.Instance(await WebAssembly.compile(wasm), {
      ...go.importObject,
      workers: { ready: () => ready() },
    });
    const store = new Map<string, string>();
    const GAME_SESSIONS = {
      get: async (key: string) => store.get(key) ?? null,
      put: async (key: string, value: string) => { store.set(key, value); },
      delete: async (key: string) => { store.delete(key); },
    };
    const binding: Record<string, (...args: never[]) => Promise<Response>> = {};
    void go.run(instance, { env: { GAME_SESSIONS }, ctx: { waitUntil() {} }, connect() {}, binding }).catch((error: unknown) => capture(error));
    await readyPromise;
    const response = await binding.handleRequest(new Request(`http://worker/${game}/exec`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "reset", sessionId: crypto.randomUUID() }),
    }));
    const result: GameResult = { game, response: { status: response.status, body: await response.text() }, logs };
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ game, logs, error: error instanceof Error ? error.message : String(error) } satisfies GameResult)}\n`);
  }
}

async function checkGame(workerPath: string, game: string): Promise<{ game: string; reason: string | null; logs: string[] }> {
  const child = Bun.spawn([process.execPath, import.meta.path, "--child", workerPath, game], {
    stdout: "pipe",
    stderr: "pipe",
  });
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    child.kill("SIGKILL");
  }, TIMEOUT_MS);
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  clearTimeout(timeout);
  let result: GameResult | undefined;
  try {
    result = JSON.parse(stdout.trim()) as GameResult;
  } catch {
    // A child can trap or exit before writing its result.
  }
  if (timedOut) return { game, reason: "time limit exceeded (20 seconds)", logs: result?.logs ?? stderr.split(/\r?\n/).filter(Boolean) };
  if (!result) return { game, reason: `child exited without a result${exitCode === 0 ? "" : ` (status ${exitCode})`}`, logs: stderr.split(/\r?\n/).filter(Boolean) };
  if (result.error) return { game, reason: result.error, logs: result.logs };
  if (!result.response) return { game, reason: "child returned no response", logs: result.logs };
  return { game, reason: judgeReset(result.response), logs: result.logs };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === "--child" && args.length === 3) {
    await runChild(args[1], args[2]);
    return;
  }
  if (args.length !== 1 || !/^workers\/[a-z0-9]+$/.test(args[0])) {
    console.error("usage: bun scripts/check-worker-games.ts workers/<worker>");
    process.exitCode = 1;
    return;
  }
  const workerPath = args[0];
  const worker = basename(workerPath);
  const games = gamesForWorker(await readFile(REGISTRY, "utf8"), worker);
  const results: Awaited<ReturnType<typeof checkGame>>[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, games.length) }, async () => {
    while (next < games.length) {
      const game = games[next++];
      results.push(await checkGame(workerPath, game));
    }
  }));
  const failed = results.filter((result) => result.reason !== null);
  console.log(`${worker}: ${games.length} games reset, ${failed.length} failed`);
  for (const result of failed) {
    console.error(`${result.game}: ${result.reason}`);
    for (const line of result.logs.slice(0, 5)) console.error(`  ${line}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const summary = `| Worker | Games reset | Failed |\n|---|---:|---:|\n| ${worker} | ${games.length} | ${failed.length} |\n`;
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  }
  if (failed.length) process.exitCode = 1;
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
