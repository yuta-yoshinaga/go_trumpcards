import { describe, expect, it, vi } from 'vitest';
import WorkerCrashReporter from './workerCrashReporter';

describe('WorkerCrashReporter', () => {
  it('reports a file that started but did not end', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart([{ moduleId: 'src/a.test.ts' }] as never);
    reporter.onTestModuleStart({ relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).toHaveBeenCalledWith('vitest-worker-diagnostic: unfinished: src/a.test.ts\n');
    write.mockRestore();
  });

  it('does not report a file that started and ended', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart([{ moduleId: 'src/a.test.ts' }] as never);
    reporter.onTestModuleStart({ relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestModuleEnd({ relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });

  it('reports a file that never started separately', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart([{ moduleId: 'src/a.test.ts' }] as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).toHaveBeenCalledWith('vitest-worker-diagnostic: not-started: src/a.test.ts\n');
    write.mockRestore();
  });

  it('prints nothing for a normal run', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart([{ moduleId: 'src/a.test.ts' }] as never);
    reporter.onTestModuleStart({ relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestModuleEnd({ relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});
