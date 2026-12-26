// JSON wire types. Code is display data. Only trusted, registered adapters run.
export interface TaskSpec {
  schemaVersion: number;
  kind: string;
  id: string;
  version: number;
  concepts: string[];
  title: { zh: string; en: string };
  prompt: { zh: string; en: string };
  explanation: { zh: string; en: string };
  contract: string;
  domain: { min: number; max: number };
  examples: number[][];
  source?: { language: string; code: string };
  candidates: { id: string; language: string; code: string }[];
  reviewTargets: string[];
  maxCases: number;
}

export type TestCase = [input: number, expected: number];

export interface Submission {
  taskId: string;
  version: number;
  revision: string;
  cases: TestCase[];
}

export type InputError = 'task' | 'revision' | 'count' | 'pair' | 'duplicate' | 'range';

export interface Observation {
  input: number;
  actual: number;
  expected: number;
  passed: boolean;
}

export interface Verdict {
  taskId: string;
  version: number;
  revision: string;
  accepted: boolean;
  code: { passed: number; total: number; smallestFailure?: Observation };
  review: { passed: boolean; invalidExpectedAt: number[]; witnesses: Record<string, number[]> };
}
