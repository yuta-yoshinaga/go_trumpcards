import type { ChildProcess } from 'node:child_process';
import { channel } from 'node:diagnostics_channel';
import type { Reporter } from 'vitest/reporters';

function displayPath(file: string): string {
  const cwd = process.cwd().replaceAll('\\', '/');
  const normalized = file.replaceAll('\\', '/');
  return normalized.startsWith(`${cwd}/`) ? normalized.slice(cwd.length + 1) : normalized;
}

/** Reports test files that did not finish when a Vitest worker exits unexpectedly. */
export default class WorkerCrashReporter implements Reporter {
  // Sees the forks pool only: worker threads are not child processes.
  private readonly childProcessChannel = channel('child_process');
  private readonly reportChildExit = (message: unknown): void => {
    const { process: child } = message as { process: ChildProcess };
    child.on('exit', (code, signal) => {
      if (!child.spawnargs.some((arg) => arg.replaceAll('\\', '/').endsWith('vitest/dist/workers/forks.js'))) return;
      // `killed` is set when Vitest stopped the worker itself.
      if (!child.killed) {
        process.stderr.write(`vitest-worker-diagnostic: exit: pid=${child.pid} code=${code} signal=${signal}\n`);
      }
    });
  };
  private started = new Set<string>();
  private completed = new Set<string>();

  onTestRunStart(): void {
    this.childProcessChannel.unsubscribe(this.reportChildExit);
    this.childProcessChannel.subscribe(this.reportChildExit);
    this.started.clear();
    this.completed.clear();
  }

  onTestModuleStart(testModule: Parameters<NonNullable<Reporter['onTestModuleStart']>>[0]): void {
    this.started.add(testModule.moduleId);
  }

  onTestModuleEnd(testModule: Parameters<NonNullable<Reporter['onTestModuleEnd']>>[0]): void {
    this.completed.add(testModule.moduleId);
  }

  onTestRunEnd(...[testModules, , reason]: Parameters<NonNullable<Reporter['onTestRunEnd']>>): void {
    this.childProcessChannel.unsubscribe(this.reportChildExit);
    // Ctrl+C and --bail leave files unrun on purpose; that is not a worker crash.
    if (reason === 'interrupted') return;

    const unfinished = [...this.started].filter((file) => !this.completed.has(file));
    // onTestRunStart also lists the files of the other shards; testModules holds only what this run picked up.
    const notStarted = testModules.map(({ moduleId }) => moduleId).filter((file) => !this.started.has(file));

    for (const file of unfinished) {
      process.stderr.write(`vitest-worker-diagnostic: unfinished: ${displayPath(file)}\n`);
    }
    for (const file of notStarted) {
      process.stderr.write(`vitest-worker-diagnostic: not-started: ${displayPath(file)}\n`);
    }
  }
}
