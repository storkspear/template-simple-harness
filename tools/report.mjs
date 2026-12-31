// 보고서와 기획서를 만들고 검사한다. 만들기: node tools/report.mjs new <종류> "<이름>" --by <팀원 id>   다 쓴 뒤: node tools/report.mjs check <파일>
import { create, finish, Refused } from './lib/report.mjs';
import { KINDS, kindName } from './lib/kinds.mjs';

const USAGE = `쓰는 법
  node tools/report.mjs new <종류> "<이름>" --by <팀원 id 또는 direct> [--item "<화면이나 엔드포인트>"]… [--domain "<도메인>" --item …]…
  node tools/report.mjs check "<파일>"
종류
${Object.keys(KINDS).map((id) => `  ${id.padEnd(20)}${kindName(id)}`).join('\n')}`;

function options(args) {
  const o = { words: [], groups: [] };
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (!a.startsWith('--')) { o.words.push(a); continue; }
    const value = args[++i];
    if (!['--by', '--item', '--domain'].includes(a) || !value?.trim()) throw new Refused(USAGE);
    if (a === '--by') o.by = value;
    else if (a === '--domain') o.groups.push({ name: value, items: [] });
    else {
      if (!o.groups.length) o.groups.push({ name: '', items: [] });
      o.groups.at(-1).items.push(value);
    }
  }
  if (o.groups.length > 1 && !o.groups[0].name) throw new Refused('--domain 을 쓰면 첫 --item 보다 앞에 적습니다');
  return o;
}

try {
  const [command, ...rest] = process.argv.slice(2);
  const { words, groups, by } = options(rest);
  if (command === 'new' && words.length === 2) {
    const r = create({ kind: words[0], name: words[1], by, groups });
    console.log(`만들었습니다: ${r.file}
${r.label} · ${r.team} · ${r.author}
${r.line}번째 줄(<body>)부터 읽고 견본 글을 모두 바꿉니다. 그 위는 고치지 않습니다.
빼면 안 되는 블록: ${r.need}

${r.guide}

다 쓰면: node "${process.argv[1]}" check "${r.file}"`);
  } else if (command === 'check' && words.length === 1) {
    const r = finish(words[0]);
    if (r.problems.length) throw new Refused(`고칠 것 ${r.problems.length}개. 파일은 그대로 두었습니다.\n- ${r.problems.join('\n- ')}`);
    console.log(`다 됐습니다: ${r.file}\n${r.title} (${Math.round(r.size / 1024)}KB, 파일 하나로 열립니다)`);
  } else throw new Refused(USAGE);
} catch (e) {
  console.error(e instanceof Refused ? e.message : `멈춤: ${e.message}`);
  process.exitCode = 1;
}
