// Node 24+ loads the same erasable TypeScript as Vite. No separate CLI judge.
import { readFileSync } from 'node:fs';
import { judges } from '../src/data/tasks/index.ts';

function main([command, id, revision, value]) {
  if (command === 'list') return judges.map(({ task }) => ({ id: task.id, version: task.version, title: task.title }));
  if (command === 'submit') {
    const request = JSON.parse(readFileSync(0, 'utf8'));
    const judge = judges.find(j => j.task.id === request?.taskId);
    return judge ? judge.submit(request) : { error: 'task' };
  }
  const judge = judges.find(j => j.task.id === id);
  if (!judge) return { error: 'task' };
  if (command === 'task') {
    const { explanation, ...prompt } = judge.task;
    return prompt;
  }
  if (command === 'probe' && /^-?\d+$/.test(value)) return judge.probe(revision, Number(value));
  if (command === 'audit') return judge.audit(revision);
  return { error: 'Usage: list | task ID | probe ID REVISION INTEGER | audit ID REVISION | submit < request.json' };
}

try {
  const result = main(process.argv.slice(2));
  console.log(JSON.stringify(result, null, 2));
  if (result.error) process.exitCode = 2;
} catch (error) {
  console.log(JSON.stringify({ error: error.message }));
  process.exitCode = 2;
}
