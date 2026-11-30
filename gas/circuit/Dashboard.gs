/**
 * Dashboard.gs — 스마트스포츠실 큰 화면 현황판용 요약
 *  현황판(GitHub Pages …/sports/board/)이 JSONP로 action=dash 를 부르면 hubJsonp_(Hub.gs)가 dashSummary_()를 돌려줍니다.
 *  시트를 매번 다 읽지 않도록 60초 동안 캐시합니다.
 *
 *  보여 주는 것
 *   - 지금 운동 중 · 오늘 다녀간 인원 ('입퇴실' 탭 + 운동 기록 + 아침달리기)
 *     허브 공용 모드를 거치지 않은 학생(이 기기 모드, 운동 앱 직접 실행)도 빠지지 않도록
 *     오늘 운동 기록이 있으면 '다녀감', 최근 NOW_MIN분 안에 기록을 저장했으면 '지금 운동 중'으로 함께 셈
 *   - 종목별 오늘 누적 (운동별 탭 + 체력 기록장 '기록' 탭의 줄넘기·실내자전거)
 *   - 반별 참여율 (그 기간 입실했거나 운동·아침달리기 기록이 있는 학생 수 ÷ 반 인원, '학생명단'의 학생만)
 *     classesDay = 오늘 · classes = 이번 주(월~오늘) · classesMonth = 이번 달(1일~오늘)  (2026-11-09 오늘·이번 달 추가)
 *     classPeople = { day|week|month: { '4학년 해반': ['김*서', …] } } 막대에 마우스를 올리면 보이는 명단(이름 규칙은 축하 소식과 같음)
 *   - 오늘의 숫자 명단 statPeople = { pb: 개인 최고 · acc: 바른 자세(학생별·종목별 %) · streak: 3일 연속 } — [{ w: '4학년 해반', n: 이름, x: 덧붙임 }]
 *   - 학교 누적 거리 도전 2개 (START_DATE부터, 2026-11-09 나눔 — 트레드밀·로잉머신은 각자 카드에)
 *     distance    = 실내자전거 km, 목표 DISTANCE_GOAL_KM(10000) / 스크립트 속성 GOAL_KM · GOAL_NAME
 *     distanceRun = 아침달리기 km, 목표 RUN_GOAL_KM(500)       / 스크립트 속성 RUN_GOAL_KM · RUN_GOAL_NAME
 *   - 아침달리기 (운동장 NFC 기록대, MorningRun.gs): 오늘 누적 km·참여 인원, 반별 참여율, 축하 소식(처음 도전·개인 최고 = 더 빨리)
 *     '오늘 다녀간 인원'·'어제보다'·'3일 연속'에도 넣음 (2026-11-06). 스포츠실 밖 운동이라 '지금 운동 중'에는 넣지 않음
 *
 *  실내자전거는 '2026_인도어라이딩' 스프레드시트의 '2026' 시트에서 읽음
 *   스크립트 속성 RIDE_SHEET_ID 에 그 시트 주소의 /d/ 와 /edit 사이 글자를 넣어 둠 (저장소에는 올리지 않음)
 *   3번째 줄: 학년 | 반 | 번 | 이름 | 3 / 9 | 3 / 10 | … (날짜 칸), 4번째 줄부터 학생, 칸 값 = km
 *   RIDE_SHEET_ID가 없으면 체력 기록장 '기록' 탭의 실내자전거를 대신 씀
 *   - 축하 소식 (오늘 개인 최고 기록 · 처음 해 본 종목) — '4학년 해반 김응서 친구가…'. 이름은 선생님 열쇠(DASH_KEY)가 맞으면 그대로, 아니면 김*서
 *
 *  지난 날짜 보기: action=dash&date=2026-10-15 처럼 날짜를 주면 그날 기준으로 계산
 *   - 오늘(또는 date 없음): 60초 캐시, '지금 운동 중' 포함
 *   - 지난 날짜: 기록이 더 바뀌지 않으므로 6시간 캐시, '지금 운동 중'은 없음(null)
 *   - 반별 참여율은 그 주 월요일 ~ 그날, 거리 도전은 START_DATE ~ 그날
 *   - 오늘보다 뒤 날짜나 형식이 틀린 날짜는 오늘로 봄
 *
 *  다녀간 친구 명단(이름): 선생님 기기에서만
 *   - 스크립트 속성 DASH_KEY 에 비밀 열쇠를 넣어 둠 (저장소에는 올리지 않음)
 *   - 현황판 주소에 ?key=열쇠 를 한 번 붙여 열면 그 기기에 기억 → 요청에 key 가 붙으면 visitors 를 함께 보냄
 *   - 열쇠가 없거나 틀리면 이름은 절대 보내지 않음 (TV·학생 태블릿은 지금처럼 숫자만)
 */
