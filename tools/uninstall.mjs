// 설치한 것만 지운다. 레포의 harness/ 는 그대로 둔다.
import { uninstall } from './lib/files.mjs';

try {
  const r = uninstall();
  console.log(r ? `지웠습니다: 파일 ${r.files}개, CLAUDE.md 의 한 줄 (${r.claude}). 레포 폴더는 그대로입니다` : '설치된 것이 없습니다');
} catch (e) {
  console.error(`멈춤: ${e.message}`);
  if (e.code) console.error('까닭을 없앤 뒤 node tools/uninstall.mjs 를 다시 실행하세요'); // 권한 오류처럼 지우다 멈춘 것
  process.exitCode = 1;
}
