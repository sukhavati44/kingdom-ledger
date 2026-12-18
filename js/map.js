// 살아 있는 지도 (SVG). 그림 파일이 manifest.map.base / manifest.sprites 에 있으면 그것을 쓰고, 없으면 동판화풍 벡터 대체본.
import * as E from './engine.js';

const NS = 'http://www.w3.org/2000/svg';
export const PROV = {
  port: { name: '항구도시', c: [555, 505], poly: '470,400 560,370 640,390 655,470 650,560 640,640 560,660 500,620 455,560 480,480', fill: '#DCE4D2' },
  capital: { name: '왕도', c: [760, 495], poly: '640,390 760,370 870,400 880,500 860,610 760,630 650,600 655,470', fill: '#EAD9B8' },
  granary: { name: '북부 곡창', c: [745, 290], poly: '560,370 600,260 700,200 820,210 900,240 910,330 870,400 760,370 640,390', fill: '#E8E0B0' },
  northmarch: { name: '북동 변경', c: [1000, 320], poly: '900,240 980,190 1080,210 1120,300 1100,390 1000,420 880,430 870,400 910,330', fill: '#D5DCC4' },
  eastmarch: { name: '동부 변경', c: [1000, 530], poly: '880,430 1000,420 1100,390 1130,480 1110,590 1040,660 940,660 860,610 880,500', fill: '#DED3C0' },
  textile: { name: '남부 직물 도시', c: [720, 720], poly: '500,620 560,660 640,640 650,600 760,630 860,610 940,660 900,760 800,820 680,830 580,790 520,720', fill: '#E6D4C6' },
};
export const RIVAL_POS = {
  r1: { c: [1370, 520], poly: '1120,300 1250,170 1600,150 1600,900 1250,900 1110,590 1130,480', fill: '#C9B9A8' },
  r3: { c: [950, 95], poly: '560,120 600,0 1320,0 1250,170 1120,300 1080,210 980,190 900,240 820,210 700,200 600,260', fill: '#BCC5C9' },
  r2: { c: [205, 805], poly: '60,700 200,640 330,690 360,800 300,920 150,960 50,880', fill: '#C7D2C0' },
};
export const ROUTES = {
  silver: 'M470,525 C400,560 260,600 130,605 S30,625 0,690',
  spice: 'M495,610 C455,720 430,860 425,1000',
  baltic: 'M478,425 C400,300 250,180 50,40',
  rival_trade: 'M468,548 C400,630 320,700 255,760',
};
const SLOT = [[-62, -38], [62, -38], [-62, 44], [62, 44]];
// 사건 표시 자리(지방 중심 기준). 동부 변경·남부 직물 도시는 위쪽에 이웃 지방 연대가 오므로 오른쪽에 둔다
const MARK_OFF = { capital: [0, -86], granary: [0, -86], port: [0, -86], northmarch: [0, -86], eastmarch: [88, -6], textile: [120, 10] };