const DASH = {
  TZ: 'Asia/Seoul',
  CACHE_SEC: 60,
  NOW_MIN: 15,                          // 운동 기록을 이 시간(분) 안에 저장했으면 '지금 운동 중'으로 봄 (이 기기 모드 대비)
  PAST_CACHE_SEC: 21600,                // 지난 날짜 캐시(6시간, CacheService 최대)
  START_DATE: '2026-10-01',             // 누적 거리 도전을 세기 시작한 날
  DISTANCE_GOAL_KM: 10000,              // 실내자전거 누적 거리 목표 (2026-12-01 5000→10000) (스크립트 속성 GOAL_KM 이 있으면 그 값)
  DISTANCE_GOAL_NAME: '',               // 제목 (스크립트 속성 GOAL_NAME 이 있으면 그 값, 없으면 '실내자전거 ○km 도전')
  RUN_GOAL_KM: 500,                     // 아침달리기 누적 거리 목표 (2026-12-01 200→500) (스크립트 속성 RUN_GOAL_KM 이 있으면 그 값)
  RUN_GOAL_NAME: '',                    // 제목 (스크립트 속성 RUN_GOAL_NAME 이 있으면 그 값, 없으면 '아침달리기 ○km 도전')
  FEED_MAX: 20,                 // 축하 소식 최대 개수(현황판에서 넘치면 위로 돌아감)
  RIDE_TABS: ['2026', '2026_저학년'],   // 인도어라이딩 시트에서 읽을 탭들 (없는 탭은 건너뜀)
  RIDE_HEAD_ROW: 3,                     // 날짜가 적힌 줄
  RIDE_YEAR: 2026
};

/* 운동별 탭 읽는 법: 날짜·이메일·값이 몇 번째 칸인지 (0부터)
 * acc: 정확도 = 정확(good 열) ÷ (good + bad 열들) / 플랭크는 버틴 시간 ÷ 전체 시간(total 열) — Rank.gs와 같음 */
const DASH_EX = [
  { key: 'squat',       name: '스쿼트',         sheet: '스쿼트',         email: 5, value: 7, unit: '회', sum: true, pbBy: 11, acc: { good: 7, bad: [8, 9] } },
  { key: 'lunge',       name: '런지',           sheet: '런지',           email: 5, value: 7, unit: '회', sum: true, pbBy: 6, acc: { good: 7, bad: [8, 9] } },
  { key: 'jumpingjack', name: '점핑잭',         sheet: '점핑잭',         email: 5, value: 7, unit: '회', sum: true, pbBy: 6, acc: { good: 7, bad: [8, 9] } },
  { key: 'highknee',    name: '하이니',         sheet: '하이니',         email: 5, value: 7, unit: '회', sum: true, pbBy: 6, acc: { good: 7, bad: [8] } },
  { key: 'legraise',    name: '레그레이즈',     sheet: '레그레이즈',     email: 5, value: 7, unit: '회', sum: true, pbBy: 6, acc: { good: 7, bad: [8, 9] } },
  { key: 'burpee',      name: '버피테스트',     sheet: '버피테스트',     email: 5, value: 7, unit: '회', sum: true, pbBy: 6, acc: { good: 7, bad: [8, 9] } },
  { key: 'curlup',      name: '윗몸말아올리기', sheet: '윗몸말아올리기', email: 5, value: 7, unit: '회', sum: true, pbBy: 6, acc: { good: 7, bad: [8, 9] } },
  { key: 'pushup',      name: '팔굽혀펴기',     sheet: '팔굽혀펴기',     email: 5, value: 8, unit: '회', sum: true, pbBy: 7, acc: { good: 8, bad: [9, 10] } },
  { key: 'plank',       name: '플랭크',         sheet: '플랭크',         email: 5, value: 8, unit: '초', sum: true, pbBy: null, decimals: 1, acc: { good: 8, total: 9 } },
  { key: 'hanging',     name: '행잉',           sheet: '행잉',           email: 5, value: 9, unit: '초', sum: true, pbBy: 6, decimals: 1 },
  { key: 'treadmill',   name: '트레드밀',       sheet: '트레드밀',       email: 5, value: 8, unit: 'km', sum: true, pbBy: null, decimals: 2, distance: true, noPb: true },
  { key: 'jumprope',    name: '줄넘기',         sheet: '줄넘기',         email: 5, value: 7, unit: '회', sum: true, pbBy: 6, mergeInto: 'rope' },
  { key: 'rowing',      name: '로잉머신',       sheet: '로잉머신',       email: 5, value: 9, unit: 'km', sum: true, pbBy: null, decimals: 2, distance: true, noPb: true }
];
/* 체력 기록장 '기록' 탭: 기록시각 | 날짜 | 이메일 | 이름 | 영역 | 항목코드 | 항목 | 값 | 단위 | 힘든정도 */
const DASH_LOG = [
  { key: 'rope', name: '줄넘기',     code: 'rope', unit: '회', decimals: 0 },
  { key: 'bike', name: '실내자전거', code: 'bike', unit: 'km', decimals: 1, distance: true }
];

