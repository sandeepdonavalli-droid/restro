'use strict';
// Calculator (Update Pack 12): a full-screen app. The display and the keypad on the left; on the right four
// restaurant tools (Add GST · Remove GST / Split between people · Round off) and the History.
//
// - The keys (B3): C (clear all) · ⌫ · % · ÷ / 7 8 9 × / 4 5 6 − / 1 2 3 + / 00 0 . =. Typing shows the sum on the
//   display; = puts it on the sum line ("2,450 + 1,180 + 640 =") and the answer under it. Numbers use Indian grouping
//   (1,23,456.50). A computer's keyboard types too.
// - The tools (C, D): Add GST and Split each open one pop-up with quick picks and its own number pad; Remove GST and
//   Round off have none. GST, round off and split can all be on at once, added and removed in any order; the
//   calculator keeps the starting amount and works the answer out again, always Amount → + GST → Round off (the bill
//   total, to the nearest ₹1, exactly 50 paise up) → Split. Each step is on once a sum: Add GST while GST is on changes
//   the rate. A Remove button's subtitle is the answer without that step ("back to …"); Remove GST with no other step
//   on reads "takes the GST back out", as drawn. Removing the last step puts the display back as it was before the
//   first. C, or typing a new number, starts a fresh sum and resets every tool.
// - History (D7, E): every finished sum is a line, and the steps on a sum are one line ("4,270.40 + GST 5% → round off
//   ÷ 4 = 1,121 each"), changed as they change. By day (Today, Yesterday · Mon, 16 Nov, then older days), scrolling
//   back; the last 7 days are kept on this tablet ('restro.calc.history.v1', never synced: SYNC.md), older lines drop
//   off by themselves. A line tapped puts its answer on the display. Clear empties it at once, with no confirm.
// - All staff may use it: it doesn't touch money, orders or customers.
// RestroCalculator: open(), goBack() (the system's Back: the pop-up first).
(() => {
  const dialog = document.getElementById('calculator-dialog');
  if (!dialog) return;
  const KEY = 'restro.calc.history.v1', DAY = 86400000, KEEP_DAYS = 7, MAX_LINES = 500;
  const RATES = [5, 12, 18, 28], PEOPLE = [2, 3, 4, 5];

  // ---------- small helpers ----------
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat(Infinity)) if (child != null && child !== false) node.append(child.nodeType ? child : document.createTextNode(String(child)));
    return node;
  }
  function svgOf(box, inner, cls = '') {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); s.innerHTML = inner; return s;
  }
  const homeIcon = () => svgOf('0 0 24 24', '<path d="M4.5 11.2 L12 4.6 L19.5 11.2 V18.4 a1.6 1.6 0 0 1 -1.6 1.6 H14.6 V15.4 a2.6 2.6 0 0 0 -5.2 0 V20 H6.1 a1.6 1.6 0 0 1 -1.6 -1.6 Z"/>');
  const backIcon = () => svgOf('0 0 41 31', '<path d="M12.6 2.1 H35.3 a3.2 3.2 0 0 1 3.2 3.2 V25.5 a3.2 3.2 0 0 1 -3.2 3.2 H12.6 L2.3 15.4 Z"/><path d="M19.6 10.4 L29.4 20.2 M29.4 10.4 L19.6 20.2"/>', 'ca-bs');
  const closeIcon = () => svgOf('0 0 14 14', '<path d="M1.5 1.5 L12.5 12.5 M12.5 1.5 L1.5 12.5"/>', 'ca-x');
  const clock = t => { const d = new Date(t), h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const dateWords = t => { const d = new Date(t); return `${WD[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}`; };   // "Mon, 16 Nov"
  const OPS = { '+': '+', '-': '−', '*': '×', '/': '÷' };

  // ---------- numbers: Indian grouping (1,23,456.50) ----------
  function groupInt(s) {
    if (s.length <= 3) return s;
    let rest = s.slice(0, -3); const out = [s.slice(-3)];
    while (rest.length > 2) { out.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
    if (rest) out.unshift(rest);
    return out.join(',');
  }
  // a number as typed ('2450.4', '12.'): grouped, its decimals as typed
  function typed(str) {
    const neg = str.startsWith('-'), body = neg ? str.slice(1) : str, dot = body.indexOf('.');
    const int = dot < 0 ? body : body.slice(0, dot);
    return (neg ? '−' : '') + groupInt(int || '0') + (dot < 0 ? '' : body.slice(dot));
  }
  // an amount in paise: whole rupees with no decimals, or two (5,038.60)
  function money(p) {
    const neg = p < 0, a = Math.abs(Math.round(p)), r = Math.floor(a / 100), c = a % 100;
    return (neg ? '−' : '') + groupInt(String(r)) + (c ? `.${String(c).padStart(2, '0')}` : '');
  }
  // the answer of a sum: no float noise, at least two decimals when it has any (1,067.50), at most ten
  function plainStr(v) { return String(Number(Number(v).toPrecision(12))); }
  function answer(v) {
    let s = plainStr(v);
    if (/e/i.test(s)) return s.replace('-', '−');
    const dot = s.indexOf('.');
    if (dot >= 0) { let d = s.slice(dot + 1); if (d.length > 10) d = String(Number(`0.${d}`).toFixed(10)).slice(2).replace(/0+$/, ''); s = s.slice(0, dot) + (d ? `.${d.padEnd(2, '0')}` : ''); }
    return typed(s);
  }
  const toPaise = v => Math.round(Number(Number(v).toFixed(6)) * 100);
  const roundHalfUp = x => Math.floor(x + 0.5 + 1e-9);

  // ---------- the sum: digits, '.', + - * / (as typed). No dynamic code evaluation. ----------
  function calculate(expression) {
    const tokens = expression.match(/(?:\d*\.\d+|\d+\.?\d*)(?:e[+\-]?\d+)?|[+\-*/]/g);
    if (!tokens || tokens.join('') !== expression) throw new Error('Invalid calculation');
    let index = 0;
    function number() { let sign = 1; while (tokens[index] === '+' || tokens[index] === '-') { if (tokens[index++] === '-') sign *= -1; } const value = Number(tokens[index++]); if (!Number.isFinite(value)) throw new Error('Invalid calculation'); return sign * value; }
    function term() { let value = number(); while (tokens[index] === '*' || tokens[index] === '/') { const op = tokens[index++], right = number(); if (op === '/' && right === 0) throw new Error('Cannot divide by zero'); value = op === '*' ? value * right : value / right; } return value; }
    let value = term(); while (index < tokens.length) { const op = tokens[index++]; if (op !== '+' && op !== '-') throw new Error('Invalid calculation'); const right = term(); value = op === '+' ? value + right : value - right; }
    if (!Number.isFinite(value)) throw new Error('Result too large');
    return Number(value.toPrecision(12));
  }
  const trimOps = e => e.replace(/[+\-*/]+$/, '') || '0';
  const hasOp = e => /\d[+\-*/]+\S/.test(trimOps(e));
  // how the sum reads: "2,450 + 1,180 + 640" (a minus sign before a number, as the first one: "−26.30")
  function sumWords(e) {
    let out = '', prev = null;
    for (const t of e.match(/(?:\d+\.?\d*|\.\d+)(?:e[+\-]?\d+)?|[+\-*/]/g) || []) {
      if (/^[+\-*/]$/.test(t)) out += prev === null && t === '-' ? '−' : ` ${OPS[t]} `;
      else out += typed(t);
      prev = t;
    }
    return out.trimEnd() || '0';
  }

  // ---------- History: the last 7 days on this tablet ----------
  function loadHist() {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { list = []; }
    if (!Array.isArray(list)) list = [];
    const from = dayStart(Date.now()) - (KEEP_DAYS - 1) * DAY;
    return list.filter(h => h && Number.isFinite(h.t) && h.t >= from && typeof h.s === 'string' && typeof h.a === 'string' && Number.isFinite(h.v)).slice(0, MAX_LINES);
  }
  function saveHist(list) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_LINES))); } catch { /* full: History stays as it is */ } }
  function addLine(s, a, v) {
    const line = { id: `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, t: Date.now(), s, a, v };
    saveHist([line, ...loadHist()]);
    return line.id;
  }
  function setLine(id, s, a, v) {
    const list = loadHist(), i = list.findIndex(h => h.id === id);
    if (i < 0) return addLine(s, a, v);
    list.splice(i, 1); list.unshift({ id, t: Date.now(), s, a, v }); saveHist(list);
    return id;
  }
  function dropLine(id) { const list = loadHist(), keep = list.filter(h => h.id !== id); if (keep.length !== list.length) saveHist(keep); }

  // ---------- the state ----------
  // expr: the sum being typed ('0' fresh). res: an answer on the display ({ v, text, line }), after = or a History line.
  // base: the starting amount of the steps (paise). gst (rate), round, split (people): the steps that are on.
  // before: the display before the first step (back when the last one goes). hist: the History line of the steps.
  // err: a sum that can't be worked out. pop: { kind: 'gst' | 'split', amount (paise), pick, typed (null or what the
  // pop-up's number pad typed) }.
  let S = fresh();
  function fresh() { return { expr: '0', res: null, base: 0, gst: 0, round: false, split: 0, before: null, hist: null, err: '', pop: null }; }
  const stepsOn = () => Boolean(S.gst || S.round || S.split);
  // Amount → + GST → Round off → Split, in paise; { total (the bill), each (a share, with split) }
  function work(st = S) {
    let p = st.base;
    if (st.gst) p += roundHalfUp(st.base * st.gst / 100);
    if (st.round) p = roundHalfUp(p / 100) * 100;
    return { total: p, each: st.split ? roundHalfUp(p / st.split) : 0 };
  }
  const answerOf = (st = S) => { const w = work(st); return st.split ? `${money(w.each)} each` : money(w.total); };
  const valueOf = (st = S) => { const w = work(st); return (st.split ? w.each : w.total) / 100; };
  const rateWords = r => `${String(Number(Number(r).toFixed(2)))}%`;   // "18%", "2.5%"
  // the steps as they read: on the display "4,270.40 + GST 5% → round off ÷ 4 people"; in History a split with other
  // steps reads "÷ 4" (D7)
  function stepWords(st = S, forHistory = false) {
    let s = money(st.base);
    if (st.gst) s += ` + GST ${rateWords(st.gst)}`;
    if (st.round) s += ' → round off';
    if (st.split) s += forHistory && (st.gst || st.round) ? ` ÷ ${st.split}` : ` ÷ ${st.split} people`;
    return s;
  }
  // the number the tools work on now: the steps' starting amount, the answer on the display or the sum typed
  function amountNow() {
    if (stepsOn()) return S.base;
    if (S.err) return 0;
    if (S.res) return toPaise(S.res.v);
    try { return toPaise(calculate(trimOps(S.expr))); } catch { return 0; }
  }
  // the bill total a split would share: the amount with GST and round off as they are
  const splitAmount = () => (stepsOn() ? work({ ...S, split: 0 }).total : amountNow());

  // ---------- the keys ----------
  function startTyping() { if (stepsOn() || S.res || S.err) S = fresh(); }
  // what's on the display as a typed number, to carry on from (an answer, the steps' answer)
  function shownNumber() { return plainStr(stepsOn() ? valueOf() : S.res ? S.res.v : 0); }
  function press(k) {
    if (k === 'C') { S = fresh(); return update(); }
    if (k === '=') {
      if (stepsOn() || S.res || S.err || !hasOp(S.expr)) return;
      finishSum();
      return update();
    }
    if (k === 'bs') {
      if (S.err) S = fresh();
      else if (stepsOn() || S.res) { const n = shownNumber().slice(0, -1); S = fresh(); S.expr = /^-?$/.test(n) ? '0' : n; }
      else S.expr = S.expr.slice(0, -1) || '0';
      if (S.expr === '-') S.expr = '0';
      return update();
    }
    if (k === '%') {
      if (S.err) return;
      if (stepsOn() || S.res) { const n = Number(shownNumber()) / 100; S = fresh(); S.expr = plainStr(n); return update(); }
      const m = S.expr.match(/(?:\d*\.\d+|\d+\.?\d*)(?:e[+\-]?\d+)?$/); if (!m) return;
      S.expr = S.expr.slice(0, m.index) + plainStr(Number(m[0]) / 100);
      return update();
    }
    if (/^[+\-*/]$/.test(k)) {
      if (S.err) return;
      if (stepsOn() || S.res) { const n = shownNumber(); S = fresh(); S.expr = n; }
      if (S.expr.length >= 48) return;
      S.expr = S.expr.replace(/[+\-*/]+$/, '') + k;
      return update();
    }
    if (/^(\d|00|\.)$/.test(k)) {
      startTyping();
      const cur = S.expr.match(/\d*\.?\d*$/)[0];
      if (k === '.' && cur.includes('.')) return;
      if (S.expr.length + k.length > 48 || (k !== '.' && cur.replace('.', '').length >= 15)) return;
      if (k === '.') S.expr += cur ? '.' : '0.';
      else if (cur === '0') S.expr = S.expr.slice(0, -1) + (k === '00' ? '0' : k);
      else if (!cur && k === '00') S.expr += '0';
      else S.expr += k;
      return update();
    }
  }
  // = : the sum's answer, and its History line
  function finishSum() {
    const e = trimOps(S.expr);
    try {
      const v = calculate(e), line = sumWords(e);
      S.res = { v, text: answer(v), line }; S.expr = '0';
      addLine(line, S.res.text, v);
    } catch (error) { S.err = error.message === 'Cannot divide by zero' ? 'Cannot divide by zero' : error.message === 'Result too large' ? 'Result too large' : 'Invalid calculation'; S.expr = e; }
  }

  // ---------- the tools ----------
  // the first step: a sum being typed is finished first (as =), and the display is kept to come back to
  function firstStep() {
    if (stepsOn()) return;
    if (!S.res && hasOp(S.expr)) finishSum();
    const amount = amountNow();
    S.before = { expr: S.expr, res: S.res };
    S.base = amount;
  }
  function stepsChanged() {
    if (!stepsOn()) {
      if (S.hist) dropLine(S.hist);
      const back = S.before || { expr: '0', res: null };
      S = fresh(); S.expr = back.expr; S.res = back.res;
      return;
    }
    S.hist = setLine(S.hist, stepWords(S, true), answerOf(), valueOf());
  }
  function addGst(rate) { firstStep(); S.gst = rate; stepsChanged(); }
  function addSplit(n) { firstStep(); S.split = n; stepsChanged(); }
  function tool(kind) {
    if (kind === 'gst') return openPop('gst');
    if (kind === 'split') { if (S.split) { S.split = 0; stepsChanged(); return update(); } return openPop('split'); }
    if (kind === 'round') { if (S.round) S.round = false; else { firstStep(); S.round = true; } stepsChanged(); return update(); }
    if (kind === 'nogst') { if (!S.gst) return; S.gst = 0; stepsChanged(); return update(); }
  }

  // ---------- the pop-ups (C1, C3): quick picks and their own number pad; no device keyboard ----------
  function openPop(kind) {
    const amount = kind === 'gst' ? (stepsOn() ? S.base : amountNow()) : splitAmount();
    if (!(amount > 0)) return;
    S.pop = { kind, amount, pick: kind === 'gst' ? (S.gst || 18) : 4, typed: null };
    update();
    root?.querySelector('.ca-pop h3')?.focus({ preventScroll: true });
  }
  function closePop() { if (!S.pop) return false; S.pop = null; update(); root?.querySelector('#calculator-title')?.focus({ preventScroll: true }); return true; }
  const popValue = p => (p.typed !== null ? Number(p.typed || 0) : p.pick);
  const popOk = p => { const v = popValue(p); return p.kind === 'gst' ? v > 0 && v <= 100 : Number.isInteger(v) && v >= 2; };
  function popKey(k) {
    const p = S.pop; if (!p) return;
    if (p.typed === null) p.typed = k === 'bs' && p.pick ? String(p.pick) : '';
    p.pick = null;
    if (k === 'bs') p.typed = p.typed.slice(0, -1);
    else if (p.kind === 'split') { if (/^\d$/.test(k) && p.typed.length < 3) p.typed = (p.typed === '0' ? '' : p.typed) + k; }
    else if (k === '.') { if (!p.typed.includes('.') && p.typed.length < 5) p.typed = (p.typed || '0') + '.'; }
    else if (/^\d$/.test(k)) {
      const next = (p.typed === '0' ? '' : p.typed) + k, dec = next.split('.')[1];
      if ((dec === undefined || dec.length <= 2) && Number(next) <= 100 && next.length <= 6) p.typed = next;
    }
    update();
  }
  function popPick(v) { const p = S.pop; if (!p) return; p.pick = v; p.typed = null; update(); }
  function popDo() {
    const p = S.pop; if (!p || !popOk(p)) return;
    const v = popValue(p); S.pop = null;
    if (p.kind === 'gst') addGst(Math.round(v * 100) / 100); else addSplit(v);
    update();
    root?.querySelector('#calculator-title')?.focus({ preventScroll: true });
  }

  // ---------- the screen ----------
  let root = null;
  const KEYS = [['C', 'C', 'clear'], ['bs', null, 'grey'], ['%', '%', 'grey'], ['/', '÷', 'op'], ['7', '7'], ['8', '8'], ['9', '9'], ['*', '×', 'op'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['-', '−', 'op'], ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'op'], ['00', '00'], ['0', '0'], ['.', '.', 'dot'], ['=', '=', 'eq']];
  const KEY_NAMES = { C: 'Clear all', bs: 'Delete', '%': 'Percent', '/': 'Divide', '*': 'Multiply', '-': 'Subtract', '+': 'Add', '.': 'Decimal point', '=': 'Equals' };
  function build() {
    dialog.replaceChildren();
    root = el('div', { class: 'ca-root', tabindex: '-1' },
      el('header', { class: 'ca-top' },
        el('button', { type: 'button', class: 'ca-home', 'aria-label': 'Home', title: 'Home', onclick: () => document.querySelector('#system-home')?.click() }, homeIcon()),
        el('img', { class: 'ca-app-ic', src: 'assets/app-icons/calculator.webp', alt: '', draggable: 'false' }),
        el('h2', { id: 'calculator-title', tabindex: '-1' }, 'Calculator')),
      el('section', { class: 'ca-disp', 'aria-label': 'Display' },
        el('p', { class: 'ca-sum' }, el('span', {})),
        el('p', { class: 'ca-ans', role: 'status', 'aria-live': 'polite' }, el('span', {}))),
      el('div', { class: 'ca-keys' }, KEYS.map(([k, label, kind]) => el('button', { type: 'button', class: `ca-k${kind ? ` ${kind}` : ''}`, 'data-k': k, 'aria-label': KEY_NAMES[k] || null, onclick: () => press(k) }, k === 'bs' ? backIcon() : label))),
      el('div', { class: 'ca-tools' },
        ['gst', 'nogst', 'split', 'round'].map(t => el('button', { type: 'button', class: 'ca-tool', 'data-t': t, onclick: () => tool(t) }, el('b', {}), el('small', {})))),
      el('section', { class: 'ca-hist', 'aria-labelledby': 'calc-hist-title' },
        el('div', { class: 'ca-hhead' }, el('h3', { id: 'calc-hist-title' }, 'History'), el('button', { type: 'button', class: 'ca-clear', onclick: () => { saveHist([]); S.hist = null; update(); } }, 'Clear')),
        el('div', { class: 'ca-list', onscroll: fade }),
        el('p', { class: 'ca-foot' }, 'Tap a line to use its answer. Keeps the last 7 days.')),
      el('div', { class: 'ca-layer' }));
    dialog.append(root);
  }
  // the display: the answer (104) shrinks to fit, the sum line (30) too; past that the end of it stays in view
  function fit(p, max, min) {
    const span = p.firstChild;
    p.style.setProperty('--fs', max);
    const room = p.getBoundingClientRect().width, need = span.getBoundingClientRect().width;
    if (need > room && room > 0) p.style.setProperty('--fs', Math.max(min, Math.floor(max * room / need * 10) / 10));
  }
  function tools() {
    const on = stepsOn(), amount = amountNow(), can = amount > 0;
    const set = (t, title, sub, ok) => { const b = root.querySelector(`[data-t="${t}"]`); b.disabled = !ok; b.firstChild.textContent = title; b.lastChild.textContent = sub; };
    const without = st => answerOf({ ...S, ...st });
    set('gst', 'Add GST', 'choose the GST %', on || can);
    set('nogst', 'Remove GST', S.gst && (S.round || S.split) ? `back to ${without({ gst: 0 })}` : 'takes the GST back out', Boolean(S.gst));
    if (S.split) set('split', 'Remove split', `back to ${without({ split: 0 })}`, true);
    else set('split', 'Split between people', '÷ number of people', on || can);
    if (S.round) set('round', 'Remove round off', `back to ${without({ round: false })}`, true);
    else set('round', 'Round off', 'to the nearest ₹1', on || can);
  }
  function display() {
    const sum = root.querySelector('.ca-sum'), ans = root.querySelector('.ca-ans');
    let line = '', big = '';
    if (stepsOn()) { line = `${stepWords()} =`; big = answerOf(); }
    else if (S.err) { line = `${sumWords(S.expr)} =`; big = S.err; }
    else if (S.res) { line = S.res.line ? `${S.res.line} =` : ''; big = S.res.text; }
    else big = sumWords(S.expr);
    sum.firstChild.textContent = line; ans.firstChild.textContent = big;
    ans.classList.toggle('err', Boolean(S.err) && !stepsOn());
    fit(sum, 30, 20); fit(ans, 104, 40);
  }
  let histSig = '';
  function history(force = false) {
    const list = root.querySelector('.ca-list'), lines = loadHist(), today = dayStart(Date.now()), yesterday = dayStart(today - 1);
    const sig = `${today}:${lines.length}:${lines[0]?.id}:${lines[0]?.t}:${lines.at(-1)?.id}`;
    if (sig === histSig && !force) return;
    histSig = sig;
    root.querySelector('.ca-clear').disabled = !lines.length;
    const out = []; let day = null;
    for (const h of lines) {
      const d = dayStart(h.t);
      if (d !== day) { day = d; out.push(el('h4', { class: 'ca-day' }, d === today ? 'Today' : d === yesterday ? `Yesterday · ${dateWords(d)}` : dateWords(d))); }
      out.push(el('button', { type: 'button', class: 'ca-row', onclick: () => useLine(h) }, el('span', { class: 'ca-t' }, clock(h.t)), el('span', { class: 'ca-s' }, h.s), el('b', {}, h.a)));
    }
    list.replaceChildren(...out);
    fade();
  }
  function fade() { const list = root?.querySelector('.ca-list'); if (list) list.classList.toggle('more', list.scrollHeight - list.scrollTop - list.clientHeight > 1); }
  function useLine(h) {
    S = fresh();
    S.res = { v: h.v, text: h.a.replace(/ each$/, ''), line: '' };
    update();
  }
  function pop() {
    const layer = root.querySelector('.ca-layer'), p = S.pop;
    if (!p) { layer.replaceChildren(); layer.hidden = true; return; }
    layer.hidden = false;
    const gst = p.kind === 'gst', v = popValue(p), ok = popOk(p);
    const typing = p.typed !== null;
    const boxValue = typing ? p.typed : String(p.pick ?? '');
    let prev;
    if (gst) {
      const add = ok ? roundHalfUp(p.amount * v / 100) : 0;
      prev = el('div', { class: 'ca-prev' },
        el('p', { class: 'ca-pl1' }, el('span', {}, ok ? `GST ${rateWords(v)}` : 'GST'), el('b', {}, `+ ${money(add)}`)),
        el('p', { class: 'ca-pl2' }, el('span', {}, 'Total'), el('b', {}, money(p.amount + add))));
    } else {
      prev = el('div', { class: 'ca-prev split' },
        el('p', { class: 'ca-pl1' }, el('span', {}, `${money(p.amount)} ÷ ${ok ? v : '…'}`)),
        el('p', { class: 'ca-pl2' }, el('span', {}, 'Each person pays'), el('b', {}, ok ? money(roundHalfUp(p.amount / v)) : '–')));
    }
    const pad = ['1', '2', '3', '4', '5', '6', '7', '8', '9', gst ? '.' : null, '0', 'bs'];
    const card = el('div', { class: `ca-pop ${p.kind}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'calc-pop-title' },
      el('div', { class: 'ca-ptop' },
        el('h3', { id: 'calc-pop-title', tabindex: '-1' }, gst ? 'Add GST' : 'Split between people'),
        el('button', { type: 'button', class: 'ca-close', 'aria-label': 'Close', onclick: closePop }, closeIcon())),
      el('div', { class: 'ca-pbody' },
        el('div', { class: 'ca-pleft' },
          el('div', { class: 'ca-amt' }, el('span', {}, 'Amount'), el('b', {}, money(p.amount))),
          el('p', { class: 'ca-plab' }, gst ? 'GST %' : 'People'),
          el('div', { class: 'ca-picks' }, (gst ? RATES : PEOPLE).map(r => el('button', { type: 'button', class: `ca-pick${!typing && p.pick === r ? ' on' : ''}`, 'aria-pressed': String(!typing && p.pick === r), onclick: () => popPick(r) }, gst ? `${r}%` : String(r)))),
          el('div', { class: `ca-rate${typing ? ' typing' : ''}` }, el('span', {}, gst ? 'GST rate' : 'Number of people'),
            el('b', {}, el('span', { class: 'ca-rv' }, boxValue), typing ? el('i', { class: 'ca-caret', 'aria-hidden': 'true' }) : null, gst ? el('small', {}, '%') : null)),
          prev),
        el('div', { class: 'ca-pad' }, pad.map(k => (k === null ? el('span', { class: 'ca-pk none', 'aria-hidden': 'true' })
          : el('button', { type: 'button', class: `ca-pk${k === 'bs' ? ' bs' : ''}${k === '.' ? ' dot' : ''}`, 'aria-label': k === 'bs' ? 'Delete' : k === '.' ? 'Decimal point' : null, onclick: () => popKey(k) }, k === 'bs' ? backIcon() : k))))),
      el('div', { class: 'ca-pbtns' },
        el('button', { type: 'button', class: 'ca-cancel', onclick: closePop }, 'Cancel'),
        el('button', { type: 'button', class: 'ca-main', disabled: !ok, onclick: popDo }, gst ? 'Add GST' : 'Split')));
    layer.replaceChildren(el('div', { class: 'ca-scrim', onclick: closePop }), card);
  }
  function update() {
    if (!root || !dialog.open) return;
    display(); tools(); history(); pop();
    // (a key typed on a computer's keyboard needs the focus in here: back to the title if it went with a rebuilt part)
    if (!dialog.contains(document.activeElement)) root.querySelector(S.pop ? '#calc-pop-title' : '#calculator-title')?.focus({ preventScroll: true });
  }

  // ---------- open, Back, the keyboard ----------
  function open() {
    document.querySelectorAll('dialog[open]').forEach(d => { if (d !== dialog) d.close(); });
    if (!root || !dialog.contains(root)) build();
    if (!dialog.open) dialog.showModal();
    S.pop = null;
    update();
    root.querySelector('#calculator-title')?.focus({ preventScroll: true });
  }
  function goBack() { return dialog.open ? closePop() : false; }
  dialog.addEventListener('cancel', e => { e.preventDefault(); if (!goBack()) document.querySelector('#system-home')?.click(); });
  dialog.addEventListener('close', () => { if (S.pop) S.pop = null; });
  window.addEventListener('restro:close-popups', () => { if (dialog.open) closePop(); });
  // the day turning over (Today, Yesterday) and old lines dropping off while it's open
  setInterval(() => { if (dialog.open && root) history(); }, 60000);   // (a new day: Today and Yesterday move on)
  document.fonts?.ready?.then?.(() => { if (dialog.open && root) display(); });
  window.addEventListener('resize', () => { if (dialog.open && root) display(); });
  dialog.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target?.closest?.('input,textarea')) return;
    let k = e.key;
    // (Enter on a button that has the focus presses it, but on the keypad's keys: there it's =, or the pop-up's main button)
    const onButton = e.target?.closest?.('button') && !e.target.closest('.ca-k,.ca-pk');
    if (S.pop) {
      if (/^[0-9.]$/.test(k)) popKey(k);
      else if (k === 'Backspace') popKey('bs');
      else if (k === 'Enter' && !onButton) popDo();
      else return;
      e.preventDefault(); return;
    }
    if (k === 'Enter') { if (onButton) return; k = '='; }
    if (k === 'Backspace') k = 'bs'; if (k === 'Delete') k = 'C'; if (k === 'x' || k === 'X') k = '*';
    if (/^[0-9.+\-*/=%]$/.test(k) || k === 'bs' || k === 'C') { e.preventDefault(); press(k); }
  });

  window.RestroCalculator = Object.freeze({ open, goBack });
})();
