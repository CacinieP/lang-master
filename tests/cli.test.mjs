import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

function cli(args, input) {
  const result = spawnSync(process.execPath, ['scripts/oj.mjs', ...args], {
    encoding: 'utf8', input, timeout: 10000,
  });
  expect(result.stderr, result.stderr).not.toContain('Error:');
  return { status: result.status, data: JSON.parse(result.stdout) };
}

it('discovers, probes, audits and submits a versioned task over JSON', () => {
  const { data } = cli(['list']);
  const id = data.find(t => t.id === 'integer-division').id;
  const { data: task } = cli(['task', id]);
  expect(task.explanation).toBeUndefined();
  expect(cli(['probe', id, 'port', '-1']).data).toMatchObject({ expected: -1, actual: 0 });
  expect(cli(['audit', id, 'patch1']).data).toMatchObject({ passed: 168 });
  const request = { taskId: id, version: task.version, revision: 'patch2', cases: [[-1, -1]] };
  expect(cli(['submit'], JSON.stringify(request))).toMatchObject({ status: 0, data: { accepted: false } });
  request.cases.push([-3, -1]);
  expect(cli(['submit'], JSON.stringify(request))).toMatchObject({ status: 0, data: { accepted: true } });
}, 20000);

it('distinguishes invalid input from a negative verdict', () => {
  expect(cli(['submit'], '{')).toMatchObject({ status: 2, data: { error: expect.any(String) } });
  expect(cli(['submit'], '{}')).toEqual({ status: 2, data: { error: 'task' } });
});
