/*
 * 탄생곡 찾기 (승지 버전)
 * - 곡 목록: Wikidata 데이터를 SPARQL로 조회 (발매일 P577, 일 단위 정밀도만)
 *   QLever(Wikidata 사본, 빠름) 먼저 → 실패하면 Wikidata 공식 서버. 찾은 날짜는 브라우저에 저장
 * - 앨범 이미지: Apple iTunes Search API
 * 둘 다 API 키 없이 브라우저에서 직접 호출 가능 (CORS 허용 확인함)
 */

const WIKIDATA_ENDPOINT = 'https://query.wikidata.org/sparql';
// QLever: 프라이부르크대가 운영하는 Wikidata 사본 검색 서버. 12/9 확인: 같은 쿼리 결과가 Wikidata와 완전히 같고
// (곡 222개, 국가 244행), Wikidata 서버가 25~35초 걸리거나 502 오류일 때도 1~2초로 응답함
const QLEVER_ENDPOINT = 'https://qlever.dev/api/wikidata';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const LABEL_LANGS = ['ko', 'en', 'mul', 'ja', 'zh', 'es', 'fr', 'de'];
const ITUNES_ENDPOINT = 'https://itunes.apple.com/search';
const MIN_YEAR = 1960;        // 12/10: 1900 → 1960. 1950년대 이전은 곡이 있는 날이 7% 이하라 대부분 결과 없음 (기획안 F1 참고)
const FALLBACK_DAYS = 7;      // 결과가 없을 때 앞뒤로 찾아볼 범위(일)
const MAX_SONGS = 10;         // 노출 개수: 유명한 순 상위 10개
const TIMEOUT_MS = 30000;   // Wikidata 첫 조회는 수 초~20초 걸리기도 함

// 곡·앨범 유형 (Wikidata 항목 ID → 표시 이름). 앞쪽일수록 우선 표시
const TYPES = {
  Q7366: '노래',
  Q134556: '싱글',
  Q169930: 'EP',
  Q208569: '정규 앨범',
  Q482994: '앨범',
};
const SONG_TYPES = new Set(['Q7366', 'Q134556']);

// 국가 필터. 곡의 '원산지 국가'(P495) → 없으면 아티스트의 원산지 국가 → 없으면 아티스트 국적(P27) 순으로 판단
const REGIONS = {
  all: { label: '전체', flag: '🌏' },
  us: { label: '미국', flag: '🇺🇸', code: 'US' },
  kr: { label: '한국', flag: '🇰🇷', code: 'KR' },
  jp: { label: '일본', flag: '🇯🇵', code: 'JP' },
  eu: { label: '유럽', flag: '🇪🇺', code: 'EU' },
};
const COUNTRY_TO_REGION = { Q30: 'us', Q884: 'kr', Q18097: 'kr', Q17: 'jp' };
// 유럽: 국가 항목의 '대륙'(P30)이 유럽(Q46)이면 유럽으로 분류 (영국 포함)

/* ---------- 언어 (12/8: 한국어 / 영어 버전) ----------
 * 화면 문구는 모두 STR에서 가져옴. 정적 HTML은 data-i18n(내용)·data-i18n-attr(속성)로 표시
 * 곡명: 한국어 화면은 한국어 이름 우선, 영어 화면은 영어 이름. 가수명은 두 언어 모두 영문 */
