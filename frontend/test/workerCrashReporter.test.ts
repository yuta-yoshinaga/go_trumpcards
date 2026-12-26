import { afterEach, describe, expect, it, vi } from 'vitest';
import WorkerCrashReporter from './workerCrashReporter';

// Vitest passes absolute module ids; relativeModuleId is relative to the project root, not the cwd.
const file = `${process.cwd()}/src/a.test.ts`;

describe('WorkerCrashReporter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports a file that started but did not end', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart([{ moduleId: file }] as never);
    reporter.onTestModuleStart({ moduleId: file, relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).toHaveBeenCalledWith('vitest-worker-diagnostic: unfinished: src/a.test.ts\n');
  });

  it('does not report a file that started and ended', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart([{ moduleId: file }] as never);
    reporter.onTestModuleStart({ moduleId: file, relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestModuleEnd({ moduleId: file, relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).not.toHaveBeenCalled();
  });

  it('reports a file that never started separately', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart([{ moduleId: file }] as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).toHaveBeenCalledWith('vitest-worker-diagnostic: not-started: src/a.test.ts\n');
  });

  it('prints nothing for a normal run', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart([{ moduleId: file }] as never);
    reporter.onTestModuleStart({ moduleId: file, relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestModuleEnd({ moduleId: file, relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).not.toHaveBeenCalled();
  });

  it('matches files by absolute id when the cwd is not the project root', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    vi.spyOn(process, 'cwd').mockReturnValue('/repo');
    const reporter = new WorkerCrashReporter();
    const testModule = { moduleId: '/repo/frontend/src/a.test.ts', relativeModuleId: 'src/a.test.ts' };

    reporter.onTestRunStart([{ moduleId: testModule.moduleId }] as never);
    reporter.onTestModuleStart(testModule as never);
    reporter.onTestModuleEnd(testModule as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).not.toHaveBeenCalled();
  });

  it('prints nothing when the run was interrupted', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart([{ moduleId: file }] as never);
    reporter.onTestRunEnd([], [], 'interrupted');

    expect(write).not.toHaveBeenCalled();
  });
});
