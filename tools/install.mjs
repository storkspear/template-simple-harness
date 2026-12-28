// 설치. 여러 번 불러도 결과가 같다. 다른 폴더에서 설치한 것을 이 폴더로 옮기려면 --move
if (Number(process.versions.node.split('.')[0]) < 18) {
  console.error(`멈춤: Node 18 이상이 필요합니다(지금 ${process.versions.node}). https://nodejs.org 에서 LTS 를 받으세요`);
  process.exit(1);
}
try {
  const { sync } = await import('./lib/files.mjs');
  const r = sync({ install: true, move: process.argv.includes('--move') });
  for (const n of r.notes) console.log(`알림: ${n}`);
  if (process.env.CLAUDE_CONFIG_DIR && !process.env.SIMPLE_HARNESS_HOME) console.log(`알림: CLAUDE_CONFIG_DIR 이 설정되어 있습니다. 이 하네스는 ${r.claude} 에 설치되므로, 그 변수를 쓰는 Claude Code 에서는 보이지 않습니다`);
  console.log(`설치했습니다: 팀원 ${r.agents}명 (${r.claude}). Claude Code 를 새로 켜면 쓸 수 있습니다`);
} catch (e) {
  console.error(`멈춤: ${e.message}`);
  process.exitCode = 1;
}
