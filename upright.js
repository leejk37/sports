/* upright.js — 세로 거치 (2026-12-02, 행잉에서 먼저 만든 것을 공통으로)
 *  스포츠실 태블릿은 화면 자동 회전을 꺼 두어, 세워 놓아도 화면은 가로 그대로 → 카메라 영상과 글자가 옆으로 누움.
 *  이 파일 하나로:
 *   ① 중력 센서(devicemotion)로 태블릿을 세운 것을 알아채고(기본 '자동')
 *   ② 카메라 영상을 돌려 사람이 바로 선 영상을 앱에 넘김 (getUserMedia를 감싸 돌린 영상 스트림을 돌려줌 → 판정·그리기 코드는 그대로)
 *   ③ 화면(body) 전체를 90° 돌려 그리고, 앱의 세로 화면 CSS(@media orientation:portrait)가 켜지게 함 → 카메라 위·메뉴 아래
 *   ④ 터치 좌표(clientX/Y)·getBoundingClientRect도 돌린 화면 기준으로 바꿔, 구역·선 끌기가 그대로 맞음
 *  쓰는 법: 측정 앱 <head>의 camfit.js 다음에  <script src="../upright.js"></script>  (행잉은 자체 기능이 있어 붙이지 않음)
 *  설정: 머리줄 '↻' 단추 — 자동 → ①(태블릿 왼쪽 끝이 위) → ②(오른쪽 끝이 위) → 가로 고정. 세로일 때 '🔃' = 카메라 위아래 바꾸기.
 *        태블릿에 기억(앱 공통) spRot · spCamFlip-90 · spCamFlip90, 주소 ?rot=auto|-90|90|0
 *  돌림이 바뀌면 화면을 새로 불러옴(카메라를 다시 켜야 해서) */