const LANGS = ['ko', 'en'];
const monthEn = (m) => new Date(Date.UTC(2000, m - 1, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
const STR = {
  ko: {
    pageTitle: '탄생곡 찾기 — 내 생일에 나온 노래',
    pageDesc: '날짜를 입력하면 그날 발매된 노래를 찾아 드려요.',
    h1: '내가 태어난 날,<br>세상에 나온 노래',
    lead: '생일이나 기념일을 입력하면 그날 <strong>발매된</strong> 곡을 찾아 드려요.',
    dateHint: '찾는 날짜에 곡이 없으면 가장 가까운 날로 찾아요',
    dateLegend: '날짜 입력', year: '연', month: '월', day: '일', calendar: '달력에서 선택',
    submit: '탄생곡 찾기', share: '결과 공유하기', again: '다른 날짜 찾기',
    exploreTitle: '다른 곡 더 찾아보기', regionLegend: '국가별 보기',
    footer: '곡 정보: <a href="https://www.wikidata.org" target="_blank" rel="noopener">Wikidata</a> (CC0, <a href="https://qlever.dev" target="_blank" rel="noopener">QLever</a>로 조회) · 앨범 이미지·미리 듣기: <a href="https://performance-partners.apple.com/search-api" target="_blank" rel="noopener">Apple iTunes Search API</a> · 아이콘: <a href="https://simpleicons.org" target="_blank" rel="noopener">Simple Icons</a> · 픽셀 글꼴: <a href="https://galmuri.quiple.dev" target="_blank" rel="noopener">Galmuri</a> (OFL)<br>Wikidata에 일(日) 단위 발매일이 등록된 곡·앨범만 찾을 수 있어요.',
    region: { all: '전체', us: '미국', kr: '한국', jp: '일본', eu: '유럽' },
    regionAdj: { us: '미국 ', kr: '한국 ', jp: '일본 ', eu: '유럽 ' },
    types: { Q7366: '노래', Q134556: '싱글', Q169930: 'EP', Q208569: '정규 앨범', Q482994: '앨범' },
    date: (y, m, d) => `${y}년 ${m}월 ${d}일`,
    errEmpty: '연, 월, 일을 모두 입력해 주세요.',
    errNum: '숫자만 입력해 주세요.',
    errYear: '연도는 4자리로 입력해 주세요. (예: 1994)',
    errMonth: (m) => `${m}월은 없는 달이에요. 1~12 사이로 입력해 주세요.`,
    errDay: (y, m, d, last) => `${y}년 ${m}월 ${d}일은 존재하지 않는 날짜예요. ${m}월은 ${last}일까지 있어요.`,
    errFuture: '아직 오지 않은 날짜예요. 오늘 이전 날짜를 입력해 주세요.',
    errMin: (y) => `${y}년 이후 날짜를 입력해 주세요.`,
    heroLabel: '나의 인생곡을 들어봐!', // 포스터 날짜 위 문구 (12/8: song for you! → 날짜·노래 맥락 강조)
    loading: '그날 나온 노래를 찾고 있어요… (처음 찾는 날짜는 10초 넘게 걸릴 수 있어요)',
    // 로딩 화면 문구 (12/10, 지수): 몇 초마다 바뀜
    loadingMsgs: ['음반을 뒤적이는 중', '그날의 LP를 꺼내는 중', '바늘을 올리는 중', '먼지를 털어 내는 중'],
    loadingTip: '처음 찾는 날짜는 10초 넘게 걸릴 수 있어요',
    nearest: (n, after) => `가장 가까운 날(${n}일 ${after ? '뒤' : '전'})의 탄생곡`,
    releasedOn: (date) => `발매일 ${date}`,
    play: '30초 미리 듣기', pause: '일시 정지',
    previewFinding: '미리 듣기를 찾는 중…',
    previewAlbum: (t) => `앨범 수록곡 "${t}" 30초 미리 듣기`,
    previewFail: '재생하지 못했어요. Apple Music 링크로 들어 보세요.',
    previewNone: '이 곡은 미리 듣기를 찾지 못했어요.',
    // 파티 장면 대화창 (12/10 시안)
    partyIdle: '▶ 누르면 파티가 시작돼!',
    partyFinding: '파티 준비 중…',
    party1: (date) => `${date}, 이 노래가 세상에 나왔어.`,
    party2: (artist, title) => (artist ? `${artist}의 〈${title}〉!` : `〈${title}〉!`),
    party3Same: '너랑 같은 날 태어난 노래야.',
    party3Near: '네 날이랑 가장 가까운 날 나온 노래야.',
    party4: '자, 촛불 끄자. 후—',
    party5: '생일 축하해!',
    partyNoPreview: (date, meta) => `${date}, ${meta || '이 노래가 나왔어.'} 생일 축하해!`,
    // 12/10: '전곡 듣기' → 여기서 들려주는 게 아니라 앱으로 연결만 한다는 뜻으로
    listen: '앱에서 듣기↗', apple: 'Apple Music에서 듣기', spotify: 'Spotify에서 찾기', youtube: 'YouTube에서 보기',
    albumArt: (t) => `${t} 앨범 이미지`,
    pickSong: (t) => `${t} 대표곡으로 보기`,
    noArtist: '아티스트 정보 없음',
    listNone: (date, adj) => `${date}에 나온 ${adj}곡은 없어요. 다른 국가를 골라 보세요.`,
    listNearest: (req, adj, shown) => `${req}에 나온 ${adj}곡이 없어, 가장 가까운 ${shown} 곡을 보여 드려요.`,
    listExact: (date, adj) => `${date}에 나온 ${adj}노래 · 유명한 순 · 누르면 위 LP로 올라가요`,
    listOnlyHero: (date, adj) => `${date}에 나온 ${adj}곡은 위 대표곡뿐이에요.`,
    less: '접기 ▴', more: (n) => `더보기 (${n}곡) ▾`,
    noResult: (date) => `${date} 앞뒤 ${FALLBACK_DAYS}일 동안 발매일이 등록된 곡을 찾지 못했어요.`,
    noResultHint: '다른 날짜를 입력해 보세요. 최근 날짜일수록 등록된 곡이 많아요.',
    fetchError: '음악 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', retry: '다시 시도',
    shareTitle: '탄생곡 찾기',
    shareText: (date, artist, title) => `${date}의 탄생곡은 ${artist ? artist + ' - ' : ''}${title} 🎵 너의 탄생곡도 찾아봐!`,
    copied: '링크를 복사했어요. 원하는 곳에 붙여 넣어 공유하세요.',
    copyManual: '아래 링크를 복사해 공유하세요.',
  },
  en: {
    pageTitle: 'Birth Song — songs released on your day',
    pageDesc: 'Enter a date and find the songs released that day.',
    h1: 'Songs born<br>on your day',
    lead: 'Enter a birthday or anniversary and we’ll find the songs <strong>released</strong> that day.',
    dateHint: 'No songs? We’ll try the closest day',
    dateLegend: 'Enter a date', year: 'Year', month: 'Month', day: 'Day', calendar: 'Pick from calendar',
    submit: 'Find my song', share: 'Share', again: 'Try another date',
    exploreTitle: 'More songs from that day', regionLegend: 'Filter by country',
    footer: 'Song data: <a href="https://www.wikidata.org" target="_blank" rel="noopener">Wikidata</a> (CC0, via <a href="https://qlever.dev" target="_blank" rel="noopener">QLever</a>) · Album art & previews: <a href="https://performance-partners.apple.com/search-api" target="_blank" rel="noopener">Apple iTunes Search API</a> · Icons: <a href="https://simpleicons.org" target="_blank" rel="noopener">Simple Icons</a> · Pixel font: <a href="https://galmuri.quiple.dev" target="_blank" rel="noopener">Galmuri</a> (OFL)<br>Only songs and albums with an exact release date on Wikidata can be found.',
    region: { all: 'All', us: 'United States', kr: 'Korea', jp: 'Japan', eu: 'Europe' },
    regionAdj: { us: 'US ', kr: 'Korean ', jp: 'Japanese ', eu: 'European ' },
    types: { Q7366: 'Song', Q134556: 'Single', Q169930: 'EP', Q208569: 'Studio album', Q482994: 'Album' },
    date: (y, m, d) => `${monthEn(m)} ${d}, ${y}`,
    errEmpty: 'Please enter the year, month and day.',
    errNum: 'Please use numbers only.',
    errYear: 'Enter the year with 4 digits (e.g. 1994).',
    errMonth: (m) => `There’s no month ${m}. Enter a month from 1 to 12.`,
    errDay: (y, m, d, last) => `${monthEn(m)} ${d}, ${y} doesn’t exist. ${monthEn(m)} has ${last} days.`,
    errFuture: 'That date hasn’t come yet. Enter today or an earlier date.',
    errMin: (y) => `Please enter a date from ${y} onward.`,
    heroLabel: 'listen to my life song!',
    loading: 'Looking for songs released that day… (a new date can take over 10 seconds)',
    loadingMsgs: ['Digging through the records', 'Pulling out that day’s LP', 'Dropping the needle', 'Dusting off the vinyl'],
    loadingTip: 'A new date can take over 10 seconds',
    nearest: (n, after) => `Closest date: ${n} day${n > 1 ? 's' : ''} ${after ? 'later' : 'earlier'}`,
    releasedOn: (date) => `Released ${date}`,
    play: 'Play 30-second preview', pause: 'Pause',
    previewFinding: 'Looking for a preview…',
    previewAlbum: (t) => `30-second preview of “${t}” from the album`,
    previewFail: 'Couldn’t play it. Try the Apple Music link.',
    previewNone: 'No preview found for this song.',
    partyIdle: 'Press ▶ to start the party!',
    partyFinding: 'Getting the party ready…',
    party1: (date) => `This song came out on ${date}.`,
    party2: (artist, title) => (artist ? `“${title}” by ${artist}!` : `“${title}”!`),
    party3Same: 'It was born on your day.',
    party3Near: 'It came out closest to your day.',
    party4: "Let's blow out the candles. Whoosh—",
    party5: 'Happy birthday!',
    partyNoPreview: (date, meta) => `${date}: ${meta || 'this song came out.'} Happy birthday!`,
    listen: 'Listen on↗', apple: 'Listen on Apple Music', spotify: 'Find on Spotify', youtube: 'Watch on YouTube',
    albumArt: (t) => `${t} album art`,
    pickSong: (t) => `Put ${t} on the record`,
    noArtist: 'Unknown artist',
    listNone: (date, adj) => `No ${adj}songs released ${date}. Try another country.`,
    listNearest: (req, adj, shown) => `No ${adj}songs on ${req}, so here are songs from the closest date, ${shown}.`,
    listExact: (date, adj) => `${adj}songs released ${date} · most popular first · tap to put one on the record`,
    listOnlyHero: (date, adj) => `The song above is the only ${adj}song released ${date}.`,
    less: 'Show less ▴', more: (n) => `Show ${n} more ▾`,
    noResult: (date) => `No songs with a release date within ${FALLBACK_DAYS} days of ${date}.`,
    noResultHint: 'Try another date. Recent dates have more songs.',
    fetchError: 'Couldn’t load music data. Please try again in a moment.', retry: 'Try again',
    shareTitle: 'Birth Song',
    shareText: (date, artist, title) => `My birth song for ${date}: ${artist ? artist + ' - ' : ''}${title} 🎵 Find yours!`,
    copied: 'Link copied. Paste it anywhere to share.',
    copyManual: 'Copy the link below to share.',
  },
};
let lang = 'ko';
const t = (key, ...args) => { const v = STR[lang][key]; return typeof v === 'function' ? v(...args) : v; };

const $ = (id) => document.getElementById(id);
const els = {
  form: $('date-form'), year: $('year'), month: $('month'), day: $('day'),
  picker: $('picker'), error: $('form-error'), submit: $('submit'),
  result: $('result'), status: $('status'), songs: $('songs'),
  actions: $('actions'), share: $('share'), again: $('again'), shareMsg: $('share-msg'),
  regionInputs: [...document.querySelectorAll('input[name="region"]')],
  hero: $('hero'), more: $('more'), audio: $('audio'),
  explore: $('explore'), listStatus: $('list-status'),
};

/* ----- 화면 전환 (12/10 승지 요청: 날짜 입력 화면과 결과 화면 분리) -----
 * input: 소개 + 날짜 입력만 / result: 위쪽 로고·KO/EN 띠 + 결과만. 돌아가기는 아래 '다른 날짜 찾기'로 통일 (위 '◀ 날짜 바꾸기'는 모바일에서 눈에 안 띄어 12/10 삭제)
 * 입력 → 결과로 갈 때 방문 기록을 하나 쌓아, 휴대폰 뒤로 가기로도 입력 화면에 돌아오게 함 */
function setView(view) {
  if (document.body.dataset.view === view) return;
  document.body.dataset.view = view;
  if (view === 'input') { stopAudio(); els.result.hidden = true; }
  window.scrollTo(0, 0);
}
/** 입력 화면으로. 입력 → 결과로 들어온 경우면 브라우저 뒤로 가기와 같게 (기록이 겹치지 않게) */
function goInput({ clear = false } = {}) {
  if (clear) [els.year, els.month, els.day].forEach((i) => { i.value = ''; });
  if (history.state?.fromInput) { history.back(); return; } // popstate에서 setView('input')
  history.replaceState(null, '', region === 'all' ? location.pathname : `${location.pathname}?country=${region}`);
  setView('input');
}

let lastResult = null;   // 대표곡 영역: { requested, shownDate, exact, songs, top, hero } (국가 '전체' 기준)
let listResult = null;   // 다른 곡 목록 영역: 선택한 국가 기준 pickSongs 결과
let requestSeq = 0;      // 늦게 도착한 이전 응답 무시용
let lastRaw = null;      // 마지막 조회 원본 { iso, all }: 국가 필터 바꿀 때 재조회 없이 사용
let region = 'all';      // 선택한 국가 필터

/* ---------- 날짜 유틸 ---------- */

const pad = (n) => String(n).padStart(2, '0');
const toISO = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

function todayLocal() {
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

// UTC 기준으로 날짜 계산 (시간대 영향 없이 하루 단위 이동)
function addDays(iso, n) {
  const dt = new Date(iso + 'T00:00:00Z');
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}
const dayDiff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);

function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return t('date', y, m, d);
}
const typeName = (song) => STR[lang].types[song.typeId] || '';
const songTitle = (song) => (lang === 'en' ? song.enTitle : song.title) || song.title;
// 가수명은 언어와 상관없이 영문 (12/8 승지 요청). 영문 이름이 없으면 있는 이름
const artistNames = (song, n) => (song.enArtists.length ? song.enArtists : song.artists).slice(0, n).join(', ');

/**
 * 입력값 검증. 성공 시 { iso }, 실패 시 { error }
 */
function validateDate(yRaw, mRaw, dRaw) {
  const [ys, ms, ds] = [yRaw, mRaw, dRaw].map((v) => String(v).trim());
  if (!ys || !ms || !ds) return { error: t('errEmpty') };
  if (![ys, ms, ds].every((v) => /^\d+$/.test(v))) return { error: t('errNum') };

  const y = Number(ys), m = Number(ms), d = Number(ds);
  if (ys.length !== 4) return { error: t('errYear') };
  if (m < 1 || m > 12) return { error: t('errMonth', m) };

  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d < 1 || d > lastDay) {
    return { error: t('errDay', y, m, d, lastDay) };
  }

  const today = todayLocal(); // t는 번역 함수라 다른 이름 사용
  const iso = toISO(y, m, d);
  if (iso > toISO(today.y, today.m, today.d)) return { error: t('errFuture') };
  if (y < MIN_YEAR) return { error: t('errMin', MIN_YEAR) };

  return { iso };
}

