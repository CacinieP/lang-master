import { describe, expect, it } from 'vitest';
import { createJudge } from './judge';
import { divisionJudge, transferJudge } from '@/data/tasks/integer-division';
import { judges } from '@/data/tasks';
import { CONCEPT_NODES } from '@/data/concepts';
import type { Submission, TaskSpec } from '@/types/task';

const request: Submission = {
  taskId: 'integer-division', version: 1, revision: 'patch2', cases: [[-1, -1], [-3, -1]],
};

describe('integer division review', () => {
  it('agrees with the quiz on exactly one counterexample', () => {
    const quiz = CONCEPT_NODES.flatMap(c => c.semantic_tests)
      .find(test => test.id === 'assignment_operators_semantic_2')!;
    const differing = quiz.options.filter(x => !divisionJudge.probe('port', Number(x)).passed);
    expect(differing).toEqual([quiz.correct_answer]);
  });

  it('checks the entire declared domain and returns a minimal witness', () => {
    expect(divisionJudge.audit('port')).toEqual({
      passed: 134, total: 201, smallestFailure: { input: -1, actual: 0, expected: -1, passed: false },
    });
    expect(divisionJudge.audit('float_store')).toEqual(divisionJudge.audit('port'));
    expect(divisionJudge.audit('patch1')).toMatchObject({
      passed: 168, total: 201, smallestFailure: { input: -3, actual: -2, expected: -1 },
    });
    expect(divisionJudge.audit('patch2')).toEqual({ passed: 201, total: 201 });
  });

  it('requires both a correct implementation and discriminating tests', () => {
    expect(divisionJudge.submit(request)).toMatchObject({
      accepted: true, review: { passed: true, witnesses: { port: [-1], patch1: [-3] } },
    });
    expect(divisionJudge.submit({ ...request, revision: 'patch1' })).toMatchObject({
      accepted: false, code: { passed: 168 }, review: { passed: true },
    });
    expect(divisionJudge.submit({ ...request, cases: [[-1, -1], [7, 2]] })).toMatchObject({
      accepted: false, code: { passed: 201 }, review: { passed: false, witnesses: { patch1: [] } },
    });
    expect(divisionJudge.submit({ ...request, cases: [[-8, -3], [-12, -4]] })).toMatchObject({ accepted: true });
  });

  it('never credits a wrong expectation, even alongside valid witnesses', () => {
    expect(divisionJudge.submit({ ...request, cases: [...request.cases, [7, 9]] })).toMatchObject({
      accepted: false, review: { invalidExpectedAt: [7], witnesses: { port: [-1], patch1: [-3] } },
    });
  });

  it('accepts both correct languages on the transfer task', () => {
    for (const revision of ['java_floor', 'rust_euclid']) {
      expect(transferJudge.submit({ ...request, taskId: 'grid-transfer', revision, cases: [[-5, -1], [-6, -2]] }))
        .toMatchObject({ accepted: true, code: { passed: 201 } });
    }
  });

  it('matches the mathematical interval at every input, including boundaries', () => {
    for (const [judge, width] of [[divisionJudge, 3], [transferJudge, 5]] as const) {
      for (let x = -100; x <= 100; x++) {
        const { expected: q } = judge.probe(judge.task.candidates[0].id, x);
        expect(width * q <= x && x < width * (q + 1)).toBe(true);
      }
    }
  });
});

describe('protocol validation', () => {
  it.each([
    [{ taskId: 'other' }, 'task'], [{ version: 2 }, 'task'], [{ revision: '__proto__' }, 'revision'],
    [{ revision: 'toString' }, 'revision'], [{ cases: [] }, 'count'],
    [{ cases: Array(13).fill([0, 0]) }, 'count'], [{ cases: [[0, 0], [0, 1]] }, 'duplicate'],
    [{ cases: [[-101, -34]] }, 'range'], [{ cases: [[101, 33]] }, 'range'],
    [{ cases: [[-1, false]] }, 'pair'], [{ cases: [[1.5, 0]] }, 'pair'],
    [{ cases: [[1, 0, 1]] }, 'pair'], [{ cases: [['7', 2]] }, 'pair'],
    [{ cases: [[0, Number.MAX_SAFE_INTEGER + 1]] }, 'pair'], [{ cases: [null] }, 'pair'],
  ] as const)('rejects %j', (overrides, error) => {
    expect(divisionJudge.submit({ ...request, ...overrides })).toEqual({ error });
  });

  it('guards probes and malformed requests', () => {
    expect(divisionJudge.submit(null)).toEqual({ error: 'task' });
    expect(() => divisionJudge.probe('port', 101)).toThrow(RangeError);
    expect(() => divisionJudge.probe('constructor', 0)).toThrow(RangeError);
    expect(() => divisionJudge.probe('port', NaN)).toThrow(RangeError);
  });

  it('links unique, solvable tasks to real concepts with genuine review targets', () => {
    expect(new Set(judges.map(j => j.task.id)).size).toBe(judges.length);
    for (const { task, audit } of judges) {
      for (const id of task.concepts) expect(CONCEPT_NODES.some(c => c.id === id)).toBe(true);
      expect(task.candidates.some(c => !audit(c.id).smallestFailure)).toBe(true);
      for (const id of task.reviewTargets) expect(audit(id).smallestFailure).toBeDefined();
    }
  });

  const spec: TaskSpec = {
    ...divisionJudge.task, id: 'square', domain: { min: 1, max: 4 }, maxCases: 2,
    examples: [[2, 4]], reviewTargets: ['bad'],
    candidates: [{ id: 'bad', language: 'js', code: 'x + x' }, { id: 'ok', language: 'js', code: 'x * x' }],
  };
  const adapter = { expected: (x: number) => x ** 2, implementations: { bad: (x: number) => x * 2, ok: (x: number) => x * x } };

  it('supports an unrelated contract and input domain without engine changes', () => {
    const judge = createJudge(spec, adapter);
    expect(judge.submit({ taskId: 'square', version: 1, revision: 'ok', cases: [[3, 9]] }))
      .toMatchObject({ accepted: true, code: { total: 4 }, review: { witnesses: { bad: [3] } } });
  });

  it('fails fast on incompatible manifests and missing adapters', () => {
    for (const invalid of [{ schemaVersion: 2 }, { kind: 'other' }, { reviewTargets: ['missing'] },
      { examples: [[2, 5]] }, { domain: { min: 10, max: 0 } }, { domain: { min: 0, max: 1e8 } }]) {
      expect(() => createJudge({ ...spec, ...invalid }, adapter)).toThrow();
    }
    expect(() => createJudge(spec, { ...adapter, implementations: {} })).toThrow();
  });
});
