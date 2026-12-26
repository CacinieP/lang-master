// Trusted repository fixtures only. Never compile a submission or an uploaded task.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { judges } from '../src/data/tasks/index.ts';

const runners = {
  python: {
    tool: 'python3',
    run: (exec, write, body) => {
      write('check.py', 'import sys\nfor line in sys.stdin:\n    x = int(line)\n    ' + body + '\n    print(x)');
      return exec('python3', ['check.py']);
    },
  },
  c: {
    tool: 'cc',
    run: (exec, write, body) => {
      write('check.c', '#include <stdio.h>\nint main(void) { int x; while (scanf("%d", &x) == 1) { ' +
        body + ' printf("%d\\n", x); } return 0; }');
      exec('cc', ['-std=c11', '-Wall', '-Werror', 'check.c', '-o', 'check']);
      return exec('./check', []);
    },
  },
  java: {
    tool: 'javac',
    run: (exec, write, body) => {
      write('Check.java', 'class Check { public static void main(String[] args) { ' +
        'var in = new java.util.Scanner(System.in); while (in.hasNextInt()) { int x = in.nextInt(); ' +
        body + ' System.out.println(x); } } }');
      exec('javac', ['Check.java']);
      return exec('java', ['Check']);
    },
  },
  rust: {
    tool: 'rustc',
    run: (exec, write, body) => {
      write('check.rs', 'use std::io::BufRead; fn main() { for s in std::io::stdin().lock().lines() { ' +
        'let mut x: i32 = s.unwrap().parse().unwrap(); ' + body + ' println!("{}", x); } }');
      exec('rustc', ['check.rs', '-o', 'check']);
      return exec('./check', []);
    },
  },
};

const available = new Set(Object.entries(runners).filter(([, { tool }]) =>
  spawnSync(tool, ['--version'], { timeout: 8000 }).status === 0).map(([name]) => name));

for (const judge of judges) {
  const { id, source, candidates, domain } = judge.task;
  const inputs = Array.from({ length: domain.max - domain.min + 1 }, (_, i) => domain.min + i);
  for (const fixture of source ? [source, ...candidates] : candidates) {
    const { language, code } = fixture;
    const name = id + ' / ' + language + ' / ' + (fixture.id ?? 'source');
    it.skipIf(!process.env.CI && !available.has(language))(name, () => {
      const dir = mkdtempSync(join(tmpdir(), 'lm-native-'));
      const exec = (tool, args) => execFileSync(tool, args, {
        cwd: dir, encoding: 'utf8', input: inputs.join('\n') + '\n', timeout: 15000,
      });
      const write = (path, text) => writeFileSync(join(dir, path), text);
      try {
        const actual = runners[language].run(exec, write, code).trim().split(/\r?\n/);
        const expected = inputs.map(x => {
          const row = judge.probe(fixture.id ?? candidates[0].id, x);
          return String(fixture === source ? row.expected : row.actual);
        });
        expect(actual).toEqual(expected);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }, 35000);
  }
}
