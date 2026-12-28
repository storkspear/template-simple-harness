// 옮기기와 삭제가 어느 자리에서 끊겨도 다시 할 수 있는지. interrupt.test.mjs 와 나란히 돌게 따로 둔다. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { pass, snap } from './setup.mjs';
import { interrupted } from './interrupted.mjs';

test('상황 11: --move · 삭제가 어느 자리에서 끊겨도 다시 하면 되고, 삭제하면 원래와 같음', (t) => {
  const { x, b, load, clean } = interrupted(t, ['A']);
  for (let at = 1, done = false; !done; at++) {
    pass(x.run('install', b));
    done = x.run('uninstall', b, { load, env: { AT: String(at) } }).ok;
    if (at % 2) pass(x.run('install', b));
    pass(x.run('uninstall', b));
    assert.deepEqual(snap(x.home), clean, `삭제 ${at}번째`);
  }
});