/* ---------- 데이터 조회 ---------- */

async function fetchWithTimeout(url, ms = TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/sparql-results+json, application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// GET으로 보내야 Wikidata 쪽 캐시가 적용됨 (POST는 캐시 없음, 테스트 중 바로 429 응답 받음)
// QLever는 접두어(PREFIX)를 직접 적어야 하고, Wikidata 전용 최적화 힌트(hint:Query)는 모름
const SPARQL_PREFIXES = [
  'PREFIX wd: <http://www.wikidata.org/entity/>',
  'PREFIX wdt: <http://www.wikidata.org/prop/direct/>',
  'PREFIX p: <http://www.wikidata.org/prop/>',
  'PREFIX psv: <http://www.wikidata.org/prop/statement/value/>',
  'PREFIX ps: <http://www.wikidata.org/prop/statement/>',
  'PREFIX pq: <http://www.wikidata.org/prop/qualifier/>',
  'PREFIX wikibase: <http://wikiba.se/ontology#>',
  'PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>',
].join('\n') + '\n';
const SPARQL_SERVERS = [
  { name: 'QLever', ms: 15000, url: (q) => `${QLEVER_ENDPOINT}?query=${encodeURIComponent(SPARQL_PREFIXES + q.replace(/^\s*hint:Query[^\n]*\n/m, ''))}` },
  { name: 'Wikidata', ms: TIMEOUT_MS, url: (q) => `${WIKIDATA_ENDPOINT}?format=json&query=${encodeURIComponent(q)}` },
];

/** SPARQL 조회: 앞 서버가 실패(시간 초과·오류)하면 다음 서버로 자동 재시도 */
async function sparql(query) {
  let lastError;
  for (const server of SPARQL_SERVERS) {
    try {
      return await fetchWithTimeout(server.url(query), server.ms);
    } catch (e) {
      lastError = e;
      console.warn(`${server.name} 조회 실패, 다음 서버로 재시도`, e);
    }
  }
  throw lastError;
}

/* ----- 브라우저 저장 (12/9): 한 번 찾은 날짜·곡 이름은 다시 조회하지 않음 ----- */
const CACHE_PREFIX = 'birthSong:v1:';
const CACHE_MAX_DATES = 30;
function cacheGet(key) {
  try { return JSON.parse(localStorage.getItem(CACHE_PREFIX + key)); } catch { return null; }
}
function cacheSet(key, value) {
  try { localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value)); } catch { /* 저장 공간 부족·사용 불가는 무시 */ }
}
/** 날짜 결과 저장: 최근 CACHE_MAX_DATES개만 유지 */
function rememberRaw(cacheKey, raw) {
  const order = (cacheGet('order') || []).filter((k) => k !== cacheKey);
  order.push(cacheKey);
  while (order.length > CACHE_MAX_DATES) {
    try { localStorage.removeItem(CACHE_PREFIX + order.shift()); } catch { /* 무시 */ }
  }
  cacheSet(cacheKey, { iso: raw.iso, all: raw.all.map((s) => ({ ...s, types: [...s.types], regions: [...s.regions] })) });
  cacheSet('order', order);
}
function restoreRaw(saved) {
  return { iso: saved.iso, all: saved.all.map((s) => ({ ...s, types: new Set(s.types), regions: new Set(s.regions) })) };
}

function buildQuery(dates) {
  const values = dates.map((iso) => `"${iso}T00:00:00Z"^^xsd:dateTime`).join(' ');
  const typeFilter = Object.keys(TYPES).map((q) => `wd:${q}`).join(', ');
  // optimizer "None": 날짜 → 항목 순서로 고정해야 빠름 (자동 최적화 시 20초 이상 걸림)
  // 이름(라벨)은 여기서 붙이면 최대 15초까지 느려져서, 상위 곡만 fetchLabels로 따로 가져옴
  return `SELECT ?item ?d ?type ?artist ?sitelinks WHERE {
  hint:Query hint:optimizer "None" .
  VALUES ?d { ${values} }
  ?item wdt:P577 ?d .
  ?item wdt:P31 ?type . FILTER(?type IN (${typeFilter}))
  ?item p:P577/psv:P577 ?v . ?v wikibase:timeValue ?d ; wikibase:timePrecision 11 .
  ?item wikibase:sitelinks ?sitelinks .
  OPTIONAL { ?item wdt:P175 ?artist }
} LIMIT 3000`;
}

const qid = (uri) => uri.split('/').pop();

/** SPARQL 결과(행 단위)를 곡 단위로 묶는다 */
function groupRows(rows) {
  const map = new Map();
  for (const r of rows) {
    const id = qid(r.item.value);
    let s = map.get(id);
    if (!s) {
      s = { id, date: r.d.value.slice(0, 10), types: new Set(), artistIds: [], sitelinks: Number(r.sitelinks?.value || 0) };
      map.set(id, s);
    }
    s.types.add(qid(r.type.value));
    const a = r.artist && qid(r.artist.value);
    if (a && !s.artistIds.includes(a)) s.artistIds.push(a);
  }
  for (const s of map.values()) {
    s.typeId = Object.keys(TYPES).find((q) => s.types.has(q));
    s.isSong = SONG_TYPES.has(s.typeId);
  }
  return [...map.values()];
}

/** Wikidata 항목 이름 가져오기 (한국어 우선). { Q123: { name, en } } */
async function fetchLabels(ids) {
  const store = cacheGet('labels') || {};
  const out = {};
  const missing = ids.filter((id) => { if (store[id]) { out[id] = store[id]; return false; } return true; });
  const chunks = [];
  for (let i = 0; i < missing.length; i += 50) chunks.push(missing.slice(i, i + 50));
  await Promise.all(chunks.map(async (chunk) => {
    const params = new URLSearchParams({
      action: 'wbgetentities', ids: chunk.join('|'), props: 'labels',
      languages: LABEL_LANGS.join('|'), format: 'json', origin: '*',
    });
    const data = await fetchWithTimeout(`${WIKIDATA_API}?${params}`, 15000);
    for (const [id, ent] of Object.entries(data.entities || {})) {
      const labels = ent.labels || {};
      const lang = LABEL_LANGS.find((l) => labels[l]);
      if (!lang) continue;
      out[id] = store[id] = { name: labels[lang].value, en: (labels.en || labels.mul || labels[lang]).value };
    }
  }));
  if (chunks.length) {
    const keys = Object.keys(store);
    for (const k of keys.slice(0, Math.max(0, keys.length - 3000))) delete store[k]; // 너무 커지지 않게 오래된 것부터 정리
    cacheSet('labels', store);
  }
  return out;
}

