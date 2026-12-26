import { useEffect, useRef, useState } from 'react';
import { LAYER_NAMES, LAYER_ORDER } from '@/data/constants';
import { judges } from '@/data/tasks';
import type { Judge } from '@/services/judge';
import { loadSubmissions, saveSubmission } from '@/services/storage';
import { useUIStore } from '@/store/uiStore';
import { useUserStore } from '@/store/userStore';
import type { InputError, Observation, Submission, TestCase, Verdict } from '@/types/task';
import { t } from '@/utils/i18n';
import { shuffle } from '@/utils/shuffle';
import './JudgeLab.css';

const errors: Record<InputError, [string, string]> = {
  task: ['题目版本已更改，请刷新。', 'Task version changed. Reload the page.'],
  revision: ['请选择候选实现。', 'Select an implementation.'],
  count: ['请检查用例数量。', 'Check the number of cases.'],
  pair: ['请输入有效的整数对。', 'Enter a pair of safe integers.'],
  duplicate: ['每个输入只能出现一次。', 'Each input can appear only once.'],
  range: ['输入超出题目范围。', 'Input is outside the task domain.'],
};

function describe(row: Observation, zh: boolean) {
  return 'x = ' + row.input + (zh ? '，预期 ' : ', expected ') + row.expected +
    (zh ? '，实际 ' : ', actual ') + row.actual;
}

function restore(judge: Judge) {
  const request = loadSubmissions()[judge.task.id];
  if (!request) return;
  const verdict = judge.submit(request);
  if (!('error' in verdict)) return { request, verdict };
}

