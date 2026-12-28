// harness/ 를 고친 뒤 부른다: core.md 의 표를 다시 쓰고, 설치되어 있으면 에이전트 파일과 스킬을 맞춘다.
import { sync } from './lib/files.mjs';

try {
  const r = sync();
  for (const n of r.notes) console.log(`알림: ${n}`);
  console.log(r.installed ? `맞췄습니다: 크루원 ${r.agents}명 (${r.claude})` : 'core.md 의 표만 고쳤습니다. 아직 설치 전입니다: node tools/install.mjs');
} catch (e) {
  console.error(`멈춤: ${e.message}`);
  process.exitCode = 1;
}