(function () {
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  const q = new URLSearchParams(location.search).get('rot');
  if (q != null) LS.set('spRot', q === 'auto' ? 'auto' : String(Number(q) || 0));
  const pref = (() => { const v = LS.get('spRot'); return v == null || v === 'auto' ? 'auto' : (Number(v) === 90 || Number(v) === -90 ? Number(v) : 0); })();
  const flipKey = r => 'spCamFlip' + r;
  const camFlip = r => LS.get(flipKey(r)) !== '0';   // 기본은 뒤집음 (스포츠실 태블릿에서 확인, 행잉과 같음)

  /* ---------- 중력 센서: 위쪽이 화면 왼쪽이면 −90(①), 오른쪽이면 90(②), 화면 위쪽이면 0 ---------- */
  function upWant(e) {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null || g.y == null) return null;
    const a = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
    const ux = g.x * Math.cos(a) - g.y * Math.sin(a), uy = g.x * Math.sin(a) + g.y * Math.cos(a);
    if (Math.abs(ux) > 6 && Math.abs(ux) > Math.abs(uy) * 1.5) return ux < 0 ? -90 : 90;
    if (Math.abs(uy) > 6 && Math.abs(uy) > Math.abs(ux) * 1.5) return 0;
    return null;   // 눕혀 둠 등
  }

  // 자동으로 돌림이 바뀌어 새로 불러온 경우: 그 방향으로 바로 시작 (센서가 늦어 다시 바뀌는 일 막음)
  const carried = (() => { try { const v = sessionStorage.getItem('spRotNext'); sessionStorage.removeItem('spRotNext'); return v == null ? null : Number(v); } catch (e) { return null; } })();
  let ROT = pref === 'auto' ? ([0, 90, -90].includes(carried) ? carried : null) : pref;   // null = 아직 모름 (센서 기다림)
  let resolveReady;
  const ready = new Promise(r => { resolveReady = r; });
  function decide(r) { if (ROT == null) { ROT = r; apply(); } resolveReady(ROT); }
  if (ROT != null) decide(ROT);
  else setTimeout(() => decide(0), 1000);   // 센서가 없거나(컴퓨터) 늦으면 가로

  let cand = null, since = 0;
  addEventListener('devicemotion', e => {
    if (pref !== 'auto') return;
    const w = upWant(e);
    if (w == null) return;
    if (ROT == null) { decide(w); return; }
    if (w === ROT) { cand = null; return; }
    const now = performance.now();
    if (cand !== w) { cand = w; since = now; return; }
    if (now - since > 1500) {   // 1.5초 넘게 다른 방향 → 그 방향으로 새로 불러옴
      cand = null;
      try { sessionStorage.setItem('spRotNext', String(w)); } catch (e) {}
      location.reload();
    }
  });

  /* ---------- 카메라: 돌린 영상 스트림 ---------- */
  const md = navigator.mediaDevices;
  if (md && md.getUserMedia) {
    const orig = md.getUserMedia.bind(md);
    md.getUserMedia = async function (c) {
      const rot = await ready;
      if (!rot || !c || !c.video) return orig(c);
      const v = typeof c.video === 'object' ? { ...c.video } : {};
      // 앱이 세로 크기를 달라고 했으면 가로로 바꿔 요청 (센서는 가로, 돌려서 세로로 만듦)
      const W = v.width, H = v.height, num = x => typeof x === 'object' ? (x.ideal ?? x.exact ?? x.max) : x;
      if (num(W) && num(H) && num(W) < num(H)) { v.width = H; v.height = W; }
      const raw = await orig({ ...c, video: v });
      try { await window.spWiden?.(raw, false); } catch (e) {}
      return rotatedStream(raw, rot);
    };
  }
  async function rotatedStream(raw, rot) {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.setAttribute('playsinline', '');
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    (document.body || document.documentElement).appendChild(v);
    v.srcObject = raw;
    await v.play();
    const cv = document.createElement('canvas'), x = cv.getContext('2d');
    const leftTop = (rot === -90) !== camFlip(rot);   // 영상 왼쪽을 위로(아니면 오른쪽을 위로)
    let alive = true;
    const draw = () => {
      if (!alive) return;
      const w = v.videoWidth, h = v.videoHeight;
      if (w) {
        if (cv.width !== h || cv.height !== w) { cv.width = h; cv.height = w; }
        x.save();
        if (leftTop) { x.translate(h, 0); x.rotate(Math.PI / 2); } else { x.translate(0, w); x.rotate(-Math.PI / 2); }
        x.drawImage(v, 0, 0, w, h);
        x.restore();
      }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(draw); else setTimeout(draw, 33);
    };
    draw();
    const out = cv.captureStream(30), t = out.getVideoTracks()[0], stop = t.stop.bind(t);
    t.stop = () => { alive = false; raw.getTracks().forEach(r => r.stop()); v.remove(); stop(); };
    return out;
  }

  /* ---------- 화면 돌리기 ---------- */
  function apply() {
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', apply, { once: true }); return; }
    addButtons();
    if (!ROT) return;
    swapCss();
    const html = document.documentElement, b = document.body;
    html.classList.add('sp-rot');
    const st = document.createElement('style');
    st.textContent = 'html.sp-rot,html.sp-rot body{overflow:hidden}' +
      'html.sp-rot body{position:fixed;top:0;left:0;margin:0;transform-origin:0 0}';
    document.head.appendChild(st);
    const fit = () => {
      const W = innerWidth, H = innerHeight;
      b.style.width = H + 'px'; b.style.height = W + 'px';
      b.style.transform = ROT === -90 ? `translateY(${H}px) rotate(-90deg)` : `translateX(${W}px) rotate(90deg)`;
    };
    fit(); addEventListener('resize', fit);
    patchCoords();
  }
  // 앱 CSS: 세로/가로 @media를 서로 바꾸고, 화면 높이·너비 단위(vh·vw)도 서로 바꿈 (돌린 화면에서는 높이 = 화면 너비)
  function swapCss() {
    const swapMedia = t => t.replace(/portrait|landscape/g, m => m === 'portrait' ? 'landscape' : 'portrait');
    const swapUnit = s => s.replace(/(\d)(d|s|l)?v([hw])\b/g, (m, d, p, u) => d + 'v' + (u === 'h' ? 'w' : 'h'));
    const walk = rules => {
      for (const r of Array.from(rules)) {
        if (r.media && r.cssRules) {   // @media
          const t = r.media.mediaText, n = swapMedia(t);
          if (n !== t) { try { r.media.mediaText = n; } catch (e) {} }
          walk(r.cssRules);
        } else if (r.style) {
          for (const p of Array.from(r.style)) {
            const val = r.style.getPropertyValue(p);
            if (/\dv[hw]|\d[dsl]v[hw]/.test(val)) r.style.setProperty(p, swapUnit(val), r.style.getPropertyPriority(p));
          }
        }
      }
    };
    for (const s of Array.from(document.styleSheets)) { try { walk(s.cssRules); } catch (e) { /* 다른 사이트 글꼴 CSS 등 */ } }
  }
  // 터치·마우스 좌표와 요소 위치를 '돌린 화면 안' 기준으로 (앱의 끌기 계산이 그대로 맞게)
  function patchCoords() {
    const toLocal = (sx, sy) => ROT === -90 ? [innerHeight - sy, sx] : [sy, innerWidth - sx];
    const wrap = (proto, kx, ky) => {
      const dx = Object.getOwnPropertyDescriptor(proto, kx), dy = Object.getOwnPropertyDescriptor(proto, ky);
      if (!dx || !dy || !dx.get || !dy.get) return;
      Object.defineProperty(proto, kx, { configurable: true, get() { return toLocal(dx.get.call(this), dy.get.call(this))[0]; } });
      Object.defineProperty(proto, ky, { configurable: true, get() { return toLocal(dx.get.call(this), dy.get.call(this))[1]; } });
    };
    wrap(MouseEvent.prototype, 'clientX', 'clientY');
    wrap(MouseEvent.prototype, 'pageX', 'pageY');
    if (window.Touch) { wrap(Touch.prototype, 'clientX', 'clientY'); wrap(Touch.prototype, 'pageX', 'pageY'); }
    const gb = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      const r = gb.call(this);
      const [x1, y1] = toLocal(r.left, r.top), [x2, y2] = toLocal(r.right, r.bottom);
      return new DOMRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    };
  }

  /* ---------- 머리줄 단추 ---------- */
  function addButtons() {
    if (document.getElementById('spRotBtn')) return;
    const host = document.querySelector('header');
    if (!host) return;
    const mk = (id, text, title) => {
      const b = document.createElement('button');
      b.id = id; b.type = 'button'; b.textContent = text; b.title = title;
      b.style.cssText = 'font:inherit;font-size:14px;font-weight:700;padding:6px 10px;border-radius:8px;cursor:pointer;' +
        'border:1.5px solid rgba(255,255,255,.75);background:transparent;color:#fff;white-space:nowrap';
      host.appendChild(b); return b;
    };
    const n = ROT === -90 ? ' ①' : ROT === 90 ? ' ②' : '';
    const rb = mk('spRotBtn', pref === 'auto' ? '↻ 자동' + n : n ? '↻ 세로' + n : '↻ 가로',
      '세로 거치 — 자동: 태블릿을 세우면 저절로 · 누르면 ①·②·가로 고정');
    rb.onclick = () => {
      const next = pref === 'auto' ? -90 : pref === -90 ? 90 : pref === 90 ? 0 : 'auto';
      LS.set('spRot', String(next)); location.reload();
    };
    if (ROT) {
      const fb = mk('spFlipBtn', '🔃', '카메라 영상이 거꾸로면 눌러요');
      fb.onclick = () => { LS.set(flipKey(ROT), camFlip(ROT) ? '0' : '1'); location.reload(); };
    }
  }
})();
