// 왕관의 무게 — 게임 엔진 v2 (순수 로직, DOM 없음). 규칙: 00_협의/01_엔진규칙.md + 02_게임플레이_v2.md
export const DEFAULT_RULES = {
  incomePerEconomy: 1.2, bureaucracyIncomeBonus: 0.15, taxFarmingYield: 0.85, privilegeLoss: 0.08,
  taxFarmingLivelihood: -1, upkeepPerMilitary: 0.7, standingArmyUpkeep: 1.25, standingArmyDrill: 1,
  mercenaryDesert: -6, minRate: 0.03, baseRate: 0.14, creditRateFactor: 0.001, publicDebtRateCut: 0.015,
  emergencyBorrowPremium: 1.1, deficitCreditHit: -5, debtCrisisRatio: 0.5,
  armsRaceResponse: 2, warThreshold: 15, warRelation: -20, warCost: 120,
  allianceCost: 30, negotiateCost: 40,
  // v2
  nationalDefenseShare: 0.4, fortDefense: 10, mercDesertShare: 0.5, regularPowerCap: 16,
  bondBase: 60, bondPerCredit: 2, bondPerLevel: 60, bondCreditHitPer100: 2, repayCreditPer100: 2,
  welfarePer10: 1, courtPer15: 1, shipCost: 25, incidentMax: 1, economyTaxDivisor: 50,
  // 출정(공격 전쟁): 공격력 = 출발 국경 연대 + 전국 군사력 일부, 상대 수비 = 상대 군사력 일부
  campaignMilShare: 0.25, campaignDefense: 0.9, campaignMaxUnits: 3,
  // 보급: 공격하는 쪽은 보급선이 길다. 출정 연대마다 보급비, 공격 전력 할인, 보급비를 국고로 못 대면 더 약해진다. 쳐들어오는 주변국도 같은 원리
  supplyPerUnit: 12, supplyFactor: 0.85, supplyShortFactor: 0.75, invaderSupply: 0.9, maxInvasions: 2, indemnityPerEconomy: 0.6, armisticeTurns: 3,
};
export const BORDERS = { eastmarch: 'r1', port: 'r2', northmarch: 'r3' }; // 국경 지방 → 마주한 주변국
export const PROVINCES = ['capital', 'port', 'granary', 'textile', 'eastmarch', 'northmarch'];
const UNBOUNDED = new Set(['treasury', 'debt']);