// 대체 스프라이트 (24×24 좌표 기준, 잉크 선)
const SPR = {
  village: '<path d="M3 20h18M5 20v-7l4-4 4 4v7M13 20v-5l3-3 3 3v5" fill="#F7F1E3" stroke="#2B2620" stroke-width="1.6"/>',
  town: '<path d="M2 21h20M3 21v-8l4-4 4 4v8M11 21V9l3-6 3 6v12M17 21v-7l3-3 2 3v7" fill="#F2E6CC" stroke="#2B2620" stroke-width="1.5"/><path d="M14 3v-2" stroke="#2B2620"/>',
  city: '<path d="M1 22h22M2 22v-9l3-3 3 3v9M8 22V8l4-7 4 7v14M16 22v-10l3-3 3 3v10" fill="#EBDDBE" stroke="#2B2620" stroke-width="1.5"/><circle cx="12" cy="11" r="1.6" fill="#2B2620"/><path d="M4 16h2M18 16h2M11 15h2" stroke="#2B2620"/>',
  palace: '<path d="M2 22h20M3 22V11h18v11M6 11V7h12v4M9 7V4l3-2 3 2v3" fill="#F2DFA8" stroke="#2B2620" stroke-width="1.5"/><path d="M8 4l1-2 1 2M14 4l1-2 1 2" stroke="#B8913A" stroke-width="1.4" fill="none"/><path d="M10 22v-5h4v5" fill="#2B2620"/>',
  fort: '<path d="M12 2l4 4h5l-1 6 3 4-6 2-5 5-5-5-6-2 3-4-1-6h5z" fill="#D9D2C4" stroke="#2B2620" stroke-width="1.5"/><rect x="9" y="10" width="6" height="6" fill="#8A7B66" stroke="#2B2620"/>',
  shipyard: '<path d="M2 17h20l-3 4H5z" fill="#A47A4C" stroke="#2B2620" stroke-width="1.4"/><path d="M5 17V4h1v13M6 5h12l-2 5" stroke="#2B2620" stroke-width="1.4" fill="none"/><path d="M16 10v3" stroke="#2B2620"/>',
  manufactory: '<path d="M2 21h20M3 21V10l6-4 6 4v11M15 21v-8h6v8" fill="#E2D2B6" stroke="#2B2620" stroke-width="1.5"/><path d="M5 13h8M5 16h8M5 19h8" stroke="#7A3E2B"/><path d="M17 15h2v4h-2" stroke="#2B2620" fill="#B8913A"/>',
  taxoffice: '<path d="M3 21h18M4 21V10h16v11M2 10l10-7 10 7z" fill="#E9E2D0" stroke="#2B2620" stroke-width="1.5"/><circle cx="12" cy="15" r="3" fill="#C9A44C" stroke="#2B2620"/><path d="M12 13.5v3" stroke="#2B2620"/>',
  bank: '<path d="M2 21h20M3 19h18M2 9l10-6 10 6z" fill="#EEE8DA" stroke="#2B2620" stroke-width="1.5"/><path d="M5 10v9M9 10v9M15 10v9M19 10v9" stroke="#2B2620" stroke-width="2"/>',
  printing: '<path d="M4 21h16M6 21V9h12v12" fill="#F3ECDD" stroke="#2B2620" stroke-width="1.5"/><path d="M8 12h8M8 15h8M8 18h5" stroke="#2B2620"/><path d="M9 9V5h6v4" fill="#D6C7A8" stroke="#2B2620"/>',
  merc: '<path d="M6 22V2" stroke="#2B2620" stroke-width="2"/><path d="M7 3h13l-3 4 3 4H7z" fill="#B8913A" stroke="#2B2620" stroke-width="1.3"/><path d="M7 7h13" stroke="#7A3E2B" stroke-width="2"/>',
  regular: '<path d="M6 22V2" stroke="#2B2620" stroke-width="2"/><path d="M7 3h14v8H7z" fill="#1E4E6D" stroke="#2B2620" stroke-width="1.3"/><path d="M11 5l2 2 3-3" stroke="#F4EEE2" stroke-width="1.5" fill="none"/>',
  ship: '<path d="M3 16h18l-3 5H6z" fill="#8A5A34" stroke="#2B2620" stroke-width="1.3"/><path d="M12 2v14M12 3l7 9h-7zM12 5l-6 8h6z" fill="#F7F1E3" stroke="#2B2620" stroke-width="1.2"/>',
  rivalArmy: '<path d="M4 22l7-12M20 22l-7-12" stroke="#2B2620" stroke-width="1.8"/><path d="M8 10a4 4 0 0 1 8 0v2H8z" fill="#6E6E72" stroke="#2B2620" stroke-width="1.4"/><path d="M12 6V3" stroke="#2B2620" stroke-width="2"/>',
  fire: '<path d="M12 2c3 5 7 7 7 13a7 7 0 0 1-14 0c0-3 2-5 3-6 0 3 1 4 2 4 0-4 0-7 2-11z" fill="#D9542B" stroke="#7A2310" stroke-width="1.2"/><path d="M12 12c2 2 3 3 3 5a3 3 0 0 1-6 0c0-2 2-3 3-5z" fill="#F4C04A"/>',
  famine: '<path d="M12 22V8M12 10l-4-3M12 13l-4-3M12 10l4-3M12 13l4-3" stroke="#7A5C1D" stroke-width="1.8" fill="none"/><path d="M3 3l18 18" stroke="#A3302A" stroke-width="2.2"/>',
  pirate: '<path d="M3 16h18l-3 5H6z" fill="#2B2620"/><path d="M12 2v14M12 3l7 9h-7z" fill="#2B2620" stroke="#2B2620"/><circle cx="15" cy="8" r="1.6" fill="#F4EEE2"/>',
  silverFleet: '<path d="M3 16h18l-3 5H6z" fill="#8A5A34" stroke="#2B2620" stroke-width="1.3"/><path d="M12 2v14M12 3l7 9h-7z" fill="#F7F1E3" stroke="#2B2620"/><circle cx="7" cy="9" r="3.2" fill="#D8DCE0" stroke="#2B2620"/>',
  coins: '<ellipse cx="12" cy="18" rx="8" ry="3" fill="#C9A44C" stroke="#2B2620"/><ellipse cx="12" cy="14" rx="8" ry="3" fill="#D9B85A" stroke="#2B2620"/><ellipse cx="12" cy="10" rx="8" ry="3" fill="#E8CB72" stroke="#2B2620"/>',
  swords: '<path d="M3 3l14 14M21 3L7 17" stroke="#2B2620" stroke-width="2.4"/><path d="M15 19l4-4M5 15l4 4" stroke="#A3302A" stroke-width="2.4"/>',
  plague: '<circle cx="12" cy="12" r="8" fill="#6B7A4A" stroke="#2B2620" stroke-width="1.4"/><circle cx="9" cy="10" r="1.5" fill="#2B2620"/><circle cx="15" cy="13" r="1.5" fill="#2B2620"/>',
  riot: '<path d="M6 22v-8M12 22V8M18 22v-8" stroke="#2B2620" stroke-width="1.8"/><path d="M12 8l-4-5h8z" fill="#A3302A" stroke="#2B2620"/><circle cx="6" cy="12" r="2" fill="#E6D4C6" stroke="#2B2620"/><circle cx="18" cy="12" r="2" fill="#E6D4C6" stroke="#2B2620"/>',
  scroll: '<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z" fill="#F3ECDD" stroke="#2B2620" stroke-width="1.4"/><path d="M8 9h8M8 12h8M8 15h5" stroke="#2B2620"/>',
};
export const ANIM_SPRITE = { famine: 'famine', pirate: 'pirate', silver: 'silverFleet', fleet: 'silverFleet', plague: 'plague', riot: 'riot', fire: 'fire', war: 'swords', storm: 'pirate', coin: 'coins', print: 'scroll' };

