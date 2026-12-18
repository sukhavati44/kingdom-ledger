// 왕관의 무게 — 화면 진행 v2: 연초 보고 → 국정 지도 → 정치·외교 결정 → 연말 정산 → 역사 비교
import * as E from './engine.js';
import { drawMap, spriteHTML, provAt, PROV, ANIM_SPRITE, svgPoint } from './map.js';
import { sfx, setSfx } from './sfx.js';

const SAVE_KEY = 'kingdom-ledger-v2', PREF_KEY = 'kingdom-ledger-prefs';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const main = $('#main');
const DIPLO_LABEL = { alliance: '동맹 맺기', trade: '무역 협정', negotiate: '협상·양보', deter: '군사 시위' };
const DIPLO_DESC = r => ({ alliance: `국고 ${r.allianceCost}을 쓰고 그 나라와 전쟁하지 않는다. 다른 나라는 경계한다.`, trade: '처음 맺으면 관계 +8·경제가 좋아진다. 이미 맺은 협정은 갱신만 된다(관계 +2).', negotiate: `국고 ${r.negotiateCost}(없으면 안정)을 내주고 3턴간 평화를 약속받는다.`, deter: '국내 위신은 오르지만 상대가 군비를 더 늘린다.' });
const hasBatchim = w => { const c = (w || '').trim().slice(-1).charCodeAt(0) - 0xAC00; return c >= 0 && c <= 11171 && c % 28 !== 0; };
const isRieul = w => { const c = (w || '').trim().slice(-1).charCodeAt(0) - 0xAC00; return c >= 0 && c % 28 === 8; };
const wa = w => w + (hasBatchim(w) ? '과' : '와');
const ro = w => w + (hasBatchim(w) && !isRieul(w) ? '으로' : '로');
const TABS = [['tax', '세금'], ['budget', '예산·국채'], ['build', '건설'], ['army', '군대'], ['trade', '교역'], ['reform', '제도 개혁'], ['diplo', '외교']];

let SC, AS = { portraits: {}, scenes: {}, opening: null, icons: {}, sprites: {} }, st = null;
let prefs = { zoom: 1, demo: false, sound: true };
let glossRe = null;