/**
 * 곡별 국가 분류 { Q123: Set(['kr']) }.
 * 날짜 조회 쿼리에 붙이면 40초 넘게 걸려서, 곡 ID 목록으로 따로 조회 (약 1초)
 */
async function fetchRegions(ids) {
  const out = {};
  const chunks = [];
  for (let i = 0; i < ids.length; i += 250) chunks.push(ids.slice(i, i + 250)); // 주소 길이 제한 대비
  const results = await Promise.all(chunks.map((chunk) => sparql(regionQuery(chunk))));
  const best = {}; // 곡별로 가장 우선순위 높은 출처의 국가만 사용
  for (const r of results.flatMap((d) => d.results.bindings)) {
    const id = qid(r.item.value);
    const src = Number(r.src.value);
    const reg = COUNTRY_TO_REGION[qid(r.c.value)] || (r.eu ? 'eu' : 'etc');
    if (!(id in best) || src < best[id]) { best[id] = src; out[id] = new Set(); }
    if (src === best[id]) out[id].add(reg);
  }
  return out;
}

function regionQuery(ids) {
  return `SELECT ?item ?c ?src ?eu WHERE {
  hint:Query hint:optimizer "None" .
  VALUES ?item { ${ids.map((id) => `wd:${id}`).join(' ')} }
  { ?item wdt:P495 ?c . BIND(1 AS ?src) }
  UNION { ?item wdt:P175 ?a . ?a wdt:P495 ?c . BIND(2 AS ?src) }
  UNION { ?item wdt:P175 ?a . ?a wdt:P27 ?c . BIND(3 AS ?src) }
  OPTIONAL { ?c wdt:P30 wd:Q46 . BIND(true AS ?eu) }
}`;
}

/** 날짜 ±FALLBACK_DAYS일(미래 제외)의 곡 원본 + 국가 분류 조회 */
/**
 * 4개 국가(미국·한국·일본·유럽) 곡만 남기고, 곡마다 국가를 하나로 정함 (12/10 요청: 4개 국가 합계 = 전체)
 * - 어느 국가에도 속하지 않는 곡(기타)은 결과·곡 수에서 모두 뺌
 * - 여러 국가에 걸친 곡(합작 등)은 미국 → 한국 → 일본 → 유럽 순으로 하나만
 */
const MAIN_REGIONS = Object.keys(REGIONS).filter((k) => k !== 'all');
function keepMainRegions(raw) {
  const all = [];
  for (const s of raw.all) {
    const main = MAIN_REGIONS.find((k) => s.regions.has(k));
    if (main) all.push({ ...s, regions: new Set([main]) });
  }
  return { ...raw, all };
}

async function fetchRaw(iso) {
  const today = todayLocal();
  const todayIso = toISO(today.y, today.m, today.d);
  const dates = [];
  for (let i = -FALLBACK_DAYS; i <= FALLBACK_DAYS; i++) {
    const d = addDays(iso, i);
    if (d <= todayIso) dates.push(d);
  }
  // 저장 키에 마지막 날짜를 넣음: 최근 날짜는 하루 지나면 범위가 늘어나므로 새로 조회
  const cacheKey = `raw:${iso}:${dates[dates.length - 1]}`;
  const saved = cacheGet(cacheKey);
  if (saved?.all) return keepMainRegions(restoreRaw(saved));
  const data = await sparql(buildQuery(dates));
  const all = groupRows(data.results.bindings);
  const regions = await fetchRegions(all.map((s) => s.id));
  for (const s of all) s.regions = regions[s.id] || new Set();
  const raw = { iso, all };
  rememberRaw(cacheKey, raw);
  return keepMainRegions(raw);
}

/**
 * 국가 필터별 곡 수: 결과로 보여 주는 날짜 기준 (그날이 없어 가까운 날짜를 보여 주면 그 날짜).
 * 목록에는 위 대표곡이 빠지므로 excludeId(대표곡)도 세지 않는다.
 */
function countByRegion(raw, date = raw.iso, excludeId = null) {
  const counts = Object.fromEntries(Object.keys(REGIONS).map((k) => [k, 0]));
  for (const s of raw.all) {
    if (s.date !== date || s.id === excludeId) continue;
    counts.all++;
    for (const r of s.regions) if (r in counts) counts[r]++;
  }
  return counts;
}

/**
 * 원본에서 국가 필터를 적용해 보여 줄 날짜·곡을 고른다.
 * 그날 곡이 없으면 앞뒤 FALLBACK_DAYS일 안에서 가장 가까운 날짜 결과.
 * @returns {{ requested, region, shownDate, exact, songs }}
 */
async function pickSongs(raw, reg, onlyDate = null) {
  const iso = raw.iso;
  const pool = reg === 'all' ? raw.all : raw.all.filter((s) => s.regions.has(reg));

  const byDate = new Map();
  for (const s of pool) {
    if (!byDate.has(s.date)) byDate.set(s.date, []);
    byDate.get(s.date).push(s);
  }

  let shownDate = null;
  if (onlyDate) {
    // 국가별 목록은 위 대표곡과 같은 날짜만 (다른 날짜 곡이 섞이지 않게)
    shownDate = byDate.has(onlyDate) ? onlyDate : null;
  } else if (byDate.has(iso)) {
    shownDate = iso;
  } else {
    // 가까운 날짜 우선, 거리가 같으면 이전 날짜 우선
    const candidates = [...byDate.keys()].sort((a, b) =>
      Math.abs(dayDiff(a, iso)) - Math.abs(dayDiff(b, iso)) || (a < b ? -1 : 1));
    shownDate = candidates[0] || null;
  }

  let songs = [];
  if (shownDate) {
    // 노래·싱글을 앨범보다 먼저, 같은 유형 안에서는 유명한 순(위키 문서 수)
    const top = byDate.get(shownDate)
      .sort((a, b) => (b.isSong - a.isSong) || (b.sitelinks - a.sitelinks))
      .slice(0, MAX_SONGS * 2);
    const labels = await fetchLabels([...new Set(top.flatMap((s) => [s.id, ...s.artistIds]))]);
    songs = top
      .filter((s) => labels[s.id]) // 어떤 언어로도 이름이 없는 항목 제외
      .map((s) => {
        const artists = s.artistIds.map((a) => labels[a]).filter(Boolean);
        return {
          ...s,
          title: labels[s.id].name,
          enTitle: labels[s.id].en,
          artists: artists.map((a) => a.name),
          enArtists: artists.map((a) => a.en),
        };
      })
      .slice(0, MAX_SONGS);
  }

  return { requested: iso, region: reg, shownDate, exact: shownDate === iso, songs };
}

async function findBirthSongs(iso, reg = 'all') {
  return pickSongs(await fetchRaw(iso), reg);
}

/* ---------- iTunes: 앨범 이미지, 30초 미리 듣기 ---------- */

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const looseMatch = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };
const mediaCache = new Map(); // 곡 ID → Promise<media|null> (대표곡을 바꿔도 다시 조회하지 않음)

async function itunesSearch(term, entity) {
  const params = new URLSearchParams({ term, entity, limit: '10' });
  const data = await fetchWithTimeout(`${ITUNES_ENDPOINT}?${params}`, 8000);
  return data.results || [];
}

/** 미리 듣기 있는 곡을 앞으로 (12/9). 같은 그룹 안에서는 원래 순서(유명한 순) 유지 */
async function previewFirst(r) {
  if (!r?.songs?.length) return r;
  const media = await Promise.all(r.songs.map((s) => getMedia(s).catch(() => null)));
  const has = new Map(r.songs.map((s, i) => [s.id, media[i]?.preview ? 1 : 0]));
  r.songs = [...r.songs].sort((a, b) => has.get(b.id) - has.get(a.id));
  return r;
}

