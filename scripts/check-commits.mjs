// Conventional Commits 형식 검사.
// 사용법: node scripts/check-commits.mjs <base> <head>
// base..head 범위의 새 커밋만 검사하므로, 규칙 도입 이전의 커밋은 실패하지 않는다.
import { execFileSync } from 'node:child_process';

const TYPES = ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert'];
const PATTERN = new RegExp(`^(${TYPES.join('|')})!?: \\S.*`);
// git이 자동으로 만드는 메시지는 예외로 둔다.
const AUTO = [/^Merge /, /^Revert "/];

const [base, head = 'HEAD'] = process.argv.slice(2);
const ZERO = /^0+$/;

function isCommit(ref) {
  try {
    execFileSync('git', ['cat-file', '-e', `${ref}^{commit}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

let range;
if (!base || ZERO.test(base)) {
  // 새 브랜치 push: 최근 커밋 하나만 검사한다.
  range = ['-1', head];
} else if (!isCommit(base)) {
  // 히스토리를 다시 쓴 뒤의 push처럼 base가 더 이상 없으면 head의 전체 히스토리를 검사한다.
  range = [head];
} else {
  range = [`${base}..${head}`];
}

let out;
try {
  out = execFileSync('git', ['log', '--format=%H%x09%s', ...range], { encoding: 'utf8' });
} catch {
  console.error(`커밋 범위를 읽을 수 없습니다: ${range.join(' ')}`);
  process.exit(1);
}

const lines = out.split('\n').filter(Boolean);
const bad = [];
for (const line of lines) {
  const [hash, subject] = line.split('\t');
  if (AUTO.some((r) => r.test(subject))) continue;
  if (!PATTERN.test(subject)) bad.push(`${hash.slice(0, 7)} ${subject}`);
}

if (bad.length) {
  console.error('Conventional Commits 형식이 아닌 커밋이 있습니다.');
  console.error('형식: <type>: <설명>  예: feat: 인터랙티브 기타 지판 구현. type 뒤에 괄호 범위를 붙이지 않습니다.');
  console.error(`허용 type: ${TYPES.join(', ')}`);
  for (const b of bad) console.error(`  ${b}`);
  process.exit(1);
}
console.log(`커밋 메시지 검사 통과 (${lines.length}개)`);