// ---------- 부팅 ----------
async function loadJSON(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${url} (${r.status})`); return r.json(); }
async function boot() {
  try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') }; } catch { }
  const dataUrl = new URLSearchParams(location.search).get('data') || 'data/scenario.json';
  try { SC = await loadJSON(dataUrl); }
  catch (e) {
    main.innerHTML = `<div class="panel"><h1>자료를 불러오지 못했습니다</h1><p>${esc(e.message)}</p><p class="hint">인터넷 연결을 확인하거나, 파일을 직접 열었다면 웹 주소로 열어 주세요.</p><button class="btn" onclick="location.reload()">다시 시도</button></div>`;
    $('#app').removeAttribute('aria-busy'); return;
  }
  try { AS = { ...AS, ...(await loadJSON('assets/manifest.json')) }; } catch { /* 에셋 없으면 대체 그림 */ }
  const sfxFiles = {}; for (const [k, v] of Object.entries(AS.audio || {})) if (k.startsWith('sfx_') && v) sfxFiles[k.slice(4)] = asset(v);
  setSfx(prefs.sound, sfxFiles);
  applyPrefs();
  const terms = (SC.glossary || []).map(g => g.term).filter(Boolean).sort((a, b) => b.length - a.length);
  glossRe = terms.length ? new RegExp('(' + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g') : null;
  try { const raw = localStorage.getItem(SAVE_KEY); if (raw) { const s = JSON.parse(raw); if (E.validSave(SC, s)) st = s; else localStorage.removeItem(SAVE_KEY); } }
  catch { localStorage.removeItem(SAVE_KEY); }
  $('#app').removeAttribute('aria-busy');
  bindGlobal();
  showTitle();
}
function save() { try { if (st) localStorage.setItem(SAVE_KEY, JSON.stringify(st)); } catch { } }
function savePrefs() { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { } }
function applyPrefs() {
  document.documentElement.style.setProperty('--text-zoom', prefs.demo ? Math.max(1.3, prefs.zoom) : prefs.zoom); // 글자 크기 변수는 :root에서 계산되므로 시연 모드 배율도 :root에 건다
  document.body.classList.toggle('demo', !!prefs.demo);
  document.querySelectorAll('[data-zoom]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.zoom === +prefs.zoom)));
  $('[data-act="demo"]')?.setAttribute('aria-pressed', String(!!prefs.demo));
  const s = $('[data-act="sound"]'); if (s) { s.setAttribute('aria-pressed', String(!!prefs.sound)); s.textContent = prefs.sound ? '소리 켬' : '소리 끔'; }
  setSfx(prefs.sound, undefined);
}

// ---------- 공통 조각 ----------
const asset = p => p ? (/^(https?:|data:|assets\/)/.test(p) ? p : 'assets/' + p) : null;
function portrait(id, mood, fallbackName) {
  const c = SC.characters?.[id] || {}, key = c.portrait || id;
  const src = asset((mood && AS.portraitMoods?.[key]?.[mood]) || AS.portraits?.[key]);
  const name = c.name || fallbackName || id;
  return src ? `<img class="portrait ${mood ? 'mood-' + mood : ''}" src="${esc(src)}" alt="${esc(name)}" loading="lazy">`
    : `<span class="portrait" aria-hidden="true">${esc(name.slice(0, 1))}</span>`;
}
function linkTerms(text) { const t = esc(text); return glossRe ? t.replace(glossRe, m => `<button type="button" class="term" data-term="${m}">${m}</button>`) : t; }
function sceneBg(el, scene) { const src = asset(AS.scenes?.[scene]); el.classList.toggle('noimg', !src); el.style.backgroundImage = src ? `url("${src}")` : ''; }
const statLabel = k => SC.stats[k]?.label || k;
const fmtDelta = (k, v) => `<span class="delta ${(k === 'debt' ? -v : v) > 0 ? 'up' : 'down'}">${esc(statLabel(k))} ${v > 0 ? '▲ +' : '▼ '}${v}</span>`;
const num = v => Math.round(v * 10) / 10;
const effText = (eff, suffix = '') => Object.entries(eff || {}).filter(([, v]) => v).map(([k, v]) => `${statLabel(k)} ${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}${suffix}`).join(', ');
const order = () => E.turnOrder(SC);
const chapterOf = id => SC.chapters.find(c => c.id === id);
const rivalName = id => st.rivals.find(r => r.id === id)?.name || id;
const evById = id => SC.events.find(e => e.id === id);
const centerMap = () => { const w = $('.mapwrap'); if (w && w.scrollWidth > w.clientWidth) w.scrollLeft = (w.scrollWidth - w.clientWidth) * .45; };
let toastT;
function toast(msg, bad) { const t = $('#toast'); if (!t) return; t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = 'toast', 2600); if (bad) sfx('fail'); }

// 정산·역사·결말 단계에서는 turnIdx가 이미 다음 해로 넘어가 있으므로 방금 마친 해를 보여 준다
const shownIdx = () => Math.max(0, Math.min(order().length - 1, (['settle', 'history'].includes(st.step) || st.ended) ? st.turnIdx - 1 : st.turnIdx));
function renderTop() {
  $('#topbar').hidden = false; $('#stats').hidden = false;
  const o = order()[shownIdx()], ch = chapterOf(o.chapter);
  $('#era').innerHTML = `<b>${esc(ch?.title || '')}</b> · ${esc(ch?.years || '')} · ${shownIdx() + 1}/${order().length}턴`;
  const prev = renderTop.prev || {};
  $('#stats').innerHTML = Object.entries(SC.stats).map(([k, s]) => {
    const v = st.stats[k], unb = k === 'treasury' || k === 'debt';
    const pct = unb ? Math.min(100, v / (s.scale || 300) * 100) : v;
    const low = k === 'debt' ? v > (s.warn ?? 240) : unb ? v < 30 : v < 30;
    const icon = AS.icons?.['stat_' + k] || AS.icons?.[k] || `icons/stat_${k}.svg`;
    const d = prev[k] != null ? v - prev[k] : 0;
    return `<div class="stat ${low ? 'low' : ''} ${d ? 'flash' : ''}" title="${esc(s.desc || '')}">
      <div class="stat-top"><img src="${esc(asset(icon))}" alt="" aria-hidden="true" onerror="this.remove()"><span>${esc(s.label)}</span></div>
      <div class="stat-val">${v}${unb ? '<small>' + esc(s.unit || '') + '</small>' : ''}${d ? `<span class="pop ${(k === 'debt' ? -d : d) > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>` : ''} <span class="stat-band">${esc(E.band(SC, k, v))}</span></div>
      <div class="meter" role="meter" aria-label="${esc(s.label)}" aria-valuemin="0" aria-valuemax="${unb ? (s.scale || 300) : 100}" aria-valuenow="${v}"><i style="width:${Math.max(2, pct)}%"></i></div></div>`;
  }).join('');
  renderTop.prev = { ...st.stats };
}

// ---------- 타이틀 ----------
function showTitle() {
  $('#topbar').hidden = true; $('#stats').hidden = true; renderTop.prev = null;
  const titleImg = asset(AS.scenes?.throne || AS.scenes?.port);
  main.innerHTML = `<section class="title-screen">
    <div class="title-art" style="${titleImg ? `background-image:url('${esc(titleImg)}')` : ''}">${titleImg ? '' : '<svg class="map title-map" aria-hidden="true"></svg>'}<div class="crest"><p>16~18세기 유럽 · 재정·군사 국가</p><h1>왕관의 무게</h1><p>강한 국가는 좋은 국가인가?</p></div></div>
    <div class="title-menu">
      ${st ? `<button class="btn gold" data-go="continue">${st.ended && st.endingShown ? (st.chapterMode ? '단원 체험 결과 다시 보기' : '결말·보고서 다시 보기') : `이어하기 (${shownIdx() + 1}/${order().length}턴)`}</button>` : ''}
      <button class="btn" data-go="new">새 왕국 시작 (오프닝부터)</button>
      <button class="btn ghost" data-go="chapters">단원별 체험</button>
      <button class="btn ghost" data-go="opening">오프닝 다시 보기</button>
      <button class="btn ghost" data-go="glossary">개념 사전</button>
      <button class="btn ghost" data-go="howto">플레이 방법</button>
      ${st ? '<button class="btn ghost" data-go="reset">저장 기록 지우기</button>' : ''}
      <p class="hint">진행은 이 기기 브라우저에만 저장됩니다. 이름 등 개인정보는 받지 않습니다.</p>
    </div></section>`;
  const tm = $('.title-map'); if (tm) { const demo = E.newGame(SC, { seed: 7 }); demo.routes = Object.fromEntries((SC.routes || []).map(r => [r.id, 1])); demo.ships = 4; drawMap(tm, { sc: SC, st: demo, AS }); }
  main.onclick = e => {
    const g = e.target.closest('[data-go]')?.dataset.go; if (!g) return;
    sfx('click');
    if (g === 'continue') resume();
    if (g === 'new') { if (st && !confirm('진행 중인 왕국이 있습니다. 새로 시작할까요?')) return; st = E.newGame(SC); save(); playOpening(startTurn); }
    if (g === 'chapters') showChapters();
    if (g === 'opening') playOpening(showTitle);
    if (g === 'glossary') openGlossary();
    if (g === 'howto') openHowTo();
    if (g === 'reset' && confirm('저장된 진행 기록을 지울까요?')) { localStorage.removeItem(SAVE_KEY); st = null; showTitle(); }
  };
  main.focus();
}
function showChapters() {
  main.innerHTML = `<div class="panel wide"><h1>단원별 체험</h1><p>원하는 장부터 시작합니다. 앞 장의 결과는 그 시기의 대표적 상태로 미리 정해집니다(교육용 설정).</p>
    <div class="chapter-grid">${SC.chapters.map((c, i) => `<button data-ch="${esc(c.id)}"><b>${i + 1}장. ${esc(c.title)}</b><small>${esc(c.years || '')} · ${esc((c.concepts || []).join(', '))}</small></button>`).join('')}</div>
    <div class="btnrow"><button class="btn ghost" data-back>← 처음 화면</button></div></div>`;
  main.onclick = e => {
    if (e.target.closest('[data-back]')) return showTitle();
    const id = e.target.closest('[data-ch]')?.dataset.ch;
    if (id) { if (st && !confirm('저장된 왕국 기록(결말·답안 포함)이 있습니다. 단원 체험을 시작하면 그 기록이 이 체험으로 바뀝니다. 계속할까요?')) return; st = E.newGame(SC, { chapterId: id }); save(); startTurn(); }
  };
}
function resume() { if (st.ended && (st.endingShown || !['settle', 'history'].includes(st.step))) return showEnding(); renderStep(); }

// ---------- 턴 ----------
function startTurn() {
  st.turnEvents = E.eventsForTurn(SC, st).map(e => e.id);
  Object.assign(st, { step: 'brief', picks: [], turnJournal: [], taxStart: { ...st.tax }, routeStart: { ...st.routes }, tab: 'tax', sel: 'capital', selUnit: null, diplo: null, turnReforms: [], preStats: { ...st.stats }, preInst: { ...st.inst } });
  if (!st.turnEvents.length) { st.ended = true; save(); return showEnding(); }
  save(); renderStep();
}
function renderStep() {
  renderTop();
  if (!st.turnEvents?.length) return startTurn();
  ({ brief: viewBrief, map: viewMap, decide: viewDecide, settle: viewSettle, history: viewHistory }[st.step] || viewBrief)();
  save();
}
function go(step) { st.step = step; renderStep(); main.focus({ preventScroll: true }); window.scrollTo(0, 0); }
const decisionsLeft = () => st.turnEvents.map(evById).filter(e => E.hasChoices(e) && !st.picks.some(p => p.ev === e.id));

function dialogueHTML(lines) {
  return lines.map(l => { const c = SC.characters?.[l.speaker] || {}; return `<div class="line">${portrait(l.speaker, l.mood)}<div><div class="who">${esc(c.name || '')} <span class="hint">${esc(c.role || '')}</span></div><div class="bubble">${linkTerms(l.text)}</div></div></div>`; }).join('');
}
function viewBrief() {
  const evs = st.turnEvents.map(evById), ev = evs[0];
  const ch = chapterOf(ev.chapter) || chapterOf(order()[st.turnIdx].chapter);
  main.innerHTML = `<div class="game-brief"><section class="stage" id="stage"></section></div>`;
  const stage = $('#stage'); sceneBg(stage, ev.scene);
  const extra = evs.slice(1).map(x => `<div class="urgent"><span class="kicker k-urgent">급보</span><h2>${esc(x.title)}</h2><p>${linkTerms(x.situation)}</p><div class="dialogue">${dialogueHTML(x.dialogue || [])}</div></div>`).join('');
  stage.innerHTML = `<div class="panel">
    <span class="kicker k-era">연초 보고 · ${esc(ch?.title || '')} · ${esc(ch?.years || '')}</span>
    <h1>${esc(ev.title)}</h1><p class="situation">${linkTerms(ev.situation)}</p>
    <div class="dialogue" id="dlg"></div>${extra}
    ${ev.goal ? `<p class="goal"><b>이번 해 과제</b> ${linkTerms(ev.goal)}</p>` : ''}
    <div class="btnrow"><button class="btn" id="next-line">다음 말 ▶</button><button class="btn gold" id="to-map">국정 지도 펼치기 ▶</button></div></div>`;
  const lines = ev.dialogue || []; let shown = 0;
  const dlg = $('#dlg'), nb = $('#next-line');
  const show = n => { dlg.insertAdjacentHTML('beforeend', dialogueHTML(lines.slice(shown, n))); shown = Math.min(n, lines.length); if (shown >= lines.length) nb.hidden = true; };
  show(1);
  nb.onclick = () => { sfx('paper'); show(shown + 1); };
  $('#to-map').onclick = () => { sfx('paper'); go('map'); };
  (lines.length > 1 ? nb : $('#to-map')).focus();
}

// ---------- 국정 지도 ----------
function viewMap() {
  main.innerHTML = `<div class="mapgame">
    <div class="mapcol"><div class="mapwrap"><svg id="map" class="map" role="group" aria-label="루메르 왕국 지도. 지방을 눌러 건설, 연대를 끌어 배치"></svg><div class="map-legend" aria-hidden="true">지방을 눌러 건설 · 연대 깃발을 끌거나 눌러서 이동 · 주변국을 눌러 외교</div></div>
      <div class="reacts" id="reacts" aria-live="polite"></div></div>
    <aside class="ctrl" aria-label="국정 조작">
      <div class="ledger" id="ledger" aria-live="polite"></div>
      <div class="tabs" role="tablist">${TABS.map(([id, l]) => `<button role="tab" id="tab-${id}" data-tab="${id}" aria-selected="${st.tab === id}" aria-controls="tp">${l}</button>`).join('')}</div>
      <div class="tabpanel" id="tp" role="tabpanel"></div>
      ${(() => { const g = st.turnEvents.map(evById).find(e => e.goal); return g ? `<p class="goal mini-goal"><b>이번 해 과제</b> ${esc(g.goal)}${g.goalReward ? ` <span class="amt">보상: ${esc(effText(g.goalReward))}</span>` : ''}</p>` : ''; })()}
      <div class="btnrow end"><button class="btn gold" id="endyear">${decisionsLeft().length ? '어전 회의로 ▶' : '한 해 마치기 ▶'}</button></div>
    </aside></div><div id="toast" class="toast" role="status"></div>`;
  refreshMap(); refreshPanel(); centerMap();
  $('.tabs').onclick = e => { const t = e.target.closest('[data-tab]'); if (!t) return; st.tab = t.dataset.tab; sfx('click'); document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b === t))); refreshPanel(); save(); };
  $('.tabs').onkeydown = e => { if (!/Arrow(Left|Right)/.test(e.key)) return; const i = TABS.findIndex(t => t[0] === st.tab), n = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0]; $(`#tab-${n}`).click(); $(`#tab-${n}`).focus(); };
  $('#endyear').onclick = () => { sfx('paper'); if (decisionsLeft().length) go('decide'); else finishYear(); };
  bindMapPointer($('#map'));
  $('#tp').onclick = onPanelClick; $('#tp').oninput = onPanelInput; $('#tp').onchange = onPanelChange;
}
function refreshMap(extra = {}) {
  const svg = $('#map'); if (!svg) return;
  drawMap(svg, { sc: SC, st, AS, sel: st.sel, selUnit: st.selUnit, interactive: true, ...extra });
  const pv = E.preview(SC, st), th = E.threats(SC, st), danger = th.filter(t => t.level >= 2);
  $('#ledger').innerHTML = `<div class="coins">${spriteHTML(AS, 'coins', 34)}<div><b>${st.stats.treasury}</b><small>만 냥 국고</small></div></div>
    <div class="flow" title="연말 예상 (전쟁·돌발 사건 제외)"><span class="up">세입 +${pv.rev.total}</span><span class="down">군·시설 유지 −${pv.upkeep}</span><span class="down">이자 −${pv.interest} (${(pv.rate * 100).toFixed(1)}%)</span>${pv.spend ? `<span class="down">예산 집행 −${pv.spend}</span>` : ''}${pv.borrowed ? `<span class="down">부족분 급차입 ${pv.borrowed}</span>` : ''}<span class="${pv.borrowed ? 'down' : 'up'}"><b>연말 예상 국고 ${pv.endTreasury}</b></span></div>
    ${st.campaign ? `<p class="warnline">⚔ 출정 예정: ${esc(rivalName(st.campaign))} — 연말에 전비·보급 ${E.campaignOdds(SC, st, st.campaign).cost} (위 예상에 빠짐). 외교 탭에서 취소할 수 있다.</p>` : ''}
    ${danger.length ? `<p class="warnline">⚠ 전쟁 위험: ${danger.map(t => `${esc(rivalName(t.id))}(${t.level === 3 ? '매우 높음' : '높음'})`).join(', ')} — 국경 방어를 늘리거나 외교로 풀어 보세요.</p>` : ''}`;
  const firstYear = st.turnIdx === 0 || (st.chapterMode && order().findIndex(o => o.chapter === st.chapterMode) === st.turnIdx);
  if (firstYear && !st.tutorialDone) {
    const j = (st.turnJournal || []).join(' ');
    const steps = [
      ['세금 저울을 움직여 보기 (세금 탭)', (SC.taxes || []).some(t => (st.taxStart?.[t.id] ?? st.tax[t.id]) !== st.tax[t.id])],
      ['항로에 배를 보내 보기 (교역 탭)', (SC.routes || []).some(r => (st.routeStart?.[r.id] || 0) !== (st.routes[r.id] || 0))],
      ['지방을 눌러 시설 짓기 (건설 탭)', /완공/.test(j)],
      ['연대 깃발을 끌어 국경에 배치하기', /진군|이동/.test(j)],
    ];
    const done = steps.filter(s => s[1]).length;
    $('#quest') ? null : $('#reacts').insertAdjacentHTML('beforebegin', '<div id="quest" class="quest" aria-live="polite"></div>');
    $('#quest').innerHTML = `<b>첫 해 길잡이 ${done}/${steps.length}</b><ol>${steps.map(([t, ok]) => `<li class="${ok ? 'ok' : ''}">${ok ? '✓' : '○'} ${t}</li>`).join('')}</ol>${done === steps.length ? '<p>좋습니다! 오른쪽 아래 <b>한 해 마치기</b>로 결과를 확인하세요.</p>' : ''}`;
    if (done === steps.length && !st.questFanfare) { st.questFanfare = true; sfx('fanfare'); }
  } else $('#quest')?.remove();
  const rs = E.reactions(SC, st, 3);
  $('#reacts').innerHTML = rs.map(r => { const c = SC.characters?.[r.speaker] || {}; return `<div class="react ${esc(r.mood || '')}">${portrait(r.speaker, r.mood)}<div><b>${esc(c.name || '')}</b> <span class="hint">${esc(c.role || '')}</span><p>${esc(r.text)}</p></div></div>`; }).join('');
}
const TROPHY_KEY = 'kingdom-ledger-trophies';
function trophies() { try { return JSON.parse(localStorage.getItem(TROPHY_KEY) || '[]'); } catch { return []; } }
function checkAch() {
  const got = E.checkAchievements(SC, st); if (!got.length) return;
  const all = new Set(trophies()); got.forEach(a => all.add(a.id)); try { localStorage.setItem(TROPHY_KEY, JSON.stringify([...all])); } catch { }
  got.forEach((a, i) => setTimeout(() => achToast(a), i * 1800));
}
function achToast(a) {
  sfx('fanfare');
  const d = document.createElement('div'); d.className = 'ach'; d.setAttribute('role', 'status');
  d.innerHTML = `${spriteHTML(AS, a.icon || 'scroll', 44)}<div><small>업적 달성</small><b>${esc(a.title)}</b><span>${esc(a.desc || '')}</span></div>`;
  document.body.append(d); setTimeout(() => d.classList.add('out'), 3600); setTimeout(() => d.remove(), 4200);
}
function flyCoins(prov, n = 5) {
  const from = $('.ledger .coins'), svg = $('#map'), c = PROV[prov]?.c; if (!from || !svg || !c || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = from.getBoundingClientRect(), m = svg.getScreenCTM(); if (!m) return;
  const tx = m.a * c[0] + m.e, ty = m.d * c[1] + m.f;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span'); s.className = 'flycoin';
    s.style.left = a.left + 16 + 'px'; s.style.top = a.top + 16 + 'px';
    s.style.setProperty('--dx', tx - a.left - 16 + (i - n / 2) * 6 + 'px'); s.style.setProperty('--dy', ty - a.top - 16 + 'px');
    s.style.animationDelay = i * 70 + 'ms'; document.body.append(s); setTimeout(() => s.remove(), 1200 + i * 70);
  }
}
function journal(text) { (st.turnJournal ||= []).push(text); }
function act(fn, ok, okSound = 'coin', extra) {
  const why = fn();
  if (why) { toast(why, true); return false; }
  if (ok) journal(ok);
  sfx(okSound); if (ok) toast(ok);
  renderTop(); refreshMap(extra); refreshPanel(); checkAch(); save();
  return true;
}
function floatAt(prov, text) {
  const svg = $('#map'), c = PROV[prov]?.c; if (!svg || !c) return;
  const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  t.setAttribute('x', c[0]); t.setAttribute('y', c[1] - 60); t.setAttribute('text-anchor', 'middle'); t.setAttribute('class', 'floater'); t.textContent = text;
  svg.append(t); setTimeout(() => t.remove(), 1600);
}