function dashSummary_(dateParam, key) {
  const realToday = Utilities.formatDate(new Date(), DASH.TZ, 'yyyy-MM-dd');
  let target = String(dateParam || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target) || target > realToday) target = realToday;
  const past = target < realToday;

  const cache = CacheService.getScriptCache();
  const cacheKey = past ? 'dash_d13_' + target : 'dash_v13';
  let out = null;
  const hit = cache.get(cacheKey);
  if (hit) { try { out = JSON.parse(hit); } catch (e) {} }
  if (!out && past) out = dashArchiveGet_(target);       // 지난 날: 한 번 계산한 결과를 '현황판보관' 탭에서 바로 꺼냄
  if (!out) {
    out = dashBuild_(past ? target : null);
    if (past) dashArchivePut_(target, out, realToday);
  }
  if (!hit) { try { cache.put(cacheKey, JSON.stringify(out), past ? DASH.PAST_CACHE_SEC : DASH.CACHE_SEC); } catch (e) {} }
  // 이름 명단은 열쇠가 맞을 때만 내보냄
  const visitors = out.visitors, feedRaw = out.feedRaw, exPeopleRaw = out.exPeopleRaw, classPeopleRaw = out.classPeopleRaw, statPeopleRaw = out.statPeopleRaw;
  delete out.visitors; delete out.feedRaw; delete out.exPeopleRaw; delete out.classPeopleRaw; delete out.statPeopleRaw;
  let keyOk = false;
  if (key) {
    const real = PropertiesService.getScriptProperties().getProperty('DASH_KEY');
    keyOk = out.keyOk = !!real && String(key) === real;
    if (keyOk) out.visitors = visitors || [];
  }
  // 축하 소식 이름: '4학년 해반 김응서 친구가…' (열쇠 없으면 김*서)
  if (feedRaw) out.feed = feedRaw.map(f => f.tpl.replace('{who}', f.name ? ' ' + (keyOk ? f.name : dashMask_(f.name)) : ''));
  // 종목별 참여한 친구(현황판 종목 칸에 마우스를 올리면 보임) — 이름 규칙은 축하 소식과 같음
  if (exPeopleRaw) {
    out.exPeople = {};
    Object.keys(exPeopleRaw).forEach(k => out.exPeople[k] = exPeopleRaw[k].map(p => ({ w: p.w, n: keyOk ? p.n : dashMask_(p.n) })));
  }
  // 개인 최고 · 바른 자세 · 3일 연속 명단(숫자 칸에 마우스를 올리면 보임) — 이름 규칙은 같음
  if (statPeopleRaw) {
    out.statPeople = {};
    Object.keys(statPeopleRaw).forEach(k => out.statPeople[k] = statPeopleRaw[k].map(p => ({ w: p.w, n: keyOk ? p.n : dashMask_(p.n), x: p.x || '' })));
  }
  // 반별 참여한 친구(반별 참여율 막대에 마우스를 올리면 보임) — 번호 순, 이름 규칙은 같음
  if (classPeopleRaw) {
    out.classPeople = {};
    Object.keys(classPeopleRaw).forEach(per => {
      out.classPeople[per] = {};
      Object.keys(classPeopleRaw[per]).forEach(c => out.classPeople[per][c] = classPeopleRaw[per][c].map(n => keyOk ? n : dashMask_(n)));
    });
  }
  return out;
}

