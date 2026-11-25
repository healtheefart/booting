#!/usr/bin/env node
// 작업자 브랜치의 계획에 보안 검토 절·커밋 순서·누락 판정이 있는지 확인하는 기계 게이트(Node 내장만).
// 사용: node scripts/harness/security-gate.mjs [--root <경로>] [--base <ref>] [--final] [--pr]
// 종료: 0 통과·건너뜀, 1 문제(조회 실패 포함, 닫힌 쪽), 2 인자 오류.
// 산출물이 있는지만 본다. 내용이 충분한지는 security-reviewer와 사람이 본다.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ghJson, run } from './lib/exec.mjs';
import { plain, section, table } from './lib/md.mjs';

const REVIEW_COLUMNS = ['위험', '공격 시나리오', '대응', '위치', '검증 테스트'];
const STAGE_HEADER = /^\*\*단계:\*\*[ \t]*(M\d+)[ \t]*\r?$/m;

/** `m<N>/…` 브랜치면 `**단계:** M<N>` 머리를 가진 계획 파일 경로, 아니면 null. */
export function planForBranch(branch, plansDir) {
  const m = /^m(\d+)\//.exec(branch);
  if (!m || !existsSync(plansDir)) return null;
  const want = `M${m[1]}`;
  for (const f of readdirSync(plansDir).sort()) {
    if (!f.endsWith('.md')) continue;
    const head = STAGE_HEADER.exec(readFileSync(join(plansDir, f), 'utf8'));
    if (head && head[1] === want) return join(plansDir, f);
  }
  return null;
}

function reviewProblems(planText) {
  const sec = section(planText, '보안 검토');
  if (sec === null) return ['계획에 `## 보안 검토` 절이 없습니다'];
  const t = table(sec);
  const header = t.header.map(plain);
  const missing = REVIEW_COLUMNS.filter((c) => !header.some((h) => h.includes(c)));
  if (missing.length) return [`\`## 보안 검토\` 표에 열이 없습니다: ${missing.join(', ')}`];
  if (!t.rows.length) return ['`## 보안 검토` 표에 행이 없습니다(보완할 것이 없어도 "기존" 행을 남깁니다)'];
  return [];
}

function orderProblems(planText, commits) {
  const stage = STAGE_HEADER.exec(planText)?.[1]?.toLowerCase();
  const subject = stage ? `docs(${stage}): 보안 검토 반영` : null;
  const isReview = (s) => (subject ? s.trim() === subject : /^docs\(m\d+\): 보안 검토 반영$/.test(s.trim()));
  const review = commits.findIndex(isReview);
  if (review < 0) return [`\`${subject ?? 'docs(m<N>): 보안 검토 반영'}\` 커밋이 없습니다`];
  const feat = commits.findIndex((s) => /^feat[(:!]/.test(s));
  if (feat >= 0 && feat < review) return ['보안 검토 반영 커밋이 첫 `feat(` 커밋보다 뒤에 있습니다'];
  return [];
}

function confirmProblems(planText, final) {
  const sec = section(planText, '보안 확인');
  if (sec === null) return final ? ['계획에 `## 보안 확인` 절이 없습니다(최종 확인 필요)'] : [];
  const t = table(sec);
  const col = t.header.map(plain).findIndex((h) => h.includes('판정'));
  if (col < 0) return ['`## 보안 확인` 표에 `판정` 열이 없습니다'];
  if (!t.rows.length) return ['`## 보안 확인` 표에 행이 없습니다'];
  const problems = [];
  t.rows.forEach((row, i) => {
    const v = plain(row[col] ?? '');
    const label = `\`## 보안 확인\` ${i + 1}번째 행`;
    if (v.startsWith('미룸')) {
      if (!/^미룸\s*[:：]\s*\S/.test(v)) problems.push(`${label}: 미룸에는 \`미룸: <사유>\` 형식의 사유가 필요합니다`);
    } else if (v.includes('누락')) problems.push(`${label}: 판정이 누락입니다(고치거나 \`미룸: <사유>\`로 남깁니다)`);
    else if (!v.includes('구현됨')) problems.push(`${label}: 판정이 비었거나 알 수 없습니다(구현됨, 미룸: <사유>)`);
  });
  return problems;
}

function prProblems(prBody) {
  return section(prBody, '보안') === null ? ['PR 본문에 `## 보안` 절이 없습니다'] : [];
}

/** 문제 목록(빈 배열이면 통과). */
export function checkSecurity({ planText, commits, prBody, final, retro }) {
  const problems = [...reviewProblems(planText)];
  if (!retro) problems.push(...orderProblems(planText, commits));
  problems.push(...confirmProblems(planText, final));
  if (prBody !== undefined) problems.push(...prProblems(prBody));
  return problems;
}

function parseArgs(argv) {
  const o = { root: process.cwd(), base: 'origin/main', final: false, pr: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--final') o.final = true;
    else if (a === '--pr') o.pr = true;
    else if (a === '--root' || a === '--base') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${a} 값이 필요합니다`);
      o[a.slice(2)] = v;
    } else throw new Error(`알 수 없는 인자: ${a}`);
  }
  o.root = resolve(o.root);
  return o;
}

const defaultDeps = {
  runner: run,
  out: (s) => process.stdout.write(s),
  err: (s) => process.stderr.write(s),
};

export function main(argv = process.argv.slice(2), deps = {}) {
  const { runner, out, err } = { ...defaultDeps, ...deps };
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    err(`${e.message}\n`);
    return 2;
  }
  const fail = (problems) => {
    for (const p of problems) err(`security-gate: ${p}\n`);
    return 1;
  };
  try {
    const b = runner('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: opts.root });
    const branch = (b.stdout || '').trim();
    if (b.status !== 0 || !branch) throw new Error('git 현재 브랜치 조회 실패');

    const isWorker = /^m\d+\//.test(branch);
    const isFix = branch.startsWith('fix/');
    if (!isWorker && !isFix) {
      out(`건너뜀 security-gate (작업 브랜치 아님: ${branch})\n`);
      return 0;
    }

    let prBody;
    if (opts.pr)
      prBody = ghJson(['pr', 'view', '--json', 'body'], (c, a) => runner(c, a, { cwd: opts.root })).body ?? '';

    if (isFix) {
      const problems = prBody === undefined ? [] : prProblems(prBody);
      if (problems.length) return fail(problems);
      out('통과 security-gate\n');
      return 0;
    }

    const planPath = planForBranch(branch, join(opts.root, 'docs', 'superpowers', 'plans'));
    if (!planPath) return fail([`브랜치 ${branch}의 \`**단계:** M<N>\` 계획 파일을 찾지 못했습니다`]);
    const planText = readFileSync(planPath, 'utf8');

    const l = runner('git', ['log', '--reverse', '--format=%s', `${opts.base}..HEAD`], { cwd: opts.root });
    if (l.status !== 0) {
      throw new Error(`git log ${opts.base}..HEAD 실패: ${(l.stderr || '').trim().split(/\r?\n/)[0]}`);
    }
    const commits = l.stdout.split(/\r?\n/).filter(Boolean);

    const problems = checkSecurity({
      planText,
      commits,
      prBody,
      final: opts.final,
      retro: /^m\d+\/retro-/.test(branch),
    });
    if (problems.length) return fail(problems);
    out('통과 security-gate\n');
    return 0;
  } catch (e) {
    err(`security-gate 실패: ${e.message}\n`);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();