function panelTax() {
  const pv = E.preview(SC, st);
  return (SC.taxes || []).map(t => {
    const lv = st.tax[t.id] || 0, max = (t.levels?.length ?? 4) - 1;
    const locked = Object.entries(t.requires || {}).filter(([l, r]) => !E.policyAllowed({ requires: r }, st)).map(([l, r]) => `${t.levels?.[l]}: ${E.reqText(SC, r)}`);
    return `<div class="ctl"><label for="tax-${t.id}"><b>${esc(t.label)}</b> <span class="lvname">${esc(t.levels?.[lv] ?? lv)}</span> <span class="amt">+${pv.rev.byTax[t.id] ?? 0}</span></label>
      <input type="range" id="tax-${t.id}" data-tax="${t.id}" min="0" max="${max}" step="1" value="${lv}" aria-valuetext="${esc(t.levels?.[lv] ?? lv)}">
      <div class="ticks">${(t.levels || []).map(l => `<span>${esc(l)}</span>`).join('')}</div>
      <p class="hint">단계마다: ${esc(effText(t.perLevel, '/턴'))}${locked.length ? ` · 잠김 — ${esc(locked.join(' / '))}` : ''}</p></div>`;
  }).join('') + `<p class="hint">세입은 경제력 × 세율 × 징수 효율(관료제·징세 관청·청부)로 정해진다. 누가 세금을 내고 누가 면제받는지가 계층의 반응을 바꾼다.</p>`;
}
function panelBudget() {
  const tr = Math.max(0, st.stats.treasury), lim = E.bondLimit(SC, st), rate = E.interestRate(SC, st);
  const row = (k, label, desc, max) => `<div class="ctl"><label for="bud-${k}"><b>${label}</b> <span class="amt">${st.budget[k]}</span></label><input type="range" id="bud-${k}" data-bud="${k}" min="0" max="${Math.max(0, max)}" step="5" value="${Math.min(st.budget[k], max)}"><p class="hint">${desc}</p></div>`;
  return `<h3>연말 예산 집행</h3>${row('welfare', '구휼·민생', '10마다 주민생활 +1 (곡물 배급·빈민 구제)', tr)}${row('court', '궁정 의례·후원', '15마다 정치 안정 +1 (귀족·관리의 충성)', tr)}${row('repay', '국채 상환', '빚을 갚으면 이자가 줄고 신용이 오른다', Math.min(tr, st.stats.debt))}
    <h3>국채 발행 <span class="hint">현재 이율 ${(rate * 100).toFixed(1)}% · 이번 해 한도 ${lim}</span></h3>
    <div class="ctl"><label for="bond"><b>빌릴 금액</b> <span class="amt" id="bondv">${Math.min(st.bondDraft || 0, lim)}</span></label><input type="range" id="bond" min="0" max="${lim}" step="10" value="${Math.min(st.bondDraft || 0, lim)}"><button class="btn" data-do="bond" ${lim ? '' : 'disabled'}>국채 발행</button>
    <p class="hint">빌린 돈은 바로 국고에 들어오지만 매년 이자를 내야 한다. 신용이 높을수록, 국채 제도가 정비될수록 이율이 낮다.</p></div>`;
}
function panelBuild() {
  const p = st.sel || 'capital', here = st.prov[p].b;
  return `<div class="ctl"><label for="prov-sel"><b>지방 선택</b></label><select id="prov-sel" data-sel>${Object.entries(PROV).map(([id, x]) => `<option value="${id}" ${id === p ? 'selected' : ''}>${x.name}</option>`).join('')}</select></div>
    <p>${esc(PROV[p].name)}의 시설: ${here.length ? here.map(b => esc(SC.buildings.find(x => x.id === b)?.label || b)).join(', ') : '없음'} (${here.length}/4)</p>
    <div class="cards">${(SC.buildings || []).map(b => { const why = E.canBuild(SC, st, b.id, p);
      return `<button class="card-btn" data-build="${b.id}" ${why ? 'aria-disabled="true"' : ''} title="${esc(why || '')}">${spriteHTML(AS, b.id, 40)}<span><b>${esc(b.label)}</b> <span class="cost">${b.cost}</span><br><small>${esc(effText(b.perTurn, '/턴'))}${b.defense ? ` 방어 +${b.defense}` : ''}${b.ships ? ` 배 +${b.ships}` : ''}${b.collect ? ` 징수 +${Math.round(b.collect * 100)}%` : ''}${b.upkeep ? ` · 유지 ${b.upkeep}` : ''}</small>${why ? `<br><small class="why">${esc(why)}</small>` : ''}</span></button>`; }).join('')}</div>`;
}
function panelArmy() {
  const th = E.threats(SC, st);
  return `<div class="cards">${(SC.units || []).map(u => { const why = E.canRecruit(SC, st, u.id);
    return `<button class="card-btn" data-recruit="${u.id}" ${why ? 'aria-disabled="true"' : ''}>${spriteHTML(AS, u.id, 40)}<span><b>${esc(u.label)}</b> 모집 <span class="cost">${u.cost}</span><br><small>전투력 ${u.power}${u.drill ? ' (훈련으로 성장)' : ''} · 유지 ${u.upkeep}/턴${u.desertOnDeficit ? ' · 급료 못 주면 탈영' : ''}</small>${why ? `<br><small class="why">${esc(why)}</small>` : ''}</span></button>`; }).join('')}</div>
    <h3>연대 배치 <span class="hint">지도에서 깃발을 끌어도 된다. 주변국 위에 놓으면 출정</span></h3>
    <ul class="units">${st.units.map(u => `<li class="${st.selUnit === u.id ? 'sel' : ''}">${spriteHTML(AS, u.type, 24)} <b>${u.type === 'regular' ? '상비군' : '용병'}</b> 전투력 ${u.power}
      <select data-move="${u.id}" aria-label="배치 지방">${Object.entries(PROV).map(([id, x]) => `<option value="${id}" ${u.loc === id ? 'selected' : ''}>${x.name}</option>`).join('')}</select>
      <button class="mini" data-disband="${u.id}" aria-label="해산">해산</button></li>`).join('') || '<li>연대가 없다</li>'}</ul>
    <h3>국경 방어</h3><table class="tbl"><thead><tr><th>상대</th><th>상대 군사력</th><th>우리 방어</th><th>위험</th></tr></thead><tbody>${th.map(t => `<tr><td>${esc(rivalName(t.id))}</td><td>${st.rivals.find(r => r.id === t.id).military}</td><td>${t.defense}</td><td class="lv${t.level}">${t.shielded ? '평화' : ['낮음', '주의', '높음', '전쟁 임박'][t.level]}</td></tr>`).join('')}</tbody></table>
    <p class="hint">방어 = 전국 군사력의 일부 + 그 국경에 둔 연대 + 요새. 군비를 늘리면 이웃도 군비를 늘린다(군비 경쟁).</p>`;
}
function panelTrade() {
  const free = st.ships - E.shipsAssigned(st), hasYard = E.buildingCount(st, 'shipyard') > 0;
  return `<p>${spriteHTML(AS, 'ship', 28)} 배 <b>${st.ships}</b>척 (남은 배 ${free}) <button class="btn" data-do="ship" ${hasYard ? '' : 'aria-disabled="true"'}>배 건조 (${E.R(SC).shipCost})</button>${hasYard ? '' : '<br><small class="why">항구도시에 조선소를 지으면 배를 만들 수 있다</small>'}</p>
    <ul class="routes">${(SC.routes || []).map(r => { const n = st.routes[r.id] || 0, locked = r.requires && !E.policyAllowed({ requires: r.requires }, st);
      return `<li><div><b>${esc(r.label)}</b> <span class="amt">배당 +${r.perShip}</span> <small>배 손실 위험 ${Math.round((r.risk || 0) * 100)}%</small><br><small>${esc([r.note || '', effText(r.perTurn, '/턴'), r.delayed ? '시차: ' + r.delayed.note : '', r.rival ? wa(rivalName(r.rival)) + ' 관계 개선' : '', locked ? '잠김: ' + E.reqText(SC, r.requires) : ''].filter(Boolean).join(' · '))}</small></div>
      <div class="stepper"><button class="mini" data-ship="${r.id}" data-d="-1" aria-label="${esc(r.label)} 배 빼기">−</button><b>${n}</b><button class="mini" data-ship="${r.id}" data-d="1" aria-label="${esc(r.label)} 배 보내기">＋</button></div></li>`; }).join('')}</ul>
    <p class="hint">배는 해마다 항로를 오가며 배당을 가져온다. 먼 항로일수록 이익과 위험이 크다.</p>`;
}
function panelReform() {
  const rows = (SC.reforms || []).map(f => { const done = st.reformsDone.includes(f.id), why = done ? null : E.canReform(SC, st, f.id);
    return { f, done, why, html: `<li class="${done ? 'done' : why ? 'locked' : 'ready'}"><div><b>${esc(f.label)}</b> ${done ? '<span class="badge">실행됨</span>' : ''}<br><small>${esc(f.desc || '')}</small><br><small>${esc(SC.institutions[f.institution]?.label || '')} → ${esc(SC.institutions[f.institution]?.levels?.[f.to] ?? f.to)}${f.cost?.treasury ? ` · 국고 ${f.cost.treasury}` : ''}${f.effects ? ' · ' + esc(effText(f.effects)) : ''}</small>${why && !done ? `<br><small class="why">${esc(why)}</small>` : ''}</div>${done ? '' : `<button class="btn ${why ? '' : 'gold'}" data-reform="${f.id}" ${why ? 'aria-disabled="true"' : ''}>실행</button>`}</li>` }; });
  const inst = Object.entries(SC.institutions || {}).map(([k, i]) => { const lv = st.inst[k] ?? 0, max = i.max ?? 3; return `<div class="inst"><span>${esc(i.label)}</span><span class="pips" aria-label="${lv}/${max}단계">${Array.from({ length: max }, (_, n) => `<i class="${n < lv ? 'on' : ''}"></i>`).join('')}</span><span class="lv">${esc(i.levels?.[lv] || '')}</span></div>`; }).join('');
  return `<div class="instbox">${inst}</div><ul class="reforms">${rows.filter(r => !r.why || r.done).concat(rows.filter(r => r.why && !r.done)).map(r => r.html).join('')}</ul>`;
}
function panelDiplo() {
  const used = st.diplo;
  return `${used ? `<p class="goal">이번 해 외교: ${esc(rivalName(used.rival))}에 ${DIPLO_LABEL[used.action]} (한 해 한 번)</p>` : '<p class="hint">한 해에 외교 행동 한 번. 지도에서 주변국을 눌러도 된다.</p>'}
    ${st.rivals.map(r => { const t = E.threats(SC, st).find(x => x.id === r.id);
      return `<div class="rivalbox ${st.selRival === r.id ? 'sel' : ''}">${portrait(r.envoy || 'envoy_' + r.id, null, r.name)}<div><b>${esc(r.name)}</b> <small>${{ aggressive: '팽창을 노림', trader: '상업 중심', cautious: '신중함' }[r.personality] || ''}</small><br><small>군사력 ${r.military} · 경제 ${r.economy} · 관계 ${r.relation > 0 ? '+' : ''}${r.relation} · 위험 ${t?.shielded ? '평화' : ['낮음', '주의', '높음', '전쟁 임박'][t?.level ?? 0]}</small>
      <div class="seg">${Object.entries(DIPLO_LABEL).map(([k, l]) => `<button data-dip="${k}" data-rv="${r.id}" ${used ? 'aria-disabled="true"' : ''} title="${esc(DIPLO_DESC(E.R(SC))[k])}">${l}</button>`).join('')}</div>${campRow(r)}</div></div>`; }).join('')}`;
}
function campRow(r) {
  const why = E.canCampaign(SC, st, r.id), on = st.campaign === r.id, o = E.campaignOdds(SC, st, r.id), bp = PROV[E.borderOf(r.id)]?.name || '';
  return `<div class="camp"><button class="btn ${on ? 'gold' : 'war'}" data-camp="${r.id}" ${why && !on ? 'aria-disabled="true"' : ''}>${on ? '출정 취소' : '⚔ 출정'}</button><small>${on ? `연말에 ${esc(bp)}에서 진군 · ` : `${esc(bp)}에서 출발 · `}우리 공격 <b>${o.mine}</b> 대 상대 수비 <b>${o.theirs}</b> · 전비 ${E.R(SC).warCost} + 보급 ${E.R(SC).supplyPerUnit}×${o.units} = <b>${o.cost}</b>${o.short ? `<br><span class="why">국고가 ${o.cost}보다 적어 보급이 끊긴다: 공격 전력이 더 줄어든다</span>` : ''}<br>공격하는 쪽은 보급선이 길어 전력이 ${Math.round(E.R(SC).supplyFactor * 100)}%만 발휘된다. 지금 예상 전력이다. 연말 훈련·상대 증강·운에 따라 달라진다. 국경을 넘는 연대는 강한 순으로 ${E.R(SC).campaignMaxUnits}개까지, 나머지는 전국 군사력으로 보탠다. 출정 중에도 다른 나라가 쳐들어올 수 있다.${why && !on ? `<br><span class="why">${esc(why)}</span>` : ''}</small></div>`;
}
function refreshPanel() {
  const tp = $('#tp'); if (!tp) return;
  tp.setAttribute('aria-labelledby', 'tab-' + st.tab);
  tp.innerHTML = { tax: panelTax, budget: panelBudget, build: panelBuild, army: panelArmy, trade: panelTrade, reform: panelReform, diplo: panelDiplo }[st.tab]();
  $('#endyear') && ($('#endyear').textContent = decisionsLeft().length ? '어전 회의로 ▶' : '한 해 마치기 ▶');
}
function onPanelClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (b.getAttribute('aria-disabled') === 'true') { toast(b.querySelector('.why')?.textContent || b.title || '지금은 할 수 없다', true); return; }
  if (d.build) { const p = st.sel || 'capital', def = SC.buildings.find(x => x.id === d.build); if (act(() => E.build(SC, st, d.build, p), `${PROV[p].name}에 ${def.label} 완공`, 'hammer', { justBuilt: { prov: p } })) { floatAt(p, `−${def.cost}`); flyCoins(p); } }
  if (d.recruit) { if (act(() => E.recruit(SC, st, d.recruit, st.sel || 'capital'), `${SC.units.find(x => x.id === d.recruit)?.label || '연대'} 모집`, 'drum')) { floatAt(st.sel || 'capital', '깃발이 올랐다'); flyCoins(st.sel || 'capital', 3); } }
  if (d.disband) { if (confirm('이 연대를 해산할까요? 유지비는 줄지만 군사력도 준다.')) act(() => E.disband(SC, st, d.disband), '연대를 해산했다', 'paper'); }
  if (d.ship) act(() => E.assignShip(SC, st, d.ship, +d.d), null, +d.d > 0 ? 'sail' : 'click');
  if (d.do === 'ship') act(() => E.buildShip(SC, st), '새 배가 진수했다', 'hammer');
  if (d.do === 'bond') { const v = +$('#bond').value; if (!v) return toast('빌릴 금액을 정하세요', true); if (act(() => E.issueBonds(SC, st, v), `국채 ${v}만 냥 발행 — 이율 ${(E.interestRate(SC, st) * 100).toFixed(1)}%`, 'coins')) st.bondDraft = 0; }
  if (d.reform) { const f = SC.reforms.find(x => x.id === d.reform); if (act(() => E.reform(SC, st, d.reform), null, 'fanfare')) { st.turnReforms.push(f.id); unlockBanner(f); } } // 개혁은 엔진이 연대기에 직접 남긴다
  if (d.camp) { const why = E.campaign(SC, st, d.camp); if (why) return toast(why, true); return campaignChanged(d.camp); }
  if (d.dip) {
    if (st.diplo) return toast('외교는 한 해에 한 번', true);
    if (st.campaign === d.rv && ['alliance', 'negotiate'].includes(d.dip)) st.campaign = null; // 화친하면 출정은 거둔다
    const before = st.stats.treasury; const notes = [];
    E.applyDiplomacy(SC, st, d.dip, d.rv, notes); st.diplo = { action: d.dip, rival: d.rv }; journal(`${rivalName(d.rv)}에 ${DIPLO_LABEL[d.dip]}`); checkAch();
    sfx(d.dip === 'deter' ? 'drum' : 'bell'); toast(`${rivalName(d.rv)}에 ${DIPLO_LABEL[d.dip]}${before !== st.stats.treasury ? ` (국고 ${st.stats.treasury - before})` : ''}`);
    renderTop(); refreshMap(); refreshPanel(); save();
  }
}
function onPanelInput(e) {
  const t = e.target;
  if (t.dataset.tax) { const why = E.setTax(SC, st, t.dataset.tax, +t.value); if (why) { toast(why, true); t.value = st.tax[t.dataset.tax]; } else { sfx('coin'); renderTop(); checkAch(); } refreshMap(); const pos = t.id; refreshPanel(); $('#' + pos)?.focus(); save(); }
  if (t.dataset.bud) { E.setBudget(SC, st, t.dataset.bud, +t.value); t.previousElementSibling.querySelector('.amt').textContent = t.value; refreshMap(); save(); }
  if (t.id === 'bond') { st.bondDraft = +t.value; $('#bondv').textContent = t.value; }
}
function onPanelChange(e) {
  const t = e.target;
  if (t.dataset.move) { act(() => E.moveUnit(SC, st, t.dataset.move, t.value), `${ro(PROV[t.value].name)} 이동`, 'drum'); }
  if (t.hasAttribute('data-sel')) { st.sel = t.value; refreshMap(); refreshPanel(); save(); }
}
function unlockBanner(f) {
  const d = document.createElement('div'); d.className = 'unlock'; d.setAttribute('role', 'status');
  d.innerHTML = `<div class="unlock-card"><span class="kicker k-con">제도 해금</span><h2>${esc(f.label)}</h2><p>${esc(SC.institutions[f.institution]?.label || '')} → <b>${esc(SC.institutions[f.institution]?.levels?.[f.to] ?? f.to)}</b></p>${f.history ? `<p class="hint"><span class="kicker k-real">실제 역사</span> ${linkTerms(f.history)}</p>` : ''}<button class="btn gold">계속</button></div>`;
  document.body.append(d);
  const close = () => d.remove(), btn = d.querySelector('.btn.gold'); btn.onclick = close; btn.focus(); setTimeout(() => d.isConnected && d.classList.add('fade'), 4500); setTimeout(close, 5200);
}
// 출정: 연대를 그 나라와 맞닿은 국경으로 옮기고 출정을 선언한다
function dropOnRival(uid, rv) {
  const prov = E.borderOf(rv); if (!prov) return refreshMap();
  E.moveUnit(SC, st, uid, prov);
  const why = st.campaign === rv ? null : E.campaign(SC, st, rv);
  if (why) { journal(`${ro(PROV[prov].name)} 진군`); toast(`${ro(PROV[prov].name)} 옮겼다. 출정 불가: ${why}`, true); renderTop(); refreshMap(); refreshPanel(); save(); return; }
  campaignChanged(rv);
}
function campaignChanged(rv) {
  const on = st.campaign === rv;
  sfx(on ? 'drum' : 'click'); toast(on ? `${rivalName(rv)} 출정! 연말 정산 때 ${PROV[E.borderOf(rv)].name}에서 진군한다` : '출정을 거두었다');
  renderTop(); refreshMap(); refreshPanel(); save();
}
function bindMapPointer(svg) {
  let drag = null, pan = null, suppressClick = false;
  const wrap = svg.closest('.mapwrap');
  svg.addEventListener('pointerdown', e => {
    const u = e.target.closest('[data-unit]');
    if (!u) { if (e.pointerType === 'touch') pan = { x: e.clientX, y: e.clientY, sl: wrap.scrollLeft, moved: false }; return; }
    drag = { id: u.dataset.unit, x: e.clientX, y: e.clientY, moved: false, g: u }; svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', e => {
    if (pan) { const dx = e.clientX - pan.x, dy = e.clientY - pan.y; if (Math.hypot(dx, dy) > 6) pan.moved = true; if (pan.moved) { wrap.scrollLeft = pan.sl - dx; window.scrollBy(0, -(e.movementY || 0)); } return; }
    if (!drag) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
    if (drag.moved) { const p0 = svgPoint(svg, drag.x, drag.y), p = svgPoint(svg, e.clientX, e.clientY); drag.g.setAttribute('transform', `translate(${p.x - p0.x},${p.y - p0.y})`); drag.g.classList.add('dragging'); }
  });
  const endPan = () => { if (pan?.moved) suppressClick = true; pan = null; };
  svg.addEventListener('pointercancel', () => { pan = null; if (drag) { drag = null; refreshMap(); } });
  svg.addEventListener('pointerup', e => {
    if (pan) return endPan();
    if (!drag) return; const d = drag; drag = null;
    if (!d.moved) { st.selUnit = st.selUnit === d.id ? null : d.id; sfx('click'); refreshMap(); if (st.tab === 'army') refreshPanel(); toast(st.selUnit ? '연대를 골랐다 — 옮길 지방을 누르세요' : '선택 해제'); return; }
    d.g.style.visibility = 'hidden';
    const rv = document.elementsFromPoint(e.clientX, e.clientY).find(x => !d.g.contains(x))?.closest('[data-rival]')?.dataset.rival; // 끌고 온 연대를 뺀 맨 위 요소가 주변국이면 출정
    if (rv) return dropOnRival(d.id, rv);
    const p = provAt(svg, e.clientX, e.clientY);
    if (p) act(() => E.moveUnit(SC, st, d.id, p), `${ro(PROV[p].name)} 진군`, 'drum'); else refreshMap();
  });
  const choose = target => {
    const prov = target.closest('[data-prov]')?.dataset.prov, rv = target.closest('[data-rival]')?.dataset.rival, un = target.closest('[data-unit]')?.dataset.unit;
    if (un) { st.selUnit = st.selUnit === un ? null : un; refreshMap(); return; }
    if (prov) {
      if (st.selUnit) { const id = st.selUnit; st.selUnit = null; act(() => E.moveUnit(SC, st, id, prov), `${ro(PROV[prov].name)} 진군`, 'drum'); return; }
      st.sel = prov; if (st.tab !== 'army') st.tab = 'build'; sfx('click');
      document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === st.tab)));
      refreshMap(); refreshPanel(); save(); return;
    }
    if (rv && st.selUnit) { const id = st.selUnit; st.selUnit = null; return dropOnRival(id, rv); }
    if (rv) { st.selRival = rv; st.tab = 'diplo'; sfx('click'); document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === 'diplo'))); refreshPanel(); save(); }
  };
  svg.addEventListener('click', e => { if (suppressClick) { suppressClick = false; return; } if (e.target.closest('[data-unit]')) return; choose(e.target); });
  svg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(e.target); } });
}

