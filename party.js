/**
 * 미리 듣기 파티 장면 (12/10 시안, B안 "작은 생일 파티" + 말풍선)
 * - 12/10 승지 요청: 재생 바 아래 대화창 → LP 왼쪽 고양이의 말풍선으로 바꿔 포스터 비율(9:16) 확보
 * - LP 뒤 배경에 픽셀 장면을 코드로 그림 (외부 그림 없음 → 저작권 걱정 없음)
 * - 마스코트: 파티 모자 쓴 고양이 (시안용 임시 캐릭터)
 * - 30초 흐름: 촛불 하나씩 켜기(0~10초) → 리듬 타기 + 음표(10~25초) → 촛불 끄기(25~27.5초) → 색종이(27.5~30초)
 * - 시간은 오디오 재생 위치 기준이라 일시 정지하면 장면도 멈춤
 * - 미리 듣기 길이가 30초가 아니어도 비율로 맞춤
 */
(() => {
  const S = 3; // 픽셀 1칸 = 화면 3px
  const PAL = {
    k: '#120808', // 외곽선
    c: '#f6dcae', // 크림
    s: '#d9b88a', // 크림 그림자
    h: '#c79b68', // 금빛
    w: '#8a2b2b', // 와인
    y: '#fff3d6', // 밝은 크림
    t: '#f6dcae', // 케이크 크림
    g: '#e8b45a', // 금빛 점
  };

  // 고양이 (20×17): 머리 12줄(0~11) + 몸 5줄(12~16). 머리를 크게 해서 작아도 고양이로 보이게
  // 모자는 따로 그려서 들썩이거나 던질 수 있게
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
  const HEAD = 12;
  // 촛불 끌 때: 입을 동그랗게
  const CAT_BLOW = CAT.map((r, i) => (i === 8 ? 'kccccccckcckccccccck' : i === 9 ? 'kcccccccckkcccccccck' : r));
  const HAT = [
    '    y    ',
    '   kyk   ',
    '   khk   ',
    '  khwhk  ',
    '  kwhwk  ',
    ' khhwhhk ',
    ' kwwhwwk ',
    'khhhhhhhk',
  ];
  const HAT_X = 6;               // 머리 위 가운데
  const HAT_Y = 3 - HAT.length + 1; // 모자 아랫단이 머리 윗줄(3번 줄)에 걸치게
  const CAKE = [
    '  kkkkkkkkkkkkkk  ',
    ' kttttttttttttttk ',
    ' kttttttttttttttk ',
    ' ktwttwtttwttwttk ',
    ' kwwwwwwwwwwwwwwk ',
    ' kwwgwwwwgwwwwgwk ',
    ' kwwwwwwwwwwwwwwk ',
    ' kwwwwwwwwwwwwwwk ',
    'kkkkkkkkkkkkkkkkkk',
    'kssssssssssssssssk',
    ' kkkkkkkkkkkkkkkk ',
  ];
  const CANDLE_X = [4, 7, 10, 13];
  const NOTE = [
    '..cc.',
    '..c.c',
    '..c..',
    'ccc..',
    'ccc..',
  ];

  function blit(ctx, rows, x, y, flip = false) {
    for (let j = 0; j < rows.length; j++) {
      const r = rows[j];
      for (let i = 0; i < r.length; i++) {
        const ch = r[flip ? r.length - 1 - i : i];
        if (ch === ' ' || ch === '.') continue;
        ctx.fillStyle = PAL[ch];
        ctx.fillRect(x + i, y + j, 1, 1);
      }
    }
  }
  const px = (ctx, color, x, y, w = 1, h = 1) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  // 같은 값이면 늘 같은 난수 (매 프레임 위치가 튀지 않게)
  const rand = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

  /** 30초 기준 시간 T로 지금 단계 계산 */
  function phaseOf(T, started) {
    if (!started) return 'idle';
    if (T < 10) return 'light';
    if (T < 25) return 'groove';
    if (T < 27.5) return 'blow';
    return 'party';
  }
  function litCount(phase, T) {
    if (phase === 'idle') return 0;
    if (phase === 'light') return Math.min(4, Math.floor(T / 2) + 1);
    if (phase === 'groove') return 4;
    if (phase === 'blow') return Math.max(0, 4 - (Math.floor((T - 25) / 0.5) + 1));
    return 0;
  }

  /**
   * @param {HTMLElement} hero 포스터 요소
   * @param {{ state: () => {t:number, dur:number, playing:boolean, started:boolean, preview:(boolean|null)}, lines: () => object }} opt
   */
  function mount(hero, opt) {
    const box = hero.querySelector('.party');
    const stage = hero.querySelector('.lp-stage');
    const canvas = box?.querySelector('canvas');
    const bubble = hero.querySelector('.bubble');
    const lineEl = bubble?.querySelector('.bubble-line');
    const nextEl = bubble?.querySelector('.bubble-next');
    if (!canvas || !stage) return { refresh() {}, destroy() {} };
    const ctx = canvas.getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let lastText = null;

    function size() {
      const W = Math.max(1, Math.round(box.clientWidth / S));
      const H = Math.max(1, Math.round(box.clientHeight / S));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      return { W, H };
    }

    function draw() {
      const { W, H } = size();
      const st = opt.state();
      const dur = st.dur > 0 ? st.dur : 30;
      const T = Math.min(30, (st.t / dur) * 30);
      // 미리 듣기 없는 곡: 촛불 켠 채로 멈춘 축하 장면
      const phase = st.preview === false ? 'still' : phaseOf(T, st.started);
      const now = reduced ? 0 : performance.now();

      // 위치 계산: LP(무대) 자리와, 포스터 밖으로 잘리지 않는 범위
      const cb = canvas.getBoundingClientRect();
      const sb = stage.getBoundingClientRect();
      const pb = hero.getBoundingClientRect();
      const k = cb.width / W || S;
      const cx = (sb.left + sb.width / 2 - cb.left) / k;
      const cy = (sb.top + sb.height / 2 - cb.top) / k;
      const R = sb.width / 2 / k;
      const vx0 = Math.max(0, Math.ceil((pb.left - cb.left) / k));
      const vx1 = Math.min(W, Math.floor((pb.right - cb.left) / k));
      const ground = Math.round(cy + R);

      ctx.clearRect(0, 0, W, H);

      // 1) 가랜드: 위쪽 양옆에서 램프 쪽으로 처진 줄 + 삼각 깃발
      const sway = phase === 'groove' || phase === 'party' ? Math.sin(now / 300) : 0;
      const flagColors = [PAL.w, PAL.h, PAL.c];
      [[vx0, cx - 10], [vx1, cx + 10]].forEach(([x0, x1], side) => {
        const y0 = 3; const y1 = 6; const sag = 7;
        const n = Math.abs(x1 - x0);
        const dir = Math.sign(x1 - x0);
        for (let i = 0; i <= n; i++) {
          const u = i / n;
          const y = y0 + (y1 - y0) * u + sag * 4 * u * (1 - u);
          px(ctx, 'rgba(199,155,104,.8)', x0 + dir * i, y);
          if (i % 7 === 3 && i < n - 2) {
            const c = flagColors[(Math.floor(i / 7) + side) % 3];
            const dx = Math.round(sway * (u * (1 - u)) * 2);
            const fx = x0 + dir * i - 2 + dx;
            const fy = Math.round(y) + 1;
            px(ctx, c, fx, fy, 5, 2); px(ctx, c, fx + 1, fy + 2, 3, 2); px(ctx, c, fx + 2, fy + 4, 1, 1);
          }
        }
      });

      // 2) 반짝이: 위쪽 빈 곳에서 천천히 깜빡임
      for (let i = 0; i < 6; i++) {
        const sx = vx0 + 4 + rand(i + 1) * (vx1 - vx0 - 8);
        const sy = 12 + rand(i + 11) * Math.max(4, cy - R - 16);
        if (Math.abs(sx - cx) < 12) continue; // 램프 빛 기둥은 피함
        const on = reduced ? i % 2 === 0 : Math.sin(now / 500 + i * 1.7) > 0.2;
        if (!on) continue;
        px(ctx, PAL.y, sx, sy); px(ctx, 'rgba(255,243,214,.5)', sx - 1, sy); px(ctx, 'rgba(255,243,214,.5)', sx + 1, sy);
        px(ctx, 'rgba(255,243,214,.5)', sx, sy - 1); px(ctx, 'rgba(255,243,214,.5)', sx, sy + 1);
      }

      // 3) 케이크 (오른쪽 아래) + 촛불
      const cakeX = Math.round(vx1 - 3 - CAKE[0].length);
      const cakeY = ground - CAKE.length;
      const lit = phase === 'still' ? 4 : litCount(phase, T);
      if (lit > 0) { // 촛불 빛 번짐
        const g = ctx.createRadialGradient(cakeX + 9, cakeY - 4, 0, cakeX + 9, cakeY - 4, 16);
        g.addColorStop(0, `rgba(255,200,120,${0.12 * lit})`);
        g.addColorStop(1, 'rgba(255,200,120,0)');
        ctx.fillStyle = g; ctx.fillRect(cakeX - 8, cakeY - 20, 36, 36);
      }
      blit(ctx, CAKE, cakeX, cakeY);
      CANDLE_X.forEach((x, i) => {
        const X = cakeX + x;
        px(ctx, PAL.h, X, cakeY - 3, 1, 3); // 초
        px(ctx, PAL.k, X, cakeY - 4);       // 심지
        const on = i < lit;
        if (on) {
          const flick = reduced ? 0 : Math.floor(now / 140 + i) % 2;
          px(ctx, '#ffd27a', X, cakeY - 6, 1, 2);
          px(ctx, '#ff9a3c', X + (flick ? 1 : -1), cakeY - 5);
          px(ctx, '#fff3d6', X, cakeY - 5);
        } else if (phase === 'blow' && i >= lit) { // 막 꺼진 초: 연기 한 줄
          const up = ((T - 25) * 6) % 4;
          px(ctx, 'rgba(246,220,174,.45)', X, cakeY - 6 - up);
        }
      });

      // 4) 마스코트 (왼쪽 아래)
      const mx = Math.round(vx0 + 3);
      const baseY = ground - CAT.length;
      let my = baseY;
      let headDx = 0; let hatLift = 0; let sprite = CAT;
      if (phase === 'light' && !reduced) headDx = Math.floor(now / 700) % 2 ? 1 : 0;
      if (phase === 'groove' && !reduced) {
        const beat = Math.floor(now / 380) % 4; // 까딱까딱
        headDx = [0, 1, 0, -1][beat];
        my -= beat === 0 ? 1 : 0;
      }
      if (phase === 'blow') sprite = CAT_BLOW;
      if (phase === 'party') { // 신나서 폴짝 + 모자 던지기
        const p = T - 27.5;
        my -= reduced ? 2 : Math.round(Math.abs(Math.sin(p * 5)) * 3);
        hatLift = Math.round(Math.min(10, p * 8));
      }
      // 몸은 고정, 머리만 좌우로
      blit(ctx, sprite.slice(HEAD), mx, my + HEAD);
      blit(ctx, sprite.slice(0, HEAD), mx + headDx, my);
      blit(ctx, HAT, mx + HAT_X + headDx, my + HAT_Y - hatLift);

      // 5) 촛불 끄는 바람: 마스코트 입에서 케이크 쪽으로
      if (phase === 'blow') {
        const p = (T - 25) / 2.5;
        for (let i = 0; i < 3; i++) {
          const q = (p * 1.6 + i * 0.18) % 1;
          const wx = mx + 20 + (cakeX - mx - 18) * q;
          const wy = my + 14 + Math.sin(q * 9 + i) * 2; // 말풍선 아래로 지나가게
          px(ctx, 'rgba(246,220,174,.7)', wx, wy, 2, 1);
        }
      }

      // 6) 음표: LP 양옆에서 피어올라 사라짐
      if (phase === 'groove' || (reduced && phase === 'groove')) {
        for (let i = 0; i < 6; i++) {
          const born = 10 + i * 2.4;
          const age = (T - born) % (2.4 * 6);
          if (T < born || age > 3) continue;
          const left = i % 2 === 0;
          const nx = (left ? vx0 + 6 : vx1 - 11) + Math.sin(age * 3 + i) * 2;
          const ny = cy - 4 - age * 7;
          ctx.globalAlpha = Math.max(0, 1 - age / 3);
          blit(ctx, NOTE, Math.round(nx), Math.round(ny));
          ctx.globalAlpha = 1;
        }
      }

      // 7) 색종이: 마지막 2.5초
      if (phase === 'party') {
        const p = T - 27.5;
        const colors = [PAL.h, PAL.c, PAL.w, '#e8b45a', PAL.y];
        for (let i = 0; i < 46; i++) {
          const x = vx0 + rand(i) * (vx1 - vx0) + Math.sin(p * 4 + i) * 2;
          const y = -6 - rand(i + 50) * 24 + p * (22 + rand(i + 99) * 18);
          if (y > ground) continue;
          px(ctx, colors[i % colors.length], x, y, rand(i + 7) > 0.5 ? 2 : 1, rand(i + 8) > 0.5 ? 1 : 2);
        }
      }

      // 8) 말풍선: 고양이 오른쪽(눈높이), 꼬리는 고양이 쪽. 케이크 앞까지만 넓어짐
      if (bubble) {
        const left = cb.left - sb.left + (mx + 21) * k + 8;
        const top = cb.top - sb.top + (baseY + 6) * k;
        const maxW = Math.max(110, (cakeX - mx - 21) * k - 16);
        bubble.style.left = `${Math.round(left)}px`;
        bubble.style.top = `${Math.round(top)}px`;
        bubble.style.maxWidth = `${Math.round(maxW)}px`;
      }

      // 9) 말풍선 글자: 시간에 맞춰 한 줄씩, 한 글자씩
      if (lineEl) {
        const L = opt.lines();
        let text; let start = 0;
        if (phase === 'still') text = L.noPreview;
        else if (phase === 'idle') text = st.preview === null ? L.finding : L.idle;
        else {
          // 0초 날짜 → 6초 가수·곡명 → 12초 국가·유형(설명 없으면 건너뜀) → 18초 같은 날 → 25초 촛불 → 27.5초 축하
          const seq = [[0, L.l1], [6, L.l2], [12, L.meta], [18, L.l3], [25, L.l4], [27.5, L.l5]];
          for (const [at, s] of seq) if (T >= at && s) { text = s; start = at; }
        }
        const chars = Array.from(text || '');
        const typed = phase === 'idle' || phase === 'still' || reduced
          ? chars.length
          : Math.min(chars.length, Math.floor(((T - start) / 30) * dur * 18) + 1);
        const shown = chars.slice(0, typed).join('');
        if (shown !== lastText) { lineEl.textContent = shown; lastText = shown; }
        if (nextEl) nextEl.hidden = typed < chars.length;
      }
    }

    function loop() {
      draw();
      raf = opt.state().playing && !reduced ? requestAnimationFrame(loop) : 0;
    }
    const onResize = () => { if (!raf) draw(); };
    addEventListener('resize', onResize);
    loop();
    return {
      refresh() { if (!raf) loop(); },
      destroy() { cancelAnimationFrame(raf); raf = 0; removeEventListener('resize', onResize); },
    };
  }

  window.Party = { mount };
})();