/**
 * 앨범 이미지·Apple Music 링크·미리 듣기 주소. 실패해도 결과 노출엔 영향 없음
 * - 노래·싱글: 곡 검색 결과에 미리 듣기(previewUrl) 포함
 * - 앨범·EP: 앨범 검색에는 미리 듣기가 없어, 같은 앨범에 실린 곡을 한 번 더 검색해 첫 곡 미리 듣기 사용
 * - 가수가 여럿이면 앞의 2명까지 차례로 검색 (12/9: Wikidata가 가수 순서를 매번 다르게 줘서,
 *   "Amy Search Nafas Cinta"는 못 찾고 "Inka Christie Nafas Cinta"는 찾는 경우가 있었음)
 * - 네트워크 실패(시간 초과·요청 제한)는 저장하지 않아 다음에 다시 시도
 */
async function findMedia(song, artist) {
  const term = `${artist} ${song.enTitle}`.trim();
  if (!term) return null;
  if (song.isSong) {
    const hit = (await itunesSearch(term, 'song')).find((r) => looseMatch(r.artistName, artist));
    if (!hit) return null;
    return {
      image: (hit.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
      link: hit.trackViewUrl || hit.collectionViewUrl,
      preview: hit.previewUrl || null,
    };
  }
  const album = (await itunesSearch(term, 'album')).find((r) => looseMatch(r.artistName, artist));
  if (!album) return null;
  const track = (await itunesSearch(term, 'song')).find((r) =>
    r.collectionId === album.collectionId || (looseMatch(r.artistName, artist) && looseMatch(r.collectionName, song.enTitle)));
  return {
    image: (album.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
    link: album.collectionViewUrl,
    preview: track?.previewUrl || null,
    previewTitle: track?.trackName || null,
  };
}

function getMedia(song) {
  if (!mediaCache.has(song.id)) {
    const job = (async () => {
      const names = song.enArtists.length ? song.enArtists : song.artists;
      const artists = [...new Set(names)].slice(0, 2);
      if (!artists.length) artists.push('');
      let found = null;
      for (const artist of artists) {
        const m = await findMedia(song, artist); // 네트워크 오류는 그대로 던짐
        if (m?.preview) return m;
        found = found || m;
      }
      return found;
    })();
    mediaCache.set(song.id, job.catch(() => { mediaCache.delete(song.id); return null; }));
  }
  return mediaCache.get(song.id);
}

/* ---------- 화면 ---------- */

function showFormError(msg) {
  els.error.textContent = msg;
  els.error.hidden = !msg;
  [els.year, els.month, els.day].forEach((i) => i.setAttribute('aria-invalid', msg ? 'true' : 'false'));
}

let redrawStatus = null; // 언어를 바꾸면 지금 안내(로딩·결과 없음·오류)를 그 언어로 다시 그림
function setLoading(iso) {
  stopAudio();
  // 12/10 (지수): 입력 화면에서 찾으면 화면은 그대로 두고 입력 아래 픽셀 로딩만 보여 줌. 다 찾으면 결과 화면으로 (search 끝)
  // 결과 화면에서 다시 찾는 경우(앞으로 가기 등)는 원래대로 결과 화면 안 스켈레톤
  if (document.body.dataset.view === 'input') {
    redrawStatus = () => { LoadingScreen.show(`${formatDate(iso)} · ${t('loading')}`, t('loadingMsgs'), t('loadingTip')); }; // 언어를 바꾸면 글자도 바뀜
    els.result.hidden = true;
    els.status.hidden = true;
    els.status.innerHTML = '';
    redrawStatus();
    els.submit.disabled = true;
    return;
  }
  redrawStatus = () => { els.status.innerHTML = `<h2>${formatDate(iso)}</h2><p>${t('loading')}</p><div class="skeleton poster-skeleton"></div>`; };
  els.result.hidden = false;
  els.actions.hidden = true;
  els.shareMsg.hidden = true;
  els.hero.hidden = true;
  els.explore.hidden = true;
  els.status.hidden = false;
  redrawStatus();
  els.submit.disabled = true;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function regionBadge(song) {
  const known = Object.keys(REGIONS).filter((k) => k !== 'all' && song.regions.has(k));
  if (!known.length) return '';
  // 국가 코드를 연한 글씨로 (12/8: 동그라미 배지 → 텍스트)
  return known.map((k) => `<span title="${t('region')[k]}">${REGIONS[k].code}</span>`).join('');
}

const dotDate = (iso) => iso.replace(/-/g, '.');

function metaHtml(song) {
  return `
      <p class="sub">
        ${regionBadge(song)}
        <span>${escapeHtml(typeName(song))}</span>
        <span>· ${dotDate(song.date)}</span>
      </p>`;
}

/* ----- 대표곡 (LP) ----- */

function stopAudio() {
  els.audio.pause();
  els.audio.removeAttribute('src');
  els.audio.load();
  setPlaying(false);
}

function setPlaying(on) {
  els.hero.classList.toggle('is-playing', on);
  const b = $('play-bar');
  if (b) {
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? t('pause') : t('play'));
    b.querySelector('.play-icon').textContent = on ? '❚❚' : '▶';
  }
  updateProgress();
  party?.refresh();
}

// 재생 바: 채움 + 남은 시간 (미리 듣기는 30초)
const PREVIEW_SEC = 30;
function updateProgress() {
  const a = els.audio;
  const total = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : PREVIEW_SEC;
  const pos = a.getAttribute('src') ? Math.min(a.currentTime || 0, total) : 0;
  const left = Math.max(0, Math.ceil(total - pos));
  const pct = (pos / total) * 100;
  const fill = els.hero.querySelector('.bar-fill');
  if (fill) fill.style.width = `${pct}%`;
  const time = els.hero.querySelector('.bar-time');
  if (time) time.textContent = `${pos > 0 ? '-' : ''}0:${String(left).padStart(2, '0')}`;
  party?.refresh();
}

function heroKicker(song) {
  const r = lastResult;
  if (song !== r.top) return ''; // 목록에서 고른 곡은 표시 없음 (12/8)
  if (r.exact) return ''; // 12/8: '나의 탄생곡' 문구 삭제. 대체 날짜일 때만 안내
  const diff = dayDiff(r.shownDate, r.requested);
  return t('nearest', Math.abs(diff), diff > 0);
}

// 브랜드 아이콘 (Simple Icons, CC0). 색은 CSS에서 각 브랜드 색으로
const ICON_SPOTIFY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg>';
const ICON_APPLE_MUSIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M23.994 6.124a9.23 9.23 0 00-.24-2.19c-.317-1.31-1.062-2.31-2.18-3.043a5.022 5.022 0 00-1.877-.726 10.496 10.496 0 00-1.564-.15c-.04-.003-.083-.01-.124-.013H5.986c-.152.01-.303.017-.455.026-.747.043-1.49.123-2.193.4-1.336.53-2.3 1.452-2.865 2.78-.192.448-.292.925-.363 1.408-.056.392-.088.785-.1 1.18 0 .032-.007.062-.01.093v12.223c.01.14.017.283.027.424.05.815.154 1.624.497 2.373.65 1.42 1.738 2.353 3.234 2.801.42.127.856.187 1.293.228.555.053 1.11.06 1.667.06h11.03a12.5 12.5 0 001.57-.1c.822-.106 1.596-.35 2.295-.81a5.046 5.046 0 001.88-2.207c.186-.42.293-.87.37-1.324.113-.675.138-1.358.137-2.04-.002-3.8 0-7.595-.003-11.393zm-6.423 3.99v5.712c0 .417-.058.827-.244 1.206-.29.59-.76.962-1.388 1.14-.35.1-.706.157-1.07.173-.95.045-1.773-.6-1.943-1.536a1.88 1.88 0 011.038-2.022c.323-.16.67-.25 1.018-.324.378-.082.758-.153 1.134-.24.274-.063.457-.23.51-.516a.904.904 0 00.02-.193c0-1.815 0-3.63-.002-5.443a.725.725 0 00-.026-.185c-.04-.15-.15-.243-.304-.234-.16.01-.318.035-.475.066-.76.15-1.52.303-2.28.456l-2.325.47-1.374.278c-.016.003-.032.01-.048.013-.277.077-.377.203-.39.49-.002.042 0 .086 0 .13-.002 2.602 0 5.204-.003 7.805 0 .42-.047.836-.215 1.227-.278.64-.77 1.04-1.434 1.233-.35.1-.71.16-1.075.172-.96.036-1.755-.6-1.92-1.544-.14-.812.23-1.685 1.154-2.075.357-.15.73-.232 1.108-.31.287-.06.575-.116.86-.177.383-.083.583-.323.6-.714v-.15c0-2.96 0-5.922.002-8.882 0-.123.013-.25.042-.37.07-.285.273-.448.546-.518.255-.066.515-.112.774-.165.733-.15 1.466-.296 2.2-.444l2.27-.46c.67-.134 1.34-.27 2.01-.403.22-.043.442-.088.663-.106.31-.025.523.17.554.482.008.073.012.148.012.223.002 1.91.002 3.822 0 5.732z"/></svg>';

// YouTube: Simple Icons 13.21 (12/10 추가)
const ICON_YOUTUBE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>';

/**
 * YouTube 연결 (12/10)
 * - Wikidata에 곡의 YouTube 영상 ID(P1651, 대부분 공식 MV)가 있으면 그 영상으로 바로 연결
 * - 없으면 곡명+가수 YouTube 검색 결과로 연결 (처음 그릴 때는 검색 링크, 영상 ID를 찾으면 바꿔 끼움)
 * - YouTube Music 검색 링크는 일부 브라우저에서 Premium 가입 페이지로 넘어가 일반 YouTube로 변경
 * - 영상이 여러 개면 (공식 MV, 댄스 버전, 일본어 버전 등) ① Wikidata '우선' 표시 → ② 조회수 많은 순 → ③ 먼저 올라온 순
 *   예: BTS "No More Dream" → 공식 MV (1.9억 회, 2013-06-12). 댄스 버전(6,400만 회)·일본어 버전 대신
 * - 찾은 결과(없음 포함)는 브라우저에 저장. 네트워크 실패는 저장하지 않고 다음에 다시 조회
 */
function youtubeSearchUrl(song) {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.title} ${artistNames(song, 1)}`.trim())}`;
}
const youtubeCache = new Map();
function getYouTubeId(song) {
  if (!youtubeCache.has(song.id)) {
    const saved = cacheGet(`video:${song.id}`);
    const job = saved !== null
      ? Promise.resolve(saved || null)
      : sparql(`SELECT ?y ?rank ?views ?date WHERE {
  wd:${song.id} p:P1651 ?st . ?st ps:P1651 ?y ; wikibase:rank ?rank .
  OPTIONAL { ?st pq:P5436 ?views } OPTIONAL { ?st pq:P577 ?date }
} LIMIT 50`).then((data) => {
        const rows = (data.results?.bindings || [])
          .filter((b) => /^[\w-]{11}$/.test(b.y.value) && !b.rank.value.endsWith('DeprecatedRank'))
          .map((b) => ({ id: b.y.value, preferred: b.rank.value.endsWith('PreferredRank') ? 1 : 0,
            views: Number(b.views?.value || 0), date: b.date?.value || '9999' }));
        rows.sort((a, b) => b.preferred - a.preferred || b.views - a.views || a.date.localeCompare(b.date));
        const id = rows[0]?.id || '';
        cacheSet(`video:${song.id}`, id);
        return id || null;
      });
    youtubeCache.set(song.id, job.catch(() => { youtubeCache.delete(song.id); return null; }));
  }
  return youtubeCache.get(song.id);
}

// Spotify: Wikidata에 Spotify 곡 ID가 있는 곡이 거의 없어(전체 약 2.4만 개) 곡명+가수 검색 결과로 연결
function spotifySearchUrl(song) {
  return `https://open.spotify.com/search/${encodeURIComponent(`${song.title} ${artistNames(song, 1)}`.trim())}`;
}

/* ---------- 파티 장면 (12/10 시안, party.js) ---------- */
// 한국어 조사 '로/으로': 받침 없거나 ㄹ 받침이면 '로' (싱글로, EP로), 그 외 '으로' (앨범으로)
function josaRo(word) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return '로';
  const jong = (c - 0xac00) % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}