// ---------- 어전 회의 (정치·외교 결정) ----------
function viewDecide() {
  const ev = decisionsLeft()[0];
  if (!ev) return finishYear();
  main.innerHTML = `<div class="game-brief"><section class="stage" id="stage"></section></div>`;
  const stage = $('#stage'); sceneBg(stage, ev.scene);
  stage.innerHTML = `<div class="panel">
    <span class="kicker k-sim">어전 회의 · 국왕의 결정</span><h2>${esc(ev.title)}</h2>
    <p class="situation">${linkTerms(ev.situation)}</p>
    <div class="dialogue">${dialogueHTML(ev.dialogue || [])}</div>
    <div class="choices" role="group" aria-label="선택지">${ev.choices.map(c => `<button type="button" class="choice" data-c="${esc(c.id)}" aria-pressed="false"><b>${esc(c.label)}</b><span>${esc(c.desc || '')}</span></button>`).join('')}</div>
    <div class="btnrow"><button class="btn ghost" id="back">◀ 지도로 돌아가기</button><button class="btn gold" id="confirm" disabled>결정하기 ▶</button></div></div>`;
  let sel = null;
  stage.querySelector('.choices').insertAdjacentHTML('afterend', '<div id="cprev" class="cprev" aria-live="polite"></div>');
  stage.querySelector('.choices').onclick = e => { const c = e.target.closest('[data-c]'); if (!c) return; sel = c.dataset.c; sfx('click'); stage.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', String(b === c))); $('#confirm').disabled = false;
    const ch = ev.choices.find(x => x.id === sel), done = st.picks.map(p => { const e2 = evById(p.ev); return { ev: e2, choice: e2.choices.find(x => x.id === p.choice) }; });
    const tx = Object.entries(ch.tax || {}).map(([k, v]) => { const t = SC.taxes.find(x => x.id === k); return `${t?.label || k}: ${t?.levels?.[st.tax[k]] ?? st.tax[k]} → <b>${t?.levels?.[v] ?? v}</b>`; });
    const pv = E.preview(SC, st, [...done, { ev, choice: ch }]);
    $('#cprev').innerHTML = `${tx.length ? `<p>세율 변경: ${tx.join(', ')}</p>` : ''}<p>이 결정을 반영한 연말 예상 국고 <b>${pv.endTreasury}</b> <small>(전쟁·돌발 사건 제외)</small></p>`; };
  $('#back').onclick = () => go('map');
  $('#confirm').onclick = () => { st.picks.push({ ev: ev.id, choice: sel }); sfx('paper'); if (decisionsLeft().length) viewDecide(); else finishYear(); };
}
function summarizeMap() {
  const j = [...new Set(st.turnJournal || [])];
  for (const t of SC.taxes || []) if ((st.taxStart?.[t.id] ?? st.tax[t.id]) !== st.tax[t.id]) j.push(`${t.label} ${t.levels?.[st.tax[t.id]] ?? st.tax[t.id]}`);
  const rc = (SC.routes || []).filter(r => (st.routeStart?.[r.id] || 0) !== (st.routes[r.id] || 0)).map(r => `${r.label} 배 ${st.routes[r.id] || 0}척`);
  j.push(...rc);
  const sp = Object.entries(st.budget).filter(([, v]) => v).map(([k, v]) => `${{ welfare: '구휼', court: '궁정', repay: '상환' }[k]} ${v}`);
  if (sp.length) j.push('예산 ' + sp.join('·'));
  if (j.length) st.log.push({ turn: st.turnIdx, event: 'map', title: '국정 지도', label: j.join(' / ') });
}
function finishYear() {
  summarizeMap(); if (st.questFanfare || st.turnIdx > 0) st.tutorialDone = true;
  const picks = st.turnEvents.map(evById).map(ev => { const p = st.picks.find(x => x.ev === ev.id); return { ev, choice: p ? ev.choices.find(c => c.id === p.choice) : null }; });
  const goalEv = st.turnEvents.map(evById).find(e => e.goalCheck);
  st.turnResult = E.playTurn(SC, st, picks, {}, null, st.preStats);
  if (goalEv) {
    st.goalResult = E.evalCond(goalEv.goalCheck, st);
    if (st.goalResult && goalEv.goalReward) {
      E.applyEffects(SC, st, goalEv.goalReward);
      const d = {}; for (const k of Object.keys(st.stats)) { const v = st.stats[k] - st.preStats[k]; if (v) d[k] = v; }
      st.turnResult.deltas = d; st.hist[st.hist.length - 1] = { ...st.stats };
    }
  }
  checkAch();
  go('settle');
}

