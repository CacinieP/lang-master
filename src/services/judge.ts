import type { InputError, Observation, Submission, TaskSpec, Verdict } from '../types/task.ts';

type Adapter = {
  expected: (input: number) => number;
  implementations: Record<string, (input: number) => number>;
};

function integer(value: number) {
  if (!Number.isSafeInteger(value)) throw new Error('Judge adapter returned an invalid integer');
  return value === 0 ? 0 : value; // Do not expose JS -0 as an integer output.
}

export function createJudge(task: TaskSpec, adapter: Adapter) {
  const { min, max } = task.domain;
  const total = max - min + 1;
  const ids = new Set(task.candidates.map(c => c.id));
  const targets = new Set(task.reviewTargets);
  const inDomain = (x: number) => Number.isSafeInteger(x) && x >= min && x <= max;

  if (task.schemaVersion !== 1 || task.kind !== 'integer-review' || !task.id ||
      !Number.isSafeInteger(task.version) || task.version < 1 ||
      !inDomain(min) || !inDomain(max) || total > 10_000 ||
      !Number.isSafeInteger(task.maxCases) || task.maxCases < 1 || task.maxCases > total ||
      !ids.size || ids.size !== task.candidates.length ||
      !targets.size || targets.size !== task.reviewTargets.length ||
      [...targets].some(id => !ids.has(id)) ||
      [...ids].some(id => !/^[a-z][a-z0-9_]*$/.test(id) ||
        !Object.prototype.hasOwnProperty.call(adapter.implementations, id) ||
        typeof adapter.implementations[id] !== 'function') ||
      task.examples.some(([x, y, ...rest]) => rest.length || !inDomain(x) || integer(adapter.expected(x)) !== y)) {
    throw new Error('Invalid task definition: ' + task.id);
  }

  function probe(revision: string, input: number): Observation {
    if (!ids.has(revision) || !inDomain(input)) throw new RangeError('Invalid revision or input');
    const actual = integer(adapter.implementations[revision](input));
    const expected = integer(adapter.expected(input));
    return { input, actual, expected, passed: actual === expected };
  }

  function audit(revision: string): Verdict['code'] {
    let passed = 0;
    let smallestFailure: Observation | undefined;
    for (let x = min; x <= max; x++) {
      const result = probe(revision, x);
      if (result.passed) passed++;
      else if (!smallestFailure || Math.abs(x) < Math.abs(smallestFailure.input)) {
        smallestFailure = result;
      }
    }
    return { passed, total, smallestFailure };
  }

  function validate(raw: unknown): InputError | Submission {
    if (!raw || typeof raw !== 'object') return 'task';
    const { taskId, version, revision, cases } = raw as Partial<Submission>;
    if (taskId !== task.id || version !== task.version) return 'task';
    if (typeof revision !== 'string' || !ids.has(revision)) return 'revision';
    if (!Array.isArray(cases) || !cases.length || cases.length > task.maxCases) return 'count';
    const seen = new Set<number>();
    for (const pair of cases) {
      if (!Array.isArray(pair) || pair.length !== 2 ||
          !Number.isSafeInteger(pair[0]) || !Number.isSafeInteger(pair[1])) return 'pair';
      if (!inDomain(pair[0])) return 'range';
      if (seen.has(pair[0])) return 'duplicate';
      seen.add(pair[0]);
    }
    return { taskId, version, revision, cases };
  }

  function submit(raw: unknown): Verdict | { error: InputError } {
    const request = validate(raw);
    if (typeof request === 'string') return { error: request };
    const { taskId, version, revision, cases } = request;
    const code = audit(revision);
    const invalidExpectedAt: number[] = [];
    const witnesses: Record<string, number[]> = Object.fromEntries([...targets].map(id => [id, []]));
    for (const [x, y] of cases) {
      if (integer(adapter.expected(x)) !== y) {
        invalidExpectedAt.push(x);
        continue;
      }
      for (const target of targets) {
        if (!probe(target, x).passed) witnesses[target].push(x);
      }
    }
    const passed = !invalidExpectedAt.length && Object.values(witnesses).every(xs => xs.length > 0);
    return {
      taskId, version, revision, code, review: { passed, invalidExpectedAt, witnesses },
      accepted: code.passed === total && passed,
    };
  }

  return { task, probe, audit, submit };
}

export type Judge = ReturnType<typeof createJudge>;