/** pastDay: 'yyyy-MM-dd'(지난 날짜) 또는 null(오늘·실시간) */
function dashBuild_(pastDay) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const now = new Date();
  const day = d => Utilities.formatDate(d, DASH.TZ, 'yyyy-MM-dd');
  const past = !!pastDay;
  const base = past ? new Date(pastDay + 'T12:00:00+09:00') : now;   // 기준 날짜(지난 날은 그날 정오)
  const today = day(base);                                            // 아래 코드에서 '오늘' = 기준 날짜
  const dow = Number(Utilities.formatDate(base, DASH.TZ, 'u'));      // 1=월 … 7=일
  const monday = day(new Date(base.getTime() - (dow - 1) * 864e5));
  const monthStart = today.slice(0, 8) + '01';                       // 이번 달 1일
  const asDay = v => v instanceof Date ? day(v) : String(v).trim().slice(0, 10);
  const num = v => { const x = Number(v); return isFinite(x) ? x : 0; };
  const roster = rosterMap_(ss);                                        // Main.gs: 아이디 → {grade, cls, no, name}
  const idOf = e => String(e || '').trim().toLowerCase().split('@')[0];
  const label = st => st && st.grade ? `${st.grade}학년 ${st.cls}반` : '교직원';

  // ---- 입퇴실: 지금 운동 중, 오늘 입실, 이번 주 반별 참여 ----
  const inNow = new Set(), inToday = new Set(), weekByClass = {}, dayByClass = {}, monthByClass = {};
  // 반별 참여: 그 날짜가 오늘·이번 주·이번 달에 들면 그 반 목록에 넣음
  const addClass = (d, id) => {
    if (d > today || d < monthStart && d < monday) return;
    const st = roster[id]; if (!st || !st.grade) return;
    const c = label(st), put = (m) => (m[c] = m[c] || new Set()).add(id);
    if (d === today) put(dayByClass);
    if (d >= monday) put(weekByClass);
    if (d >= monthStart) put(monthByClass);
  };
  // 날짜별로 다녀간 친구(입퇴실 + 운동 기록 + 아침달리기) — '어제보다'와 '연속 운동' 계산용, 기준일 포함 14일
  const since14 = day(new Date(base.getTime() - 13 * 864e5)), byDay = {};
  const seen = (d, id) => { if (d >= since14 && d <= today) (byDay[d] = byDay[d] || new Set()).add(id); };
  const visit = {};                                      // 아이디 → {첫 입실, 마지막 퇴실, 횟수, 지금 이용 중}
  const hm = v => v instanceof Date ? Utilities.formatDate(v, DASH.TZ, 'HH:mm') : String(v || '').trim().slice(0, 5).replace(/^(\d):/, '0$1:');
  const ck = ss.getSheetByName('입퇴실');
  if (ck) {
    ck.getDataRange().getValues().slice(1).forEach(r => {
      const d = asDay(r[0]), id = idOf(r[5]);
      if (!id) return;
      seen(d, id);
      if (d === today) {
        inToday.add(id);
        const using = !past && r[10] === '이용 중';
        if (using) inNow.add(id);
        const v = visit[id] || (visit[id] = { id, name: String(r[4] || '').trim(), first: '', last: '', n: 0, now: false });
        const a = hm(r[6]), b = hm(r[7]);
        v.n++; v.now = v.now || using;
        if (a && (!v.first || a < v.first)) v.first = a;
        if (b && /^\d\d:\d\d$/.test(b) && b > v.last) v.last = b;
      }
      addClass(d, id);
    });
  }
  // 운동 기록으로 본 활동: 아이디 → { first, last (ms) } — 아래 종목 탭을 읽으면서 채움
  const act = {};
  const addAct = (id, d, t) => {
    seen(d, id);
    addClass(d, id);
    if (d !== today || !t) return;
    const a = act[id] || (act[id] = { first: t, last: t });
    if (t < a.first) a.first = t;
    if (t > a.last) a.last = t;
  };

  // ---- 종목별 오늘 누적 · 누적 거리 · 축하 소식 ----
  const totals = [], feed = [], exSets = {};
  let allAccG = 0, allAccT = 0, pbCount = 0, firstCount = 0;   // 오늘 전체 정확도 · 개인 최고 갱신 수 · 처음 도전 수
  let distanceKm = 0;
  // 축하 소식: '{who}' 자리에 이름을 넣음(열쇠가 맞으면 실명, 아니면 가운데를 가림 — dashSummary_에서)
  const feedPush = (time, tpl, st) => feed.push({ t: time, tpl, name: st && st.name ? String(st.name) : '' });
  // 오늘의 숫자 명단: 개인 최고(무엇을) · 바른 자세(학생별 정확·전체)
  const pbList = [], accBy = {};

  DASH_EX.forEach(ex => {
    const sh = ss.getSheetByName(ex.sheet);
    let total = 0, people = new Set(), accG = 0, accT = 0;
    if (sh) {
      const rows = sh.getDataRange().getValues().slice(1);
      const best = {};                                   // 아이디|측정조건 → 오늘 전 최고
      const tried = new Set();                           // 오늘 전 해 본 아이디
      rows.forEach(r => {
        const d = asDay(r[0]); if (!d) return;
        const id = idOf(r[ex.email]); if (!id) return;
        const v = num(r[ex.value]);
        addAct(id, d, r[0] instanceof Date ? r[0].getTime() : 0);
        if (d === today) {
          total += v; people.add(id);
          if (ex.acc) {
            const g = num(r[ex.acc.good]), tt = ex.acc.total != null ? num(r[ex.acc.total]) : g + ex.acc.bad.reduce((t, c) => t + num(r[c]), 0);
            accG += g; accT += tt;
            const a = (accBy[id] = accBy[id] || {})[ex.name] || (accBy[id][ex.name] = { g: 0, t: 0 }); a.g += g; a.t += tt;
          }
        }
        if (d < today) {
          tried.add(id);
          const k = id + '|' + (ex.pbBy == null ? '' : r[ex.pbBy]);
          if (!(k in best) || v > best[k]) best[k] = v;
        }
      });
      // 오늘 기록 중 개인 최고 갱신 / 처음 해 본 종목
      const seenFirst = new Set();
      rows.forEach(r => {
        const d = asDay(r[0]); if (d !== today) return;
        const id = idOf(r[ex.email]); if (!id) return;
        const st = roster[id], v = num(r[ex.value]);
        const time = r[0] instanceof Date ? r[0].getTime() : 0;
        if (!tried.has(id) && !seenFirst.has(id)) {
          seenFirst.add(id); firstCount++;
          feedPush(time, `${label(st)}{who} 친구가 ${ex.name}에 처음 도전했어요`, st);
          return;
        }
        const k = id + '|' + (ex.pbBy == null ? '' : r[ex.pbBy]);
        if (!ex.noPb && k in best && v > best[k] && v > 0) {
          best[k] = v; pbCount++;
          feedPush(time, `${label(st)}{who} 친구가 ${ex.name} 개인 최고 ${dashFmt_(v, ex.decimals)}${ex.unit}!`, st);
          pbList.push({ id, x: `${ex.name} ${dashFmt_(v, ex.decimals)}${ex.unit}` });
        }
      });
    }
    exSets[ex.key] = { total, people };
    allAccG += accG; allAccT += accT;
    if (!ex.mergeInto) totals.push({ key: ex.key, name: ex.name, unit: ex.unit, value: dashRound_(total, ex.decimals), people: people.size,
      acc: ex.acc && accT > 0 ? Math.round(accG / accT * 100) : null });   // 그날 정확도(%)
  });

  // ---- 아침달리기 (MorningRun.gs) — 기록은 짧을수록 좋음 ----
  //  오늘 다녀간 친구·어제보다·3일 연속에는 넣고, 지금 운동 중에는 넣지 않음
  const mrun = { total: 0, people: new Set(), sinceKm: 0 };
  {
    const best = {}, tried = new Set(), firstSeen = new Set();
    morningRunRows_().sort((a, b) => a.d.localeCompare(b.d) || a.t - b.t).forEach(r => {
      if (r.d > today) return;
      if (r.d >= DASH.START_DATE) mrun.sinceKm += MRUN.KM;   // 아침달리기 거리 도전
      seen(r.d, r.id);                                     // 어제보다 · 3일 연속 계산에 포함
      const st = roster[r.id];
      addClass(r.d, r.id);
      if (r.d < today) {
        tried.add(r.id);
        if (!(r.id in best) || r.sec < best[r.id]) best[r.id] = r.sec;
        return;
      }
      mrun.total += MRUN.KM; mrun.people.add(r.id);
      // 오늘 다녀간 친구와 명단에 넣음 (시각 = 아침달리기 기록 시각)
      inToday.add(r.id);
      {
        const v = visit[r.id] || (visit[r.id] = { id: r.id, name: (st && st.name) || '', first: '', last: '', n: 0, now: false });
        const h = r.t ? Utilities.formatDate(new Date(r.t), DASH.TZ, 'HH:mm') : '';
        v.n++;
        if (h && (!v.first || h < v.first)) v.first = h;
        if (h && h > v.last) v.last = h;
      }
      if (!tried.has(r.id)) {
        if (!firstSeen.has(r.id)) { firstSeen.add(r.id); firstCount++; feedPush(r.t, `${label(st)}{who} 친구가 아침달리기에 처음 도전했어요`, st); }
        return;
      }
      if (r.sec < best[r.id]) {
        best[r.id] = r.sec; pbCount++;
        feedPush(r.t, `${label(st)}{who} 친구가 아침달리기 개인 최고 ${mrunFmt_(r.sec)}!`, st);
        pbList.push({ id: r.id, x: `아침달리기 ${mrunFmt_(r.sec)}` });
      }
    });
  }
  totals.push({ key: 'morningrun', name: '아침달리기', unit: 'km', value: dashRound_(mrun.total, 1), people: mrun.people.size, acc: null });

  const log = ss.getSheetByName('기록');
  const logTotals = {};
  DASH_LOG.forEach(it => logTotals[it.key] = { total: 0, people: new Set() });
  const ride = dashRide_(today);                         // 인도어라이딩 시트 (없으면 null)
  if (log) {
    log.getDataRange().getValues().slice(1).forEach(r => {
      const it = DASH_LOG.find(x => x.code === String(r[5])); if (!it) return;
      if (it.key === 'bike' && ride) return;               // 실내자전거는 인도어라이딩 시트로
      const d = asDay(r[1]), v = num(r[7]), id = idOf(r[2]);
      if (id) addAct(id, d, r[0] instanceof Date ? r[0].getTime() : 0);
      if (d === today) { logTotals[it.key].total += v; logTotals[it.key].people.add(id); }
      if (it.distance && d >= DASH.START_DATE && d <= today) distanceKm += v;
    });
  }
  if (ride) {
    logTotals.bike.total = ride.todayKm;
    logTotals.bike.people = { size: ride.todayPeople };
    distanceKm += ride.sinceKm;
  }
  // 카메라 줄넘기 앱('줄넘기' 탭) 기록을 체력 기록장 줄넘기와 합침
  DASH_EX.filter(ex => ex.mergeInto && exSets[ex.key]).forEach(ex => {
    const t = logTotals[ex.mergeInto]; if (!t) return;
    t.total += exSets[ex.key].total;
    exSets[ex.key].people.forEach(id => t.people.add(id));
  });
  // 종목별 참여한 친구 명단 (학년·반·번호 순)
  const personOf = id => { const st = roster[id] || {}; return { g: st.grade || '', c: st.cls || '', no: st.no || '', n: st.name || '' }; };
  const exPeopleRaw = {};
  const putPeople = (key, list) => {
    exPeopleRaw[key] = list.filter(p => p.n).sort((a, b) => (a.g === '') - (b.g === '') || String(a.g).localeCompare(String(b.g), 'ko', { numeric: true })
      || String(a.c).localeCompare(String(b.c), 'ko', { numeric: true }) || (Number(a.no) || 0) - (Number(b.no) || 0))
      .map(p => ({ w: p.g ? `${p.g}학년 ${p.c}반` : '교직원', n: p.n }));
  };
  DASH_EX.filter(ex => !ex.mergeInto && exSets[ex.key]).forEach(ex => putPeople(ex.key, [...exSets[ex.key].people].map(personOf)));
  DASH_LOG.forEach(it => {
    if (it.key === 'bike' && ride) putPeople('bike', ride.todayList);
    else putPeople(it.key, [...logTotals[it.key].people].filter(Boolean).map(personOf));
  });
  putPeople('morningrun', [...mrun.people].map(personOf));
  DASH_LOG.forEach(it => totals.push({
    key: it.key, name: it.name, unit: it.unit,
    value: dashRound_(logTotals[it.key].total, it.decimals), people: logTotals[it.key].people.size
  }));

  // ---- 입퇴실 + 운동 기록 합치기 ----
  const nowMs = now.getTime(), hmMs = t => Utilities.formatDate(new Date(t), DASH.TZ, 'HH:mm');
  Object.keys(act).forEach(id => {
    const a = act[id], st = roster[id] || {};
    inToday.add(id);
    const recent = !past && nowMs - a.last <= DASH.NOW_MIN * 60000;
    if (recent) inNow.add(id);
    const v = visit[id] || (visit[id] = { id, name: st.name || '', first: '', last: '', n: 1, now: false });
    const f = hmMs(a.first), l = hmMs(a.last);
    if (!v.first || f < v.first) v.first = f;
    if (l > v.last) v.last = l;
    v.now = v.now || recent;
  });
  const classSize = {};
  Object.values(roster).forEach(st => { if (st.grade) classSize[label(st)] = (classSize[label(st)] || 0) + 1; });
  const classRates = byClass => Object.keys(classSize).map(c => ({
    cls: c, size: classSize[c], came: byClass[c] ? byClass[c].size : 0
  })).map(x => Object.assign(x, { rate: x.size ? Math.round(x.came / x.size * 100) : 0 }))
    .sort((a, b) => b.rate - a.rate || a.cls.localeCompare(b.cls, 'ko'));
  const classes = classRates(weekByClass), classesDay = classRates(dayByClass), classesMonth = classRates(monthByClass);
  // 반별 참여한 친구 이름(번호 순) — dashSummary_가 이름 규칙(실명/가림)을 적용해 classPeople로 바꿈
  const classNames = byClass => {
    const o = {};
    Object.keys(byClass).forEach(c => o[c] = [...byClass[c]].map(id => roster[id] || {})
      .sort((a, b) => (Number(a.no) || 0) - (Number(b.no) || 0)).map(st => String(st.name || '')).filter(Boolean));
    return o;
  };
  const classPeopleRaw = { day: classNames(dayByClass), week: classNames(weekByClass), month: classNames(monthByClass) };

  // 어제(앞선 평일)와 비교 · 3일 연속(평일 기준, 오늘 포함) 운동한 친구
  byDay[today] = new Set([...(byDay[today] || []), ...inToday]);
  const prevWeekday = d => { let t = new Date(d + 'T12:00:00+09:00'); do { t = new Date(t.getTime() - 864e5); } while (Number(Utilities.formatDate(t, DASH.TZ, 'u')) >= 6); return day(t); };
  const p1 = prevWeekday(today), p2 = prevWeekday(p1);
  const prevIn = byDay[p1] ? byDay[p1].size : 0;
  const streakIds = [...inToday].filter(id => byDay[p1] && byDay[p1].has(id) && byDay[p2] && byDay[p2].has(id));
  const streak3 = streakIds.length;
  // 오늘의 숫자 명단 (학년·반·번호 순) — dashSummary_가 이름 규칙을 적용해 statPeople로 바꿈
  const stOrder = (a, b) => (a.g === '') - (b.g === '') || String(a.g).localeCompare(String(b.g), 'ko', { numeric: true })
    || String(a.c).localeCompare(String(b.c), 'ko', { numeric: true }) || (Number(a.no) || 0) - (Number(b.no) || 0);
  const stRow = (id, x) => { const st = roster[id] || {}; return { g: st.grade || '', c: st.cls || '', no: st.no || '', n: st.name || '', x }; };
  const stOut = list => list.filter(p => p.n).sort(stOrder).map(p => ({ w: p.g ? `${p.g}학년 ${p.c}반` : '교직원', n: p.n, x: p.x }));
  const statPeopleRaw = {
    pb: stOut(pbList.map(p => stRow(p.id, p.x))),
    acc: stOut(Object.keys(accBy).map(id => stRow(id, Object.keys(accBy[id]).filter(k => accBy[id][k].t > 0)       // 종목별: 스쿼트 92% · 플랭크 80%
      .map(k => `${k} ${Math.round(accBy[id][k].g / accBy[id][k].t * 100)}%`).join(' · '))).filter(p => p.x)),
    streak: stOut(streakIds.map(id => stRow(id, '')))
  };

  feed.sort((a, b) => b.t - a.t);
  return {
    ok: true,
    updated: Utilities.formatDate(now, DASH.TZ, 'HH:mm'),
    past, today, weekFrom: monday, monthFrom: monthStart,
    now: past ? null : inNow.size, todayIn: inToday.size,
    prevIn, prevDay: p1, streak3, pbCount, firstCount,
    accToday: allAccT > 0 ? Math.round(allAccG / allAccT * 100) : null,
    totals, classes, classesDay, classesMonth,
    distance: dashGoal_(dashRound_(distanceKm, 1)),         // 실내자전거
    distanceRun: dashRunGoal_(dashRound_(mrun.sinceKm, 1)),  // 아침달리기
    feedRaw: feed.slice(0, DASH.FEED_MAX).map(f => ({ tpl: f.tpl, name: f.name })),
    exPeopleRaw,                                           // dashSummary_가 이름 규칙(실명/가림)을 적용해 exPeople로 바꿈
    classPeopleRaw,                                        // dashSummary_가 classPeople로 바꿈
    statPeopleRaw,                                         // dashSummary_가 statPeople로 바꿈
    visitors: Object.values(visit).map(v => {             // dashSummary_가 열쇠 확인 후에만 내보냄
      const st = roster[v.id] || {};
      return {
        grade: st.grade || '', cls: st.cls || '', no: st.no || '',
        name: st.name || v.name || v.id,
        first: v.first, last: v.now ? '' : v.last, n: v.n, now: v.now
      };
    }).sort((a, b) => (a.grade === '') - (b.grade === '') || String(a.grade).localeCompare(String(b.grade), 'ko', { numeric: true })
      || String(a.cls).localeCompare(String(b.cls), 'ko', { numeric: true }) || (Number(a.no) || 0) - (Number(b.no) || 0))
  };
}