// ---------- 연말 정산 ----------
const INC_PROV = { famine: 'granary', pirate: 'port', silver: 'port', ship: 'port', riot: 'capital', coin: 'capital', plague: 'textile' };
function viewSettle() {
  const r = st.turnResult || { deltas: {}, notes: [], fin: { rev: {} } }, f = r.fin || {};
  const markers = [];
  const items = [];
  items.push({ s: 'coins', html: `<b>세입 +${f.income ?? 0}</b> <small>세금 ${f.rev?.tax ?? 0} · 교역 ${f.rev?.trade ?? 0}${f.rev?.policy ? ' · 기타 ' + f.rev.policy : ''}</small>` });
  items.push({ s: 'drum', html: `군대·시설 유지비 <b class="down">−${f.upkeep ?? 0}</b>` });
  if (f.interest) items.push({ s: 'paper', html: `국채 이자 <b class="down">−${f.interest}</b> <small>(이율 ${((f.rate || 0) * 100).toFixed(1)}%)</small>` });
  const sp = f.spent || {}; if (sp.welfare || sp.court || sp.repay) items.push({ s: 'coin', html: `예산 집행: ${[sp.welfare ? `구휼 ${sp.welfare}` : '', sp.court ? `궁정 ${sp.court}` : '', sp.repay ? `상환 ${sp.repay}` : ''].filter(Boolean).join(' · ')}` });
  for (const n of r.notes || []) {
    if (n.kind === 'war') { markers.push({ prov: n.prov, sprite: 'swords', label: n.won ? '승전' : '패전' }); const R_ = E.R(SC), borrow = n.borrowed ? ` 전비가 모자라 국채가 ${n.borrowed}만 냥 늘었다.` : '';
      if (n.offense) items.push({ s: 'battle', cls: 'alert', html: `<b>출정! · ${n.won ? '승전' : '패전'}</b> 우리 군대가 ${esc(PROV[n.prov]?.name || '')}에서 ${esc(ro(rivalName(n.rival)))} 쳐들어갔다. ${n.won
        ? `전비·보급 −${n.cost}만 냥 · 배상금 +${n.indemnity}만 냥 (차액 ${n.indemnity - n.cost >= 0 ? '+' : '−'}${Math.abs(n.indemnity - n.cost)}만 냥) · 주민생활 −4 · 상대국과 다음 ${R_.armisticeTurns}턴 휴전. 다른 나라들은 우리를 더 경계한다(관계 각각 −6).`
        : `전비·보급 −${n.cost}만 냥 · 연대 1개 손실 · 경제력 −6 · 정치 안정 −10 · 주민생활 −9 · 상대국과 다음 ${R_.armisticeTurns}턴 휴전.`}${n.short ? ' 보급이 끊겨 제 힘을 다 쓰지 못했다.' : ''}${borrow}` }); else items.push({ s: 'battle', cls: 'alert', html: `<b>전쟁!</b> ${esc(rivalName(n.rival))}의 군대가 ${esc(ro(PROV[n.prov]?.name || ''))} 쳐들어왔다. ${n.won ? '막아 냈지만 전비와 희생이 컸다.' : '패했다. 경제와 민심이 크게 흔들렸다.'} 전비 −${n.cost ?? R_.warCost}만 냥.${borrow}` }); }
    if (n.kind === 'campaignOff') items.push({ s: 'fail', cls: 'alert', html: `${esc(rivalName(n.rival))} 출정이 무산됐다: ${esc(n.why)}` });
    if (n.kind === 'incident') { const prov = n.prov || INC_PROV[n.anim] || 'capital'; markers.push({ prov, sprite: ANIM_SPRITE[n.anim] || 'scroll', label: n.label }); items.push({ s: 'alarm', cls: 'alert', html: `<b>돌발 · ${esc(n.label)}</b> ${linkTerms(n.text || '')}` }); }
    if (n.kind === 'deficit') items.push({ s: 'alarm', cls: 'alert', html: `국고가 바닥나 <b>${n.amount}만 냥</b>을 비싼 이자로 급히 빌렸다. 신용 하락.` });
    if (n.kind === 'desert') { markers.push({ prov: 'capital', sprite: 'riot', label: '탈영' }); items.push({ s: 'crowd', cls: 'alert', html: `급료를 받지 못한 용병 연대 ${n.count}개가 떠났다.` }); }
    if (n.kind === 'debtCrisis') items.push({ s: 'alarm', cls: 'alert', html: '<b>재정 위기:</b> 이자가 세입의 절반을 넘었다. 신용과 정치 안정이 흔들린다.' });
    if (n.kind === 'shipLost') { markers.push({ prov: 'port', sprite: 'pirate', label: '배 손실' }); items.push({ s: 'alarm', html: `${esc(SC.routes.find(x => x.id === n.route)?.label || '')}에서 배 ${n.count}척을 잃었다(해적·폭풍).` }); }
    if (n.kind === 'delayedHit') items.push({ s: 'paper', html: `지난 선택의 결과: ${esc(n.note || '')}` });
    if (n.kind === 'delayed') items.push({ s: 'paper', html: `<small>${n.after}턴 뒤 예고: ${esc(n.note || '')}</small>` });
  }
  if ((r.notes || []).filter(n => n.kind === 'war').length >= 2) items.push({ s: 'alarm', cls: 'alert', html: '<b>양면 전쟁!</b> 한 해에 두 곳에서 싸웠다. 전비가 겹치고 국경 방어가 나뉘었다.' });
  for (const x of r.rivals || []) { const b = r.rivalBefore?.find(y => y.id === x.id); if (!b) continue; const dm = x.military - b.military, nm = rivalName(x.id), p = st.rivals.find(y => y.id === x.id);
    if (dm >= 3) items.push({ s: 'drum', html: `${esc(nm)}이(가) 군대를 늘렸다 <b class="down">군 +${dm}</b> <small>${st.stats.military > b.military ? '— 우리의 군비에 맞선 군비 경쟁' : ''}</small>` });
    else if (p && p.relation >= 30 && dm <= 1) items.push({ s: 'bell', html: `${esc(nm)}의 사절이 우호를 전해 왔다.` }); }
  const rv = (r.rivals || []).map(x => { const b = r.rivalBefore?.find(y => y.id === x.id) || x; const dm = x.military - b.military; return `${esc(rivalName(x.id))} 군 ${x.military}${dm ? `(${dm > 0 ? '+' : ''}${dm})` : ''}`; }).join(' · ');
  items.push({ s: 'drum', html: `주변국 변화: ${rv}` });
  let picks = st.picks.map(p => { const e = evById(p.ev), c = e.choices.find(x => x.id === p.choice); return c?.result ? `<div class="pickres"><b>${esc(c.label)}</b><p>${linkTerms(c.result)}</p></div>` : ''; }).join('');
  const gev = st.turnEvents.map(evById).find(e => e.goal);
  if (gev?.goalCheck) { const ok = st.goalResult ?? E.evalCond(gev.goalCheck, st); st.goalResult = ok; picks = `<p class="goal ${ok ? 'ok' : 'miss'}"><b>${ok ? '✓ 과제 달성' : '✗ 과제 미달성'}</b> ${esc(gev.goal)}${ok && gev.goalReward ? ` <span class="amt">보상: ${esc(effText(gev.goalReward))}</span>` : ''}</p>` + picks; }
  main.innerHTML = `<div class="mapgame settle"><div class="mapcol"><div class="mapwrap"><svg id="map" class="map" aria-label="연말의 왕국 지도"></svg></div></div>
    <aside class="ctrl"><span class="kicker k-sim">가상 시뮬레이션 결과 · 연말 정산</span><h2>${Math.min(st.turnIdx, order().length)}턴의 장부</h2>${picks}
    <ol class="settle-list">${items.map((x, i) => `<li class="${x.cls || ''}" style="animation-delay:${i * .35}s">${x.html}</li>`).join('')}</ol>
    <div class="deltas" style="animation-delay:${items.length * .35}s" aria-label="이번 해 지표 변화">${Object.entries(r.deltas || {}).map(([k, v]) => fmtDelta(k, v)).join('') || '<span class="hint">큰 변화 없음</span>'}</div>
    <div class="btnrow"><button class="btn gold" id="next">실제 역사와 비교하기 ▶</button></div></aside></div>`;
  drawMap($('#map'), { sc: SC, st, AS, markers }); centerMap();
  if (!st.settleSeen) { items.forEach((x, i) => setTimeout(() => sfx(x.s), i * 350)); st.settleSeen = true; }
  $('#next').onclick = () => { st.settleSeen = false; st.goalResult = null; go('history'); };
  $('#next').focus();
}

