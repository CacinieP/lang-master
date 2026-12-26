import { createJudge } from '../../../services/judge.ts';
import division from './task.json' with { type: 'json' };
import transfer from './transfer.json' with { type: 'json' };

// The oracle uses the mathematical interval. Native parity tests execute the
// manifest snippets independently of these bounded browser implementations.
export const divisionJudge = createJudge(division, {
  expected: x => Math.floor(x / 3),
  implementations: {
    port: x => Math.trunc(x / 3),
    float_store: x => Math.trunc(x / 3.0),
    patch1: x => Math.trunc(x / 3) - Number(x < 0),
    patch2: x => Math.trunc(x / 3) - Number(x % 3 < 0),
  },
});

export const transferJudge = createJudge(transfer, {
  expected: x => Math.floor(x / 5),
  implementations: {
    java_adjust: x => Math.trunc(x / 5) - Number(x < 0),
    rust_euclid: x => Math.trunc(x / 5) - Number(x % 5 < 0),
    rust_div: x => Math.trunc(x / 5),
    java_floor: x => Math.floor(x / 5),
  },
});
