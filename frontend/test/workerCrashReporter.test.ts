import { channel } from 'node:diagnostics_channel';
import { EventEmitter } from 'node:events';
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

    reporter.onTestRunStart();
    reporter.onTestModuleStart({ moduleId: file, relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).toHaveBeenCalledWith('vitest-worker-diagnostic: unfinished: src/a.test.ts\n');
  });

  it('does not report a file that started and ended', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart();
    reporter.onTestModuleStart({ moduleId: file, relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestModuleEnd({ moduleId: file, relativeModuleId: 'src/a.test.ts' } as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).not.toHaveBeenCalled();
  });

  it('reports a file that never started separately', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart();
    reporter.onTestRunEnd([{ moduleId: file }] as never, [], 'passed');

    expect(write).toHaveBeenCalledWith('vitest-worker-diagnostic: not-started: src/a.test.ts\n');
  });

  it('prints nothing for a normal run', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart();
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

    reporter.onTestRunStart();
    reporter.onTestModuleStart(testModule as never);
    reporter.onTestModuleEnd(testModule as never);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).not.toHaveBeenCalled();
  });

  it('prints nothing when the run was interrupted', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();

    reporter.onTestRunStart();
    reporter.onTestRunEnd([{ moduleId: file }] as never, [], 'interrupted');

    expect(write).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'signal without parent kill', killed: false, code: null, signal: 'SIGKILL', expected: true },
    { label: 'nonzero exit code', killed: false, code: 1, signal: null, expected: true },
    { label: 'zero exit code', killed: false, code: 0, signal: null, expected: true },
    { label: 'parent SIGTERM', killed: true, code: null, signal: 'SIGTERM', expected: false },
    { label: 'parent SIGKILL', killed: true, code: null, signal: 'SIGKILL', expected: false },
  ])('reports $label correctly', ({ killed, code, signal, expected }) => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();
    const child = Object.assign(new EventEmitter(), {
      pid: 4321,
      killed,
      spawnargs: ['node', '/x/node_modules/vitest/dist/workers/forks.js'],
    });

    reporter.onTestRunStart();
    channel('child_process').publish({ process: child });
    child.emit('exit', code, signal);

    if (expected) {
      expect(write).toHaveBeenCalledWith(`vitest-worker-diagnostic: exit: pid=4321 code=${code} signal=${signal}\n`);
    } else {
      expect(write).not.toHaveBeenCalled();
    }
    reporter.onTestRunEnd([], [], 'passed');
  });

  it('does not report a non-forks child that exits with a nonzero code', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();
    const child = Object.assign(new EventEmitter(), {
      pid: 4321,
      killed: false,
      spawnargs: ['git', 'status'],
    });

    reporter.onTestRunStart();
    channel('child_process').publish({ process: child });
    child.emit('exit', 1, null);

    expect(write).not.toHaveBeenCalled();
    reporter.onTestRunEnd([], [], 'passed');
  });

  it('does not report a child published after the run ends', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();
    reporter.onTestRunStart();
    reporter.onTestRunEnd([], [], 'passed');

    const child = Object.assign(new EventEmitter(), {
      pid: 4321,
      killed: false,
      spawnargs: ['node', '/x/node_modules/vitest/dist/workers/forks.js'],
    });
    channel('child_process').publish({ process: child });
    child.emit('exit', 1, null);

    expect(write).not.toHaveBeenCalled();
  });

  it('does not duplicate subscriptions when a run starts twice', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const reporter = new WorkerCrashReporter();
    reporter.onTestRunStart();
    reporter.onTestRunStart();

    const child = Object.assign(new EventEmitter(), {
      pid: 4321,
      killed: false,
      spawnargs: ['node', '/x/node_modules/vitest/dist/workers/forks.js'],
    });
    channel('child_process').publish({ process: child });
    child.emit('exit', 1, null);
    reporter.onTestRunEnd([], [], 'passed');

    expect(write).toHaveBeenCalledTimes(1);
  });
});