function viewHistory() {
  const evs = st.turnEvents.map(evById);
  const refs = ids => (ids || []).map(id => SC.meta?.sources?.find(s => s.id === id)?.label).filter(Boolean);
  const card = (ev) => { const h = ev.history || {}, src = refs(h.sourceRefs);
    return `<h2>${esc(ev.title)}</h2>
    ${h.real ? `<div class="histcard"><span class="kicker k-real">실제 역사</span><p>${linkTerms(h.real)}</p></div>` : ''}
    ${h.principle ? `<div class="histcard prin"><span class="kicker k-prin">역사적 원리</span><p>${linkTerms(h.principle)}</p></div>` : ''}
    ${h.concept ? `<div class="histcard con"><span class="kicker k-con">교과서 개념</span><p>${linkTerms(h.concept)}</p></div>` : ''}
    ${src.length ? `<p class="src">근거: ${src.map(esc).join(' · ')}</p>` : ''}`; };
  const reforms = (st.turnReforms || []).map(id => SC.reforms.find(f => f.id === id)).filter(f => f?.history).map(f => `<div class="histcard"><span class="kicker k-real">내가 한 개혁과 닮은 실제 역사 · ${esc(f.label)}</span><p>${linkTerms(f.history)}</p>${refs(f.sourceRefs).length ? `<p class="src">근거: ${refs(f.sourceRefs).map(esc).join(' · ')}</p>` : ''}</div>`).join('');
  main.innerHTML = `<div class="game-brief"><section class="stage" id="stage"></section></div>`;
  const stage = $('#stage'); sceneBg(stage, evs[0]?.scene);
  stage.innerHTML = `<div class="panel">${evs.map(card).join('')}${reforms}<p class="hint">연말 정산은 가상 왕국의 시뮬레이션이고, 위 카드는 실제 역사입니다. 무엇이 닮았고 무엇이 다른지 생각해 보세요.</p>
    <div class="btnrow"><button class="btn gold" id="next">${st.ended ? (st.chapterMode ? '단원 체험 마치기' : '왕국의 결말 보기') : '다음 해 ▶'}</button></div></div>`;
  $('#next').onclick = () => { sfx('paper'); if (st.ended) return showEnding(); startTurn(); };
  $('#next').focus();
}