function el(tag, attrs = {}, html) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); if (html != null) n.innerHTML = html; return n; }
function sprite(AS, id, x, y, size) {
  const src = AS.sprites?.[id];
  if (src) return el('image', { href: src.startsWith('assets/') ? src : 'assets/' + src, x: x - size / 2, y: y - size / 2, width: size, height: size, preserveAspectRatio: 'xMidYMid meet' });
  return el('g', { transform: `translate(${x - size / 2},${y - size / 2}) scale(${size / 24})` }, SPR[id] || SPR.scroll);
}
export function spriteHTML(AS, id, size = 28) {
  const src = AS.sprites?.[id];
  if (src) return `<img src="${src.startsWith('assets/') ? src : 'assets/' + src}" width="${size}" height="${size}" alt="" aria-hidden="true">`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${SPR[id] || SPR.scroll}</svg>`;
}

const DEFS = `<defs>
<pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><rect width="10" height="10" fill="#C9D6D6"/><path d="M0 5h10" stroke="#9FB4B6" stroke-width="1.2"/></pattern>
<pattern id="paper" width="80" height="80" patternUnits="userSpaceOnUse"><rect width="80" height="80" fill="#EFE6D2"/><path d="M0 40h80M40 0v80" stroke="#E4D8BE" stroke-width=".6"/></pattern>
<pattern id="riv" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 4h8" stroke="rgba(43,38,32,.18)" stroke-width="1.4"/></pattern>
<filter id="wc"><feTurbulence type="fractalNoise" baseFrequency=".02" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="6"/></filter>
<filter id="glow"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;

/** 지도 그리기. opts: { sc, st, AS, sel, selUnit, interactive, markers:[{prov|rival, sprite, label}], highlight } */
export function drawMap(svg, o) {
  const { sc, st, AS } = o;
  svg.setAttribute('viewBox', '0 0 1600 1000');
  svg.innerHTML = DEFS;
  const base = AS.map?.base;
  if (base) svg.append(el('image', { href: base.startsWith('assets/') ? base : 'assets/' + base, x: 0, y: 0, width: 1600, height: 1000, preserveAspectRatio: 'xMidYMid slice' }));
  else {
    svg.append(el('rect', { width: 1600, height: 1000, fill: 'url(#hatch)' }));
    svg.append(el('polygon', { points: '450,0 1600,0 1600,1000 950,1000 900,760 800,820 680,830 580,790 520,720 455,560 470,400 520,250 480,120 430,0', fill: 'url(#paper)', stroke: '#5A4A36', 'stroke-width': 3, filter: 'url(#wc)' }));
  }
  // 주변국 영역
  const th = Object.fromEntries(E.threats(sc, st).map(t => [t.id, t]));
  for (const r of st.rivals) {
    const p = RIVAL_POS[r.id]; if (!p) continue;
    const g = el('g', { class: 'rival-zone', 'data-rival': r.id, role: o.interactive ? 'button' : null, tabindex: o.interactive ? 0 : null, 'aria-label': `${r.name}: 군사력 ${r.military}, 관계 ${r.relation}. 눌러서 외교` });
    g.append(el('polygon', { points: p.poly, fill: base ? 'rgba(120,100,80,.18)' : p.fill, stroke: '#5A4A36', 'stroke-width': 2, 'stroke-dasharray': '10 6', opacity: .9 }));
    g.append(el('polygon', { points: p.poly, fill: 'url(#riv)' }));
    const [cx, cy] = p.c;
    // 군대 아이콘: 군사력 12마다 1개 (최대 8)
    const n = Math.min(8, Math.max(1, Math.round(r.military / 12)));
    for (let i = 0; i < n; i++) g.append(sprite(AS, 'rivalArmy', cx - 70 + (i % 4) * 46, cy + 40 + Math.floor(i / 4) * 44, 40));
    const lvl = th[r.id]?.level ?? 0;
    if (st.campaign === r.id) { g.append(sprite(AS, 'swords', cx, cy - 78, 56)); g.append(el('text', { x: cx, y: cy - 112, class: 'map-sub', 'text-anchor': 'middle' }, '출정 예정')); }
    g.append(el('text', { x: cx, y: cy - 22, class: 'map-rival', 'text-anchor': 'middle' }, `${r.name}`));
    g.append(el('text', { x: cx, y: cy + 16, class: 'map-sub', 'text-anchor': 'middle' }, `군 ${r.military} · 경제 ${r.economy} · 관계 ${r.relation > 0 ? '+' : ''}${r.relation}${st.flags.includes('ally_' + r.id) ? ' · 동맹' : ''}`));
    if (lvl) g.classList.add('threat-' + lvl);
    svg.append(g);
  }
  // 교역로와 배
  for (const [rid, d] of Object.entries(ROUTES)) {
    const def = (sc.routes || []).find(r => r.id === rid); if (!def) continue;
    const n = st.routes[rid] || 0;
    svg.append(el('path', { d, id: 'route-' + rid, fill: 'none', stroke: n ? '#1E4E6D' : '#7C8B8C', 'stroke-width': n ? 4 : 2.5, 'stroke-dasharray': n ? '14 8' : '4 8', class: n ? 'route on' : 'route' }));
    for (let i = 0; i < n; i++) {
      const s = sprite(AS, 'ship', 0, 0, 44); s.setAttribute('class', 'map-ship');
      const m = el('animateMotion', { dur: `${9 + i}s`, repeatCount: 'indefinite', begin: `${-i * 3}s`, rotate: '0', keyPoints: '0;1;0', keyTimes: '0;.5;1', calcMode: 'linear' });
      m.append(el('mpath', { href: '#route-' + rid }));
      s.append(m); svg.append(s);
    }
  }
  // 지방
  const econ = st.stats.economy, instSum = Object.values(st.inst).reduce((a, b) => a + b, 0) - (st.inst.privilege || 0) - (st.inst.taxFarming || 0);
  for (const [pid, p] of Object.entries(PROV)) {
    const g = el('g', { class: 'prov' + (o.sel === pid ? ' sel' : ''), 'data-prov': pid, role: o.interactive ? 'button' : null, tabindex: o.interactive ? 0 : null, 'aria-label': `${p.name}. 시설 ${st.prov[pid].b.length}개, 주둔 연대 ${st.units.filter(u => u.loc === pid).length}개` });
    g.append(el('polygon', { points: p.poly, fill: base ? 'rgba(255,250,235,.35)' : p.fill, stroke: '#3A2E22', 'stroke-width': 2.5, class: 'prov-shape' }));
    const [cx, cy] = p.c;
    const city = pid === 'capital' ? 'palace' : econ >= 65 ? 'city' : econ >= 40 ? 'town' : 'village';
    const size = pid === 'capital' ? 64 + Math.min(30, instSum * 3) : 46 + Math.round(econ / 5);
    g.append(sprite(AS, city, cx, cy - 4, size));
    g.append(el('text', { x: cx, y: cy + size / 2 + 14, class: 'map-label', 'text-anchor': 'middle' }, p.name));
    st.prov[pid].b.forEach((b, i) => { const [dx, dy] = SLOT[i % 4]; const s = sprite(AS, b, cx + dx, cy + dy, 46); s.setAttribute('class', 'bldg' + (o.justBuilt?.prov === pid && i === st.prov[pid].b.length - 1 ? ' pop' : '')); g.append(s); });
    // 불만
    const unrest = (pid === 'capital' && st.stats.stability < 35) || ((pid === 'granary' || pid === 'textile') && st.stats.livelihood < 35) || (pid === 'port' && st.stats.livelihood < 20);
    if (unrest) { const f = sprite(AS, 'fire', cx + 40, cy - 52, 38); f.setAttribute('class', 'flicker'); g.append(f); }
    // 국경 방어
    const rv = E.BORDERS[pid];
    if (rv && th[rv]) { const t = th[rv]; g.append(el('g', { class: 'shield lv' + t.level }, `<rect x="${cx - 46}" y="${cy + 54}" width="92" height="28" rx="14"/><text x="${cx}" y="${cy + 74}" text-anchor="middle">방어 ${t.defense}</text>`)); }
    svg.append(g);
  }
  // 위협 화살표
  const ARROW = { r1: [[1240, 520], [1115, 530]], r3: [[960, 150], [990, 225]], r2: [[300, 740], [455, 600]] };
  for (const r of st.rivals) { const t = th[r.id], a = ARROW[r.id]; if (!t || !a || t.level < 2) continue;
    svg.append(el('line', { x1: a[0][0], y1: a[0][1], x2: a[1][0], y2: a[1][1], class: 'threat-arrow lv' + t.level, 'marker-end': '' })); }
  // 연대 토큰
  const byLoc = {};
  for (const u of st.units) (byLoc[u.loc] ||= []).push(u);
  for (const [loc, us] of Object.entries(byLoc)) {
    const [cx, cy] = PROV[loc]?.c || PROV.capital.c;
    us.forEach((u, i) => {
      const x = cx - (us.length - 1) * 28 + i * 56, y = cy + 108;
      const g = el('g', { class: 'unit' + (o.selUnit === u.id ? ' sel' : ''), 'data-unit': u.id, role: o.interactive ? 'button' : null, tabindex: o.interactive ? 0 : null, 'aria-label': `${u.type === 'regular' ? '상비군' : '용병'} 연대, 전투력 ${u.power}, ${PROV[u.loc]?.name}` });
      g.append(el('circle', { cx: x, cy: y, r: 46, class: 'unit-hit' })); // 손가락으로 잡기 쉬운 투명 영역(모바일 축척에서 약 44px)
      g.append(el('circle', { cx: x, cy: y, r: 25, class: 'unit-disc ' + u.type }));
      g.append(sprite(AS, u.type, x, y - 2, 36));
      g.append(el('text', { x, y: y + 40, 'text-anchor': 'middle', class: 'unit-pow' }, String(u.power)));
      svg.append(g);
    });
  }
  // 사건 표시
  for (const m of o.markers || []) {
    const c = m.prov ? PROV[m.prov]?.c : RIVAL_POS[m.rival]?.c; if (!c) continue;
    const off = m.prov ? MARK_OFF[m.prov] || [0, -86] : [0, -60], mx = c[0] + off[0], my = c[1] + off[1]; // 도시·지명·이웃 연대와 겹치지 않는 자리
    const g = el('g', { class: 'marker' }); g.append(el('circle', { cx: mx, cy: my, r: 40, class: 'pulse' })); g.append(sprite(AS, m.sprite, mx, my, 56));
    if (m.label) g.append(el('text', { x: mx, y: my - 38, 'text-anchor': 'middle', class: 'map-alert' }, m.label));
    svg.append(g);
  }
  // 국고 금화 더미(좌상단 바다)
  const pile = Math.min(6, Math.ceil(st.stats.treasury / 50));
  for (let i = 0; i < pile; i++) svg.append(sprite(AS, 'coins', 70 + (i % 3) * 40, 300 - Math.floor(i / 3) * 22, 48));
  svg.append(el('text', { x: 110, y: 350, 'text-anchor': 'middle', class: 'map-sub' }, `국고 ${st.stats.treasury}`));
  return svg;
}
export function svgPoint(svg, clientX, clientY) { const p = svg.createSVGPoint(); p.x = clientX; p.y = clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }
export function provAt(svg, clientX, clientY) {
  const els = document.elementsFromPoint(clientX, clientY);
  for (const e of els) { const g = e.closest?.('[data-prov]'); if (g && svg.contains(g)) return g.dataset.prov; }
  return null;
}