/** 인도어라이딩 '2026' 탭 → { todayKm, todayPeople, sinceKm(START_DATE부터) } 또는 null */
function dashRide_(today) {
  const id = rideSheetId_();   // Setup.gs: '설정' 시트 → 스크립트 속성
  if (!id) return null;
  try {
    const book = SpreadsheetApp.openById(id);
    const out = { todayKm: 0, todayPeople: 0, sinceKm: 0, todayList: [] };
    let found = false;
    DASH.RIDE_TABS.forEach(name => {
      const sh = book.getSheetByName(name); if (!sh) return;
      found = true;
      const rows = sh.getDataRange().getValues();
      const cols = rideDateCols_(rows[DASH.RIDE_HEAD_ROW - 1] || [], DASH.TZ, DASH.RIDE_YEAR);   // Stamp.gs
      rows.slice(DASH.RIDE_HEAD_ROW).forEach(r => {
        if (!String(r[3] || '').trim()) return;             // 이름 없는 줄(합계 등)은 건너뜀
        cols.forEach(({ c, d }) => {
          const v = Number(r[c]);
          if (!isFinite(v) || v <= 0) return;
          if (d === today) { out.todayKm += v; out.todayPeople++; out.todayList.push({ g: String(r[0] || '').trim(), c: String(r[1] || '').trim(), no: r[2], n: String(r[3] || '').trim() }); }
          if (d >= DASH.START_DATE && d <= today) out.sinceKm += v;
        });
      });
    });
    return found ? out : null;
  } catch (e) {
    return null;                                           // 권한·주소 문제면 '기록' 탭으로 대신
  }
}

