/* Statify — Le jeu des pronos (solo, sans argent, scores seulement) */
(function () {
  'use strict';
  const KEY = 'prono_tracker_multisport_data';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DAY = 864e5;
  const ls = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  /* ---------- stockage ---------- */
  function lireS() { try { return JSON.parse(ls(KEY)) || {}; } catch (e) { return {}; } }
  function liste() { const S = lireS(); return Array.isArray(S.jeu) ? S.jeu.filter(x => x && x.id) : []; }
  function ecrire(l) { const S = lireS(); S.jeu = l; lsSet(KEY, JSON.stringify(S)); }

  /* ---------- matchs ---------- */
  function ligues() { try { return (typeof FLG !== 'undefined' && Array.isArray(FLG)) ? FLG : []; } catch (e) { return []; } }
  function nomLigue(lg) { const f = ligues().find(x => x[0] === lg); return f ? f[1] : lg; }
  function tousMatchs() {
    const out = []; let F = {};
    try { F = (typeof foot !== 'undefined' && foot && foot.leagues) ? foot.leagues : {}; } catch (e) {}
    for (const lg in F) { const M = (F[lg] && F[lg].matches) || {}; for (const id in M) { const m = M[id]; if (!m || !m.d || !m.hn || !m.an) continue; const t = Date.parse(m.d); if (isNaN(t)) continue; out.push({ k: lg + ':' + id, lg, id, m, t }); } }
    return out;
  }
  const _idx = { t: 0, o: null };
  function index() { if (!_idx.o || Date.now() - _idx.t > 2000) { const o = {}; tousMatchs().forEach(x => { o[x.k] = x; }); _idx.o = o; _idx.t = Date.now(); } return _idx.o; }
  function reporte(m) {
    try { if (typeof window.pzReporte === 'function' && window.pzReporte(m)) return true; } catch (e) {}
    return /postpon|report|cancel|annul|abandon|suspend/i.test(String(m.det || '') + ' ' + String(m.sn || ''));
  }
  const fini = m => !!(m.done || m.st === 'post');
  const verrou = (t, m) => Date.now() >= t || (m && m.st && m.st !== 'pre');

  /* ---------- règles / points ---------- */
  const sg = (a, b) => Math.sign(a - b);
  function scoreFinal(m) {   // 90 min + arrêts de jeu : on retire la prolongation si on peut la reconnaître
    let hs = +m.hs || 0, as = +m.as || 0;
    const prol = (+m.per || 0) > 2 || /\baet\b|extra|pen|prolong|t\.a\.b/i.test(String(m.det || '') + ' ' + String(m.sn || ''));
    if (prol) {
      const g = ((m.x && m.x.ev) || []).filter(e => e.t === 'g' || e.t === 'pg' || e.t === 'og');
      if (g.length && g.every(e => e.s === 'h' || e.s === 'a')) { const n = g.filter(e => (+e.m || 0) <= 90); hs = n.filter(e => e.s === 'h').length; as = n.filter(e => e.s === 'a').length; }
    }
    return { hs, as };
  }
  function calc(p, r) {
    const parts = []; let base = 0;
    const res = sg(p.h, p.a) === sg(r.hs, r.as), exact = p.h === r.hs && p.a === r.as, dif = (p.h - p.a) === (r.hs - r.as);
    if (exact) { base += 30; parts.push(['Score exact', 30]); }
    else if (res) { base += 5; parts.push(['Bon résultat', 5]); if (dif) { base += 10; parts.push(['Bon écart de buts', 10]); } }
    if (p.bt) { const both = r.hs > 0 && r.as > 0; if ((p.bt === 'o') === both) { base += 5; parts.push([p.bt === 'o' ? 'Les deux marquent' : 'Une équipe ne marque pas', 5]); } }
    if (p.ou) { const plus = r.hs + r.as > 2.5; if ((p.ou === 'p') === plus) { base += 5; parts.push(['Plus/moins 2,5 buts', 5]); } }
    if (p.ht && r.hh != null) {
      if (p.ht.h === r.hh && p.ht.a === r.ha) { base += 15; parts.push(['Mi-temps exacte', 15]); }
      else if (sg(p.ht.h, p.ht.a) === sg(r.hh, r.ha)) { base += 5; parts.push(['Bon résultat mi-temps', 5]); }
    }
    let pts = base;
    if (p.jk) { pts = base * 2; parts.push(['Joker ×2', base]); }
    return { pts, res: res ? 1 : 0, ex: exact ? 1 : 0, parts };
  }
  const jourDe = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const moisDe = t => jourDe(t).slice(0, 7);

  function totaux(l) {
    const reg = l.filter(x => x.r).sort((a, b) => Date.parse(a.d) - Date.parse(b.d));
    const bonus = []; let s = 0, best = 0;
    reg.forEach(x => { if (x.r.res) { s++; best = Math.max(best, s); if (s === 3) bonus.push({ t: Date.parse(x.d), pts: 10, l: 'Série de 3' }); if (s === 5) bonus.push({ t: Date.parse(x.d), pts: 25, l: 'Série de 5' }); } else s = 0; });
    const cur = s;
    const jours = {}; l.forEach(x => { const j = jourDe(Date.parse(x.d)); (jours[j] = jours[j] || []).push(x); });
    const parJour = {};
    Object.keys(jours).forEach(j => { const a = jours[j]; if (a.length >= 2 && a.every(x => x.r) && a.every(x => x.r.res)) bonus.push({ t: Math.max(...a.map(x => Date.parse(x.d))), pts: 20, l: 'Journée parfaite' }); });
    reg.forEach(x => { const j = jourDe(Date.parse(x.d)); parJour[j] = (parJour[j] || 0) + x.r.pts; });
    bonus.forEach(b => { const j = jourDe(b.t); parJour[j] = (parJour[j] || 0) + b.pts; });
    const total = reg.reduce((a, x) => a + x.r.pts, 0) + bonus.reduce((a, b) => a + b.pts, 0);
    const now = Date.now(), jr = jourDe(now), mo = moisDe(now);
    const mois = Object.keys(parJour).filter(j => j.slice(0, 7) === mo).reduce((a, j) => a + parJour[j], 0);
    const bestDay = Object.keys(parJour).reduce((a, j) => (!a || parJour[j] > a.p) ? { j, p: parJour[j] } : a, null);
    const exacts = reg.filter(x => x.r.ex).length, ok = reg.filter(x => x.r.res).length;
    const bestM = reg.reduce((a, x) => (!a || x.r.pts > a.r.pts) ? x : a, null);
    const lgs = {}; reg.forEach(x => { const o = lgs[x.lg] = lgs[x.lg] || { n: 0, ok: 0, ex: 0, pts: 0 }; o.n++; o.ok += x.r.res; o.ex += x.r.ex; o.pts += x.r.pts; });
    const eq = {}; reg.forEach(x => [x.hn, x.an].forEach(n => { const o = eq[n] = eq[n] || { n: 0, ok: 0 }; o.n++; o.ok += x.r.res; }));
    return { total, jour: parJour[jr] || 0, mois, n: reg.length, ok, exacts, serie: cur, meilleureSerie: best, bestDay, bestM, lgs, eq, bonus };
  }

  /* ---------- règlement automatique ---------- */
  let dernierToast = '';
  function regler() {
    const l = liste(); let chg = false; const msgs = []; const idx = index();
    l.slice().forEach(x => {
      if (x.r) return;
      const o = idx[x.id]; if (!o) return;
      const m = o.m;
      if (reporte(m)) { const i = l.indexOf(x); if (i >= 0) { l.splice(i, 1); chg = true; msgs.push('Match reporté : prono effacé (' + x.hn + ' – ' + x.an + ')'); } return; }
      if (!fini(m)) return;
      const f = scoreFinal(m); let hh = null, ha = null;
      if (x.ht) {
        let mt = null; try { mt = typeof window.pzMT === 'function' ? window.pzMT(m) : null; } catch (e) {}
        if (mt && mt.final !== false) { hh = mt.h; ha = mt.a; }
        else if (Date.now() - o.t < 4 * 36e5) return;   // on attend encore les détails pour la mi-temps
      }
      const c = calc(x, { hs: f.hs, as: f.as, hh, ha });
      x.r = { hs: f.hs, as: f.as, hh, ha, pts: c.pts, res: c.res, ex: c.ex, parts: c.parts }; chg = true;
      msgs.push(x.hn + ' ' + f.hs + '–' + f.as + ' ' + x.an + ' : ' + (c.pts ? '+' + c.pts + ' pts' : '0 pt'));
    });
    if (chg) { ecrire(l); if (msgs.length) toast('⚽ ' + msgs.join(' · ')); }
    return chg;
  }
  function toast(t) {
    let o = $('jzToast'); if (!o) { o = document.createElement('div'); o.id = 'jzToast'; document.body.appendChild(o); }
    o.textContent = t; o.classList.add('on'); clearTimeout(o._t); o._t = setTimeout(() => o.classList.remove('on'), 7000);
  }

  /* ---------- état de l'écran ---------- */
  const DR = {};            // brouillons par match
  let tab = ls('jz_tab') || 'todo', ligue = ls('jz_lg') || 'all', nbj = 3, nbRes = 20;
  const fmtH = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  function libJour(t) {
    const a = jourDe(Date.now()), b = jourDe(t);
    if (a === b) return 'Aujourd’hui'; if (jourDe(Date.now() + DAY) === b) return 'Demain';
    if (jourDe(Date.now() - DAY) === b) return 'Hier';
    const s = new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1);
  }
  const logo = (u, n) => u ? `<img class="jz-lg" src="${esc(u)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span class="jz-lg jz-lgx">${esc(String(n || '?').slice(0, 1))}</span>`;
  const autoBt = d => (d.h > 0 && d.a > 0 ? 'o' : 'n'), autoOu = d => (d.h + d.a > 2.5 ? 'p' : 'm');
  // les cases suivent le score, sauf celles que l'on a changées à la main (mb / mo)
  function auto(d) { if (!d.mb) d.bt = autoBt(d); if (!d.mo) d.ou = autoOu(d); }
  function brouillon(o, x) {
    if (!DR[o.k]) {
      const d = x ? { h: x.h, a: x.a, bt: x.bt || null, ou: x.ou || null, ht: x.ht ? { h: x.ht.h, a: x.ht.a } : null, jk: x.jk ? 1 : 0, t: 0, more: false } : { h: 0, a: 0, bt: null, ou: null, ht: null, jk: 0, t: 0, more: false };
      if (x) { d.mb = !!x.mb || !!(x.bt && x.bt !== autoBt(d)); d.mo = !!x.mo || !!(x.ou && x.ou !== autoOu(d)); }
      else { d.mb = false; d.mo = false; auto(d); }
      DR[o.k] = d;
    }
    return DR[o.k];
  }
  const memeQue = (a, b) => { const A = a || {}, B = b || {}; return A.h === B.h && A.a === B.a && (A.bt || null) === (B.bt || null) && (A.ou || null) === (B.ou || null) && JSON.stringify(A.ht || null) === JSON.stringify(B.ht || null) && !!A.jk === !!B.jk; };

  /* ---------- infos du match (calculées avec les matchs déjà chargés dans Statify) ---------- */
  const INF = {}; let sel = ls('jz_sel') || '';
  const large = () => window.innerWidth >= 1200;
  const rang = n => n + (+n === 1 ? 'er' : 'e');
  const nb1 = v => v.toFixed(1).replace('.', ',');
  function donneesInfo(o) {
    try {
      const I = footIdx(), m = o.m, h = I.T[m.hid], a = I.T[m.aid]; if (!h && !a) return null;
      const st = id => { const r = ((foot.leagues[o.lg] || {}).standings || []).find(z => String(z.id) === String(id)); return r && r.rank ? r : null; };
      return { I, m, h: h || { log: [] }, a: a || { log: [] }, sh: st(m.hid), sa: st(m.aid) };
    } catch (e) { return null; }
  }
  function enBref(o) { const D = donneesInfo(o); return D && D.sh && D.sa ? [rang(D.sh.rank), rang(D.sa.rank)] : null; }
  function infos(o) {
    const D = donneesInfo(o), vide = '<div class="jz-card"><p class="jz-mut">Pas encore de données en mémoire pour ces deux équipes.</p></div>';
    if (!D) return vide;
    const { I, m, h, a, sh, sa } = D; let out = '';
    const pts = l => `<span class="jz-dots">${l.slice(-5).map(x => `<i class="${x.res}" title="${esc((x.home ? 'reçoit ' : 'à ') + x.opp + ' ' + x.gf + '-' + x.ga)}">${x.res === 'w' ? 'V' : x.res === 'l' ? 'D' : 'N'}</i>`).join('') || '<em class="jz-mut">aucun match</em>'}</span>`;
    const li = (n, st, t) => `<div class="jz-ir"><span><b>${esc(n)}</b>${st ? ' · ' + rang(st.rank) + ', ' + (+st.pts || 0) + ' pts' : ''}</span>${pts(t.log)}</div>`;
    if (sh || sa || h.log.length || a.log.length) out += `<div class="jz-card"><h3>Classement et forme <small>5 derniers, le plus récent à droite</small></h3>${li(m.hn, sh, h)}${li(m.an, sa, a)}</div>`;
    if (h.g && a.g) {
      const ppm = B => (B && B.g ? (3 * B.w + B.d) / B.g : null), dom = ppm(h.H), ext = ppm(a.A);
      const bar = (t, x, y, max) => `<div class="jz-cmp"><div><b>${nb1(x)}</b><span>${t}</span><b>${nb1(y)}</b></div><div class="jz-bars"><p><i style="width:${Math.min(100, 100 * x / max)}%"></i></p><p><i style="width:${Math.min(100, 100 * y / max)}%"></i></p></div></div>`;
      const mx = Math.max(2.5, h.gf / h.g, a.gf / a.g, h.ga / h.g, a.ga / a.g);
      out += `<div class="jz-card"><h3>Moyennes par match</h3><div class="jz-ir jz-nm"><b>${esc(m.hn)}</b><b>${esc(m.an)}</b></div>${bar('buts marqués', h.gf / h.g, a.gf / a.g, mx)}${bar('buts encaissés', h.ga / h.g, a.ga / a.g, mx)}${dom != null && ext != null ? bar('points : domicile / extérieur', dom, ext, 3) : ''}</div>`;
    }
    const L = {}; h.log.slice(-10).concat(a.log.slice(-10)).forEach(x => { L[x.mid] = x; }); const R = Object.values(L);
    if (R.length >= 4) out += `<div class="jz-card"><h3>Tendances <small>10 derniers matchs de chaque équipe</small></h3><div class="jz-td"><div><b>${R.filter(x => x.gf > 0 && x.ga > 0).length} sur ${R.length}</b>Les deux équipes marquent</div><div><b>${R.filter(x => x.gf + x.ga > 2).length} sur ${R.length}</b>Plus de 2,5 buts</div></div></div>`;
    const ff = I.mt.filter(x => x.done && x.id !== m.id && ((x.hid === m.hid && x.aid === m.aid) || (x.hid === m.aid && x.aid === m.hid))).sort((x, y) => Date.parse(y.d) - Date.parse(x.d)).slice(0, 5);
    if (ff.length) out += `<div class="jz-card"><h3>Face à face <small>en mémoire</small></h3>${ff.map(x => `<div class="jz-ir"><span>${esc(x.hn)} <b>${x.hs} – ${x.as}</b> ${esc(x.an)}</span><small>${new Date(x.d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</small></div>`).join('')}</div>`;
    return out || vide;
  }

  function carteProno(o, x) {
    const m = o.m, d = brouillon(o, x);
    const verrouille = verrou(o.t, m);
    const tete = `<div class="jz-top"><span>${esc(nomLigue(o.lg))}</span><span>${verrouille ? (m.st === 'in' ? '<b class="jz-live">● ' + esc(m.clk || m.det || 'En cours') + '</b>' : 'Commencé') : fmtH(o.t)}</span></div>`;
    const eq = (n, u, side) => `<div class="jz-tm">${logo(u, n)}<b>${esc(n)}</b></div>`;
    if (verrouille) {
      const sc = (m.st === 'in' || fini(m)) ? `<div class="jz-big">${+m.hs || 0} – ${+m.as || 0}</div>` : '<div class="jz-big">– : –</div>';
      let pr = '<div class="jz-none">Pas de prono sur ce match</div>';
      if (x) pr = `<div class="jz-mine">Ton prono : <b>${x.h} – ${x.a}</b>${chips(x)}${x.jk ? ' <span class="jz-chip jk">⭐ Joker ×2</span>' : ''} <span class="jz-lock">🔒</span></div>`;
      return `<div class="jz-m">${tete}<div class="jz-teams">${eq(m.hn, m.hl)}${sc}${eq(m.an, m.al)}</div>${pr}</div>`;
    }
    const st = (side, v) => `<div class="jz-st"><button data-jz="dn" data-k="${esc(o.k)}" data-s="${side}" aria-label="moins">−</button><b>${v}</b><button data-jz="up" data-k="${esc(o.k)}" data-s="${side}" aria-label="plus">+</button></div>`;
    const ch = (g, v, t) => `<button class="jz-chip ${d[g] === v ? 'on' : ''}" aria-pressed="${d[g] === v}" data-jz="${g}" data-k="${esc(o.k)}" data-v="${v}">${t}${d[g] === v && !(g === 'bt' ? d.mb : d.mo) ? ' <em>auto</em>' : ''}</button>`;
    const ouvert = d.more || large();
    const bonus = ouvert ? `<div class="jz-bonus">
        <div class="jz-bl">Les deux équipes marquent ? <i>+5</i></div><div class="jz-cr">${ch('bt', 'o', 'Oui')}${ch('bt', 'n', 'Non')}</div>
        <div class="jz-bl">Plus ou moins de 2,5 buts ? <i>+5</i></div><div class="jz-cr">${ch('ou', 'p', 'Plus de 2,5')}${ch('ou', 'm', 'Moins de 2,5')}</div>
        <div class="jz-bl">Score à la mi-temps <i>+15 exact · +5 résultat</i></div>
        <div class="jz-cr">${d.ht ? `<div class="jz-st sm"><button data-jz="hdn" data-k="${esc(o.k)}" data-s="h">−</button><b>${d.ht.h}</b><button data-jz="hup" data-k="${esc(o.k)}" data-s="h">+</button></div><span>–</span><div class="jz-st sm"><button data-jz="hdn" data-k="${esc(o.k)}" data-s="a">−</button><b>${d.ht.a}</b><button data-jz="hup" data-k="${esc(o.k)}" data-s="a">+</button></div><button class="jz-chip" data-jz="hoff" data-k="${esc(o.k)}">Retirer</button>` : `<button class="jz-chip" data-jz="hon" data-k="${esc(o.k)}">Ajouter</button>`}</div>
        <button class="jz-chip ${d.jk ? 'on jk' : ''}" data-jz="jk" data-k="${esc(o.k)}">⭐ Joker du jour (points ×2)</button>
      </div>` : '';
    const identique = x && memeQue(d, x);
    const bref = enBref(o), inf = !large();
    const max = 30 + (d.bt && d.bt === autoBt(d) ? 5 : 0) + (d.ou && d.ou === autoOu(d) ? 5 : 0), gain = d.jk ? max * 2 : max;
    const der = dernier();
    return `<div class="jz-m ${x ? 'jz-done' : ''}">${tete}
      <div class="jz-teams">${eq(m.hn, m.hl)}<div class="jz-sc">${st('h', d.h)}<span>:</span>${st('a', d.a)}</div>${eq(m.an, m.al)}</div>
      ${large() ? '' : `<button class="jz-more" data-jz="more" data-k="${esc(o.k)}">${d.more ? '▴ Masquer les bonus' : '＋ Bonus'}</button>${d.more ? '' : `<div class="jz-mine">${chips(d)}${d.jk ? ' <span class="jz-chip jk">⭐ Joker ×2</span>' : ''}</div>`}`}${bonus}
      <div class="jz-act">${der && !x && !d.t ? `<button class="jz-ghost" data-jz="same" data-k="${esc(o.k)}">↺ Même score que la dernière fois (${der.h}–${der.a})</button>` : ''}
        <button class="jz-ok ${!x && !d.t ? 'neutre' : ''}" data-jz="save" data-k="${esc(o.k)}" ${identique ? 'disabled' : ''}>${identique ? '✓ Prono enregistré' : (x ? 'Modifier en ' : 'Valider ') + d.h + ' – ' + d.a}</button>
        ${x ? `<button class="jz-ghost" data-jz="del" data-k="${esc(o.k)}">Retirer</button>` : ''}</div>
      ${ouvert || d.t ? `<div class="jz-gain">Si c’est le score exact : <b>${gain} pts</b></div>` : ''}
      ${inf ? `<button class="jz-inf" data-jz="inf" data-k="${esc(o.k)}" aria-expanded="${!!INF[o.k]}"><span>${bref ? `<b>${bref[0]}</b> contre <b>${bref[1]}</b>` : ''}</span><span>${INF[o.k] ? 'Masquer les infos ▴' : 'Infos du match ▾'}</span></button>${INF[o.k] ? `<div class="jz-infos">${infos(o)}</div>` : ''}` : ''}</div>`;
  }
  function ligneMatch(o, x, on) {
    const b = enBref(o), d = DR[o.k], enc = d && d.t && !(x && memeQue(d, x));
    return `<button class="jz-li ${on ? 'on' : ''}" data-jz="sel" data-k="${esc(o.k)}"><span><small>${fmtH(o.t)} · ${esc(nomLigue(o.lg))}</small><small>${b ? b[0] + ' / ' + b[1] : ''}</small></span><b>${esc(o.m.hn)} – ${esc(o.m.an)}</b>${enc ? '<em class="att">Pas encore validé</em>' : x ? `<em>✓ Ton prono : ${x.h} – ${x.a}</em>` : ''}</button>`;
  }
  function chips(x) {
    let s = '';
    if (x.bt) s += ` <span class="jz-chip">${x.bt === 'o' ? 'Les deux marquent' : 'Une équipe ne marque pas'}</span>`;
    if (x.ou) s += ` <span class="jz-chip">${x.ou === 'p' ? '+2,5 buts' : '−2,5 buts'}</span>`;
    if (x.ht) s += ` <span class="jz-chip">MT ${x.ht.h}–${x.ht.a}</span>`;
    return s;
  }
  function dernier() { const l = liste().slice().sort((a, b) => (b.t || 0) - (a.t || 0)); return l[0] || null; }

  /* ---------- vues ---------- */
  function entete(T) {
    return `<div class="jz-head">
      <div class="jz-tot"><span>Mes points</span><b>${T.total}</b></div>
      <div class="jz-kpi"><div><b>${T.jour >= 0 ? '+' + T.jour : T.jour}</b><span>aujourd’hui</span></div><div><b>${T.mois}</b><span>ce mois-ci</span></div><div><b>${T.exacts}</b><span>scores exacts</span></div><div><b>${T.serie}</b><span>série en cours</span></div><div><b>${T.n ? Math.round(100 * T.ok / T.n) + '%' : '–'}</b><span>bons résultats</span></div></div></div>`;
  }
  function vueTodo(l) {
    const idx = index(), now = Date.now(), pris = {}; l.forEach(x => { pris[x.id] = x; });
    let L = Object.values(idx).filter(o => !verrou(o.t, o.m) && o.t < now + nbj * DAY + DAY && !reporte(o.m));
    const lgsPres = [...new Set(L.map(o => o.lg))];
    if (ligue !== 'all' && !lgsPres.includes(ligue)) ligue = 'all';
    const sans = L.filter(o => jourDe(o.t) === jourDe(now) && !pris[o.k]).length;
    if (ligue !== 'all') L = L.filter(o => o.lg === ligue);
    const jusqua = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() + nbj * DAY; })();
    const shown = L.filter(o => o.t < jusqua).sort((a, b) => a.t - b.t);
    let h = '';
    if (sans) h += `<div class="jz-rem">🔔 ${sans} match${sans > 1 ? 's' : ''} sans prono aujourd’hui</div>`;
    else if (L.some(o => jourDe(o.t) === jourDe(now))) h += '<div class="jz-rem ok">✅ Tous tes pronos du jour sont faits</div>';
    if (lgsPres.length > 1) h += `<div class="jz-chr"><button class="jz-chip ${ligue === 'all' ? 'on' : ''}" data-jz="lg" data-v="all">Tous</button>${lgsPres.map(g => `<button class="jz-chip ${ligue === g ? 'on' : ''}" data-jz="lg" data-v="${esc(g)}">${esc(nomLigue(g))}</button>`).join('')}</div>`;
    if (!shown.length) h += `<div class="jz-vide">Aucun match à pronostiquer pour le moment.<br><small>Les matchs viennent de l’onglet Foot de Statify : si la liste est vide, lance « Actualiser » (calendrier ESPN) dans les réglages.</small></div>`;
    const W = large(), S = W ? (shown.find(o => o.k === sel) || shown.find(o => !pris[o.k]) || shown[0]) : null;
    let cur = '';
    shown.forEach(o => { const j = jourDe(o.t); if (j !== cur) { cur = j; h += `<h3 class="jz-day">${esc(libJour(o.t))}</h3>`; } h += W ? ligneMatch(o, pris[o.k], o === S) : carteProno(o, pris[o.k]); });
    if (L.some(o => o.t >= jusqua)) h += `<button class="jz-ghost jz-full" data-jz="plus">Voir les jours suivants</button>`;
    if (S) return `<div class="jz-3"><div class="jz-main">${h}</div><div class="jz-main jz-fix">${carteProno(S, pris[S.k])}</div><div class="jz-main jz-infos">${infos(S)}</div></div>`;
    return h;
  }
  function vueCours(l) {
    const idx = index(), a = l.filter(x => !x.r).map(x => ({ x, o: idx[x.id] })).filter(z => z.o && verrou(z.o.t, z.o.m)).sort((p, q) => p.o.t - q.o.t);
    if (!a.length) return '<div class="jz-vide">Aucun match en cours ou en attente de résultat.</div>';
    return a.map(z => carteProno(z.o, z.x)).join('');
  }
  function vueRes(l) {
    const r = l.filter(x => x.r).sort((a, b) => Date.parse(b.d) - Date.parse(a.d));
    if (!r.length) return '<div class="jz-vide">Tes résultats apparaîtront ici dès la fin de tes premiers matchs.</div>';
    let h = '', cur = '';
    r.slice(0, nbRes).forEach(x => {
      const t = Date.parse(x.d), j = jourDe(t); if (j !== cur) { cur = j; h += `<h3 class="jz-day">${esc(libJour(t))}</h3>`; }
      const cl = x.r.ex ? 'ex' : x.r.res ? 'ok' : 'ko';
      h += `<div class="jz-res ${cl}"><div class="jz-rl"><b>${esc(x.hn)} ${x.r.hs} – ${x.r.as} ${esc(x.an)}</b><span>Ton prono ${x.h}–${x.a}${x.jk ? ' · ⭐ Joker' : ''}</span><small>${x.r.parts.length ? x.r.parts.map(p => esc(p[0]) + ' +' + p[1]).join(' · ') : 'Aucun point'}</small></div><div class="jz-pts">${x.r.pts ? '+' + x.r.pts : '0'}</div></div>`;
    });
    if (r.length > nbRes) h += `<button class="jz-ghost jz-full" data-jz="resplus">Voir plus</button>`;
    return h;
  }
  function vueRecords(T) {
    const lg = Object.keys(T.lgs).sort((a, b) => T.lgs[b].n - T.lgs[a].n).map(g => { const o = T.lgs[g]; return `<tr><td>${esc(nomLigue(g))}</td><td>${o.n}</td><td>${Math.round(100 * o.ok / o.n)}%</td><td>${o.ex}</td><td>${o.pts}</td></tr>`; }).join('');
    const eqs = Object.keys(T.eq).filter(n => T.eq[n].n >= 3).sort((a, b) => T.eq[b].ok / T.eq[b].n - T.eq[a].ok / T.eq[a].n || T.eq[b].n - T.eq[a].n);
    const best = eqs.slice(0, 3), pire = eqs.slice(-3).reverse().filter(n => !best.includes(n));
    const li = n => `<li>${esc(n)} <b>${Math.round(100 * T.eq[n].ok / T.eq[n].n)}%</b> <small>(${T.eq[n].n} matchs)</small></li>`;
    return `<div class="jz-card"><h3>🏆 Records</h3><ul class="jz-ul">
      <li>Meilleure journée : <b>${T.bestDay ? T.bestDay.p + ' pts' : '–'}</b>${T.bestDay ? ' <small>(' + esc(libJour(Date.parse(T.bestDay.j + 'T12:00:00'))) + ')</small>' : ''}</li>
      <li>Plus longue série de bons résultats : <b>${T.meilleureSerie}</b></li>
      <li>Meilleur match : <b>${T.bestM ? T.bestM.r.pts + ' pts' : '–'}</b>${T.bestM ? ' <small>(' + esc(T.bestM.hn) + ' – ' + esc(T.bestM.an) + ')</small>' : ''}</li>
      <li>Scores exacts : <b>${T.exacts}</b> sur ${T.n} matchs</li></ul></div>
      <div class="jz-card"><h3>📊 Par championnat</h3>${lg ? `<table class="jz-tb"><tr><th></th><th>Matchs</th><th>Réussite</th><th>Exacts</th><th>Pts</th></tr>${lg}</table>` : '<p class="jz-mut">Pas encore de match joué.</p>'}</div>
      ${best.length ? `<div class="jz-card"><h3>⚽ Par équipe</h3><p class="jz-mut">Là où tu trouves le plus souvent le bon résultat (3 matchs minimum).</p><ul class="jz-ul">${best.map(li).join('')}</ul>${pire.length ? '<p class="jz-mut">Plus difficile pour toi :</p><ul class="jz-ul">' + pire.map(li).join('') + '</ul>' : ''}</div>` : ''}
      ${regles()}`;
  }
  function regles() {
    return `<div class="jz-card"><h3>📖 Les règles</h3><ul class="jz-ul">
      <li><b>Score exact : 30 pts</b> (le seul pronostic obligatoire)</li>
      <li>Sinon : bon vainqueur ou nul <b>+5</b>, et bon écart de buts <b>+10</b> en plus</li>
      <li>Bonus facultatifs, sans pénalité : les deux équipes marquent <b>+5</b> · plus/moins de 2,5 buts <b>+5</b> · score à la mi-temps <b>+15</b> (résultat seul <b>+5</b>). Les deux premiers se cochent tout seuls d’après ton score, et tu peux les changer.</li>
      <li>⭐ Joker : un match par jour dont les points sont <b>×2</b></li>
      <li>Série : 3 bons résultats d’affilée <b>+10</b>, 5 d’affilée <b>+25</b> · journée parfaite (2 matchs ou plus) <b>+20</b></li>
      <li>Modifiable jusqu’au coup d’envoi, puis verrouillé. Score des 90 minutes + arrêts de jeu (pas de prolongation ni tirs au but). Match reporté : pas de point et prono effacé.</li></ul></div>`;
  }

  function html(l) {
    const T = totaux(l), nC = l.filter(x => !x.r && index()[x.id] && verrou(index()[x.id].t, index()[x.id].m)).length;
    const trois = tab === 'todo' && large();
    const tabs = [['todo', 'À pronostiquer'], ['cours', 'En cours' + (nC ? ' (' + nC + ')' : '')], ['res', 'Résultats'], ['rec', 'Records']];
    let corps = tab === 'cours' ? vueCours(l) : tab === 'res' ? vueRes(l) : tab === 'rec' ? vueRecords(T) : vueTodo(l);
    return `<div class="jz">${entete(T)}<div class="jz-tabs">${tabs.map(t => `<button class="${tab === t[0] ? 'on' : ''}" data-jz="tab" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>
      <div class="jz-grid ${trois || tab === 'rec' ? 'un' : ''}"><div class="jz-main">${corps}</div>${tab === 'rec' || trois ? '' : `<aside class="jz-side">${regles()}</aside>`}</div></div>`;
  }

  function rendre(v) {
    if (!v) v = $('view'); if (!v) return;
    regler();
    css();
    const l = liste(), h = html(l);
    if (v.__jzH !== h || !v.querySelector('.jz')) {
      const y = window.scrollY; v.innerHTML = h; v.__jzH = h; if (window.scrollY !== y) window.scrollTo(0, y);
    }
  }
  function rerendre() { const v = $('view'); if (v && window.__pzVue && v.querySelector('.jz')) { v.__jzH = null; rendre(v); } }

  /* ---------- actions ---------- */
  function cherche(k) { return index()[k]; }
  function clic(e) {
    const b = e.target.closest('[data-jz]'); if (!b || !b.closest('.jz')) return;
    e.preventDefault(); e.stopPropagation();
    const a = b.dataset.jz, k = b.dataset.k, v = b.dataset.v, s = b.dataset.s;
    const o = k ? cherche(k) : null, l = liste(), x = k ? l.find(z => z.id === k) : null;
    const d = o ? brouillon(o, x) : null;
    if (a === 'tab') { tab = v; lsSet('jz_tab', tab); window.scrollTo(0, 0); }
    else if (a === 'lg') { ligue = v; lsSet('jz_lg', v); }
    else if (a === 'plus') nbj += 3;
    else if (a === 'resplus') nbRes += 30;
    else if (!o || !d) return;
    else if (a === 'up' || a === 'dn') { d[s] = Math.max(0, Math.min(20, d[s] + (a === 'up' ? 1 : -1))); if (!d.t && !x) d.more = true; d.t = 1; auto(d); }
    else if (a === 'inf') INF[k] = !INF[k];
    else if (a === 'sel') { sel = k; lsSet('jz_sel', k); }
    else if (a === 'more') d.more = !d.more;
    else if (a === 'bt' || a === 'ou') { d[a] = d[a] === v ? null : v; d[a === 'bt' ? 'mb' : 'mo'] = d[a] !== (a === 'bt' ? autoBt(d) : autoOu(d)); }
    else if (a === 'hon') d.ht = { h: 0, a: 0 };
    else if (a === 'hoff') d.ht = null;
    else if (a === 'hup' || a === 'hdn') { d.ht[s] = Math.max(0, Math.min(10, d.ht[s] + (a === 'hup' ? 1 : -1))); }
    else if (a === 'jk') d.jk = d.jk ? 0 : 1;
    else if (a === 'same') { const z = dernier(); if (z) { d.h = z.h; d.a = z.a; d.t = 1; d.more = true; auto(d); } }
    else if (a === 'del') { if (!verrou(o.t, o.m)) { ecrire(l.filter(z => z.id !== k)); delete DR[k]; toast('Prono retiré'); } }
    else if (a === 'save') sauve(o, d, l);
    rerendre();
  }
  function sauve(o, d, l) {
    if (verrou(o.t, o.m)) { toast('Trop tard : le match a commencé 🔒'); return; }
    const m = o.m; let note = '';
    if (d.jk) {   // un seul joker par jour
      const j = jourDe(o.t), autres = l.filter(z => z.id !== o.k && z.jk && jourDe(Date.parse(z.d)) === j);
      const bloque = autres.find(z => z.r || (index()[z.id] && verrou(index()[z.id].t, index()[z.id].m)));
      if (bloque) { d.jk = 0; note = ' (joker déjà utilisé ce jour-là)'; }
      else autres.forEach(z => { z.jk = 0; });
    }
    const it = { id: o.k, lg: o.lg, hn: m.hn, an: m.an, d: m.d, h: d.h, a: d.a, t: Date.now() };
    if (d.bt) it.bt = d.bt; if (d.ou) it.ou = d.ou; if (d.ht) it.ht = { h: d.ht.h, a: d.ht.a }; if (d.jk) it.jk = 1; if (d.mb) it.mb = 1; if (d.mo) it.mo = 1;
    const i = l.findIndex(z => z.id === o.k); if (i >= 0) l[i] = it; else l.unshift(it);
    ecrire(l); delete DR[o.k]; sel = o.k; toast('✅ Prono enregistré : ' + m.hn + ' ' + d.h + ' – ' + d.a + ' ' + m.an + note);
  }
  document.addEventListener('click', clic, true);

  /* ---------- style ---------- */
  let cssOk = false;
  function css() {
    if (cssOk || $('jzCss')) { cssOk = true; return; } cssOk = true;
    const s = document.createElement('style'); s.id = 'jzCss';
    s.textContent = `
    .jz{display:flex;flex-direction:column;gap:12px;max-width:1180px;margin:0 auto}
    .jz button{font:inherit;cursor:pointer;background:var(--field)!important;color:var(--txt)!important;border:1px solid var(--line)!important;box-shadow:none!important;text-shadow:none!important;transform:none!important;filter:none!important;margin:0}
    .jz-head{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;display:flex;gap:18px;align-items:center;flex-wrap:wrap}
    .jz-tot span{display:block;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--mut)}
    .jz-tot b{font-size:40px;line-height:1;color:var(--acc)}
    .jz-kpi{display:flex;gap:6px;flex:1;min-width:240px;justify-content:space-between}
    .jz-kpi div{text-align:center;flex:1}.jz-kpi b{display:block;font-size:18px}.jz-kpi span{font-size:11px;color:var(--mut)}
    .jz-tabs{display:flex;gap:6px;overflow-x:auto}
    .jz-tabs button{flex:1 0 auto;padding:10px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--mut);font-weight:700;font-size:14px;white-space:nowrap}
    .jz-tabs button{background:var(--card)!important;color:var(--mut)!important}.jz-tabs button.on{background:color-mix(in srgb,var(--acc) 18%,var(--card))!important;color:var(--txt)!important;border-color:var(--acc)!important}
    .jz-grid{display:grid;grid-template-columns:1fr;gap:14px;align-items:start}
    .jz-side{display:none}
    @media(min-width:1000px){.jz-grid{grid-template-columns:minmax(0,1fr) 340px}.jz-side{display:block;position:sticky;top:12px}}
    .jz-main{display:flex;flex-direction:column;gap:10px;min-width:0}
    .jz-day{margin:8px 2px 0;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}
    .jz-rem{background:color-mix(in srgb,var(--warn) 16%,var(--card));border:1px solid var(--warn);border-radius:12px;padding:10px 14px;font-weight:700}
    .jz-rem.ok{background:color-mix(in srgb,var(--ok) 14%,var(--card));border-color:var(--ok)}
    .jz-chr{display:flex;gap:6px;flex-wrap:wrap}
    .jz-m{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
    .jz-m.jz-done{border-color:color-mix(in srgb,var(--ok) 55%,var(--line))}
    .jz-top{display:flex;justify-content:space-between;font-size:12px;color:var(--mut);font-weight:700}
    .jz-live{color:var(--bad)}
    .jz-teams{display:grid;grid-template-columns:1fr auto 1fr;gap:8px;align-items:center}
    .jz-tm{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;font-size:14px;min-width:0}
    .jz-tm b{overflow-wrap:anywhere}
    .jz-lg{width:38px;height:38px;object-fit:contain}.jz-lgx{display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:var(--field);font-weight:800}
    .jz-sc{display:flex;align-items:center;gap:6px;font-weight:800;font-size:20px}
    .jz-st{display:flex;flex-direction:column;align-items:center;gap:2px}
    .jz-st b{font-size:28px;min-width:32px;text-align:center}.jz-st.sm b{font-size:18px;min-width:22px}
    .jz .jz-st button{width:44px;height:36px;border-radius:10px;font-size:20px;font-weight:800;line-height:1;padding:0}
    .jz .jz-st.sm button{width:32px;height:28px;font-size:16px}
    .jz-st button:first-child{order:3}.jz-st b{order:2}.jz-st button:last-child{order:1}
    .jz-big{font-size:26px;font-weight:800;padding:0 8px}
    .jz .jz-more{align-self:flex-start;background:none!important;border:0!important;color:var(--blue)!important;font-size:13px;font-weight:700;padding:2px 0;text-align:left}
    .jz-bonus{display:flex;flex-direction:column;gap:6px;background:var(--field);border-radius:12px;padding:10px}
    .jz-bl{font-size:13px;font-weight:700}.jz-bl i{font-style:normal;color:var(--acc);margin-left:6px;font-size:12px}
    .jz-cr{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
    .jz-chip{display:inline-block;padding:6px 11px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--txt);font-size:13px;font-weight:700}
    .jz .jz-chip{background:var(--card)!important}.jz .jz-chip.on{background:color-mix(in srgb,var(--acc) 22%,var(--card))!important;border-color:var(--acc)!important}.jz .jz-chip.jk.on{background:color-mix(in srgb,var(--warn) 24%,var(--card))!important;border-color:var(--warn)!important}
    .jz-act{display:flex;gap:8px;flex-wrap:wrap}
    .jz .jz-ok{flex:1;min-width:150px;padding:12px;border-radius:12px;border:0!important;background:var(--acc)!important;color:var(--onacc)!important;font-weight:800;font-size:15px}
    .jz .jz-ok:disabled{background:var(--field)!important;color:var(--mut)!important;cursor:default}
    .jz .jz-ghost{padding:10px 12px;border-radius:12px;background:transparent!important;font-size:13px;font-weight:700}
    .jz-full{width:100%}
    .jz-mine,.jz-none{font-size:14px;display:flex;gap:6px;align-items:center;flex-wrap:wrap}.jz-none{color:var(--mut)}
    .jz-vide{background:var(--card);border:1px dashed var(--line);border-radius:16px;padding:22px;text-align:center;color:var(--mut)}
    .jz-res{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--line);border-left:5px solid var(--bad);border-radius:14px;padding:10px 14px}
    .jz-res.ok{border-left-color:var(--warn)}.jz-res.ex{border-left-color:var(--ok)}
    .jz-rl{flex:1;display:flex;flex-direction:column;gap:2px;min-width:0}.jz-rl span{font-size:13px;color:var(--mut)}.jz-rl small{font-size:12px;color:var(--mut)}
    .jz-pts{font-size:24px;font-weight:800}.jz-res.ex .jz-pts{color:var(--ok)}.jz-res.ko .jz-pts{color:var(--mut)}
    .jz-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px}
    .jz-card h3{margin:0 0 8px;font-size:15px}.jz-ul{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:13.5px}
    .jz-mut{color:var(--mut);font-size:13px;margin:4px 0}
    .jz-tb{width:100%;border-collapse:collapse;font-size:13px}.jz-tb th,.jz-tb td{padding:6px 4px;text-align:right;border-bottom:1px solid var(--line)}.jz-tb th:first-child,.jz-tb td:first-child{text-align:left}
    .jz-grid.un{grid-template-columns:minmax(0,1fr)!important}
    .jz-3{display:grid;grid-template-columns:270px minmax(360px,1fr) minmax(300px,1fr);gap:16px;align-items:start}
    .jz .jz-li{display:flex;flex-direction:column;gap:4px;width:100%;text-align:left;padding:11px 13px;border-radius:14px;background:var(--card)!important;font-size:15px;white-space:normal}
    .jz .jz-li.on{border:2px solid var(--acc)!important;padding:10px 12px}.jz-li span{display:flex;justify-content:space-between;gap:8px}.jz-li small{font-size:12.5px;color:var(--mut);font-weight:600}
    .jz-li em{font-style:normal;font-size:13px;font-weight:700;color:var(--acc)}.jz-li em.att{color:var(--warn)}
    .jz-chip em{font-style:normal;font-size:12px;color:var(--acc);margin-left:3px}
    .jz .jz-ok.neutre{background:var(--field)!important;color:var(--txt)!important;border:1px solid var(--line)!important}
    .jz-gain{text-align:center;font-size:13px;color:var(--mut)}.jz-gain b{color:var(--txt)}
    .jz .jz-inf{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;min-height:44px;padding:6px 0 0;background:none!important;border:0!important;border-top:1px solid var(--line)!important;border-radius:0;font-size:13.5px;font-weight:500}
    .jz-inf span:last-child{color:var(--blue);font-weight:700}
    .jz-infos{display:flex;flex-direction:column;gap:10px}.jz-m .jz-infos .jz-card{background:var(--field);border:0;padding:12px}
    .jz-card h3 small{font-weight:500;color:var(--mut);font-size:12.5px;margin-left:4px}
    .jz-ir{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:14px;padding:4px 0}.jz-ir small{color:var(--mut);white-space:nowrap}
    .jz-nm b:first-child{color:var(--acc)}.jz-nm b:last-child{color:var(--blue)}
    .jz-dots{display:flex;gap:4px;flex:none}.jz-dots i{font-style:normal;width:22px;height:22px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;color:#fff;background:#66788b}.jz-dots i.w{background:#168a35}.jz-dots i.l{background:#d03a2a}
    .jz-cmp{padding:5px 0;font-size:14px}.jz-cmp>div:first-child{display:flex;justify-content:space-between}.jz-cmp span{color:var(--mut);font-size:13px}
    .jz-bars{display:flex;gap:6px;margin-top:4px}.jz-bars p{flex:1;height:6px;margin:0;border-radius:9px;background:var(--line);display:flex}.jz-bars p:first-child{justify-content:flex-end}.jz-bars i{border-radius:9px;background:var(--acc)}.jz-bars p:last-child i{background:var(--blue)}
    .jz-td{display:flex;gap:8px}.jz-td div{flex:1;font-size:13px;line-height:1.35}.jz-td b{display:block;font-size:20px}
    #jzToast{position:fixed;left:50%;bottom:90px;transform:translate(-50%,20px);max-width:92vw;background:var(--txt);color:var(--bg);padding:11px 16px;border-radius:12px;font-weight:700;font-size:14px;opacity:0;pointer-events:none;transition:.25s;z-index:200}
    #jzToast.on{opacity:1;transform:translate(-50%,0)}`;
    document.head.appendChild(s);
  }

  let _w = large(); window.addEventListener('resize', () => { if (large() !== _w) { _w = large(); rerendre(); } });

  /* ---------- rafraîchissement régulier (verrouillage, règlement) ---------- */
  setInterval(() => { try { if (document.hidden) return; if (regler() || (window.__pzVue && $('view') && $('view').querySelector('.jz'))) rerendre(); } catch (e) {} }, 30000);

  /* jour en cours : nombre de matchs sans prono (pastille sur l'onglet) */
  function sansProno() {
    try { const pris = new Set(liste().map(x => x.id)), j = jourDe(Date.now()); return Object.values(index()).filter(o => jourDe(o.t) === j && !verrou(o.t, o.m) && !reporte(o.m) && !pris.has(o.k)).length; } catch (e) { return 0; }
  }
  window.JEU = { on: true, render: rendre, regler, sansProno, liste, totaux: () => totaux(liste()), calc, scoreFinal };
})();
