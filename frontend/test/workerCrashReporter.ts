import type { Reporter } from 'vitest/reporters';

function displayPath(file: string): string {
  const cwd = process.cwd().replaceAll('\\', '/');
  const normalized = file.replaceAll('\\', '/');
  return normalized.startsWith(`${cwd}/`) ? normalized.slice(cwd.length + 1) : normalized;
}

/** Reports test files that did not finish when a Vitest worker exits unexpectedly. */
export default class WorkerCrashReporter implements Reporter {
  private scheduled = new Set<string>();
  private started = new Set<string>();
  private completed = new Set<string>();

  onTestRunStart(specifications: Parameters<NonNullable<Reporter['onTestRunStart']>>[0]): void {
    this.scheduled = new Set(specifications.map(({ moduleId }) => displayPath(moduleId)));
    this.started.clear();
    this.completed.clear();
  }

  onTestModuleStart(testModule: Parameters<NonNullable<Reporter['onTestModuleStart']>>[0]): void {
    this.started.add(displayPath(testModule.relativeModuleId));
  }

  onTestModuleEnd(testModule: Parameters<NonNullable<Reporter['onTestModuleEnd']>>[0]): void {
    this.completed.add(displayPath(testModule.relativeModuleId));
  }

  onTestRunEnd(..._args: Parameters<NonNullable<Reporter['onTestRunEnd']>>): void {
    const unfinished = [...this.started].filter((file) => !this.completed.has(file));
    const notStarted = [...this.scheduled].filter((file) => !this.started.has(file));

    for (const file of unfinished) {
      process.stderr.write(`vitest-worker-diagnostic: unfinished: ${file}\n`);
    }
    for (const file of notStarted) {
      process.stderr.write(`vitest-worker-diagnostic: not-started: ${file}\n`);
    }
  }
}
