// 처음에는 컴퓨터 설정을 따르고, 고른 뒤에는 기억한다. 그리기 전에 정해야 깜박이지 않아 따로 둔다.
(() => {
  let saved = null;
  try { saved = localStorage.getItem('harness-theme'); } catch { /* 저장을 막은 브라우저 */ }
  document.documentElement.dataset.theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
})();