/** 실내자전거 거리 목표: 스크립트 속성 GOAL_KM · GOAL_NAME 으로 바꿀 수 있음 (배포 다시 안 해도 1분 뒤 반영) */
function dashGoal_(km) {
  const pr = PropertiesService.getScriptProperties();
  const goal = Number(pr.getProperty('GOAL_KM')) || DASH.DISTANCE_GOAL_KM;
  const name = pr.getProperty('GOAL_NAME') || DASH.DISTANCE_GOAL_NAME || `실내자전거 ${goal.toLocaleString()}km 도전`;
  return { km, goal, name, from: DASH.START_DATE };
}
/** 아침달리기 거리 목표: 스크립트 속성 RUN_GOAL_KM · RUN_GOAL_NAME 으로 바꿀 수 있음 (배포 다시 안 해도 1분 뒤 반영) */
function dashRunGoal_(km) {
  const pr = PropertiesService.getScriptProperties();
  const goal = Number(pr.getProperty('RUN_GOAL_KM')) || DASH.RUN_GOAL_KM;
  const name = pr.getProperty('RUN_GOAL_NAME') || DASH.RUN_GOAL_NAME || `아침달리기 ${goal.toLocaleString()}km 도전`;
  return { km, goal, name, from: DASH.START_DATE };
}