/** 곡 설명 대사 (포스터의 'KR 싱글' 줄 대신). 예: "한국에서 싱글로 나왔어." / "Released as a single in Korea." */
function partyMeta(song) {
  const places = [...song.regions].filter((k) => REGIONS[k] && k !== 'all').map((k) => STR[lang].region[k]);
  const type = typeName(song);
  const isSong = song.typeId === 'Q7366';
  if (lang === 'en') {
    const where = places.length ? ` in ${places.map((n) => (n.startsWith('United') ? `the ${n}` : n)).join(' and ')}` : '';
    if (type && !isSong) {
      const word = type === 'EP' ? 'EP' : type.toLowerCase();
      return `Released as ${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}${where}.`;
    }
    return where ? `Released${where}.` : '';
  }
  const where = places.length ? `${places.join(', ')}에서 ` : '';
  if (type && !isSong) return `${where}${type}${josaRo(type)} 나왔어.`;
  return where ? `${where}나온 노래야.` : '';
}

let party = null;
let partyPreview = null; // null: 찾는 중, true: 미리 듣기 있음, false: 없음
function mountParty(song) {
  party?.destroy();
  partyPreview = null;
  if (!window.Party) { party = null; return; }
  const date = formatDate(song.date);
  const same = !lastResult || song.date === lastResult.requested;
  party = window.Party.mount(els.hero, {
    state: () => {
      const a = els.audio;
      const has = !!a.getAttribute('src');
      return {
        t: has ? a.currentTime || 0 : 0,
        dur: Number.isFinite(a.duration) ? a.duration : PREVIEW_SEC,
        playing: has && !a.paused,
        started: has && (a.currentTime > 0 || !a.paused),
        preview: partyPreview,
      };
    },
    lines: () => ({
      idle: t('partyIdle'),
      finding: t('partyFinding'),
      noPreview: t('partyNoPreview', date, partyMeta(song)),
      l1: t('party1', date),
      l2: t('party2', artistNames(song, 2), songTitle(song)),
      meta: partyMeta(song),
      l3: t(same ? 'party3Same' : 'party3Near'),
      l4: t('party4'),
      l5: t('party5'),
    }),
  });
}

function renderHero(song) {
  stopAudio();
  els.hero.hidden = false;
  const [y, m, d] = song.date.split('-'); // 포스터 맨 위 큰 날짜
  const artist = artistNames(song, 99) || t('noArtist');
  const title = songTitle(song);
  els.hero.innerHTML = `
    <div class="poster-band poster-head">
    <p class="poster-date-label">${t('heroLabel')}</p>
    <p class="poster-date" aria-label="${t('releasedOn', formatDate(song.date))}">${y}<span class="dot">.</span>${m}<span class="dot">.</span>${d}</p>
    </div>
    <div class="lp-stage">
      <div class="light" aria-hidden="true">
        <i class="lamp"></i><i class="beam"></i><i class="floor"></i>
      </div>
      <div class="party" aria-hidden="true"><canvas></canvas></div>
      <div class="lp" aria-hidden="true">
        <div class="lp-label"><span class="lp-fallback">♪</span></div>
      </div>
      <div class="tonearm" aria-hidden="true"></div>
      <!-- 고양이 말풍선 (12/10 시안): 위치는 party.js가 고양이 옆에 맞춤 -->
      <p class="bubble" aria-hidden="true"><span class="bubble-line"></span><i class="bubble-next">▼</i></p>
    </div>
    <!-- LP 바로 아래 재생 바: 버튼 + 진행 바 + 남은 시간 -->
    <div id="player-bar" class="player-bar" hidden>
      <button id="play-bar" class="bar-btn" type="button" aria-pressed="false" aria-label="${t('play')}"><span class="play-icon">▶</span></button>
      <div class="bar-track" aria-hidden="true"><i class="bar-fill"></i></div>
      <span class="bar-time">0:30</span>
    </div>

    <div class="poster-band poster-body">
    ${heroKicker(song) ? `<p class="poster-kicker">● ${heroKicker(song)}</p>` : ''}
    <!-- 12/10: 곡 설명(KR 싱글 등) 줄 삭제 → 고양이 말풍선 대사로 설명 -->
    <h3 class="poster-title${title.length > 30 ? ' xlong' : title.length > 16 ? ' long' : ''}">${escapeHtml(title)}</h3>
    <p class="poster-artist">${escapeHtml(artist)}</p>
    <div class="poster-actions">
      <p id="play-note" class="play-note">${t('previewFinding')}</p>
      <div class="listen">
        <span class="listen-label">${t('listen')}</span>
        <a id="apple" class="listen-link apple" target="_blank" rel="noopener" aria-label="${t('apple')}" title="Apple Music" hidden>${ICON_APPLE_MUSIC}</a>
        <a id="spotify" class="listen-link spotify" target="_blank" rel="noopener" aria-label="${t('spotify')}" title="Spotify" href="${spotifySearchUrl(song)}">${ICON_SPOTIFY}</a>
        <a id="youtube" class="listen-link youtube" target="_blank" rel="noopener" aria-label="${t('youtube')}" title="YouTube" href="${youtubeSearchUrl(song)}">${ICON_YOUTUBE}</a>
      </div>
    </div>
    </div>`;
  const myId = song.id;
  mountParty(song);
  getYouTubeId(song).then((vid) => {
    if (!vid || lastResult?.hero?.id !== myId) return; // 영상 없음 → 검색 링크 그대로
    const a = $('youtube');
    a.href = `https://www.youtube.com/watch?v=${vid}`;
    a.dataset.video = vid;
  });
  getMedia(song).then((m) => {
    if (lastResult?.hero?.id !== myId) return; // 그새 다른 곡으로 바뀜
    const label = els.hero.querySelector('.lp-label');
    if (m?.image) {
      const img = new Image();
      img.alt = t('albumArt', title);
      img.onload = () => { label.innerHTML = ''; label.appendChild(img); };
      img.src = m.image;
    }
    const note = $('play-note');
    if (m?.link) { const a = $('apple'); a.href = m.link; a.hidden = false; }
    if (m?.preview) {
      $('player-bar').hidden = false;
      note.textContent = m.previewTitle ? t('previewAlbum', m.previewTitle) : '';
      note.hidden = !note.textContent;
      const toggle = () => {
        if (!els.audio.paused) { els.audio.pause(); return; }
        if (els.audio.getAttribute('src') !== m.preview) els.audio.src = m.preview;
        els.audio.play().catch(() => { note.textContent = t('previewFail'); note.hidden = false; });
      };
      $('play-bar').addEventListener('click', toggle);
      partyPreview = true;
    } else {
      note.textContent = t('previewNone');
      partyPreview = false;
    }
    party?.refresh();
  });
}