// ---------- 결말·보고서 ----------
function spark(arr) {
  if (!arr || arr.length < 2) return '';
  const max = Math.max(...arr, 1), min = Math.min(...arr, 0), w = 100, h = 30;
  const pts = arr.map((v, i) => `${(i / (arr.length - 1) * w).toFixed(1)},${(h - (v - min) / (max - min || 1) * h).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="#1E4E6D" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function showEnding() {
  st.ended = true; st.endingShown = true; renderTop(); save();
  if (st.chapterMode) return showChapterEnd();
  const end = E.pickEnding(SC, st), fq = SC.finalQuestion || { prompt: '강한 국가는 좋은 국가인가?', evidenceOptions: [] };
  const fin = st.final || { picks: [], text: '' };
  const evalCards = Object.entries(SC.stats).map(([k, s]) => `<div class="card"><b>${esc(s.label)}</b> ${st.stats[k]}${(k === 'treasury' || k === 'debt') ? esc(s.unit || '') : ''} · ${esc(E.band(SC, k, st.stats[k]))}${spark([SC.stats[k].start, ...st.hist.map(h => h[k])])}</div>`).join('');
  const others = (SC.endings || []).filter(e => e.id !== end.id && e.title).map(e => esc(e.title));
  main.innerHTML = `<section class="ending"><div class="mapgame end"><div class="mapcol"><div class="mapwrap"><svg id="map" class="map" aria-label="마지막 해의 왕국 지도"></svg></div></div>
    <div class="ctrl"><span class="kicker k-sim">가상 시뮬레이션 결말</span><h1>${esc(end.title)}</h1><p>${linkTerms(end.text)}</p>${end.history ? `<div class="histcard"><span class="kicker k-real">실제 역사와 비교</span><p>${linkTerms(end.history)}</p></div>` : ''}</div></div>
    <div class="panel wide"><h2>왕국 평가 — 하나의 점수로 매기지 않는다</h2><div class="eval">${evalCards}</div>
    <h3>국가 제도</h3><p>${Object.entries(SC.institutions || {}).map(([k, i]) => `${esc(i.label)}: ${esc(i.levels?.[st.inst[k]] ?? st.inst[k])}`).join(' · ')}</p>
    <p><b>전쟁:</b> ${esc(warSummary())}</p>
    <h3>나의 통치 연대기</h3><ol class="timeline">${st.log.map(l => `<li>${l.turn + 1}턴 「${esc(l.title)}」 — ${esc(l.label)}</li>`).join('')}</ol>
    ${others.length ? `<p class="hint">다른 길로 갔다면 만날 수 있었던 결말: ${others.join(' · ')}</p>` : ''}
    ${(SC.achievements || []).length ? `<h3>이번 판 업적 ${(st.achievements || []).length}개 · 이 기기에서 모은 업적 ${trophies().length}/${SC.achievements.length}</h3>${(() => { const lk = SC.achievements.filter(a => !trophies().includes(a.id) && !(st.achievements || []).includes(a.id)); const h = lk[Math.floor(Math.random() * lk.length)]; return h ? `<p class="goal"><b>다음 판 도전</b> ${esc(h.hint || h.desc || '')}</p>` : ''; })()}<div class="achgrid">${SC.achievements.map(a => { const now = (st.achievements || []).includes(a.id), ever = trophies().includes(a.id); return `<div class="achcard ${now ? 'now' : ever ? 'ever' : 'locked'}">${spriteHTML(AS, a.icon || 'scroll', 36)}<div><b>${ever || now ? esc(a.title) : '???'}</b><small>${ever || now ? esc(a.desc || '') : '아직 얻지 못한 업적'}</small>${now && a.history ? `<small class="ahist">실제 역사: ${esc(a.history)}</small>` : ''}</div></div>`; }).join('')}</div>` : ''}</div>
  <div class="panel wide"><span class="kicker k-con">마지막 질문</span><h1>${esc(fq.prompt)}</h1>${fq.guide ? `<p>${linkTerms(fq.guide)}</p>` : ''}
    <fieldset class="plain"><legend class="pol-label">내 판단의 근거를 고르세요 (여러 개)</legend><div class="evidence">${(fq.evidenceOptions || []).map((o, i) => `<label><input type="checkbox" data-ev="${i}" ${fin.picks.includes(i) ? 'checked' : ''}><span>${esc(typeof o === 'string' ? o : o.text)}</span></label>`).join('')}</div></fieldset>
    <label class="pol-label" for="judge">나의 판단 (내 왕국의 결과와 실제 역사 근거를 함께 쓰세요. 이름 등 개인정보는 쓰지 마세요)</label>
    <textarea id="judge" maxlength="2000" placeholder="예: 내 왕국은 군사력은 강했지만 … 그래서 나는 강한 국가가 …라고 생각한다. 왜냐하면 실제 역사에서도 …">${esc(fin.text)}</textarea>
    <div class="btnrow"><button class="btn gold" id="mk">경영 보고서 만들기</button><button class="btn ghost" id="again">새 왕국 시작</button><button class="btn ghost" id="home">처음 화면</button></div><div id="rep"></div></div></section>`;
  drawMap($('#map'), { sc: SC, st, AS }); centerMap();
  sfx(st.stats.stability < 35 ? 'crowd' : 'fanfare');
  const keep = () => { st.final = { picks: [...main.querySelectorAll('[data-ev]:checked')].map(x => +x.dataset.ev), text: $('#judge').value }; save(); const r = $('#rep .report'); if (r) r.textContent = reportText(end); }; // 보고서를 만든 뒤 답안을 고쳐도 보고서·복사·저장이 최신 답안을 따른다
  main.oninput = keep; main.onclick = null;
  $('#mk').onclick = () => { keep(); showReport(end); };
  $('#again').onclick = () => { if (confirm('지금 왕국의 기록을 지우고 새로 시작할까요? (보고서는 먼저 복사·저장하세요)')) { st = E.newGame(SC); save(); playOpening(startTurn); } };
  $('#home').onclick = showTitle;
}
function warSummary() {
  const off = st.offensives || 0, win = st.conquests || 0;
  return `전체 전쟁 ${st.wars}회 · 방어전 ${st.wars - off}회 · 출정 ${off}회${off ? `(출정에서 ${win}승 ${off - win}패)` : ''}`;
}
function reportText(end) {
  const fq = SC.finalQuestion || {}, L = [];
  L.push('왕관의 무게 — 최종 경영 보고서', `작성 시각: ${new Date().toLocaleString('ko-KR')}`, '※ 루메르는 가상 왕국이며 수치는 교육용 모형이다.', '');
  L.push(`[결말] ${end.title}`, end.text, '', '[지표별 평가]');
  for (const [k, s] of Object.entries(SC.stats)) L.push(`- ${s.label}: ${st.stats[k]}${(k === 'treasury' || k === 'debt') ? (s.unit || '') : ''} (${E.band(SC, k, st.stats[k])})`);
  L.push('', '[국가 제도]'); for (const [k, i] of Object.entries(SC.institutions || {})) L.push(`- ${i.label}: ${i.levels?.[st.inst[k]] ?? st.inst[k]}`);
  L.push('', '[군대·시설·교역]', `- 연대 ${st.units.length}개 (상비군 ${st.units.filter(u => u.type === 'regular').length}), 배 ${st.ships}척, ${warSummary()}`);
  for (const [p, v] of Object.entries(st.prov)) if (v.b.length) L.push(`- ${PROV[p].name}: ${v.b.map(b => SC.buildings.find(x => x.id === b)?.label || b).join(', ')}`);
  L.push('', '[주변국]'); for (const r of st.rivals) L.push(`- ${r.name}: 군사력 ${r.military}, 경제력 ${r.economy}, 관계 ${r.relation}`);
  if ((st.achievements || []).length) L.push('', '[업적] ' + st.achievements.map(id => SC.achievements?.find(a => a.id === id)?.title || id).join(', '));
  L.push('', '[통치 연대기]'); for (const l of st.log) L.push(`${l.turn + 1}턴 「${l.title}」 → ${l.label}`);
  L.push('', `[마지막 질문] ${fq.prompt || '강한 국가는 좋은 국가인가?'}`, '내가 고른 근거:');
  for (const i of st.final?.picks || []) { const o = fq.evidenceOptions?.[i]; if (o) L.push(`- ${typeof o === 'string' ? o : o.text}`); }
  L.push('나의 판단:', st.final?.text?.trim() || '(아직 쓰지 않음)');
  return L.join('\n');
}
function showReport(end) {
  $('#rep').innerHTML = `<h2>최종 경영 보고서</h2><div class="report" tabindex="0">${esc(reportText(end))}</div>
    <div class="btnrow"><button class="btn gold" id="cp">복사하기</button><button class="btn" id="dl">파일로 저장(.txt)</button><button class="btn ghost" id="pr">인쇄</button><span id="cpmsg" class="hint" aria-live="polite"></span></div>`;
  $('#cp').onclick = async () => {
    const txt = reportText(end);
    try { await navigator.clipboard.writeText(txt); $('#cpmsg').textContent = '복사했습니다. 학급 게시판이나 과제 칸에 붙여 넣으세요.'; }
    catch { const r = document.createRange(); r.selectNodeContents($('.report')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); $('#cpmsg').textContent = '자동 복사가 막혀 내용을 선택해 두었습니다. Ctrl+C(길게 눌러 복사)로 복사하세요.'; }
  };
  $('#dl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + reportText(end)], { type: 'text/plain;charset=utf-8' })); a.download = '왕관의무게_경영보고서.txt'; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  $('#pr').onclick = () => print();
  $('#rep').scrollIntoView({ behavior: 'smooth' });
}
function showChapterEnd() {
  const ch = chapterOf(st.chapterMode), idx = SC.chapters.indexOf(ch), next = SC.chapters[idx + 1];
  main.innerHTML = `<div class="panel wide"><span class="kicker k-con">단원 체험 완료</span><h1>${esc(ch.title)}</h1>
    <p>이 장에서 다룬 개념: ${(ch.concepts || []).map(c => `<b>${linkTerms(c)}</b>`).join(', ')}</p>
    <h3>이번 장의 선택</h3><ol class="timeline">${st.log.map(l => `<li>「${esc(l.title)}」 — ${esc(l.label)}</li>`).join('') || '<li>정책 결정 없이 국정 조작만 했다</li>'}</ol>
    <div class="eval">${Object.entries(SC.stats).map(([k, s]) => `<div class="card"><b>${esc(s.label)}</b> ${st.stats[k]} · ${esc(E.band(SC, k, st.stats[k]))}</div>`).join('')}</div>
    <div class="btnrow">${next ? '<button class="btn gold" id="nx">이어서 다음 장 하기 ▶</button>' : ''}<button class="btn" id="full">처음부터 전체 게임</button><button class="btn ghost" id="home">처음 화면</button></div></div>`;
  if (next) $('#nx').onclick = () => { st.chapterMode = next.id; st.ended = false; startTurn(); };
  $('#full').onclick = () => { st = E.newGame(SC); save(); playOpening(startTurn); };
  $('#home').onclick = showTitle;
}

// ---------- 모달 ----------
let lastFocus = null;
function openModal(title, html, after) { lastFocus = document.activeElement; $('#modal-title').textContent = title; $('#modal-body').innerHTML = html; $('#modal').hidden = false; after?.($('#modal-body')); $('.modal-x').focus(); }
function closeModal() { $('#modal').hidden = true; lastFocus?.focus?.(); }
function openGlossary(term) {
  const g = SC.glossary || [];
  openModal('개념 사전', `<input class="gloss-search" type="search" placeholder="낱말 찾기 (예: 국채)" aria-label="개념 찾기"><dl class="gloss">${g.map(x => `<dt id="g-${esc(x.term)}">${esc(x.term)}</dt><dd>${esc(x.def)}${x.sourceRefs?.length ? ` <span class="src">(${x.sourceRefs.map(id => esc(SC.meta?.sources?.find(s => s.id === id)?.label || id)).join(', ')})</span>` : ''}</dd>`).join('')}</dl>`, body => {
    const inp = $('.gloss-search', body);
    inp.oninput = () => { const q = inp.value.trim(); body.querySelectorAll('dt').forEach(dt => { const show = !q || dt.textContent.includes(q) || dt.nextElementSibling.textContent.includes(q); dt.hidden = dt.nextElementSibling.hidden = !show; }); };
    if (term) { const dt = body.querySelector(`[id="g-${CSS.escape(term)}"]`); dt?.classList.add('hit'); dt?.scrollIntoView(); }
  });
}
function openSources() {
  const s = SC.meta?.sources || [];
  openModal('출처와 근거', `<p>${esc(SC.meta?.modelNotice || '')}</p><ul>${s.map(x => `<li>${esc(x.label)}${x.verified === false ? ' <span class="hint">(확인 필요)</span>' : ''}</li>`).join('')}</ul>${(AS.credits || []).length ? `<h3>그림·소리</h3><ul>${AS.credits.map(c => `<li>${esc(c.file)} — ${esc(c.source)}${c.license ? ' · ' + esc(c.license) : ''}</li>`).join('')}</ul>` : ''}<p class="hint">효과음은 브라우저에서 합성한 소리입니다.</p>`);
}
function openHowTo() {
  openModal('플레이 방법', `<ol>
    <li><b>연초 보고</b>: 시대 상황과 신하들의 말을 듣고 이번 해 과제를 확인합니다.</li>
    <li><b>국정 지도</b>(핵심): 세금 저울을 움직이고, 지방을 눌러 시설을 짓고, 연대 깃발을 국경으로 끌어 배치하고(주변국 위에 놓으면 <b>출정</b>), 항로에 배를 보내고, 국채를 발행하거나 갚고, 조건이 되면 제도 개혁을 실행합니다. 주변국을 눌러 외교도 합니다. 오른쪽 위 <b>연말 예상</b>이 바로바로 바뀝니다.</li>
    <li><b>어전 회의</b>: 정치·외교 사건이 있는 해에는 국왕이 직접 결정합니다.</li>
    <li><b>연말 정산</b>: 세입·유지비·이자, 돌발 사건, 전쟁, 이웃 나라의 군비 경쟁이 지도 위에 나타납니다. 어떤 결과는 몇 해 뒤에 나타납니다.</li>
    <li><b>역사 비교</b>: 실제 역사·역사적 원리·교과서 개념을 확인합니다.</li>
    <li>마지막에 <b>"강한 국가는 좋은 국가인가?"</b>에 근거를 들어 답하고 보고서를 저장합니다.</li></ol>
    <p>지표는 하나의 점수로 합치지 않습니다. 군사력·국고·국채·신용·경제·주민생활·정치 안정·권리는 서로 부딪칩니다. 정답 전략은 없습니다.</p>
    <p class="hint">키보드: Tab으로 이동, Enter로 선택, 탭은 ←→. 연대는 '군대' 탭의 목록에서도 옮길 수 있습니다. 시연 모드에서는 → 키로 다음 화면.</p>`);
}
function openLedger() {
  if (!st) return;
  const inst = Object.entries(SC.institutions || {}).map(([k, i]) => `<li>${esc(i.label)}: ${esc(i.levels?.[st.inst[k]] ?? st.inst[k])}</li>`).join('');
  openModal('왕국 현황', `<ul>${inst}</ul><p>연대 ${st.units.length}개 · 배 ${st.ships}척 · 전쟁 ${st.wars}회</p><ul>${st.rivals.map(r => `<li>${esc(r.name)}: 군사력 ${r.military}, 경제 ${r.economy}, 관계 ${r.relation}</li>`).join('')}</ul>${st.delayed.length ? `<h3>다가오는 결과</h3><ul>${st.delayed.map(d => `<li>${d.due - st.turnIdx + 1}턴 안: ${esc(d.note || '')}</li>`).join('')}</ul>` : ''}`);
}

// ---------- 오프닝 ----------
const FALLBACK_SHOTS = [ // 장면 그림(scene)이 있으면 그 그림, 없으면 살아 있는 지도 위 카메라 이동(vb = 보이는 영역)
  { scene: 'port', caption: '바다 너머에서 은과 향신료를 실은 배들이 돌아온다. 은은 먼 시장에서 비단과 바뀐다.', dur: 7, vb: [0, 260, 900, 560], sfx: 'sail' },
  { caption: '이웃 왕국들도 같은 바다와 땅을 노린다. 국경 너머로 북소리가 들린다.', dur: 7, vb: [900, 180, 700, 440], sfx: 'drum' },
  { scene: 'camp', caption: '전쟁은 길어지고, 평화가 와도 급료는 든다. 그 비용은 누가 내는가?', dur: 7, vb: [640, 0, 900, 560], sfx: 'battle' },
  { scene: 'bank', caption: '왕실 장부의 빈칸이 늘어난다. 이자는 쌓이고, 빚은 다음 왕에게 넘겨진다.', dur: 7, vb: [0, 170, 520, 325], sfx: 'coins' },
  { scene: 'village', caption: '농민은 세금을, 상인은 관세를, 귀족은 특권을 이야기한다.', dur: 7, vb: [520, 180, 520, 330], sfx: 'crowd', unrest: true },
  { scene: 'throne', caption: '그리고 오늘, 새 국왕이 왕좌에 오른다.', dur: 7, vb: [520, 300, 520, 325], sfx: 'fanfare' },
  { caption: '강한 나라를 세울 것인가. 그 값은 누가 치르는가.', dur: 6, vb: [0, 0, 1600, 1000], sfx: 'bell', unrest: true },
];
let opTimer = null, opAudio = [];
function playOpening(done) {
  const shots = AS.opening?.shots?.length ? AS.opening.shots : FALLBACK_SHOTS;
  const op = $('#opening'), stageEl = $('#op-stage'), cap = $('#op-caption'), prog = $('#op-progress');
  const total = shots.reduce((a, s) => a + (s.dur || 6), 0);
  op.hidden = false; stageEl.innerHTML = ''; let i = -1, elapsed = 0, finished = false;
  const stopAudio = () => { opAudio.forEach(a => { a.pause(); a.removeAttribute('src'); }); opAudio = []; };
  const playFile = (src, vol = .7) => { if (!src || !prefs.sound) return; const a = new Audio(asset(src)); a.volume = vol; a.play().catch(() => { }); opAudio.push(a); };
  if (AS.opening?.narration) playFile(AS.opening.narration);
  if (AS.opening?.music) playFile(AS.opening.music, .35);
  const key = e => { if (e.key === 'Escape') finish(); };
  const tick = setInterval(() => { elapsed += .25; prog.style.width = Math.min(100, elapsed / total * 100) + '%'; }, 250);
  function finish() { if (finished) return; finished = true; clearTimeout(opTimer); clearInterval(tick); stopAudio(); op.hidden = true; stageEl.innerHTML = ''; document.removeEventListener('keydown', key); done(); }
  const next = () => {
    i++; if (i >= shots.length) return finish();
    const s = shots[i], el = document.createElement('div');
    el.className = 'op-shot kb'; el.style.setProperty('--dur', (s.dur || 6) + 1 + 's');
    el.style.setProperty('--kx', (i % 2 ? 2 : -2) + '%'); el.style.setProperty('--ky', (i % 3 - 1) + '%');
    const img = s.img || AS.scenes?.[s.scene];
    if (s.video) { const v = document.createElement('video'); v.src = asset(s.video); v.muted = true; v.autoplay = true; v.playsInline = true; v.setAttribute('aria-hidden', 'true'); if (img) v.poster = asset(img); el.append(v); }
    else if (img) el.style.backgroundImage = `url("${asset(img)}")`;
    else if (s.vb) { // 지도 컷
      const demo = E.newGame(SC, { seed: 11 }); demo.ships = 6; demo.routes = Object.fromEntries((SC.routes || []).map(r => [r.id, r.id === 'rival_trade' ? 0 : 2]));
      demo.rivals.forEach(r => { r.military += 40; r.relation = -40; }); demo.stats.treasury = 300;
      if (s.unrest) { demo.stats.livelihood = 20; demo.stats.stability = 20; }
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'map op-map');
      drawMap(svg, { sc: SC, st: demo, AS }); svg.setAttribute('viewBox', s.vb.join(' ')); svg.setAttribute('preserveAspectRatio', 'xMidYMid slice'); el.append(svg);
    }
    else el.style.background = `radial-gradient(ellipse at ${30 + i * 9}% 40%, #6B5A3E 0%, #1E1B17 70%)`;
    stageEl.append(el); requestAnimationFrame(() => el.classList.add('on'));
    [...stageEl.children].slice(0, -2).forEach(x => x.remove());
    if (i === shots.length - 1) stageEl.insertAdjacentHTML('beforeend', '<div class="op-title"><b>왕관의 무게</b><span>강한 국가는 좋은 국가인가?</span></div>');
    cap.textContent = s.caption || '';
    if (s.sfx) { if (/\.(mp3|ogg|wav)$/.test(s.sfx)) playFile(s.sfx); else sfx(s.sfx); }
    opTimer = setTimeout(next, (s.dur || 6) * 1000);
  };
  document.addEventListener('keydown', key);
  $('#op-skip').onclick = finish;
  const snd = $('#op-sound'); const lab = () => { snd.setAttribute('aria-pressed', String(prefs.sound)); snd.textContent = prefs.sound ? '소리 켬' : '소리 끔'; }; lab();
  snd.onclick = () => { prefs.sound = !prefs.sound; savePrefs(); applyPrefs(); lab(); opAudio.forEach(a => a.muted = !prefs.sound); };
  $('#op-skip').focus();
  next();
}

// ---------- 전역 조작 ----------
function bindGlobal() {
  document.addEventListener('click', e => {
    const t = e.target.closest('.term');
    if (t) { e.stopPropagation(); return openGlossary(t.dataset.term); }
    const z = e.target.closest('[data-zoom]');
    if (z) { prefs.zoom = +z.dataset.zoom; savePrefs(); applyPrefs(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'close' || e.target.id === 'modal') return closeModal();
    if (a === 'glossary') openGlossary();
    if (a === 'sources') openSources();
    if (a === 'ledger') openLedger();
    if (a === 'menu') { if (confirm('처음 화면으로 갈까요? 진행은 자동 저장되어 있습니다.')) showTitle(); }
    if (a === 'demo') { prefs.demo = !prefs.demo; savePrefs(); applyPrefs(); }
    if (a === 'sound') { prefs.sound = !prefs.sound; savePrefs(); applyPrefs(); if (prefs.sound) sfx('coin'); }
    if (a === 'fullscreen') { if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.().catch(() => { }); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#modal').hidden) return closeModal();
    if (prefs.demo && e.key === 'ArrowRight' && $('#modal').hidden && $('#opening').hidden && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && document.activeElement?.getAttribute('role') !== 'tab') {
      ($('#next-line:not([hidden])') || $('#to-map') || $('#next') || $('#confirm:not([disabled])'))?.click();
    }
  });
  window.addEventListener('error', ev => console.error(ev.error || ev.message));
}

boot();