export function rng(seed) { // mulberry32: 저장·재현 가능한 난수
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const R = sc => ({ ...DEFAULT_RULES, ...(sc.rules || {}) });
export function turnOrder(sc) { return sc.chapters.flatMap(c => c.turns.map(t => ({ turn: t, chapter: c.id }))); }
const byId = (arr, id) => (arr || []).find(x => x.id === id);

export function newGame(sc, { chapterId = null, seed = Date.now() % 1e9 } = {}) {
  const rand = rng(seed);
  const st = {
    v: 2, seed, rngState: seed, turnIdx: 0, step: 'brief',
    stats: {}, inst: {}, flags: [], rivals: structuredClone(sc.rivals || []),
    policies: {}, delayed: [], firedEvents: [], log: [], wars: 0, peace: {},
    tax: {}, prov: Object.fromEntries(PROVINCES.map(p => [p, { b: [] }])), units: [], ships: 0, routes: {},
    budget: { welfare: 0, court: 0, repay: 0 }, milBonus: 0, uid: 0, reformsDone: [], hist: [],
    lastResult: null, ended: false, final: null,
  };
  for (const [k, s] of Object.entries(sc.stats)) st.stats[k] = s.start ?? 0;
  for (const [k, i] of Object.entries(sc.institutions || {})) st.inst[k] = i.start ?? 0;
  for (const p of sc.policies || []) st.policies[p.id] = p.options[0].id;
  for (const t of sc.taxes || []) st.tax[t.id] = t.start ?? 1;
  for (const r of sc.routes || []) st.routes[r.id] = 0;
  // 반복 플레이: 주변국 초기 군사·경제 ±4 무작위
  for (const r of st.rivals) { r.military += Math.round((rand() - .5) * 8); r.economy += Math.round((rand() - .5) * 8); }
  // 시작 군대: start.units 또는 용병 2개
  for (const u of sc.start?.units || [{ type: 'merc', loc: 'capital' }, { type: 'merc', loc: 'eastmarch' }, { type: 'merc', loc: 'northmarch' }]) addUnit(sc, st, u.type, u.loc);
  st.ships = sc.start?.ships ?? 2;
  for (const [p, bs] of Object.entries(sc.start?.buildings || {})) st.prov[p].b.push(...bs);
  if (chapterId) {
    const order = turnOrder(sc), idx = order.findIndex(o => o.chapter === chapterId);
    if (idx > 0) st.turnIdx = idx;
    const pre = sc.chapters.find(c => c.id === chapterId)?.preset;
    if (pre) {
      Object.assign(st.stats, pre.stats || {}); Object.assign(st.inst, pre.institutions || {}); Object.assign(st.tax, pre.tax || {});
      st.flags.push(...(pre.flags || []));
      if (pre.debt != null) st.stats.debt = pre.debt;
      for (const u of pre.units || []) addUnit(sc, st, u.type, u.loc);
      for (const [p, bs] of Object.entries(pre.buildings || {})) st.prov[p].b.push(...bs);
      if (pre.ships != null) st.ships = pre.ships;
    }
    st.chapterMode = chapterId;
  }
  syncPrivilege(sc, st); recompute(sc, st);
  return st;
}

// 군사력 = 연대 전투력 합 + 사건 보정
export function unitPower(sc, st) { return st.units.reduce((a, u) => a + u.power, 0); }
export function recompute(sc, st) {
  if (sc.units?.length || st.units.length) st.stats.military = Math.max(0, Math.min(sc.stats.military?.max ?? 100, Math.round(unitPower(sc, st) + st.milBonus)));
}
function addUnit(sc, st, type, loc = 'capital') {
  const def = byId(sc.units, type) || { id: type, power: type === 'regular' ? 8 : 10, upkeep: type === 'regular' ? 9 : 12 };
  st.units.push({ id: 'u' + (++st.uid), type, loc, power: def.power });
}
export const buildingCount = (st, id) => Object.values(st.prov).reduce((a, p) => a + p.b.filter(x => x === id).length, 0);

const cmp = (a, op, b) => op === '>' ? a > b : op === '>=' ? a >= b : op === '<' ? a < b : op === '<=' ? a <= b : op === '==' ? a === b : op === '!=' ? a !== b : false;
export function evalCond(cond, st) {
  if (!cond) return true;
  if (cond.all) return cond.all.every(c => evalCond(c, st));
  if (cond.any) return cond.any.length === 0 || cond.any.some(c => evalCond(c, st));
  if (cond.not) return !evalCond(cond.not, st);
  const op = cond.op || '>=';
  if (cond.flag != null) return cond.op === '!' ? !st.flags.includes(cond.flag) : st.flags.includes(cond.flag);
  if (cond.notFlag != null) return !st.flags.includes(cond.notFlag);
  if (cond.stat != null) return cmp(st.stats[cond.stat] ?? 0, op, cond.value);
  if (cond.institution != null) return cmp(st.inst[cond.institution] ?? 0, op, cond.value);
  if (cond.policy != null) return st.policies[cond.policy] === cond.value;
  if (cond.tax != null) return cmp(st.tax[cond.tax] ?? 0, op, cond.value);
  if (cond.building != null) return cmp(buildingCount(st, cond.building), op, cond.value);
  if (cond.unit != null) return cmp(st.units.filter(u => u.type === cond.unit).length, op, cond.value);
  if (cond.units != null) return cmp(st.units.filter(u => cond.units === 'any' || u.type === cond.units).length, op, cond.value);
  if (cond.ships != null || 'ships' in cond) return cmp(st.ships, op, cond.value);
  if (cond.route != null) return cmp(st.routes[cond.route] ?? 0, op, cond.value);
  if ('rivalMaxMilitary' in cond) return cmp(Math.max(0, ...st.rivals.map(r => r.military)), op, cond.value);
  if (cond.turn != null) return cmp(st.turnIdx + 1, op, cond.value);
  if (cond.wars != null) return cmp(st.wars, op, cond.value);
  if (cond.reform != null) return st.reformsDone.includes(cond.reform);
  return true;
}

// 이 턴의 이벤트: [기본(또는 대체)] + [급보 0~1]
export function eventsForTurn(sc, st) {
  const o = turnOrder(sc)[st.turnIdx];
  if (!o) return [];
  const evs = sc.events || [], fresh = e => !st.firedEvents.includes(e.id), byPri = (a, b) => (b.priority || 0) - (a.priority || 0);
  const repl = evs.filter(e => e.type === 'conditional' && e.turn === o.turn && e.replaces && fresh(e) && evalCond(e.condition, st)).sort(byPri)[0];
  const base = repl || evs.find(e => e.type === 'common' && e.turn === o.turn);
  const extra = evs.filter(e => e.type === 'conditional' && !e.turn && (e.chapter === o.chapter || e.chapter === 'any') && fresh(e) && evalCond(e.condition, st)).sort(byPri)[0];
  return [base, extra].filter(Boolean);
}
export const hasChoices = ev => !!ev?.choices?.length && ev.kind !== 'briefing';

function addStats(st, eff) {
  for (const [k, v] of Object.entries(eff || {})) {
    if (k === 'military') { st.milBonus += v; continue; }
    if (k in st.stats) st.stats[k] += v;
  }
}
function setFlags(st, f) {
  if (!f) return;
  for (const x of f.set || []) if (!st.flags.includes(x)) st.flags.push(x);
  if (f.clear) st.flags = st.flags.filter(x => !f.clear.includes(x));
}
function clamp(sc, st) {
  recompute(sc, st);
  for (const k of Object.keys(st.stats)) {
    const s = sc.stats[k] || {}, min = s.min ?? 0, max = UNBOUNDED.has(k) ? Infinity : (s.max ?? 100);
    st.stats[k] = Math.round(Math.min(max, Math.max(min, st.stats[k])));
  }
  for (const [k, i] of Object.entries(sc.institutions || {})) st.inst[k] = Math.min(i.max ?? 3, Math.max(0, st.inst[k] ?? 0));
  for (const r of st.rivals) { r.military = Math.max(0, Math.round(r.military)); r.economy = Math.max(0, Math.round(r.economy)); r.relation = Math.max(-100, Math.min(100, Math.round(r.relation))); }
}
function reqOK(req, st) {
  if (!req) return true;
  for (const [k, v] of Object.entries(req.institutions || {})) if ((st.inst[k] ?? 0) < v) return false;
  for (const [k, v] of Object.entries(req.institutionsMax || {})) if ((st.inst[k] ?? 0) > v) return false;
  for (const f of req.flags || []) if (!st.flags.includes(f)) return false;
  for (const [k, v] of Object.entries(req.stats || {})) if ((st.stats[k] ?? 0) < v) return false;
  if (req.turnAtLeast && st.turnIdx + 1 < req.turnAtLeast) return false;
  for (const b of req.buildings || []) if (!buildingCount(st, b)) return false;
  for (const r of req.reforms || []) if (!st.reformsDone.includes(r)) return false;
  return true;
}
export function policyAllowed(opt, st) { return reqOK(opt.requires, st); }
export function reqText(sc, req) {
  if (!req) return '';
  const out = [];
  for (const [k, v] of Object.entries(req.institutions || {})) out.push(`${sc.institutions?.[k]?.label || k} ${sc.institutions?.[k]?.levels?.[v] || v + '단계'} 이상`);
  if (req.turnAtLeast) out.push(`${req.turnAtLeast}턴 이후`);
  for (const b of req.buildings || []) out.push(`${byId(sc.buildings, b)?.label || b} 필요`);
  for (const r of req.reforms || []) out.push(`개혁 「${byId(sc.reforms, r)?.label || r}」 필요`);
  return out.join(', ');
}

// ---------- 국정 지도 조작 (즉시 실행, 실패 시 이유 문자열 반환) ----------
export function canBuild(sc, st, bid, prov) {
  const b = byId(sc.buildings, bid);
  if (!b) return '없는 시설';
  if (!reqOK(b.requires, st)) return reqText(sc, b.requires);
  if (b.where === 'port' && prov !== 'port') return '항구도시에만 지을 수 있다';
  if (b.where === 'border' && !BORDERS[prov]) return '국경 지방에만 지을 수 있다';
  const p = st.prov[prov]; if (!p) return '없는 지방';
  if (p.b.filter(x => x === bid).length >= (b.maxPer ?? 2)) return '이 지방에는 더 지을 수 없다';
  if (b.maxTotal != null && buildingCount(st, bid) >= b.maxTotal) return `왕국 전체에 ${b.maxTotal}곳까지만 지을 수 있다`;
  if (p.b.length >= 4) return '지방의 터가 가득 찼다';
  if (st.stats.treasury < b.cost) return '국고 부족';
  return null;
}
export function build(sc, st, bid, prov) {
  const why = canBuild(sc, st, bid, prov); if (why) return why;
  const b = byId(sc.buildings, bid);
  st.stats.treasury -= b.cost; st.prov[prov].b.push(bid);
  if (b.ships) st.ships += b.ships;
  addStats(st, b.onBuild); clamp(sc, st);
  st.turnActs = (st.turnActs || 0) + 1;
  return null;
}
export function canRecruit(sc, st, type) {
  const u = byId(sc.units, type); if (!u) return '없는 부대';
  if (!reqOK(u.requires, st)) return reqText(sc, u.requires);
  if (st.units.length >= (R(sc).maxUnits ?? 12)) return '더 모집할 수 없다';
  if (st.stats.treasury < u.cost) return '국고 부족';
  return null;
}
export function recruit(sc, st, type, loc = 'capital') {
  const why = canRecruit(sc, st, type); if (why) return why;
  st.stats.treasury -= byId(sc.units, type).cost; addUnit(sc, st, type, loc); clamp(sc, st);
  st.turnActs = (st.turnActs || 0) + 1;
  return null;
}
export function disband(sc, st, uid) { st.units = st.units.filter(u => u.id !== uid); clamp(sc, st); return null; }
export function moveUnit(sc, st, uid, prov) { const u = st.units.find(x => x.id === uid); if (!u || !st.prov[prov]) return '이동 불가'; u.loc = prov; return null; }
export function setTax(sc, st, id, level) {
  const t = byId(sc.taxes, id); if (!t) return '없는 세목';
  const max = (t.levels?.length ?? 4) - 1; level = Math.max(0, Math.min(max, level | 0));
  const req = t.requires?.[level]; if (req && !reqOK(req, st)) return reqText(sc, req);
  st.tax[id] = level; syncPrivilege(sc, st); return null;
}
// 귀족 과세 단계 → 면세 특권 제도 연동 (면세 0 → 특권 최대)
export function syncPrivilege(sc, st) {
  const t = byId(sc.taxes, 'noble'), p = sc.institutions?.privilege;
  if (t && p) st.inst.privilege = Math.max(0, (t.levels?.length ?? 3) - 1 - (st.tax.noble || 0));
}
export function buildShip(sc, st) {
  if (!buildingCount(st, 'shipyard')) return '조선소가 필요하다';
  const c = R(sc).shipCost; if (st.stats.treasury < c) return '국고 부족';
  if (st.ships >= buildingCount(st, 'shipyard') * 4) return '조선소 수용량이 가득 찼다';
  st.stats.treasury -= c; st.ships += 1; return null;
}
export const shipsAssigned = st => Object.values(st.routes).reduce((a, b) => a + b, 0);
export function assignShip(sc, st, rid, d) {
  const r = byId(sc.routes, rid); if (!r) return '없는 항로';
  if (d > 0 && !reqOK(r.requires, st)) return reqText(sc, r.requires);
  const n = (st.routes[rid] || 0) + d;
  if (n < 0) return null;
  if (d > 0 && shipsAssigned(st) >= st.ships) return '남은 배가 없다';
  st.routes[rid] = n; return null;
}
export function bondLimit(sc, st) { const r = R(sc); return Math.max(0, Math.round(r.bondBase + st.stats.credit * r.bondPerCredit + (st.inst.publicDebt || 0) * r.bondPerLevel - (st.bondsThisTurn || 0))); }
export function interestRate(sc, st) { const r = R(sc); return Math.max(r.minRate, r.baseRate - st.stats.credit * r.creditRateFactor - r.publicDebtRateCut * (st.inst.publicDebt || 0)); }
export function issueBonds(sc, st, amt) {
  amt = Math.round(amt); if (amt <= 0) return null;
  if (amt > bondLimit(sc, st)) return '빌려줄 사람이 없다 (신용 한도 초과)';
  st.stats.treasury += amt; st.stats.debt += amt; st.bondsThisTurn = (st.bondsThisTurn || 0) + amt;
  st.stats.credit -= amt / 100 * R(sc).bondCreditHitPer100; clamp(sc, st); return null;
}
export function canReform(sc, st, rid) {
  const f = byId(sc.reforms, rid); if (!f) return '없는 개혁';
  if (st.reformsDone.includes(rid)) return '이미 실행';
  if ((st.inst[f.institution] ?? 0) === f.to) return '이미 그 단계';
  if (f.to > 0 && (st.inst[f.institution] ?? 0) > f.to) return '이미 그 단계 이상';
  if (!reqOK(f.requires, st)) return reqText(sc, f.requires);
  for (const [k, v] of Object.entries(f.cost || {})) if (k === 'treasury' ? st.stats.treasury < v : false) return '국고 부족';
  return null;
}
export function reform(sc, st, rid) {
  const why = canReform(sc, st, rid); if (why) return why;
  const f = byId(sc.reforms, rid);
  for (const [k, v] of Object.entries(f.cost || {})) addStats(st, { [k]: -v });
  st.inst[f.institution] = f.to; addStats(st, f.effects); setFlags(st, f.flags);
  for (const d of f.delayed || []) st.delayed.push({ due: st.turnIdx + d.after, effects: d.effects, note: d.note, src: f.id });
  st.reformsDone.push(rid); clamp(sc, st);
  st.log.push({ turn: st.turnIdx, event: f.id, title: '제도 개혁', label: f.label });
  return null;
}
export function setBudget(sc, st, key, amt) { if (!(key in st.budget)) return '없는 항목'; st.budget[key] = Math.max(0, Math.round(amt)); return null; }
export const budgetTotal = st => Object.values(st.budget).reduce((a, b) => a + b, 0);

// 출정: 그 주변국과 맞닿은 국경 지방에 연대가 있어야 하고, 동맹·평화 약속 중에는 못 한다. 연말 정산 때 벌어진다
export const borderOf = rivalId => Object.keys(BORDERS).find(p => BORDERS[p] === rivalId);
export function canCampaign(sc, st, rivalId) {
  const r = st.rivals.find(x => x.id === rivalId), prov = borderOf(rivalId);
  if (!r || !prov) return '쳐들어갈 수 없는 나라';
  if (st.campaign && st.campaign !== rivalId) return '출정은 한 해에 한 곳만';
  if (st.flags.includes('ally_' + rivalId)) return '동맹국은 칠 수 없다';
  if ((st.peace[rivalId] ?? -1) >= st.turnIdx) return '평화 약속 기간이다';
  if (!st.units.some(u => u.loc === prov)) return '먼저 접경 지방에 연대를 보내라';
  return null;
}
export function campaignOdds(sc, st, rivalId) { // 난수 없는 기대 전력(화면 표시와 정산 공용)
  const r = st.rivals.find(x => x.id === rivalId), prov = borderOf(rivalId), rules = R(sc), atk = attackers(sc, st, prov);
  const cost = rules.warCost + rules.supplyPerUnit * atk.length, short = st.stats.treasury < cost;
  const base = atk.reduce((a, u) => a + u.power, 0) + st.stats.military * rules.campaignMilShare;
  return { mine: Math.round(base * rules.supplyFactor * (short ? rules.supplyShortFactor : 1)), theirs: Math.round((r?.military || 0) * rules.campaignDefense), cost, short, units: atk.length };
}
// 보급 한계: 국경을 넘어 직접 싸우는 연대는 강한 순으로 campaignMaxUnits개까지. 나머지는 전국 군사력으로만 보탠다
export const attackers = (sc, st, prov) => st.units.filter(u => u.loc === prov).sort((a, b) => b.power - a.power).slice(0, R(sc).campaignMaxUnits);
export function campaign(sc, st, rivalId) {
  if (st.campaign === rivalId) { st.campaign = null; return null; } // 다시 누르면 취소
  const why = canCampaign(sc, st, rivalId); if (why) return why;
  st.campaign = rivalId; return null;
}

// 국경 방어력: 전국 군사력 일부 + 그 지방 주둔 연대 + 요새
export function borderDefense(sc, st, prov) {
  const r = R(sc), forts = st.prov[prov]?.b.filter(b => b === 'fort').length || 0;
  const fortDef = byId(sc.buildings, 'fort')?.defense ?? r.fortDefense;
  return Math.round(st.stats.military * r.nationalDefenseShare + st.units.filter(u => u.loc === prov).reduce((a, u) => a + u.power, 0) + forts * fortDef);
}
export function threats(sc, st) {
  return st.rivals.map(rv => {
    const prov = Object.keys(BORDERS).find(p => BORDERS[p] === rv.id) || 'capital';
    const def = BORDERS[prov] ? borderDefense(sc, st, prov) : st.stats.military;
    const threat = Math.round(rv.military - def - rv.relation * 0.3);
    const shielded = st.flags.includes('ally_' + rv.id) || (st.peace[rv.id] ?? -1) >= st.turnIdx;
    const R_ = R(sc);
    const level = shielded ? 0 : threat > R_.warThreshold && rv.relation < R_.warRelation ? 3 : threat > R_.warThreshold || rv.relation < R_.warRelation ? 2 : threat > 0 ? 1 : 0;
    return { id: rv.id, prov, defense: def, threat, level, shielded };
  });
}

// 선택지 적용
export function applyChoice(sc, st, ev, choice) {
  const notes = [];
  addStats(st, choice.effects);
  for (const [k, v] of Object.entries(choice.institutions || {})) {
    const before = st.inst[k] ?? 0;
    st.inst[k] = Math.min(sc.institutions?.[k]?.max ?? 3, Math.max(0, before + v));
    if (st.inst[k] !== before) notes.push({ kind: 'inst', id: k, from: before, to: st.inst[k] });
  }
  if (choice.rivals) for (const r of st.rivals) { const e = { ...(choice.rivals.all || {}), ...(choice.rivals[r.id] || {}) }; for (const [k, v] of Object.entries(e)) r[k] = (r[k] || 0) + v; }
  if (choice.tax) { for (const [k, v] of Object.entries(choice.tax)) st.tax[k] = v; syncPrivilege(sc, st); }
  for (const u of choice.units || []) addUnit(sc, st, u.type, u.loc || 'capital');
  setFlags(st, choice.flags);
  for (const d of choice.delayed || []) { st.delayed.push({ due: st.turnIdx + d.after, effects: d.effects, note: d.note, src: ev.id }); notes.push({ kind: 'delayed', after: d.after, note: d.note }); }
  if (!st.firedEvents.includes(ev.id)) st.firedEvents.push(ev.id);
  const taxNote = Object.entries(choice.tax || {}).map(([k, v]) => { const t = byId(sc.taxes, k); return `${t?.label || k} ${t?.levels?.[v] ?? v}`; }).join(', ');
  st.log.push({ turn: st.turnIdx, event: ev.id, title: ev.title, choice: choice.id, label: choice.label + (taxNote ? ` (세율 확정: ${taxNote})` : '') });
  clamp(sc, st);
  return { notes };
}
export function markSeen(st, ev) { if (!st.firedEvents.includes(ev.id)) st.firedEvents.push(ev.id); }

const DIPLO = ['alliance', 'trade', 'negotiate', 'deter', 'none'];
export function applyDiplomacy(sc, st, action, rivalId, notes = []) {
  const r = st.rivals.find(x => x.id === rivalId), rules = R(sc);
  if (!r || !DIPLO.includes(action) || action === 'none') return;
  if (action === 'alliance') { st.stats.treasury -= rules.allianceCost; r.relation += 15; setFlags(st, { set: ['ally_' + r.id] }); for (const o of st.rivals) if (o !== r) o.relation -= 5; }
  if (action === 'trade') {
    if (st.flags.includes('trade_' + r.id)) r.relation += 2; // 이미 맺은 협정 갱신: 새 이익 없이 관계만 조금
    else { r.relation += 8; st.stats.economy += r.personality === 'trader' ? 4 : 2; setFlags(st, { set: ['trade_' + r.id] }); }
  }
  if (action === 'negotiate') { if (st.stats.treasury >= rules.negotiateCost) st.stats.treasury -= rules.negotiateCost; else st.stats.stability -= 3; r.relation += 18; st.peace[r.id] = st.turnIdx + 3; }
  if (action === 'deter') { r.relation -= 10; st.stats.stability += 2; r.deterred = true; }
  notes.push({ kind: 'diplo', action, rival: r.id });
}

// 세입 계산 (미리보기·정산 공용)
export function revenue(sc, st) {
  const r = R(sc), I = st.inst, out = { tax: 0, trade: 0, policy: 0, byTax: {}, byRoute: {} };
  const eff = (1 + r.bureaucracyIncomeBonus * (I.bureaucracy || 0) + buildingCount(st, 'taxoffice') * (byId(sc.buildings, 'taxoffice')?.collect ?? 0.1)) * ((I.taxFarming || 0) > 0 ? r.taxFarmingYield : 1);
  if (sc.taxes?.length) {
    for (const t of sc.taxes) { const v = Math.round(t.base * (st.tax[t.id] || 0) * Math.max(0, st.stats.economy) / r.economyTaxDivisor * eff); out.byTax[t.id] = v; out.tax += v; } // 정산 중 경제력이 잠시 음수여도 세금은 0 아래로 내려가지 않는다
  } else out.tax = Math.round(Math.max(0, st.stats.economy) * r.incomePerEconomy * eff * (1 - r.privilegeLoss * (I.privilege || 0)));
  for (const rt of sc.routes || []) { const v = Math.round((st.routes[rt.id] || 0) * rt.perShip * (1 + 0.1 * (I.mercantilism || 0))); out.byRoute[rt.id] = v; out.trade += v; }
  for (const p of sc.policies || []) { const o = p.options.find(x => x.id === st.policies[p.id]) || p.options[0]; out.policy += o.perTurn?.treasury || 0; }
  for (const [pid, p] of Object.entries(st.prov)) for (const b of p.b) out.policy += byId(sc.buildings, b)?.perTurn?.treasury || 0;
  out.total = out.tax + out.trade + out.policy;
  return out;
}
export function upkeepOf(sc, st) {
  const r = R(sc);
  if (sc.units?.length) return Math.round(st.units.reduce((a, u) => a + (byId(sc.units, u.type)?.upkeep ?? 10), 0) + Object.values(st.prov).reduce((a, p) => a + p.b.reduce((x, b) => x + (byId(sc.buildings, b)?.upkeep || 0), 0), 0));
  return Math.round(st.stats.military * r.upkeepPerMilitary * ((st.inst.standingArmy || 0) > 0 ? r.standingArmyUpkeep : 1));
}
// 연말 정산 미리보기: 복제본에서 실제 정산을 돌리되 난수 사건·전쟁·교역 손실·주변국 변화는 뺀다
export function preview(sc, st, choices = []) {
  const c = structuredClone(st); c._preview = true;
  for (const { ev, choice } of choices) applyChoice(sc, c, ev, choice);
  const before = c.stats.treasury, spend = Math.min(budgetTotal(st), Math.max(0, st.stats.treasury));
  const res = endTurn(sc, c, []);
  const f = res.fin;
  return { rev: f.rev, upkeep: f.upkeep, rate: f.rate, interest: f.interest, spend, borrowed: f.borrowed, net: f.rev.total - f.upkeep - f.interest, endTreasury: c.stats.treasury, before };
}

// 전비: 국고에서 내고 모자라면 급히 빌린다(배상금 받기 전). 빌린 액수를 돌려준다
function payWar(s, rules, fin, cost = rules.warCost) {
  s.treasury -= cost; if (s.treasury >= 0) return 0;
  const b = Math.round(-s.treasury * rules.emergencyBorrowPremium); s.debt += b; s.treasury = 0; fin.borrowed += b; return b;
}
// 턴 마감: 예산 집행 → 세입·지출·이자 → 교역 위험 → 주변국 → 전쟁 → 돌발 사건 → 지연 효과 → clamp
export function endTurn(sc, st, notes = []) {
  const rules = R(sc), rand = rng(st.rngState), s = st.stats, I = st.inst;
  st.flags = st.flags.filter(f => !['deficit', 'debtCrisis', 'atWar'].includes(f));
  // 예산 (국고 안에서만)
  let left = Math.max(0, s.treasury); const spent = {};
  for (const k of ['repay', 'welfare', 'court']) { const v = Math.min(st.budget[k] || 0, left, k === 'repay' ? s.debt : Infinity); spent[k] = v; left -= v; }
  s.treasury -= spent.repay + spent.welfare + spent.court;
  s.debt -= spent.repay; s.credit += spent.repay / 100 * rules.repayCreditPer100;
  s.livelihood += spent.welfare / 10 * rules.welfarePer10; s.stability += spent.court / 15 * rules.courtPer15;
  // 세금·정책·시설 지속 효과
  for (const t of sc.taxes || []) for (const [k, v] of Object.entries(t.perLevel || {})) addStats(st, { [k]: v * (st.tax[t.id] || 0) });
  for (const p of sc.policies || []) { const o = p.options.find(x => x.id === st.policies[p.id]) || p.options[0]; for (const [k, v] of Object.entries(o.perTurn || {})) if (k !== 'treasury') addStats(st, { [k]: v }); }
  for (const p of Object.values(st.prov)) for (const b of p.b) { const e = { ...(byId(sc.buildings, b)?.perTurn || {}) }; delete e.treasury; addStats(st, e); }
  for (const rt of sc.routes || []) if ((st.routes[rt.id] || 0) > 0) { addStats(st, rt.perTurn); if (rt.rival) { const rv = st.rivals.find(x => x.id === rt.rival); if (rv) rv.relation += (rt.relationPerShip || 0) * st.routes[rt.id]; } }
  // 재정
  const rev = revenue(sc, st), upkeep = upkeepOf(sc, st), rate = interestRate(sc, st), interest = Math.round(s.debt * rate);
  if ((I.taxFarming || 0) > 0) s.livelihood += rules.taxFarmingLivelihood;
  s.treasury += rev.total - upkeep - interest;
  for (const u of st.units) { const d = byId(sc.units, u.type); if (d?.drill) u.power = Math.min(rules.regularPowerCap, u.power + d.drill); }
  if (!sc.units?.length && (I.standingArmy || 0) > 0) st.milBonus += rules.standingArmyDrill;
  const fin = { income: rev.total, rev, upkeep, interest, rate, borrowed: 0, spent };
  if (s.treasury < 0) {
    const need = -s.treasury; fin.borrowed = Math.round(need * rules.emergencyBorrowPremium);
    s.debt += fin.borrowed; s.treasury = 0; s.credit += rules.deficitCreditHit; st.flags.push('deficit');
    const mercs = st.units.filter(u => byId(sc.units, u.type)?.desertOnDeficit);
    const gone = mercs.slice(0, Math.ceil(mercs.length * rules.mercDesertShare));
    if (gone.length) { st.units = st.units.filter(u => !gone.includes(u)); notes.push({ kind: 'desert', count: gone.length }); }
    else if (!sc.units?.length && !(I.standingArmy > 0)) st.milBonus += rules.mercenaryDesert;
    notes.push({ kind: 'deficit', amount: fin.borrowed });
  }
  if (interest > Math.max(1, rev.total) * rules.debtCrisisRatio) { s.credit -= 3; s.stability -= 3; st.flags.push('debtCrisis'); notes.push({ kind: 'debtCrisis' }); }
  else if (!st.flags.includes('deficit')) s.credit += (I.parliament || 0) >= 2 ? 2 : 1;
  if (st._preview) { clamp(sc, st); return { notes, fin }; }
  // 교역 위험(해적·폭풍)
  for (const rt of sc.routes || []) {
    const n = st.routes[rt.id] || 0; let lost = 0;
    for (let i = 0; i < n; i++) if (rand() < (rt.risk || 0)) lost++;
    if (lost) { st.routes[rt.id] -= lost; st.ships -= lost; notes.push({ kind: 'shipLost', route: rt.id, count: lost }); }
    if (n > 0 && rt.delayed && !st.delayed.some(d => d.src === rt.id)) st.delayed.push({ due: st.turnIdx + rt.delayed.after, effects: rt.delayed.effects, note: rt.delayed.note, src: rt.id });
  }
  clamp(sc, st);
  // 주변국 성장·군비 경쟁
  const rivalBefore = st.rivals.map(r => ({ id: r.id, military: r.military, economy: r.economy }));
  for (const r of st.rivals) {
    const g = r.growth || {};
    let resp = s.military > r.military ? rules.armsRaceResponse : 0;
    if (r.personality === 'cautious') resp /= 2;
    if (r.deterred) { resp *= 2; r.deterred = false; }
    r.military += (g.military || 0) + resp; r.economy += (g.economy || 0);
    if (r.personality === 'aggressive') r.relation -= 2;
  }
  clamp(sc, st);
  // 출정 (이번 해 선언했고 아직 조건이 맞으면)
  const cId = st.campaign; st.campaign = null;
  const cWhy = cId && canCampaign(sc, st, cId);
  if (cWhy) { notes.push({ kind: 'campaignOff', rival: cId, why: cWhy }); st.log.push({ turn: st.turnIdx, event: 'campaign', title: '출정', label: `출정 무산 — ${cWhy}` }); } // 탈영·화친 등으로 조건이 깨지면 출정은 무산
  if (cId && !cWhy) {
    const rv = st.rivals.find(r => r.id === cId), prov = borderOf(cId);
    const o = campaignOdds(sc, st, cId), warBorrow = payWar(s, rules, fin, o.cost), won = o.mine + rand() * 12 >= o.theirs + rand() * 12;
    let indemnity = 0;
    if (won) {
      indemnity = Math.round(rv.economy * rules.indemnityPerEconomy); s.treasury += indemnity;
      s.economy += 1; s.stability += 2; rv.military -= 12; rv.economy -= 4; rv.relation -= 15;
      for (const x of st.rivals) if (x !== rv) x.relation -= 6; // 세력 균형: 다른 나라도 경계한다
      st.conquests = (st.conquests || 0) + 1;
    } else {
      s.economy -= 6; s.stability -= 10; s.livelihood -= 5; rv.relation -= 10; setFlags(st, { set: ['warLost'] });
      const lostU = attackers(sc, st, prov)[0]; if (lostU) st.units = st.units.filter(u => u !== lostU);
    }
    s.livelihood -= 4; st.wars += 1; st.offensives = (st.offensives || 0) + 1; st.flags.push('atWar');
    if (st.wars >= 2) setFlags(st, { set: ['longWar'] });
    st.peace[cId] = st.turnIdx + rules.armisticeTurns; // 휴전
    notes.push({ kind: 'war', offense: true, rival: cId, prov, won, indemnity, cost: o.cost, short: o.short, borrowed: warBorrow, others: st.rivals.length - 1 });
    st.log.push({ turn: st.turnIdx, event: 'campaign', title: '출정', label: `${rv.name} 출정 — ${won ? '승전' : '패전'}` });
  }
  // 방어 전쟁 (한 턴 1건). 출정한 해에도 다른 나라는 쳐들어올 수 있다. 방금 친 나라는 휴전이라 빠진다
  for (const th of threats(sc, st).filter(t => t.level === 3).sort((a, b) => b.threat - a.threat).slice(0, rules.maxInvasions)) {
    const war = st.rivals.find(r => r.id === th.id);
    const warBorrow = payWar(s, rules, fin);
    const mine = th.defense + s.treasury / 20 + rand() * 10, theirs = war.military * rules.invaderSupply + rand() * 10, won = mine >= theirs;
    if (won) { s.economy += 4; s.stability += 4; war.military -= 10; war.relation += 10; }
    else {
      s.economy -= 8; s.stability -= 10; s.livelihood -= 6; setFlags(st, { set: ['warLost'] });
      const here = st.units.filter(u => u.loc === th.prov); if (here.length) st.units = st.units.filter(u => u !== here[0]); else st.milBonus -= 8;
      const p = st.prov[th.prov]; const fi = p?.b.indexOf('fort'); if (fi >= 0) p.b.splice(fi, 1);
    }
    s.livelihood -= 4; st.wars += 1; st.flags.push('atWar');
    if (st.wars >= 2) setFlags(st, { set: ['longWar'] });
    st.peace[war.id] = st.turnIdx + 2;
    notes.push({ kind: 'war', rival: war.id, prov: th.prov, won, cost: rules.warCost, borrowed: warBorrow });
    st.log.push({ turn: st.turnIdx, event: 'war', title: '방어전', label: `${war.name}의 침공 — ${won ? '막아 냄' : '패전'}` });
  }
  // 돌발 사건 (조건 충족 + 확률, 턴당 최대 incidentMax개, 같은 사건은 3턴 쿨다운)
  st.incidentCd ||= {};
  let fired = 0;
  for (const inc of [...(sc.incidents || [])].sort(() => rand() - .5)) {
    if (fired >= rules.incidentMax) break;
    if ((st.incidentCd[inc.id] ?? -9) > st.turnIdx - 3 || !evalCond(inc.condition, st)) continue;
    if (rand() < (inc.chance ?? 0.1)) {
      addStats(st, inc.effects); setFlags(st, inc.flags);
      if (inc.ships) { st.ships = Math.max(0, st.ships + inc.ships); }
      if (inc.rivals) for (const r of st.rivals) for (const [k, v] of Object.entries({ ...(inc.rivals.all || {}), ...(inc.rivals[r.id] || {}) })) r[k] = (r[k] || 0) + v;
      st.incidentCd[inc.id] = st.turnIdx; fired++;
      notes.push({ kind: 'incident', id: inc.id, label: inc.label, text: inc.text, anim: inc.anim, prov: inc.prov });
    }
  }
  // 배정보다 배가 적으면 정리
  while (shipsAssigned(st) > st.ships) { const k = Object.keys(st.routes).find(x => st.routes[x] > 0); st.routes[k]--; }
  // 지연 효과
  const due = st.delayed.filter(d => d.due <= st.turnIdx);
  st.delayed = st.delayed.filter(d => d.due > st.turnIdx);
  for (const d of due) { addStats(st, d.effects); notes.push({ kind: 'delayedHit', note: d.note }); }
  clamp(sc, st);
  st.budget = { welfare: 0, court: 0, repay: 0 }; st.bondsThisTurn = 0; st.turnActs = 0;
  st.rngState = Math.floor(rand() * 4294967296);
  return { notes, fin, rivalBefore, rivals: st.rivals.map(r => ({ id: r.id, military: r.military, economy: r.economy, relation: r.relation })) };
}

export function playTurn(sc, st, picks, policies, diplo, snapStats) {
  const snap = snapStats || { ...st.stats };
  Object.assign(st.policies, policies || {});
  const notes = [];
  for (const { ev, choice } of picks) { if (choice) notes.push(...applyChoice(sc, st, ev, choice).notes); else markSeen(st, ev); }
  if (diplo) applyDiplomacy(sc, st, diplo.action, diplo.rival, notes);
  const res = endTurn(sc, st, notes);
  res.deltas = {};
  for (const k of Object.keys(st.stats)) { const d = st.stats[k] - snap[k]; if (d) res.deltas[k] = d; }
  st.hist.push({ ...st.stats });
  st.turnIdx += 1;
  const order = turnOrder(sc);
  if (st.turnIdx >= order.length || (st.chapterMode && order[st.turnIdx]?.chapter !== st.chapterMode)) st.ended = true;
  st.lastResult = res;
  return res;
}

export function applyEffects(sc, st, eff) { addStats(st, eff); clamp(sc, st); }
// 업적: 새로 얻은 것만 돌려준다 (판마다 st.achievements에 누적)
export function checkAchievements(sc, st) {
  st.achievements ||= [];
  const got = (sc.achievements || []).filter(a => !st.achievements.includes(a.id) && evalCond(a.condition, st));
  st.achievements.push(...got.map(a => a.id));
  return got;
}
export function reactions(sc, st, n = 3) {
  const rand = rng(st.rngState + st.turnIdx);
  const hits = (sc.reactions || []).filter(x => evalCond(x.when, st));
  const pri = x => (x.priority || 0) + (JSON.stringify(x.when || {}).includes('"flag"') ? 1 : 0); // 약속·사건 대사 우선
  const seen = new Set(), out = [];
  for (const x of hits.map(x => [x, pri(x) + rand() * .5]).sort((a, b) => b[1] - a[1]).map(a => a[0])) { if (seen.has(x.speaker)) continue; seen.add(x.speaker); out.push(x); if (out.length >= n) break; }
  return out;
}

export function pickEnding(sc, st) {
  return (sc.endings || []).find(e => evalCond(e.condition, st)) || { id: 'default', title: '끝나지 않은 장부', text: '왕국의 장부는 여전히 열려 있다.' };
}
export function band(sc, key, value) {
  const b = sc.stats[key]?.bands || [[0, '위태'], [35, '불안'], [60, '양호'], [80, '강함']];
  let label = b[0][1];
  for (const [min, l] of b) if (value >= min) label = l;
  return label;
}
export function validSave(sc, st) {
  return st && st.v === 2 && typeof st.turnIdx === 'number' && st.stats && Object.keys(sc.stats).every(k => typeof st.stats[k] === 'number') && Array.isArray(st.log) && Array.isArray(st.units) && st.prov;
}