function dashRound_(v, d) { const f = Math.pow(10, d || 0); return Math.round(v * f) / f; }
function dashFmt_(v, d) { return d ? Number(v).toFixed(d) : String(Math.round(v)); }

/** 편집기에서 실행해 결과 확인 */
function diagDashboard() {
  CacheService.getScriptCache().remove('dash_v13');
  Logger.log(JSON.stringify(dashSummary_(), null, 2));
}

/** 지난 날짜 확인: 어제 기준 결과 (캐시 지우고 새로 계산) */
function diagDashboardYesterday() {
  const y = Utilities.formatDate(new Date(Date.now() - 864e5), DASH.TZ, 'yyyy-MM-dd');
  CacheService.getScriptCache().remove('dash_d13_' + y);
  Logger.log(JSON.stringify(dashSummary_(y), null, 2));
}

/* ===== 지난 날 보관 =====
 * 지난 날짜 현황판은 계산에 약 8초(탭 13개 + 인도어라이딩 시트)가 걸리지만 결과는 더 바뀌지 않음.
 * 그래서 한 번 계산하면 숨긴 탭 '현황판보관'(A 날짜 · B 결과 JSON · C 만든 시각)에 남겨 두고 다음부터는 그 한 줄만 읽음.
 * 이틀 이상 지난 날만 보관(어제 기록은 자전거 입력·18시 퇴실 정리 등으로 아직 바뀔 수 있음).
 * 지난 기록을 시트에서 고쳤다면 편집기에서 clearDashArchive() 실행(또는 그 날짜 줄을 지움). */
