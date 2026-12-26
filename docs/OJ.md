# OJ Lab · protocol v1

After onboarding, open **OJ Lab / OJ 练习**. Choose a candidate, probe an input, and submit the candidate ID along with pairs of input and expected output. A passing patch and a convincing review are separate requirements. The last well-formed submission for each task is stored locally and graded again when the lab opens. Editing invalidates the displayed verdict. Quiz mastery stays separate.

## Run the same judge from a terminal

Use Node 24 or newer from the repository root. Each command writes a single JSON value. Both the CLI and the browser import the same task registry.

```sh
node scripts/oj.mjs list
node scripts/oj.mjs task integer-division
node scripts/oj.mjs probe integer-division port -1
node scripts/oj.mjs audit integer-division patch1
echo '{"taskId":"integer-division","version":1,"revision":"patch2","cases":[[-1,-1]]}' | node scripts/oj.mjs submit
echo '{"taskId":"integer-division","version":1,"revision":"patch2","cases":[[-1,-1],[-3,-1]]}' | node scripts/oj.mjs submit
```

The first submission passes all 201 code checks but misses a bug in `patch1`. The second also checks an exact negative multiple and passes both requirements. A well-formed submission exits with status 0 even if it fails grading. Read `accepted` for the verdict. Malformed input and unknown tasks exit with status 2 and return an `error` field. The equivalent npm entry point is `npm run --silent oj -- list`.

## Contract

- [TaskSpec](../src/types/task.ts) describes the task. `schemaVersion` identifies the protocol. `id` and `version` identify the exact task. Bump the task version when changing validation, domain, candidates or behavior.
- The first task kind is `integer-review`. It uses one safe integer input and one safe integer output. The inclusive domain contains at most 10,000 inputs. Examples are public. Candidate IDs are stable across randomized display order. The CLI omits the post-solve explanation from the prompt.
- `probe` returns input, actual, expected and passed. `audit` checks every input and reports a counterexample of smallest absolute magnitude, breaking ties toward the smaller integer.
- `submit` accepts a JSON object containing `taskId`, `version`, `revision` and `cases`. Each case is an integer pair `[input, expected]`. Provide 1 to `maxCases` distinct inputs in the domain. Version mismatches, unknown revisions, duplicates and malformed cases are rejected before grading.
- `code.passed` counts matching outputs. `review.witnesses` maps each faulty target to the supplied inputs that demonstrate a failure. Incorrect expectations appear in `review.invalidExpectedAt` and never count as witnesses. Acceptance requires full code coverage, correct expectations and at least one witness per target.

## Exercise pack

[Three seconds before zero](../src/data/tasks/integer-division/task.json) checks the unique integer q satisfying `3q ≤ x < 3(q + 1)`. The reference is a mathematical contract. The Python snippet independently illustrates it. Integer C division and storing a floating-point quotient back in an int both truncate in this domain. Each passes 134/201. Subtracting one for all negative inputs passes 168/201. Checking the sign of the remainder passes 201/201.

[Across the origin](../src/data/tasks/integer-division/transfer.json) changes the interval width to 5 and the context to grid coordinates. Java floor division and Rust Euclidean division each satisfy this positive-divisor contract. Either can be submitted. The two reviews require fresh evidence.

## Add a task

1. Create a manifest alongside the exercise data. Supply localized text, existing concept IDs, a finite domain, public examples, candidate snippets and the IDs of faulty targets.
2. Register a trusted adapter using [createJudge](../src/services/judge.ts). Provide a mathematical oracle and a pure function per candidate. Register the judge in [the catalog](../src/data/tasks/index.ts). The app and CLI pick it up there.
3. Add a known passing submission and regression tests for boundary failures. Run `npm test` and `npm run build`. The test suite also exercises an unrelated square function to guard against division-specific engine assumptions.

The app runs bounded TypeScript adapters. It never evaluates user code. Only the repository's [native parity tests](../tests/native.test.mjs) execute the trusted snippets, using Python 3, a C11 compiler, a JDK (17+) and rustc. They compare every result against the browser adapter or oracle. Missing toolchains skip their own tests locally and fail CI. Review fixture changes as executable code before testing them.

This is a public practice environment. Fixtures, expected behavior and tests are inspectable. Arbitrary uploads, private contest cases, autonomous model calls and evaluation of untrusted code are outside this release.
