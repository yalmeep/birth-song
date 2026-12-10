/**
 * 로딩 화면 (12/10, 지수): 곡을 찾는 동안 보여 주는 픽셀 장면
 * - 입력 화면과 결과 화면을 나누면서 그 사이에 들어갈 화면
 * - 턴테이블 위 LP가 돌고, 옆에서 파티 고양이가 고개를 까딱이며 음표가 올라감 (외부 그림 없이 코드로 그림)
 * - 아래 문구는 몇 초마다 바뀌고, 픽셀 블록이 차례로 켜짐
 * - 별도 화면이 아니라 입력 아래에 붙어서, 금방 끝나면 잠깐 보였다 바로 결과로 넘어감
 *
 * 사용법: LoadingScreen.show(읽어 줄 글, [문구들], 안내) / LoadingScreen.hide()
 */
(() => {
  const W = 96, H = 60;           // 캔버스 픽셀 수 (CSS로 키워서 보여 줌)
  const MSG_MS = 2400;
  const PAL = {
    k: '#120808', // 외곽선
    c: '#f6dcae', // 크림
    s: '#d9b88a', // 크림 그림자
    h: '#c79b68', // 금빛
    w: '#8a2b2b', // 와인
    y: '#fff3d6', // 밝은 크림
    g: '#e8b45a', // 금빛 점
    d: '#5a2a1c', // 나무
    v: '#1c0f0c', // LP
    r: '#2f1a15', // LP 홈
  };

  // 파티 장면과 같은 고양이 (20×17)
  const CAT = [
    '  kk            kk  ',
    ' kcck          kcck ',
    ' kcwck        kcwck ',
    ' kccckkkkkkkkkkccck ',
    'kcccccccccccccccccck',
    'kcccccccccccccccccck',
    'kcccckkcccccckkcccck',
    'kcccckkcccccckkcccck',
    'kcccccccckkcccccccck',
    'kcccccccccccccccccck',
    ' kcccccccccccccccck ',
    '  kkcccccccccccckk  ',
    '   kcccccccccccck   ',
    '  kcccccccccccccck  ',
    '  kcssccccccccssck  ',
    '  kcccccccccccccck  ',
    '   kkkkkkkkkkkkkk   ',
  ];
  const CAT_BLINK = CAT.map((r, i) => (i === 6 ? 'kcccccccccccccccccck' : i === 7 ? 'kcccckkcccccckkcccck' : r));
  const NOTE = ['..cc.', '..c.c', '..c..', 'ccc..', 'ccc..'];

  const el = document.getElementById('loading');
  if (!el) { window.LoadingScreen = { show() {}, hide() {} }; return; }
  const canvas = el.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const srEl = el.querySelector('#loading-sr');
  const msgEl = el.querySelector('.loading-msg-text');
  const tipEl = el.querySelector('.loading-tip');
  canvas.width = W; canvas.height = H;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let raf = 0, msgTimer = 0, msgs = [], msgIdx = 0;
  const notes = [];
  let lastNote = 0;

  const px = (c, x, y, w = 1, h = 1) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  function sprite(rows, x, y) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== ' ' && ch !== '.') px(PAL[ch], x + i, y + j); }));
  }
  function disc(cx, cy, r, c) {
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.round(Math.sqrt(Math.max(0, (r + 0.5) ** 2 - dy * dy)));
      px(c, cx - half, cy + dy, half * 2 + 1, 1);
    }
  }
  function ring(cx, cy, r, c) {
    for (let a = 0; a < 360; a += 4) {
      const rad = (a * Math.PI) / 180;
      px(c, cx + Math.round(Math.cos(rad) * r), cy + Math.round(Math.sin(rad) * r));
    }
  }

  function draw(now) {
    const t = reduced ? 0 : now;
    ctx.clearRect(0, 0, W, H);
    const ground = 53;

    // 바닥 그림자
    px('rgba(0,0,0,.35)', 12, ground, 52, 2);
    px('rgba(0,0,0,.35)', 72, ground, 18, 2);

    // 턴테이블 몸통
    px(PAL.k, 9, 37, 58, 16);
    px(PAL.d, 10, 38, 56, 14);
    px(PAL.h, 10, 38, 56, 1);
    px(PAL.k, 12, 52, 4, 2); px(PAL.k, 60, 52, 4, 2);       // 다리
    px(PAL.g, 58, 46, 2, 2); px(PAL.c, 62, 46, 2, 2);       // 버튼

    // LP
    const cx = 34, cy = 33, R = 19;
    disc(cx, cy, R + 1, PAL.k);
    disc(cx, cy, R, PAL.v);
    ring(cx, cy, 16, PAL.r);
    ring(cx, cy, 13, PAL.r);
    ring(cx, cy, 10, PAL.r);
    // 빛 반사: 45도씩 돌아가서 LP가 도는 것처럼
    const step = Math.floor(t / 90) % 8;
    const ang = (step * Math.PI) / 4;
    for (let r = 8; r <= R - 1; r++) {
      for (const da of [-0.12, 0, 0.12]) {
        px('rgba(246,220,174,.28)', cx + Math.round(Math.cos(ang + da) * r), cy + Math.round(Math.sin(ang + da) * r));
        px('rgba(246,220,174,.12)', cx + Math.round(Math.cos(ang + Math.PI + da) * r), cy + Math.round(Math.sin(ang + Math.PI + da) * r));
      }
    }
    // 가운데 라벨 (와인) + 도는 표시
    disc(cx, cy, 6, PAL.w);
    ring(cx, cy, 6, PAL.h);
    px(PAL.c, cx + Math.round(Math.cos(ang) * 3), cy + Math.round(Math.sin(ang) * 3), 2, 2);
    px(PAL.y, cx, cy);

    // 톤암: 몸통에 선 기둥 + 돌아가는 축 + 팔
    px(PAL.k, 58, 20, 5, 18);
    px(PAL.h, 59, 20, 3, 17);
    px(PAL.s, 61, 20, 1, 17);
    disc(60, 17, 3, PAL.k);
    disc(60, 17, 2, PAL.h);
    for (let i = 0; i <= 12; i++) px(PAL.h, 59 - i, 19 + Math.round(i * 0.85));
    px(PAL.k, 45, 29, 4, 3); px(PAL.c, 46, 30, 2, 1);

    // 고양이: 박자마다 고개를 1칸 까딱, 가끔 눈 깜빡
    const beat = Math.floor(t / 420) % 2;
    const blink = !reduced && t % 2600 < 140;
    const rows = blink ? CAT_BLINK : CAT;
    const catX = 72, catY = ground - CAT.length;
    sprite(rows.slice(12), catX, catY + 12);           // 몸
    sprite(rows.slice(0, 12), catX + (beat ? 1 : 0), catY + (beat ? 1 : 0)); // 머리
    // 고양이 볼
    px('#e8998a', catX + 3 + (beat ? 1 : 0), catY + 9 + (beat ? 1 : 0), 2, 1);
    px('#e8998a', catX + 15 + (beat ? 1 : 0), catY + 9 + (beat ? 1 : 0), 2, 1);

    // 음표: LP에서 올라감
    if (!reduced && now - lastNote > 650) {
      lastNote = now;
      notes.push({ x: 40 + Math.random() * 16, y: 14, life: 1 });
    }
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      n.y -= 0.18; n.life -= 0.012;
      if (n.life <= 0) { notes.splice(i, 1); continue; }
      ctx.globalAlpha = n.life;
      sprite(NOTE, n.x + Math.round(Math.sin(n.y / 3)), n.y);
      ctx.globalAlpha = 1;
    }

    raf = requestAnimationFrame(draw);
  }

  function nextMsg() {
    if (!msgs.length) return;
    msgEl.textContent = msgs[msgIdx % msgs.length];
    msgIdx++;
  }

  function show(srText, messages, tip) {
    srEl.textContent = srText || '';
    tipEl.textContent = tip || '';
    const changed = JSON.stringify(messages) !== JSON.stringify(msgs);
    msgs = messages || [];
    if (!el.hidden) { if (changed) { msgIdx = 0; nextMsg(); } return; } // 이미 보이는 중이면 글자만 바꿈 (언어 전환)
    el.hidden = false;
    msgIdx = 0; nextMsg();
    clearInterval(msgTimer);
    msgTimer = setInterval(nextMsg, MSG_MS);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  }

  function hide() {
    if (el.hidden) return;
    el.hidden = true;
    srEl.textContent = '';
    clearInterval(msgTimer);
    cancelAnimationFrame(raf);
    notes.length = 0;
  }

  window.LoadingScreen = { show, hide };
})();