const DASH_ARCHIVE = '현황판보관';

function dashArchiveSheet_(create) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(DASH_ARCHIVE);
  if (!sh && create) {
    sh = ss.insertSheet(DASH_ARCHIVE);
    sh.appendRow(['날짜', '결과(JSON) — 현황판 지난 날 보관, 지워도 다시 만들어짐', '만든 시각']);
    sh.setFrozenRows(1);
    try { sh.hideSheet(); } catch (e) {}
  }
  return sh;
}
function dashArchiveGet_(day) {
  try {
    const sh = dashArchiveSheet_(false); if (!sh || sh.getLastRow() < 2) return null;
    const days = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues();
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i][0] === day) return JSON.parse(sh.getRange(i + 2, 2).getValue());
    }
  } catch (e) {}
  return null;
}
function dashArchivePut_(day, out, today) {
  const twoDaysAgo = Utilities.formatDate(new Date(new Date(today + 'T12:00:00+09:00').getTime() - 2 * 864e5), DASH.TZ, 'yyyy-MM-dd');
  if (day > twoDaysAgo) return;                          // 어제·그제(아직 바뀔 수 있음)는 캐시(6시간)만
  try {
    const j = JSON.stringify(out); if (j.length > 49000) return;   // 칸 하나 최대 5만 자
    const lock = LockService.getDocumentLock(); if (!lock.tryLock(5000)) return;
    try {
      if (dashArchiveGet_(day)) return;
      const sh = dashArchiveSheet_(true);
      const r = sh.getLastRow() + 1;
      sh.getRange(r, 1, 1, 3).setNumberFormat('@').setValues([[day, j, Utilities.formatDate(new Date(), DASH.TZ, 'yyyy-MM-dd HH:mm')]]);
    } finally { lock.releaseLock(); }
  } catch (e) {}
}
/** 편집기에서 한 번: START_DATE부터 이틀 전까지 비어 있는 날을 미리 채움(4분 넘으면 멈춤, 다시 실행하면 이어서) */
function fillDashArchive() {
  const t0 = Date.now(), today = Utilities.formatDate(new Date(), DASH.TZ, 'yyyy-MM-dd');
  let n = 0;
  for (let d = new Date(DASH.START_DATE + 'T12:00:00+09:00'); ; d = new Date(d.getTime() + 864e5)) {
    const day = Utilities.formatDate(d, DASH.TZ, 'yyyy-MM-dd');
    if (day >= today || Date.now() - t0 > 240000) break;
    if (dashArchiveGet_(day)) continue;
    dashArchivePut_(day, dashBuild_(day), today); n++;
  }
  Logger.log('보관한 날: ' + n + '일 · ' + Math.round((Date.now() - t0) / 1000) + '초');
}
/** 지난 기록을 고쳤을 때: 보관 탭을 비움(다음에 볼 때 다시 계산) */
function clearDashArchive() {
  const sh = dashArchiveSheet_(false);
  if (sh && sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  Logger.log('현황판 보관을 비웠어요');
}
/** 한 번 실행: 매일 새벽 1시에 이틀 전 날을 미리 보관 */
function setupDashArchive() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'fillDashArchive').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('fillDashArchive').timeBased().atHour(1).everyDays(1).inTimezone(DASH.TZ).create();
  Logger.log('매일 1시 fillDashArchive 트리거를 만들었어요');
}

/** 이름 가운데 가리기: 김응서 → 김*서, 이준 → 이*, 남궁태윤 → 남**윤 */
function dashMask_(n) {
  n = String(n || '');
  if (n.length < 2) return n;
  return n.length === 2 ? n[0] + '*' : n[0] + '*'.repeat(n.length - 2) + n[n.length - 1];
}

