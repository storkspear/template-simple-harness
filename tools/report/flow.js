// 단계 도해의 자동 재생. 이 파일이 없어도 단계 버튼은 돈다. 움직임을 줄여 달라고 한 컴퓨터에서는 저절로 재생하지 않는다.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  for (const fl of document.querySelectorAll('.fl[data-n]')) {
    const radios = [...fl.querySelectorAll('.fl-pick .fl-radio')]
    if (radios.length < 2) continue
    const ms = Number(fl.dataset.play) || 0
    const prev = fl.querySelector('[data-go="-1"]')
    const next = fl.querySelector('[data-go="1"]')
    let timer = 0

    const cur = () => Math.max(0, radios.findIndex((r) => r.checked))
    const sync = () => {
      const k = cur()
      if (prev) prev.disabled = k === 0
      if (next) next.disabled = k === radios.length - 1
    }
    const go = (k) => {
      const r = radios[Math.max(0, Math.min(radios.length - 1, k))]
      r.checked = true
      sync()
    }
    const stop = () => {
      clearTimeout(timer)
      timer = 0
      fl.classList.remove('is-playing')
    }
    const tick = () => {
      if (cur() >= radios.length - 1) return stop()
      go(cur() + 1)
      timer = setTimeout(tick, ms)
    }
    const play = (from) => {
      stop()
      if (!ms) return
      if (from != null) go(from)
      else if (cur() >= radios.length - 1) go(0)
      fl.classList.add('is-playing')
      timer = setTimeout(tick, ms)
    }

    fl.classList.add('is-live')
    sync()
    /* 사람이 고르면(클릭·키보드) 자동 재생을 멈춥니다. 스크립트가 바꾼 checked 는 change 를 내지 않습니다 */
    fl.addEventListener('change', (e) => { if (e.target.classList?.contains('fl-radio')) { stop(); sync() } })
    fl.querySelector('[data-act="replay"]')?.addEventListener('click', () => play(0))
    fl.querySelector('[data-act="pause"]')?.addEventListener('click', () => (timer ? stop() : play()))
    prev?.addEventListener('click', () => { stop(); go(cur() - 1) })
    next?.addEventListener('click', () => { stop(); go(cur() + 1) })

    if (!ms || reduce.matches || !('IntersectionObserver' in window)) continue
    /* 처음 화면에 반 넘게 들어왔을 때 한 번만 */
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return
      io.disconnect()
      if (cur() === 0) play()
    }, { threshold: 0.5 })
    io.observe(fl)
  }
})()