function Exercise({ judge, next }: { judge: Judge; next?: () => void }) {
  const { task } = judge;
  const { min, max } = task.domain;
  const lang = useUserStore(s => s.profile.ui_language);
  const zh = lang === 'zh';
  const [saved] = useState(() => restore(judge));
  const [candidates] = useState(() => shuffle(task.candidates));
  const [revision, setRevision] = useState(saved?.request.revision ?? candidates[0].id);
  const [probe, setProbe] = useState<Observation>();
  const [rows, setRows] = useState(() =>
    saved?.request.cases.map(([x, q]) => [String(x), String(q)]) ?? [['', '']]);
  const [verdict, setVerdict] = useState<Verdict | undefined>(saved?.verdict);
  const [error, setError] = useState<InputError>();
  const failure = verdict?.code.smallestFailure;

  function edit(updated: string[][]) {
    setRows(updated);
    setVerdict(undefined);
    setError(undefined);
  }

  function submit() {
    const request: Submission = {
      taskId: task.id, version: task.version, revision,
      cases: rows.map(([x, q]): TestCase => [Number(x), Number(q)]),
    };
    const result = judge.submit(request);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setVerdict(result);
    if (!saveSubmission(request)) useUIStore.getState().addToast(t('save_failed', lang), 'error');
  }

  return (
    <article className="oj-task">
      <h2>{task.title[lang]}</h2>
      <p>{task.prompt[lang]}</p>
      <div className="oj-contract">
        <code>{task.contract}</code>
        <code>{min} ≤ x ≤ {max}</code>
        <span>{zh ? '样例' : 'Examples'}　{task.examples.map(pair => pair.join(' → ')).join('  ·  ')}</span>
      </div>
      <div className="oj-columns">
        <section>
          <h3>{zh ? '01　选择要交付的实现' : '01　Choose an implementation'}</h3>
          <p>{zh ? '试跑一个输入，观察所选代码的结果。' : 'Probe the selected code with one input.'}</p>
          <div role="radiogroup" aria-label={zh ? '候选实现' : 'Candidates'}>
            {candidates.map(c => (
              <label className="oj-candidate" key={c.id}>
                <input type="radio" name={task.id} value={c.id} checked={revision === c.id}
                  onChange={() => { setRevision(c.id); setProbe(undefined); edit(rows); }} />
                <span><small>{c.language.toUpperCase()}　/　{c.id}</small><code>{c.code}</code></span>
              </label>
            ))}
          </div>
          <form className="oj-probe" onSubmit={e => {
            e.preventDefault();
            setProbe(judge.probe(revision, Number(new FormData(e.currentTarget).get('x'))));
          }}>
            <label>x <input type="number" name="x" min={min} max={max} required
              defaultValue={task.examples[0]?.[0] ?? min} onChange={() => setProbe(undefined)} /></label>
            <button className="btn-secondary">{zh ? '试跑' : 'Probe'}</button>
          </form>
          <div role="status">{probe && (probe.passed ? '✓ ' : '✗ ') + describe(probe, zh)}</div>
        </section>

        <section>
          <h3>{zh ? '02　提交反例' : '02　Supply counterexamples'}</h3>
          <p>{zh ? '为下列每个错误实现至少找一个反例，填入正确的预期值。' :
            'Catch each faulty implementation below with at least one correctly predicted test.'}</p>
          <div className="oj-targets">
            {task.reviewTargets.map(id => {
              const hits = verdict?.review.witnesses[id];
              return <code key={id}>{id}{hits && (hits.length ? ' ✓ x = ' + hits.join(', ') : ' ✗')}</code>;
            })}
          </div>
          <form onSubmit={e => { e.preventDefault(); submit(); }}>
            <div className="oj-row"><span>{zh ? '输入 x' : 'Input x'}</span>
              <span>{zh ? '预期 q' : 'Expected q'}</span></div>
            {rows.map((row, i) => (
              <div className="oj-row" key={i}>
                {row.map((value, j) => (
                  <input key={j} required type="number" value={value}
                    aria-label={(j ? 'q ' : 'x ') + (i + 1)}
                    min={j ? Number.MIN_SAFE_INTEGER : min} max={j ? Number.MAX_SAFE_INTEGER : max}
                    onChange={e => edit(rows.map((pair, index) => index === i
                      ? pair.map((field, col) => col === j ? e.target.value : field) : pair))} />
                ))}
                <button type="button" className="btn-secondary" disabled={rows.length === 1}
                  aria-label={(zh ? '删除用例 ' : 'Remove test ') + (i + 1)}
                  onClick={() => edit(rows.filter((_, index) => index !== i))}>×</button>
              </div>
            ))}
            <div className="oj-actions">
              <button type="button" className="btn-secondary" disabled={rows.length >= task.maxCases}
                onClick={() => edit([...rows, ['', '']])}>
                {zh ? '+ 添加用例' : '+ Add test'} ({rows.length}/{task.maxCases})
              </button>
              <button className="btn-primary">{zh ? '提交判题' : 'Submit'}</button>
            </div>
          </form>
          {error && <p role="alert">{errors[error][zh ? 0 : 1]}</p>}
          <div aria-live="polite">
            {verdict && <div className="oj-verdict" data-pass={verdict.accepted}>
              <strong>{verdict.accepted ? (zh ? '通过' : 'Accepted') : (zh ? '未通过' : 'Try again')}</strong>
              <div>{zh ? '代码' : 'Code'}　{verdict.code.passed}/{verdict.code.total}
                 {' · '}{zh ? '反例' : 'Review'} {verdict.review.passed ? '✓' : '✗'}</div>
              {failure && <div>{describe(failure, zh)}</div>}
              {verdict.review.invalidExpectedAt.length > 0 && <div>
                {zh ? '预期值错误，x = ' : 'Wrong expectation at x = '}{verdict.review.invalidExpectedAt.join(', ')}
              </div>}
              {!verdict.review.passed && <div>{zh ? '检查预期值并覆盖上方标 ✗ 的实现。' :
                'Check the predictions and cover each target marked ✗.'}</div>}
              {verdict.accepted && <div>{task.explanation[lang]}</div>}
              {verdict.accepted && next && <button className="btn-primary" onClick={next}>
                {zh ? '下一题 · 跨语言迁移 →' : 'Next · Transfer →'}
              </button>}
            </div>}
          </div>
        </section>
      </div>
      <p className="oj-note">{zh ? '本地判题使用预设实现。每题只保留最后一次提交，独立于测验掌握度。' :
        'Local judging uses preset implementations. Only the last submission per task is stored, separately from quiz mastery.'}</p>
    </article>
  );
}

export default function JudgeLab() {
  const lang = useUserStore(s => s.profile.ui_language);
  const [index, setIndex] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.parentElement?.scrollTo({ top: 0 }); }, [index]);
  return (
    <div className="oj-lab" ref={top}>
      <div className="oj-layers">
        {LAYER_ORDER.map(layer => <span key={layer} aria-current={layer === 'semantic' ? 'step' : undefined}>
          {LAYER_NAMES[layer][lang]}
        </span>)}
      </div>
      <nav aria-label={t('oj_lab', lang)}>
        {judges.map(({ task }, i) => <button key={task.id} aria-pressed={index === i}
          onClick={() => setIndex(i)}>{i + 1}　{task.title[lang]}</button>)}
      </nav>
      {judges.map((judge, i) => <div key={judge.task.id} hidden={index !== i}>
        <Exercise judge={judge} next={i + 1 < judges.length ? () => setIndex(i + 1) : undefined} />
      </div>)}
    </div>
  );
}