/* ----- 다른 곡 목록 ----- */

function renderSong(song, rank) {
  const li = document.createElement('li');
  li.innerHTML = `
    <button type="button" class="song" aria-label="${escapeHtml(t('pickSong', songTitle(song)))}">
      <span class="rank">${rank}</span>
      <span class="cover" aria-hidden="true">♪</span>
      <span class="meta">
        <span class="title">${escapeHtml(songTitle(song))}</span>
        <span class="artist">${escapeHtml(artistNames(song, 99) || t('noArtist'))}</span>
        ${metaHtml(song).replace(/<p class="sub">/, '<span class="sub">').replace(/<\/p>/, '</span>')}
      </span>
      <span class="pick-hint" aria-hidden="true">›</span>
    </button>`;
  li.querySelector('button').addEventListener('click', () => selectHero(song));
  getMedia(song).then((m) => {
    if (!m?.image) return;
    const cover = li.querySelector('.cover');
    const img = new Image();
    img.alt = '';
    img.onload = () => { cover.textContent = ''; cover.appendChild(img); };
    img.src = m.image.replace('600x600bb', '200x200bb');
  });
  return li;
}

const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1); // 영어 문장 첫 글자
const LIST_PREVIEW = 3; // 목록은 처음에 3곡만, 나머지는 더보기

/** 다른 곡 목록: 선택한 국가 기준, 지금 대표곡은 제외 */
function renderList() {
  const r = listResult;
  const others = r.songs.filter((s) => s.id !== lastResult.hero.id);
  const adj = r.region === 'all' ? '' : t('regionAdj')[r.region];
  els.songs.innerHTML = '';
  if (!others.length) {
    // 보여 줄 곡이 없으면(국가 옆 숫자 0) 더 찾지 않고 없다는 안내만. 위 대표곡이 그 나라 곡이면 '대표곡뿐'
    const heroInRegion = r.region === 'all' || lastResult.hero.regions?.has(r.region);
    els.listStatus.textContent = t(heroInRegion ? 'listOnlyHero' : 'listNone', formatDate(lastResult.shownDate), adj);
  } else if (!r.exact) {
    els.listStatus.textContent = t('listNearest', formatDate(r.requested), adj, formatDate(r.shownDate));
  } else {
    els.listStatus.textContent = cap(t('listExact', formatDate(r.shownDate), adj));
  }
  others.forEach((s, i) => els.songs.appendChild(renderSong(s, i + 1))); // 위 대표곡을 뺀 목록 안에서 1번부터
  setListOpen(false);
}

function setListOpen(open) {
  const items = [...els.songs.children];
  items.forEach((li, i) => { li.hidden = !open && i >= LIST_PREVIEW; });
  const rest = items.length - LIST_PREVIEW;
  els.more.hidden = rest <= 0;
  els.more.setAttribute('aria-expanded', String(open));
  els.more.textContent = open ? t('less') : t('more', rest);
}

function selectHero(song) {
  lastResult.hero = song;
  renderHero(song);
  renderList();
  updateRegionCounts(lastRaw); // 대표곡이 바뀌면 국가별 곡 수도 다시
  syncUrl(lastResult.requested);
  els.shareMsg.hidden = true;
  els.hero.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function updateRegionCounts(raw) {
  const counts = raw && lastResult ? countByRegion(raw, lastResult.shownDate, lastResult.hero.id) : null;
  els.regionInputs.forEach((input) => {
    const c = input.parentElement.querySelector('.count');
    const n = counts ? counts[input.value] : null;
    c.textContent = n === null ? '' : n > MAX_SONGS ? `${MAX_SONGS}+` : n; // 목록은 유명한 순 최대 MAX_SONGS곡
  });
}

/**
 * 결과 화면: 대표곡 LP(국가 '전체' 기준 1위) → 공유 → 다른 곡 더 찾아보기(국가 탭 + 목록)
 */
function renderResult(all, list, preferId = null) {
  stopAudio();
  els.songs.innerHTML = '';
  if (!all.shownDate) {
    els.hero.hidden = true;
    els.explore.hidden = true;
    els.status.hidden = false;
    redrawStatus = () => {
      els.status.innerHTML = `
      <div class="notice">${t('noResult', formatDate(all.requested))}</div>
      <p>${t('noResultHint')}</p>`;
    };
    redrawStatus();
    els.actions.hidden = false;
    els.share.hidden = true;
    lastResult = null;
    listResult = null;
    return;
  }
  els.status.hidden = true;
  els.status.innerHTML = '';
  redrawStatus = null;
  lastResult = all;
  listResult = list;
  all.top = all.songs[0];
  // 공유 링크에 곡이 지정돼 있으면 그 곡을 대표곡으로
  all.hero = [...all.songs, ...list.songs].find((s) => s.id === preferId) || all.top;
  renderHero(all.hero);
  els.explore.hidden = false;
  renderList();
  updateRegionCounts(lastRaw);
  els.actions.hidden = false;
  els.share.hidden = false;
}

function renderFetchError(iso) {
  stopAudio();
  els.songs.innerHTML = '';
  els.hero.hidden = true;
  els.explore.hidden = true;
  els.status.hidden = false;
  redrawStatus = () => {
    els.status.innerHTML = `
    <div class="notice">${t('fetchError')}</div>
    <button type="button" class="ghost retry" id="retry">${t('retry')}</button>`;
    $('retry').addEventListener('click', () => search(iso));
  };
  redrawStatus();
  els.actions.hidden = true;
  lastResult = null;
}

function syncUrl(iso) {
  const songId = lastResult && lastResult.requested === iso && lastResult.hero !== lastResult.top ? lastResult.hero.id : null;
  history.replaceState(history.state, '', shareUrl(iso, region, songId)); // fromInput 표시는 유지
}


async function search(iso, preferId = null) {
  const seq = ++requestSeq;
  setLoading(iso);
  syncUrl(iso);
  lastRaw = null;
  updateRegionCounts(null);
  try {
    const raw = await fetchRaw(iso);
    if (seq !== requestSeq) return;
    lastRaw = raw;
    const all = await previewFirst(await pickSongs(raw, 'all'));
    const list = region === 'all' ? all : await previewFirst(await pickSongs(raw, region, all.shownDate));
    if (seq !== requestSeq) return;
    renderResult(all, list, preferId);
    syncUrl(iso);
  } catch (e) {
    if (seq !== requestSeq) return;
    console.error(e);
    renderFetchError(iso);
  } finally {
    if (seq === requestSeq) {
      els.submit.disabled = false;
      LoadingScreen.hide();
      setView('result'); // 로딩이 끝나면 결과 화면으로 (12/10, 지수)
      els.result.hidden = false;
    }
  }
}

/** 국가 탭 변경: 아래 목록만 바꿈 (대표곡·재생은 그대로). 이미 조회한 날짜라 재조회 없음 */
async function onRegionChange() {
  region = els.regionInputs.find((i) => i.checked)?.value || 'all';
  if (!lastRaw || !lastResult) return;
  const seq = ++requestSeq;
  syncUrl(lastRaw.iso);
  // 숫자가 0인 국가: 조회·로딩 없이 바로 '없어요' 안내
  if (region !== 'all' && countByRegion(lastRaw, lastResult.shownDate, lastResult.hero.id)[region] === 0) {
    listResult = { requested: lastRaw.iso, region, shownDate: null, exact: false, songs: [] };
    renderList();
    return;
  }
  els.songs.innerHTML = '<li class="skeleton"></li>'.repeat(3);
  els.more.hidden = true;
  try {
    const r = region === 'all' ? lastResult : await previewFirst(await pickSongs(lastRaw, region, lastResult.shownDate));
    if (seq !== requestSeq) return;
    listResult = r;
    renderList();
  } catch (e) {
    if (seq !== requestSeq) return;
    console.error(e);
    els.songs.innerHTML = '';
    els.listStatus.textContent = t('fetchError');
  }
}

/* ---------- 공유 (F3) ---------- */

function shareUrl(iso, reg = 'all', songId = null) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('date', iso);
  if (reg !== 'all') url.searchParams.set('country', reg);
  if (songId) url.searchParams.set('song', songId);
  return url.toString();
}

/** 버튼을 누른 순간 바로 복사 (권한 요청 없이 되는 방식). 성공하면 true */
function copyText(str) {
  const ta = document.createElement('textarea');
  ta.value = str;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;font-size:16px;'; // 16px: 아이폰 확대 방지
  document.body.append(ta);
  ta.select();
  ta.setSelectionRange(0, str.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

async function share() {
  if (!lastResult) return;
  const top = lastResult.hero;
  const url = shareUrl(lastResult.requested, 'all', top === lastResult.top ? null : top.id);
  const text = t('shareText', formatDate(lastResult.requested), artistNames(top, 2), songTitle(top));
  els.shareMsg.hidden = true;
  if (navigator.share) {
    try {
      await navigator.share({ title: t('shareTitle'), text, url });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return; // 사용자가 취소
    }
  }
  // 12/10: 클립보드 권한이 막힌 브라우저에서 링크 상자가 뜨던 문제 → 권한 없이 되는 복사를 먼저 시도해 바로 복사되게
  if (copyText(`${text}\n${url}`)) {
    els.shareMsg.textContent = t('copied');
    els.shareMsg.hidden = false;
    return;
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    els.shareMsg.textContent = t('copied');
  } catch {
    // 두 방법 다 안 되는 환경에서만: 링크를 직접 복사할 수 있게 보여 줌
    els.shareMsg.innerHTML = `${t('copyManual')}<input class="share-link" readonly>`;
    const input = els.shareMsg.querySelector('input');
    input.value = url;
    input.addEventListener('focus', () => input.select());
  }
  els.shareMsg.hidden = false;
}

/* ---------- 이벤트 ---------- */

function fillInputs(iso) {
  const [y, m, d] = iso.split('-');
  els.year.value = y; els.month.value = String(Number(m)); els.day.value = String(Number(d));
}

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = validateDate(els.year.value, els.month.value, els.day.value);
  if (v.error) {
    showFormError(v.error);
    els.result.hidden = true;
    return;
  }
  showFormError('');
  // 입력 화면 → 결과 화면: 기록을 하나 쌓음 (뒤로 가기 = 입력 화면)
  if (document.body.dataset.view === 'input') history.pushState({ fromInput: true }, '', shareUrl(v.iso, region));
  search(v.iso);
});

[els.year, els.month, els.day].forEach((input) => {
  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '');
    if (input.value.length === Number(input.maxLength) && input !== els.day) {
      (input === els.year ? els.month : els.day).focus();
    }
  });
});

els.picker.addEventListener('change', () => {
  if (els.picker.value) { fillInputs(els.picker.value); showFormError(''); }
});

els.share.addEventListener('click', share);
els.more.addEventListener('click', () => setListOpen(els.more.getAttribute('aria-expanded') !== 'true'));
els.audio.addEventListener('play', () => setPlaying(true));
els.audio.addEventListener('pause', () => setPlaying(false));
els.audio.addEventListener('ended', () => { els.audio.currentTime = 0; setPlaying(false); });
els.audio.addEventListener('timeupdate', updateProgress);
els.audio.addEventListener('loadedmetadata', updateProgress);

els.regionInputs.forEach((input) => input.addEventListener('change', onRegionChange));
// '다른 날짜 찾기': 입력칸을 비우고 입력 화면으로
els.again.addEventListener('click', () => { goInput({ clear: true }); els.year.focus(); });
// 브라우저 뒤로·앞으로 가기: 주소에 날짜가 없으면 입력 화면, 있으면 그 날짜 결과
window.addEventListener('popstate', () => {
  const q = new URLSearchParams(location.search).get('date');
  if (!q) { requestSeq++; els.submit.disabled = false; LoadingScreen.hide(); setView('input'); return; }
  if (lastResult && lastResult.requested === q) { setView('result'); els.result.hidden = false; return; }
  fillInputs(q);
  const v = validateDate(...q.split('-'));
  if (!v.error) search(v.iso);
});

/* ----- 언어 바꾸기 ----- */
function applyStaticText() {
  document.documentElement.lang = lang;
  document.title = t('pageTitle');
  document.querySelector('meta[name="description"]').content = t('pageDesc');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    el.dataset.i18nAttr.split(';').forEach((pair) => {
      const [attr, key] = pair.split(':');
      el.setAttribute(attr, key.startsWith('region.') ? t('region')[key.slice(7)] : t(key));
    });
  });
  document.querySelectorAll('#langs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
}

function setLang(next, { redraw = true } = {}) {
  lang = LANGS.includes(next) ? next : 'ko';
  try { localStorage.setItem('birthSongLang', lang); } catch { /* 저장 불가 환경은 무시 */ }
  applyStaticText();
  if (!redraw) return;
  // 지금 보이는 화면을 새 언어로 다시 그림 (재생 중이던 미리 듣기는 멈춤)
  if (!els.error.hidden) {
    const v = validateDate(els.year.value, els.month.value, els.day.value);
    showFormError(v.error || '');
  }
  if (redrawStatus && (!els.status.hidden || !$('loading').hidden)) redrawStatus(); // 로딩 중에도 문구를 바꾼 언어로
  if (lastResult && !els.hero.hidden) { renderHero(lastResult.hero); renderList(); }
  if (!els.shareMsg.hidden) els.shareMsg.hidden = true;
}
document.querySelectorAll('#langs button').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));

// 처음 언어: 주소 ?lang= → 지난번 선택 → 브라우저 언어 (한국어가 아니면 영어)
function initialLang(params) {
  const q = params.get('lang');
  if (LANGS.includes(q)) return q;
  try { const saved = localStorage.getItem('birthSongLang'); if (LANGS.includes(saved)) return saved; } catch { /* 무시 */ }
  return (navigator.language || 'ko').toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

// 공유 링크(?date=YYYY-MM-DD)로 들어오면 바로 조회
(function init() {
  const today = todayLocal();
  els.picker.max = toISO(today.y, today.m, today.d);
  els.picker.min = `${MIN_YEAR}-01-01`;
  const params = new URLSearchParams(location.search);
  setLang(initialLang(params), { redraw: false });
  const c = params.get('country');
  if (c && c in REGIONS) {
    region = c;
    els.regionInputs.forEach((i) => { i.checked = i.value === c; });
  }
  const q = params.get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) {
    fillInputs(q);
    const v = validateDate(...q.split('-'));
    const song = params.get('song');
    if (v.error) showFormError(v.error); else search(v.iso, /^Q\d+$/.test(song || '') ? song : null);
  }
})();

// 테스트용 노출
window.__birthSong = { validateDate, findBirthSongs, buildQuery, fetchRaw, pickSongs, countByRegion };
