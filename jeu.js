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
  function liste() { const S = lireS(); return Array.isArray(S.jeu) ? S.jeu.filter(x => x && x.id && x.id !== '__bq') : []; }
  function ecrire(l) { const S = lireS(), b = (Array.isArray(S.jeu) ? S.jeu : []).filter(x => x && x.id === '__bq'); S.jeu = l.concat(b); lsSet(KEY, JSON.stringify(S)); }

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
  function mtDe(o) { try { return typeof window.pzMT === 'function' ? window.pzMT(Object.assign({ lg: o.lg }, o.m)) : null; } catch (e) { return null; } }
  function regler() {
    const l = liste(); let chg = false, gagne = 0; const msgs = []; const idx = index();
    l.slice().forEach(x => {
      const o = idx[x.id]; if (!o) return;
      if (x.r) {   // mi-temps arrivée après coup : on ajoute les points manquants
        if (!x.ht || x.r.hh != null || Date.now() - o.t > 4 * DAY) return; const mt = mtDe(o); if (!mt || mt.final === false) return;
        const c = calc(x, { hs: x.r.hs, as: x.r.as, hh: mt.h, ha: mt.a }); x.r = { hs: x.r.hs, as: x.r.as, hh: mt.h, ha: mt.a, pts: c.pts, res: c.res, ex: c.ex, parts: c.parts }; chg = true; return;
      }
      const m = o.m;
      if (reporte(m)) { const i = l.indexOf(x); if (i >= 0) { l.splice(i, 1); chg = true; msgs.push('Match reporté : prono effacé (' + x.hn + ' – ' + x.an + ')'); } return; }
      if (!fini(m)) return;
      const f = scoreFinal(m); let hh = null, ha = null;
      if (x.ht) {
        const mt = mtDe(o);
        if (mt && mt.final !== false) { hh = mt.h; ha = mt.a; }
        else if (Date.now() - o.t < 4 * 36e5) return;   // on attend encore les détails pour la mi-temps
      }
      const c = calc(x, { hs: f.hs, as: f.as, hh, ha });
      x.r = { hs: f.hs, as: f.as, hh, ha, pts: c.pts, res: c.res, ex: c.ex, parts: c.parts }; chg = true;
      gagne += c.pts; msgs.push(x.hn + ' ' + f.hs + '–' + f.as + ' ' + x.an + ' : ' + (c.pts ? '+' + c.pts + ' pts' : '0 pt'));
    });
    if (chg) { ecrire(l); if (msgs.length > 3) toast('⚽ ' + msgs.length + ' matchs réglés : +' + gagne + ' pts'); else if (msgs.length) toast('⚽ ' + msgs.join(' · ')); }
    return chg;
  }
  function toast(t) {
    let o = $('jzToast'); if (!o) { o = document.createElement('div'); o.id = 'jzToast'; document.body.appendChild(o); }
    o.textContent = t; o.classList.add('on'); clearTimeout(o._t); o._t = setTimeout(() => o.classList.remove('on'), 7000);
  }

  /* ---------- coller une liste de pronos ---------- */
  let col = null;   // { txt, rows, err }
  const MOIS = ['janv', 'fevr', 'mars', 'avri', 'mai', 'juin', 'juil', 'aout', 'sept', 'octo', 'nove', 'dece'], JRS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const sansAcc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function dateTitre(l) {   // « Ce soir », « Demain », « Samedi 2 janvier », « 02/01 » → midi de ce jour-là
    const t = sansAcc(l), d = new Date(); d.setHours(12, 0, 0, 0); const plus = n => d.getTime() + n * DAY;
    if (/apres[- ]demain/.test(t)) return plus(2); if (/\bdemain\b/.test(t)) return plus(1); if (/ce soir|aujourd|cet apres/.test(t)) return plus(0);
    let j = 0, m = -1, r = t.match(/\b(\d{1,2})(?:er)?\s+([a-z]{3,})/);
    if (r) { const i = MOIS.findIndex(x => r[2].startsWith(x)); if (i >= 0) { j = +r[1]; m = i; } }
    if (m < 0 && (r = t.match(/\b(\d{1,2})\/(\d{1,2})\b/)) && +r[2] >= 1 && +r[2] <= 12) { j = +r[1]; m = +r[2] - 1; }
    if (m >= 0) { const c = [-1, 0, 1].map(k => new Date(d.getFullYear() + k, m, j, 12).getTime()); return c.sort((a, b) => Math.abs(a - d) - Math.abs(b - d))[0]; }
    const w = JRS.findIndex(x => new RegExp('\\b' + x + '\\b').test(t)); if (w >= 0) return plus((w - d.getDay() + 7) % 7);
    return 0;
  }
  function lireListe(txt) {
    const reS = () => /(^|[^\d\-–—:.\/])(\d{1,2})\s*[-–—:]\s*(\d{1,2})(?![\d\/]|\s*[-–—:]\s*\d)/g, seul = l => /\d/.test(l) && !/[a-zà-ÿ]/i.test(l.replace(reS(), ' '));
    const brutes = String(txt || '').split(/\r?\n/).map(l => l.replace(/\*\*|__|`/g, '').replace(/^\s*(?:[•·*>]|[-–—](?=\s)|\d{1,2}[.)](?=\s+[^F]))\s*/, '').replace(/\|/g, '\t').trim().replace(/^\d{1,2}\s?[h:]\s?\d{2}(?!\d)\s*/i, '')).filter(l => l && !/^[\s\-–—:\t=]+$/.test(l));
    // certains copier-coller mettent chaque case du tableau sur sa propre ligne : on recolle
    const L = []; brutes.forEach(l => { if (L.length && (seul(l) || /^[⚠⭐\ufe0f\s]+$/.test(l) || /^risqu[ée]e?$/i.test(l)) && /\S\s*(?:[-–—]|\bvs?\b)\s*\S/i.test(L[L.length - 1])) L[L.length - 1] += '\t' + l; else L.push(l); });
    let jour = 0, inv = false, colR = false; const out = [];
    L.forEach(l => {
      const t = sansAcc(l), sc = [...l.matchAll(reS())].map(x => ({ i: x.index + x[1].length, n: x[0].length - x[1].length, v: [+x[2], +x[3]] }));
      if (!sc.length) { if (/\brisque/.test(t) && /score|final|match/.test(t)) colR = true; if (/score|final/.test(t) && /mi[- ]?temps|\bmt\b/.test(t)) { inv = t.search(/final/) >= 0 && t.search(/final/) < t.search(/mi[- ]?temps|\bmt\b/); return; } const j = dateTitre(l); if (j) jour = j; if (!/\s[-–—]\s|\svs?\.?\s/i.test(l) || j) return; out.push({ l, err: 'Je ne vois pas de score sur cette ligne.' }); return; }
      const fin = sansAcc(l.slice(sc[sc.length - 1].i + sc[sc.length - 1].n)), risque = /⚠/.test(l) || (/\brisque/.test(fin) && !/\b(non|pas|peu|sans|faible|aucun)\b/.test(fin)) || (colR && /\boui\b/.test(fin));
      const net = x => x.replace(/\b(?:non |pas |peu )?risqu[ée]e?(?![a-zà-ÿ])/gi, ' ').replace(/[⚠⭐\ufe0f]/gu, ' ').replace(/\b(mi-temps|mt|score final|final)\b\s*:?/gi, ' ').replace(/^[\s:;,()\t]+|[\s:;,()\t–—-]+$/g, '').trim();
      let av = net(l.slice(0, sc[0].i)), e = av.split(/\s+[-–—]\s+|\s+vs?\.?\s+/i);
      if (e.length < 2) { const ap = net(l.slice(sc[0].i + sc[0].n).split(/[\t(]/)[0]); if (av && /[a-zà-ÿ]{2}/i.test(ap)) { e = [av, ap]; } }   // « Leeds 2-1 Everton »
      if (e.length < 2 || !e[0].trim() || !e[1].trim()) { out.push({ l, err: 'Je ne reconnais pas les deux équipes.' }); return; }
      let f = sc[sc.length - 1].v, ht = sc.length > 1 ? sc[0].v : null;
      if (ht && (inv || (e[1] && !av.includes(e[1])))) [f, ht] = [ht, f];   // colonnes inversées, ou « Leeds 2-1 Everton (1-0) »
      let note = ''; if (ht && (ht[0] > f[0] || ht[1] > f[1]) && f[0] <= ht[0] && f[1] <= ht[1]) { [f, ht] = [ht, f]; note = 'mi-temps et score final remis dans l’ordre'; }
      if (ht && (ht[0] > f[0] || ht[1] > f[1])) { ht = null; note = 'mi-temps impossible, ignorée'; }
      out.push({ l, hn: e[0].trim(), an: e[1].trim(), f, ht, note, rq: risque, jk: /⭐/.test(l), jour });
    });
    return out;
  }
  function proxi(a, b) { try { const c = window.pzProche(a, b); return c ? 2 * c / (window.pzMots(a).length + window.pzMots(b).length) : 0; } catch (e) { return 0; } }
  function chercher(r) {
    const now = Date.now(), ref = r.jour || now, C = Object.values(index()).filter(o => o.t > now - 1.5 * DAY && o.t < now + 15 * DAY);
    const S = C.map(o => { const hh = proxi(r.hn, o.m.hn), aa = proxi(r.an, o.m.an), ha = proxi(r.hn, o.m.an), ah = proxi(r.an, o.m.hn); return { o, d: hh && aa ? hh + aa : 0, i: ha && ah ? ha + ah : 0, u: Math.max(hh, aa), e: Math.abs(o.t - ref) }; });
    const tri = k => S.filter(z => z[k]).sort((a, b) => b[k] - a[k] || a.e - b.e)[0];
    const d = tri('d'), i = tri('i');
    if (d && (!i || d.d >= i.i)) { r.k = d.o.k; return; }
    if (i) { r.k = i.o.k; r.f = [r.f[1], r.f[0]]; if (r.ht) r.ht = [r.ht[1], r.ht[0]]; r.note = 'équipes remises dans l’ordre domicile – extérieur'; return; }
    r.sug = S.filter(z => z.u >= .5 && !verrou(z.o.t, z.o.m) && !reporte(z.o.m)).sort((a, b) => b.u - a.u || a.e - b.e).slice(0, 3).map(z => z.o.k);
  }
  function etatLigne(r) {   // 'ok' | 'non' (pas trouvé) | 'tard' | 'rep' | 'err'
    if (r.err) return 'err'; const o = r.k && index()[r.k]; if (!o) return 'non';
    return reporte(o.m) ? 'rep' : verrou(o.t, o.m) ? 'tard' : 'ok';
  }
  function lireColle() {
    const rows = lireListe(col.txt); rows.forEach(r => { if (!r.err) chercher(r); });
    const vu = {}; rows.forEach(r => { if (r.k) { if (vu[r.k]) vu[r.k].x = 1; vu[r.k] = r; } });   // même match deux fois : la dernière ligne compte
    if (!rows.some(r => !r.err)) { col.err = 'Je n’ai trouvé aucun prono dans ce texte. Il faut une ligne par match, par exemple : Leeds – Everton 0-0 2-1'; return; }
    col.err = ''; col.rows = rows;
  }
  function validerColle() {
    const l = liste(), bons = col.rows.filter(r => !r.x && etatLigne(r) === 'ok'), idx = index(); let nj = 0;
    bons.forEach(r => {
      const o = idx[r.k], i = l.findIndex(z => z.id === r.k), anc = i >= 0 ? l[i] : null, d = { h: r.f[0], a: r.f[1], ht: r.ht ? { h: r.ht[0], a: r.ht[1] } : null, jk: r.jk || (anc && anc.jk) ? 1 : 0, rq: r.rq ? 1 : 0 };
      auto(d); if (d.jk && !prendreJoker(o, l)) { d.jk = 0; nj++; }
      const it = fabrique(o, d); if (i >= 0) l[i] = it; else l.unshift(it); delete DR[r.k];
    });
    ecrire(l); col = null; tab = 'todo'; lsSet('jz_tab', tab); window.scrollTo(0, 0);
    toast('✅ ' + bons.length + ' prono' + (bons.length > 1 ? 's enregistrés' : ' enregistré') + (nj ? ' · joker déjà joué ce jour-là : ignoré' : '') + (bq() ? ' · en caisse ' + eu(enCaisse()) : ''));
  }
  function vueColler(l) {
    const ht = t => `<div class="jz-ct"><h2>${t}</h2><button class="jz-more" data-jz="cfer">Fermer</button></div>`;
    if (!col.rows) return `<div class="jz-col">${ht('Coller mes pronos')}<div class="jz-card"><label for="jzTxt">Colle ta liste : une ligne par match, avec la mi-temps puis le score final.</label><textarea id="jzTxt" rows="14" spellcheck="false" placeholder="Demain, Premier League&#10;Brighton – Man. United   1-0   2-1&#10;Sunderland – Hull   0-0   1-2 ⚠️">${esc(col.txt)}</textarea><p class="jz-mut">⚠️ ou « Risqué » = prono risqué · ⭐ = joker du jour · la mi-temps est facultative</p>${col.err ? `<p class="jz-cerr" role="alert">${esc(col.err)}</p>` : ''}</div><button class="jz-ok" data-jz="clire">Lire la liste</button></div>`;
    const idx = index(), R = col.rows, tot = R.length, ok = R.filter(r => !r.x && etatLigne(r) === 'ok'), pris = {}; l.forEach(x => { pris[x.id] = x; });
    const trouves = R.filter(r => r.k).length, nRempl = ok.filter(r => pris[r.k]).length;
    const pb = R.map((r, i) => ({ r, i, e: etatLigne(r) })).filter(z => z.e !== 'ok' && !z.r.x).map(({ r, i, e }) => {
      const o = r.k && idx[r.k], nom = r.err ? r.l : `${r.hn} – ${r.an} · ${r.f[0]} – ${r.f[1]}`;
      const msg = e === 'err' ? r.err : e === 'tard' ? 'Trop tard : ce match a déjà commencé.' : e === 'rep' ? 'Ce match est reporté.' : r.sug && r.sug.length ? 'Pas trouvé. C’est lequel ?' : 'Pas trouvé dans le calendrier chargé. Actualise le foot, puis recolle ta liste.';
      return `<div class="jz-card jz-pb"><b>${esc(nom)}</b><p>${esc(msg)}</p><div class="jz-cr">${e === 'non' ? (r.sug || []).map(k => idx[k] ? `<button class="jz-chip" data-jz="cch" data-i="${i}" data-v="${esc(k)}">${esc(idx[k].m.hn)} – ${esc(idx[k].m.an)}, ${esc(libJour(idx[k].t).toLowerCase())}</button>` : '').join('') : ''}<button class="jz-chip" data-jz="cx" data-i="${i}">Ignorer</button></div></div>`;
    }).join('');
    const G = {}; R.forEach((r, i) => { if (r.x || etatLigne(r) !== 'ok') return; const o = idx[r.k], g = jourDe(o.t) + '|' + o.lg; (G[g] = G[g] || []).push({ r, i, o }); });
    const gr = Object.keys(G).sort().map(g => { const a = G[g].sort((x, y) => x.o.t - y.o.t); return `<div class="jz-card"><h3>${esc(libJour(a[0].o.t))} <small>${esc(nomLigue(a[0].o.lg))}, ${a.length} match${a.length > 1 ? 's' : ''}</small></h3>${a.map(({ r, i, o }) => {
      const d = { h: r.f[0], a: r.f[1] }; auto(d); const p = pris[r.k];
      const sous = [d.bt === 'o' ? 'les deux marquent' : 'une équipe ne marque pas', d.ou === 'p' ? '+2,5 buts' : '−2,5 buts'].join(', ');
      return `<div class="jz-cl"><div><b>${esc(o.m.hn)} – ${esc(o.m.an)}${r.rq ? ' <i class="jz-rq">⚠</i>' : ''}${r.jk ? ' ⭐' : ''}</b><small>${fmtH(o.t)} · ${sous}</small>${p && (p.h !== r.f[0] || p.a !== r.f[1]) ? `<small class="jz-rq">remplace ton ${p.h} – ${p.a}</small>` : ''}${r.note ? `<small class="jz-rq">${esc(r.note)}</small>` : ''}</div>${r.ht ? `<small>MT ${r.ht[0]} – ${r.ht[1]}</small>` : ''}<strong>${r.f[0]} – ${r.f[1]}</strong><button class="jz-x" data-jz="cx" data-i="${i}" aria-label="Retirer ${esc(o.m.hn)} – ${esc(o.m.an)}">✕</button></div>`; }).join('')}</div>`; }).join('');
    return `<div class="jz-col">${ht('Vérifie avant de valider')}<div class="jz-rem ${trouves === tot ? 'ok' : ''}">${trouves} match${trouves > 1 ? 's' : ''} trouvé${trouves > 1 ? 's' : ''} sur ${tot}${nRempl ? ` · ${nRempl} déjà pronostiqué${nRempl > 1 ? 's' : ''}, ${nRempl > 1 ? 'ils seront remplacés' : 'il sera remplacé'}` : ''}</div>${pb}${gr}<div class="jz-act jz-bas">${(() => { const b = bq(); if (!b || !ok.length) return ''; let n = 0, v = 0; ok.forEach(r => { const o = idx[r.k], p = pris[r.k]; if (o.t < b.t0) return; n += achat(b, { d: o.m.d, t: Date.now(), rq: r.rq, jk: r.jk || (p && p.jk) }); if (p) v += achat(b, p); }); return `<p class="jz-p">Achats : <b>${eu(n)}</b>${v ? ', dont ' + eu(v) + ' déjà payés' : ''}. En caisse après : <b>${eu(enCaisse() - n + v)}</b></p>`; })()}<button class="jz-ghost" data-jz="cmod">Modifier le texte</button><button class="jz-ok" data-jz="cok" ${ok.length ? '' : 'disabled'}>${ok.length ? 'Valider ' + (ok.length > 1 ? 'les ' + ok.length + ' pronos' : 'le prono') : 'Rien à valider'}</button></div></div>`;
  }
  document.addEventListener('input', e => { if (col && e.target && e.target.id === 'jzTxt') col.txt = e.target.value; });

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
      const d = x ? { h: x.h, a: x.a, bt: x.bt || null, ou: x.ou || null, ht: x.ht ? { h: x.ht.h, a: x.ht.a } : null, jk: x.jk ? 1 : 0, t: 0, more: false, rq: x.rq ? 1 : 0 } : { h: 0, a: 0, bt: null, ou: null, ht: null, jk: 0, t: 0, more: false };
      if (x) { d.mb = !!x.mb || !!(x.bt && x.bt !== autoBt(d)); d.mo = !!x.mo || !!(x.ou && x.ou !== autoOu(d)); }
      else { d.mb = false; d.mo = false; auto(d); }
      DR[o.k] = d;
    }
    return DR[o.k];
  }
  const memeQue = (a, b) => { const A = a || {}, B = b || {}; return A.h === B.h && A.a === B.a && (A.bt || null) === (B.bt || null) && (A.ou || null) === (B.ou || null) && JSON.stringify(A.ht || null) === JSON.stringify(B.ht || null) && !!A.jk === !!B.jk && !!A.rq === !!B.rq; };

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
    const B = bq(), dansB = B && o.t >= B.t0;
    if (verrouille) {
      const sc = (m.st === 'in' || fini(m)) ? `<div class="jz-big">${+m.hs || 0} – ${+m.as || 0}</div>` : '<div class="jz-big">– : –</div>';
      let pr = '<div class="jz-none">Pas de prono sur ce match</div>';
      if (x) pr = `<div class="jz-mine">Ton prono : <b>${x.h} – ${x.a}</b>${chips(x)}${x.jk ? ' <span class="jz-chip jk">⭐ Joker ×2</span>' : ''} <span class="jz-lock">🔒</span></div>${dansB && m.st !== 'pre' ? `<div class="jz-ir sep"><span>Ventes si ça s’arrête là${tagsX(B, x)}</span><b>${eu(vente(B, x, x.r || provisoire(x, o)))}</b></div>` : ''}`;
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
    const coutDe = rq => achat(B, { d: m.d, t: Date.now(), jk: d.jk, rq }), prixB = dansB && ouvert ? `<div class="jz-px">${[0, 1].map(r => `<button class="${!!d.rq === !!r ? 'on' : ''}" aria-pressed="${!!d.rq === !!r}" data-jz="rq" data-k="${esc(o.k)}" data-v="${r}"><b>${r ? '⚠ Risqué' : 'Normal'}, ${eu(coutDe(r))}</b>${r ? 'Ventes +25 %, mais rien si le résultat est faux.' : 'Tous tes points comptent.'}</button>`).join('')}</div>` : '';
    const identique = x && memeQue(d, x);
    const bref = enBref(o), inf = !large();
    const max = 30 + (d.bt && d.bt === autoBt(d) ? 5 : 0) + (d.ou && d.ou === autoOu(d) ? 5 : 0), gain = d.jk ? max * 2 : max;
    const der = dernier();
    return `<div class="jz-m ${x ? 'jz-done' : ''}">${tete}
      <div class="jz-teams">${eq(m.hn, m.hl)}<div class="jz-sc">${st('h', d.h)}<span>:</span>${st('a', d.a)}</div>${eq(m.an, m.al)}</div>
      ${large() ? '' : `<button class="jz-more" data-jz="more" data-k="${esc(o.k)}">${d.more ? '▴ Masquer les bonus' : '＋ Bonus'}</button>${d.more ? '' : `<div class="jz-mine">${chips(d)}${d.jk ? ' <span class="jz-chip jk">⭐ Joker ×2</span>' : ''}</div>`}`}${bonus}${prixB}
      <div class="jz-act">${der && !x && !d.t ? `<button class="jz-ghost" data-jz="same" data-k="${esc(o.k)}">↺ Même score que la dernière fois (${der.h}–${der.a})</button>` : ''}
        <button class="jz-ok ${!x && !d.t ? 'neutre' : ''}" data-jz="save" data-k="${esc(o.k)}" ${identique ? 'disabled' : ''}>${identique ? '✓ Prono enregistré' : (x ? 'Modifier en ' : 'Valider ') + d.h + ' – ' + d.a + (dansB ? ', ' + eu(coutDe(d.rq)) : '')}</button>
        ${x ? `<button class="jz-ghost" data-jz="del" data-k="${esc(o.k)}">Retirer</button>` : ''}</div>
      ${ouvert || d.t ? `<div class="jz-gain">Si c’est le score exact : <b>${gain} pts</b></div>` : ''}
      ${inf ? `<button class="jz-inf" data-jz="inf" data-k="${esc(o.k)}" aria-expanded="${!!INF[o.k]}"><span>${bref ? `<b>${bref[0]}</b> contre <b>${bref[1]}</b>` : ''}</span><span>${INF[o.k] ? 'Masquer les infos ▴' : 'Infos du match ▾'}</span></button>${INF[o.k] ? `<div class="jz-infos">${infos(o)}</div>` : ''}` : ''}</div>`;
  }
  function ligneMatch(o, x, on) {
    const b = enBref(o), d = DR[o.k], enc = d && d.t && !(x && memeQue(d, x));
    return `<button class="jz-li ${on ? 'on' : ''}" data-jz="sel" data-k="${esc(o.k)}"><span><small>${fmtH(o.t)} · ${esc(nomLigue(o.lg))}</small><small>${b ? b[0] + ' / ' + b[1] : ''}</small></span><b>${esc(o.m.hn)} – ${esc(o.m.an)}</b>${enc ? '<em class="att">Pas encore validé</em>' : x ? `<em>✓ Ton prono : ${x.h} – ${x.a}${x.rq ? ' ⚠' : ''}${x.jk ? ' ⭐' : ''}</em>` : ''}</button>`;
  }
  function chips(x) {
    let s = '';
    if (x.bt) s += ` <span class="jz-chip">${x.bt === 'o' ? 'Les deux marquent' : 'Une équipe ne marque pas'}</span>`;
    if (x.ou) s += ` <span class="jz-chip">${x.ou === 'p' ? '+2,5 buts' : '−2,5 buts'}</span>`;
    if (x.ht) s += ` <span class="jz-chip">MT ${x.ht.h}–${x.ht.a}</span>`;
    if (x.rq) s += ' <span class="jz-chip jz-rq">⚠ risqué</span>';
    return s;
  }
  function dernier() { const l = liste().slice().sort((a, b) => (b.t || 0) - (a.t || 0)); return l[0] || null; }

  /* ---------- Ma boutique (simulation en argent fictif : 1 point gagné = 1 € de ventes) ---------- */
  const BQ = '__bq', CAISSE0 = 500;
  const MAG = [{ n: 'Stand de marché', c: 0, lo: 0, a: 'Un joker par jour.' }, { n: 'Boutique', c: 1100, lo: 70, a: 'Un deuxième joker le samedi et le dimanche.' }, { n: 'Grand magasin', c: 2800, lo: 200, a: 'Deux championnats en promo au lieu d’un.' }];
  const PRIME = 40;
  function bq() { const S = lireS(); return (Array.isArray(S.jeu) ? S.jeu : []).find(x => x && x.id === BQ) || null; }
  function sauveBq(b) { const S = lireS(); S.jeu = (Array.isArray(S.jeu) ? S.jeu : []).filter(x => x && x.id !== BQ).concat([b]); lsSet(KEY, JSON.stringify(S)); }
  const midi = j => Date.parse(j + 'T12:00:00');
  const plusJ = (j, n) => { const d = new Date(j + 'T12:00:00'); d.setDate(d.getDate() + n); return jourDe(d.getTime()); };
  const lundi = j => plusJ(j, -((new Date(midi(j)).getDay() + 6) % 7));
  const debut = j => Date.parse(j + 'T00:00:00');
  const arr = v => Math.floor(v + .5 + 1e-9);
  const eu = v => (v < 0 ? '−\u00a0' : '') + Math.abs(v).toLocaleString('fr-FR') + '\u00a0€', eus = v => (v < 0 ? '−\u00a0' : '+\u00a0') + Math.abs(v).toLocaleString('fr-FR') + '\u00a0€';
  const clr = v => v < 0 ? 'jz-neg' : 'jz-pos';
  const s1 = (n, t) => n + ' ' + t + (n > 1 ? 's' : '');
  const jCourt = j => new Date(midi(j)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const hach = s => { let n = 7; for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0; n ^= n >>> 13; return Math.imul(n, 0x5bd1e995) >>> 15; };
  function prixA(b, t) { let p = b.px[0]; b.px.forEach(x => { if (x.t <= t) p = x; }); return p; }
  function niveau(b, t) { return b ? (b.nv || []).filter(x => x.t <= t).length : 0; }
  const opsDe = (b, j) => (b.ops || {})[lundi(j)] || null;
  const enSoldes = (b, j) => { const o = opsDe(b, j); return !!o && o.s === j; };
  const enPromo = (b, j, lg) => { const o = opsDe(b, j); return !!o && o.p === j && (o.lg || []).slice(0, niveau(b, debut(j)) >= 2 ? 2 : 1).includes(lg); };
  const jourX = x => jourDe(Date.parse(x.d));
  const compte = (b, x) => !!b && Date.parse(x.d) >= b.t0;   // seuls les matchs commencés après l'ouverture comptent
  function achat(b, x) { const p = prixA(b, x.t || b.t0); let a = p.ac; if (enSoldes(b, jourX(x))) a /= 2; if (x.rq) a *= .8; return arr(a + (x.jk ? p.jk : 0)); }
  function vente(b, x, r) { let v = r.pts; if (x.rq) v = r.res ? v * 1.25 : 0; if (enPromo(b, jourX(x), x.lg)) v *= 2; return arr(v); }
  function provisoire(x, o) {
    const f = scoreFinal(o.m); let mt = null; if (x.ht) { mt = mtDe(o); } if (mt && mt.final === false) mt = null;
    return calc(x, { hs: f.hs, as: f.as, hh: mt ? mt.h : null, ha: mt ? mt.a : null });
  }

  /* opérations de la semaine : tirées une fois par semaine parmi les jours qui ont vraiment des matchs */
  function creerOps() {
    const b = bq(); if (!b) return; const auj = jourDe(Date.now()), w = lundi(auj); if (b.ops && b.ops[w]) return;
    const J = {}; Object.values(index()).forEach(o => { const j = jourDe(o.t); if (j < auj || lundi(j) !== w || verrou(o.t, o.m) || reporte(o.m)) return; const g = J[j] = J[j] || { n: 0, l: {} }; g.n++; g.l[o.lg] = (g.l[o.lg] || 0) + 1; });
    const js = Object.keys(J).filter(j => J[j].n >= 3).sort(); if (!js.length) return;
    const we = j => [0, 6].includes(new Date(midi(j)).getDay()), pick = (a, s) => a[hach(w + s) % a.length];
    const wk = js.filter(we), p = pick(wk.length ? wk : js, 'promo'), rest = js.filter(j => j !== p), sem = rest.filter(j => !we(j)), s = rest.length ? pick(sem.length ? sem : rest, 'soldes') : null;
    let L = Object.keys(J[p].l).filter(k => J[p].l[k] >= 2).sort(); if (!L.length) L = Object.keys(J[p].l).sort();
    const a = pick(L, 'rayon'), L2 = L.filter(k => k !== a), lg = L2.length ? [a, pick(L2, 'rayon2')] : [a];
    b.ops = Object.assign({}, b.ops, { [w]: { s, p, lg } }); sauveBq(b);
  }
  const DEFIS = [
    { t: 'Trouver 3 matchs nuls', n: 3, f: I => I.filter(z => z.x.r.res && z.x.r.hs === z.x.r.as).length },
    { t: 'Trouver 2 scores exacts', n: 2, f: I => I.filter(z => z.x.r.ex).length },
    { t: 'Réussir 3 pronos risqués ⚠', n: 3, f: I => I.filter(z => z.x.rq && z.x.r.res).length },
    { t: 'Atteindre l’objectif 3 jours', n: 3, f: (I, Ds) => Ds.filter(d => d.n && d.nr === d.n && d.ca >= d.obj).length },
    { t: 'Trouver 3 scores exacts à la mi-temps', n: 3, f: I => I.filter(z => z.x.ht && z.x.r.hh != null && z.x.ht.h === z.x.r.hh && z.x.ht.a === z.x.r.ha).length },
    { t: 'Trouver 10 bons résultats', n: 10, f: I => I.filter(z => z.x.r.res).length },
    { t: 'Gagner de l’argent dans 3 championnats', n: 3, f: I => { const g = {}; I.forEach(z => { g[z.x.lg] = (g[z.x.lg] || 0) + z.v - z.a; }); return Object.values(g).filter(v => v > 0).length; } }
  ];
  const jourVide = () => ({ n: 0, nr: 0, v: 0, pr: 0, ca: 0, ach: 0, achR: 0, obj: 0, vendus: 0, ex: 0, jk: 0, vl: 0, nl: 0, I: [] });
  function compta(l, b) {
    const D = {}, idx = index(), auj = jourDe(Date.now()), jr = j => D[j] = D[j] || jourVide();
    l.filter(x => compte(b, x)).sort((p, q) => Date.parse(p.d) - Date.parse(q.d)).forEach(x => {
      const d = jr(jourX(x)), a = achat(b, x), z = { x, a, v: 0, o: idx[x.id] }; d.I.push(z); d.n++; d.ach += a; d.obj += prixA(b, x.t || b.t0).ob; if (x.jk) d.jk++;
      if (x.r) { z.v = vente(b, x, x.r); z.fin = 1; d.nr++; d.v += z.v; d.achR += a; if (z.v > 0) d.vendus++; if (x.r.ex) d.ex++; }
      else if (z.o && verrou(z.o.t, z.o.m) && z.o.m.st !== 'pre') { z.v = vente(b, x, provisoire(x, z.o)); z.live = 1; d.vl += z.v; d.nl++; }
    });
    totaux(l).bonus.forEach(g => { if (g.t >= b.t0) jr(jourDe(g.t)).pr += g.pts; });
    Object.values(D).forEach(d => { d.ca = d.v + d.pr; });
    const W = [], w0 = lundi(jourDe(b.t0)); let caisse = CAISSE0;
    for (let w = w0, i = 0; w <= lundi(auj) && i < 600; w = plusJ(w, 7), i++) {
      const js = [0, 1, 2, 3, 4, 5, 6].map(k => plusJ(w, k)), Ds = js.map(j => D[j] || jourVide()), som = k => Ds.reduce((a, d) => a + d[k], 0), I = Ds.flatMap(d => d.I).filter(z => z.fin);
      const s = { w, js, Ds, n: som('n'), nr: som('nr'), ca: som('ca'), ach: som('ach'), obj: som('obj'), jk: som('jk'), I };
      const nv = niveau(b, debut(w)); s.loyer = w === w0 || !s.n ? 0 : prixA(b, debut(w)).lo + MAG[nv].lo; s.offert = w === w0;
      const df = DEFIS[hach(w + 'defi') % DEFIS.length]; s.defi = { t: df.t, n: df.n, v: df.f(I, Ds) }; s.prime = s.defi.v >= df.n ? PRIME : 0;
      s.res = s.ca - s.ach - s.loyer + s.prime; caisse += s.res; W.push(s);
    }
    (b.nv || []).forEach(x => { caisse -= x.p; });
    Object.keys(D).forEach(j => { if (lundi(j) > lundi(auj)) caisse -= D[j].ach; });   // pronos déjà payés pour les semaines suivantes
    return { D, W, caisse, auj };
  }
  const enCaisse = () => { const b = bq(); return b ? compta(liste(), b).caisse : 0; };
  function trophees(C, b) {
    const js = Object.keys(C.D).sort(), I = js.flatMap(j => C.D[j].I.filter(z => z.fin).map(z => Object.assign({ j }, z)));
    const jour = f => js.find(j => f(C.D[j])) || null, item = f => (I.find(f) || {}).j || null, fin = d => d.n && d.nr === d.n, sem = f => { const s = C.W.find(f); return s ? plusJ(s.w, 6) < C.auj ? plusJ(s.w, 6) : C.auj : null; };
    let s = 0, flair = null; I.forEach(z => { if (!z.x.rq) return; s = z.x.r.res ? s + 1 : 0; if (s === 3 && !flair) flair = z.j; });
    const s5 = totaux(liste()).bonus.find(g => g.l === 'Série de 5' && g.t >= b.t0), nv = i => (b.nv || [])[i] ? jourDe(b.nv[i].t) : null;
    return [['Premier exact', 'un score exact', item(z => z.x.r.ex)], ['Objectif atteint', 'un jour avec 3 pronos ou plus', jour(d => fin(d) && d.n >= 3 && d.ca >= d.obj)],
      ['Semaine rentable', 'finir une semaine en gain', sem(w => plusJ(w.w, 6) < C.auj && w.nr && w.res > 0)], ['Ventes à 300 €', 'en un seul jour', jour(d => d.ca >= 300)],
      ['Zéro invendu', '5 pronos ou plus', jour(d => fin(d) && d.n >= 5 && d.vendus === d.n)], ['1 000 € en 7 jours', 'du lundi au dimanche', sem(w => w.ca >= 1000)],
      ['Flair', '3 risqués réussis de suite', flair], ['Joker en or', 'score exact avec le joker', item(z => z.x.jk && z.x.r.ex)],
      ['Cinq à la suite', '5 bons résultats d’affilée', s5 ? jourDe(s5.t) : null], ['Défi relevé', 'une prime gagnée', sem(w => w.prime)],
      ['La boutique', 'premier agrandissement', nv(0)], ['Le grand magasin', 'deuxième agrandissement', nv(1)]];
  }

  /* pendant les matchs : on annonce les buts et l'effet sur la caisse ; le soir, ticket et trophées */
  let SNAP = null, EV = null;
  function depuisLeDebut() {   // la boutique compte aussi les pronos faits avant son ouverture
    const b = bq(); if (!b) return; const T = liste().map(x => Date.parse(x.d)).filter(t => !isNaN(t)), m = T.length ? Math.min(...T) : b.t0;
    if (m < b.t0) { b.t0 = m; b.px[0].t = Math.min(b.px[0].t, m); sauveBq(b); }
  }
  function vivre() {
    depuisLeDebut(); const b = bq(); if (!b) { SNAP = null; return; }
    creerOps();
    const l = liste(), C = compta(l, bq() || b), d = C.D[C.auj] || jourVide(), tot = d.ca + d.vl, sc = {};
    d.I.forEach(z => { if (z.o && (z.live || z.fin)) sc[z.x.id] = { h: +z.o.m.hs || 0, a: +z.o.m.as || 0, m: z.o.m }; });
    if (SNAP && SNAP.j === C.auj) {
      const ch = Object.keys(sc).filter(k => SNAP.sc[k] && (SNAP.sc[k].h !== sc[k].h || SNAP.sc[k].a !== sc[k].a));
      if (ch.length) {
        const k = ch[0], n = sc[k], p = SNAP.sc[k], t = n.h > p.h ? n.m.hn : n.m.an, moins = n.h + n.a < p.h + p.a, s = n.h + ' – ' + n.a;
        const nb = ch.reduce((a, q) => a + Math.abs(sc[q].h - SNAP.sc[q].h) + Math.abs(sc[q].a - SNAP.sc[q].a), 0);
        EV = { t: Date.now(), a: moins ? `But annulé, ${n.m.hn} ${s} ${n.m.an}.` : nb > 1 ? `${nb} buts sur tes matchs.` : `But de ${t}, ${s} !`, b: tot === SNAP.tot ? `Ta caisse reste à ${eu(tot)}.` : `Ta caisse passe de ${eu(SNAP.tot)} à ${eu(tot)}.` };
        if (!(window.__pzVue && (tab === 'cours' || tab === 'bou'))) toast('⚽ ' + EV.a + ' ' + EV.b);
      }
    }
    SNAP = { j: C.auj, sc, tot };
    const T = trophees(C, b).filter(x => x[2]).map(x => x[0]), ck = 'jz_tro_' + b.t0, vu = ls(ck); lsSet(ck, JSON.stringify(T));
    if (vu) { try { const V = JSON.parse(vu), N = T.filter(x => !V.includes(x)); if (N.length) toast('🏆 Trophée gagné : ' + N.join(', ')); } catch (e) {} }
  }
  function ticketPret(C, b) { return Object.keys(C.D).filter(j => j <= C.auj && j > (b.tk || '') && C.D[j].n && C.D[j].nr === C.D[j].n && (j < C.auj || !Object.values(index()).some(o => jourDe(o.t) === j && !verrou(o.t, o.m) && !reporte(o.m)))).sort().pop() || null; }   // on attend qu'il n'y ait plus rien à jouer ce jour-là

  /* ---------- petits « i » : explications ---------- */
  let bI = null;
  const NFO = {
    ca: p => `<b>Chiffre d’affaires</b> : tout ce que tes pronos ont vendu ce jour-là. 1 point gagné = 1 €. Les séries et la journée parfaite comptent aussi.<br><b>Objectif</b> : ${eu(p.ob)} par prono posé. Le trait sur la barre montre l’objectif.`,
    marge: p => `<b>Marge = ventes − achats.</b> C’est ce que tu gagnes vraiment une fois tes pronos payés.<br>Exemple : 10 pronos à ${eu(p.ac)} coûtent ${eu(10 * p.ac)}. S’ils rapportent ${eu(10 * p.ac + 40)}, ta marge est de + 40 €. Tant que des matchs restent à jouer, elle est souvent négative : les achats sont déjà payés.`,
    ind: () => `<b>Panier moyen</b> : ce que rapporte un prono en moyenne.<br><b>Pronos vendus</b> : ceux qui ont rapporté au moins 1 €. Les autres sont des invendus.<br><b>Scores exacts</b> : le score final trouvé pile.`,
    osem: p => `C’est le total de tes objectifs de chaque jour, soit ${eu(p.ob)} par prono posé. Plus tu poses de pronos, plus il monte.`,
    sem: p => `<b>Marge brute = chiffre d’affaires − achats.</b><br><b>Loyer</b> : ${eu(p.lo)} par semaine au départ, et plus dans un grand magasin. La première semaine est offerte, et une semaine sans prono ne coûte rien.<br><b>Résultat = marge brute − loyer + prime du défi.</b> C’est ce qui s’ajoute à ta caisse, ou s’en retire.`,
    ray: () => `Chaque championnat est un rayon. Le premier montant est ce qu’il a vendu, le second sa marge : ventes − achats. En vert, tu y gagnes de l’argent. En rouge, tu en perds.`,
    caisse: () => `<b>En caisse</b> : ${eu(CAISSE0)} au départ, plus tes ventes et tes primes, moins tes achats, tes loyers et tes agrandissements.<br><b>En stock</b> : les pronos déjà payés dont le match n’est pas encore terminé.`,
    res: () => `Le résultat d’une semaine, c’est le chiffre d’affaires, moins les achats et le loyer, plus la prime du défi.`,
    ops: () => `Tirées au sort une fois par semaine, parmi les jours où il y a des matchs.<br><b>Soldes</b> : tes pronos sur les matchs de ce jour-là coûtent moitié prix.<br><b>Promo</b> : les pronos sur ce championnat, ce jour-là, se vendent deux fois plus cher. Tes points ne changent pas.`,
    defi: () => `Un défi par semaine, du lundi au dimanche. Si tu le réussis, ${eu(PRIME)} s’ajoutent à ta caisse.`,
    mag: () => `Un magasin plus grand s’achète avec l’argent en caisse. Il donne un avantage, mais son loyer est plus élevé à partir du lundi suivant.`
  };
  const nfo = k => `<button class="jz-i" data-jz="qi" data-v="${k}" aria-expanded="${bI === k}" aria-label="Explication"><i>i</i></button>`;
  const nft = k => { const b = bq(); return bI === k && b ? `<div class="jz-nft">${NFO[k](b.px[b.px.length - 1])}</div>` : ''; };

  /* ---------- vues de la boutique ---------- */
  let bT = ls('jz_bt') || 'jour', bJ = null, bW = null, bUp = false, bTk = null;
  const lig = (a, v, c) => `<div class="jz-ir ${c || ''}"><span>${a}</span><span>${v}</span></div>`;
  const tagsX = (b, x) => (enPromo(b, jourX(x), x.lg) ? '<i class="jz-tag p">promo ×2</i>' : '') + (enSoldes(b, jourX(x)) ? '<i class="jz-tag">soldes</i>' : '') + (x.rq ? '<i class="jz-tag">⚠ risqué</i>' : '') + (x.jk ? '<i class="jz-tag">⭐ joker</i>' : '');
  function carteOps(b) {
    const o = opsDe(b, jourDe(Date.now())); if (!o) return '';
    const nj = j => j === jourDe(Date.now()) ? 'aujourd’hui' : new Date(midi(j)).toLocaleDateString('fr-FR', { weekday: 'long' }), pass = j => j < jourDe(Date.now()), p = prixA(b, Date.now()), L = o.lg.slice(0, niveau(b, debut(o.p)) >= 2 ? 2 : 1).map(nomLigue).join(' et ');
    return `<div class="jz-card jz-ops"><h3>Opérations de la semaine${nfo('ops')}</h3>${nft('ops')}<div>${o.s ? `<p class="${pass(o.s) ? 'off' : ''}"><b>Soldes ${nj(o.s)}</b>${pass(o.s) ? 'terminé' : 'Prono à ' + eu(arr(p.ac / 2)) + ' au lieu de ' + eu(p.ac)}</p>` : ''}<p class="p ${pass(o.p) ? 'off' : ''}"><b>Promo ${nj(o.p)}</b>${pass(o.p) ? 'terminé' : 'Ventes ×2 en ' + esc(L)}</p></div></div>`;
  }
  const jauge = (v, o) => `<div class="jz-jg"><i style="width:${o ? Math.max(0, Math.min(100, 80 * v / o)) : 0}%"></i>${o ? '<u></u>' : ''}</div>`;
  const evCarte = () => EV && Date.now() - EV.t < 10 * 6e4 ? `<div class="jz-ev"><b>${esc(EV.a)}</b> ${esc(EV.b)}</div>` : '';
  function carteCA(C, j) {
    const d = C.D[j] || jourVide(), dir = d.nl > 0, v = d.ca + d.vl, av = C.D[plusJ(j, -7)], ev = !dir && d.n && d.nr === d.n && av && av.nr === av.n && av.ca > 0 ? Math.round(100 * (v / av.ca - 1)) : null, reste = d.n - d.nr - d.nl;
    return `<div class="jz-card"><div class="jz-ir jz-mut2"><b>${dir ? 'Si ça s’arrête là' : 'Chiffre d’affaires du jour'}${nfo('ca')}</b>${dir ? '<b class="jz-live">● en direct</b>' : ''}</div>${nft('ca')}<div class="jz-ca"><b>${eu(v)}</b>${d.obj ? `<span class="${v >= d.obj ? 'jz-pos' : ''}">${Math.round(100 * v / d.obj)} %</span>` : ''}</div>${jauge(v, d.obj)}${d.n ? lig('Objectif ' + eu(d.obj), `<b class="${v >= d.obj ? 'jz-pos' : ''}">${v >= d.obj ? eus(v - d.obj) : 'encore ' + eu(d.obj - v)}</b>`) : '<p class="jz-mut">Magasin fermé : aucun prono ce jour-là.</p>'}${reste && j >= C.auj ? `<p class="jz-mut">${s1(reste, 'match')} à venir.</p>` : ''}${ev != null ? lig(`${new Date(midi(j)).toLocaleDateString('fr-FR', { weekday: 'long' }).replace(/^./, c => c.toUpperCase())} d’avant ${eu(av.ca)}`, `<b class="${clr(ev)}">${ev < 0 ? '−' : '+'} ${Math.abs(ev)} %</b>`, 'sep') : ''}</div>`;
  }
  function carteMarge(C, j) {
    const d = C.D[j]; if (!d || !d.n) return ''; const v = d.ca + d.vl, m = v - d.ach;
    return `<div class="jz-card"><h3>Marge du jour${nfo('marge')}</h3>${nft('marge')}${lig('Ventes (tes pronos)', `<b>${eu(d.v + d.vl)}</b>`)}${d.pr ? lig('Séries et journée parfaite', `<b>${eu(d.pr)}</b>`) : ''}${lig(`Achats : ${s1(d.n, 'prono')}${d.jk ? ' et ' + s1(d.jk, 'joker') : ''}`, '− ' + eu(d.ach))}${lig('<b>Marge</b>' + (d.nr < d.n ? ' <small>pour l’instant</small>' : ''), `<b class="jz-g ${clr(m)}">${eus(m)}</b>`, 'sep')}</div>${d.nr ? `<div class="jz-card jz-kc"><h3>Mes ventes${nfo('ind')}</h3>${nft('ind')}<div class="jz-k3"><div><b>${nb1(d.v / d.nr)} €</b>panier moyen</div><div><b>${d.vendus} sur ${d.nr}</b>${d.nr > 1 ? 'pronos vendus' : 'prono vendu'}</div><div><b>${d.ex}</b>${d.ex > 1 ? 'scores exacts' : 'score exact'}</div></div></div>` : ''}`;
  }
  function carteTicket(C, b, j) {
    const d = C.D[j], m = d.ca - d.ach, inv = d.nr - d.vendus, best = d.I.reduce((a, z) => z.v > (a ? a.v : 0) ? z : a, null);
    return `<div class="jz-tk"><div class="h"><b>${MAG[niveau(b, debut(plusJ(j, 1)))].n.toUpperCase()}</b><span>${new Date(midi(j)).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div><hr>${d.I.map(z => lig(`${esc(z.x.hn)} ${z.x.r.hs} – ${z.x.r.as} ${esc(z.x.an)}${tagsX(b, z.x)}`, `<b>${eu(z.v)}</b>`)).join('')}${d.pr ? lig('Séries et journée parfaite', `<b>${eu(d.pr)}</b>`) : ''}<hr>${lig('Ventes', `<b>${eu(d.ca)}</b>`)}${lig('Achats', '− ' + eu(d.ach))}${lig('<b>Marge</b>', `<b class="jz-g ${clr(m)}">${eus(m)}</b>`)}<hr>${lig('Objectif', `<b class="${d.ca >= d.obj ? 'jz-pos' : 'jz-neg'}">${Math.round(100 * d.ca / (d.obj || 1))} %, ${d.ca >= d.obj ? 'atteint' : 'manqué'}</b>`)}${best ? lig('Meilleure vente', `<b>${esc(best.x.hn)} – ${esc(best.x.an)}</b>`) : ''}${lig(inv > 1 ? 'Invendus' : 'Invendu', `<b>${inv}</b>`)}</div>`;
  }
  const navi = (a, p, t, n) => `<div class="jz-nav"><button data-jz="${a}" data-v="${p || ''}" ${p ? '' : 'disabled'} aria-label="Précédent">‹</button><b>${t}</b><button data-jz="${a}" data-v="${n || ''}" ${n ? '' : 'disabled'} aria-label="Suivant">›</button></div>`;
  function vueJour(C, b) {
    const js = [...new Set(Object.keys(C.D).filter(j => C.D[j].n).concat([C.auj]))].sort(), passes = js.filter(j => j <= C.auj && C.D[j]);
    const j = bJ && js.includes(bJ) ? bJ : C.D[C.auj] ? C.auj : passes.pop() || C.auj, i = js.indexOf(j), d = C.D[j];
    return navi('qj', js[i - 1], libJour(midi(j)), js[i + 1]) + (j === C.auj ? evCarte() : '') + carteCA(C, j) + carteMarge(C, j) + (d && d.n && d.nr === d.n ? `<button class="jz-ghost jz-full" data-jz="qk" data-v="${j}">🧾 Voir le ticket</button>` : '');
  }
  function vueSem(C) {
    const i = Math.max(0, bW ? C.W.findIndex(s => s.w === bW) : C.W.length - 1), s = C.W[i], cur = s.w === lundi(C.auj), mx = Math.max(1, ...s.Ds.map(d => Math.max(d.ca + d.vl, d.obj))) * 1.1, ab = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'], vl = s.Ds.reduce((a, d) => a + d.vl, 0), fait = s.ca + vl, aVenir = s.Ds.reduce((a, d) => a + d.n - d.nr - d.nl, 0);
    const bars = s.Ds.map((d, k) => { const j = s.js[k], v = d.ca + d.vl, t = d.n ? (d.nr + d.nl ? eu(v) : 'à venir') : j >= C.auj ? '–' : 'fermé'; return `<div><div class="b">${v > 0 ? `<i class="${v >= d.obj ? 'ok' : ''}" style="height:${100 * v / mx}%"></i>` : ''}${d.obj ? `<u style="bottom:${100 * d.obj / mx}%"></u>` : ''}</div><span>${ab[k]}</span><b>${t}</b></div>`; }).join('');
    const ray = {}; s.I.forEach(z => { const r = ray[z.x.lg] = ray[z.x.lg] || { n: 0, v: 0, a: 0 }; r.n++; r.v += z.v; r.a += z.a; });
    return navi('qw', i > 0 ? C.W[i - 1].w : '', cur ? 'Cette semaine' : `${jCourt(s.w)} au ${jCourt(s.js[6])}`, i < C.W.length - 1 ? C.W[i + 1].w : '') +
      `<div class="jz-card"><h3>Chiffre d’affaires par jour</h3><div class="jz-bar">${bars}</div><div class="jz-leg"><span><i class="ok"></i>objectif atteint</span><span><i></i>en dessous</span><span><u></u>objectif</span></div></div>` +
      (s.obj ? `<div class="jz-card">${lig('Objectif de la semaine' + nfo('osem'), `<b>${eu(s.obj)}</b>`)}${nft('osem')}${jauge(fait, s.obj)}<p class="jz-p">${eu(fait)} réalisés. ${fait >= s.obj ? '<b class="jz-pos">Objectif atteint.</b>' : aVenir ? `Il te reste <b>${eu(s.obj - fait)}</b> à faire avec ${s1(aVenir, 'prono')} à venir.` : `Il ${cur ? 'manque' : 'manquait'} <b>${eu(s.obj - fait)}</b>.`}</p></div>` : '') +
      `<div class="jz-card"><h3>Compte de la semaine ${s.nr < s.n ? '<small>pour l’instant</small>' : ''}${nfo('sem')}</h3>${nft('sem')}${lig('Chiffre d’affaires', `<b>${eu(s.ca)}</b>`)}${lig(`Achats : ${s1(s.n, 'prono')}${s.jk ? ' et ' + s1(s.jk, 'joker') : ''}`, '− ' + eu(s.ach))}${lig('<b>Marge brute</b>', `<b>${eus(s.ca - s.ach)}</b>`, 'sep')}${lig('Loyer du magasin', s.offert ? 'offert, semaine d’ouverture' : s.n ? '− ' + eu(s.loyer) : 'aucun, magasin fermé')}${s.prime ? lig('Prime du défi', '+ ' + eu(s.prime)) : ''}${lig('<b>Résultat</b>', `<b class="jz-g ${clr(s.res)}">${eus(s.res)}</b>`, 'sep')}</div>` +
      (Object.keys(ray).length ? `<div class="jz-card"><h3>Rayons <small>ventes et marge, matchs terminés</small>${nfo('ray')}</h3>${nft('ray')}${Object.keys(ray).sort((p, q) => (ray[q].v - ray[q].a) - (ray[p].v - ray[p].a)).map(g => `<div class="jz-ir sep"><span><b>${esc(nomLigue(g))}</b> <small>${s1(ray[g].n, 'prono')}</small></span><span>${eu(ray[g].v)} <b class="jz-mg ${clr(ray[g].v - ray[g].a)}">${eus(ray[g].v - ray[g].a)}</b></span></div>`).join('')}</div>` : '');
  }
  function vueMag(C, b) {
    const nv = niveau(b, Date.now()), lo = prixA(b, Date.now()).lo, nx = MAG[nv + 1], s = C.W[C.W.length - 1], T = trophees(C, b), ok = nx && C.caisse >= nx.c;
    return `<div class="jz-card"><h3>Agrandir le magasin <small>en caisse ${eu(C.caisse)}</small>${nfo('mag')}</h3>${nft('mag')}${MAG.map((m, i) => `<div class="jz-niv ${i <= nv ? 'on' : ''}"><i>${i <= nv ? '✓' : ''}</i><div><p><b>${m.n}</b><small>${m.c && i > nv ? eu(m.c) + ', ' : ''}loyer ${eu(lo + m.lo)}</small></p>${m.a}</div></div>`).join('')}${nx ? `${jauge2(C.caisse, nx.c)}${ok ? (bUp ? `<p class="jz-p">Acheter « ${nx.n} » pour <b>${eu(nx.c)}</b> ? Le loyer passera à ${eu(lo + nx.lo)} dès lundi prochain.</p><div class="jz-act"><button class="jz-ghost" data-jz="qux">Annuler</button><button class="jz-ok" data-jz="quo">Oui, acheter</button></div>` : `<button class="jz-ok jz-full" data-jz="qu">Acheter « ${nx.n} », ${eu(nx.c)}</button>`) : `<p class="jz-p">Encore <b>${eu(nx.c - C.caisse)}</b> avant « ${nx.n} ».</p>`}` : '<p class="jz-p">Tu as le plus grand magasin. Bravo !</p>'}</div>
      ${carteOps(b)}<div class="jz-card"><h3>Défi de la semaine <small>prime ${eu(PRIME)}</small>${nfo('defi')}</h3>${nft('defi')}<b>${s.defi.t}</b><div class="jz-pas">${Array.from({ length: s.defi.n }, (_, i) => `<i class="${i < s.defi.v ? 'on' : ''}"></i>`).join('')}</div><p class="jz-p">${s.prime ? '<b class="jz-pos">Défi relevé, la prime est en caisse.</b>' : `${Math.min(s.defi.v, s.defi.n)} sur ${s.defi.n}, jusqu’à dimanche soir`}</p></div>
      <div class="jz-card"><h3>Trophées <small>${T.filter(x => x[2]).length} sur ${T.length}</small></h3><div class="jz-tro">${T.map(x => `<div class="${x[2] ? 'on' : ''}"><b>${x[0]}</b>${x[2] ? 'gagné le ' + jCourt(x[2]) : x[1]}</div>`).join('')}</div></div>`;
  }
  const jauge2 = (v, o) => `<div class="jz-jg"><i style="width:${Math.max(0, Math.min(100, 100 * v / o))}%"></i></div>`;
  function vueBil(C, b) {
    const p = b.px[b.px.length - 1], st = Object.keys(C.D).reduce((a, j) => { C.D[j].I.forEach(z => { if (!z.fin) { a.n++; a.a += z.a; } }); return a; }, { n: 0, a: 0 });
    const rg = (k, t) => `<div class="jz-ir sep"><span>${t}</span><span class="jz-rg"><button data-jz="qp" data-k="${k}" data-s="-" aria-label="Baisser : ${t}">−</button><b>${eu(p[k])}</b><button data-jz="qp" data-k="${k}" data-s="+" aria-label="Monter : ${t}">+</button></span></div>`;
    return `<div class="jz-card"><div class="jz-mut2"><b>En caisse${nfo('caisse')}</b></div>${nft('caisse')}<div class="jz-ca"><b class="${clr(C.caisse)}">${eu(C.caisse)}</b></div><p class="jz-mut">Compté depuis ton premier prono, le ${jCourt(jourDe(b.t0))}, avec ${eu(CAISSE0)} au départ.${C.caisse < 0 ? ' Tu es à découvert, mais tu peux continuer à jouer.' : ''}</p>${st.n ? lig(`En stock : ${s1(st.n, 'prono')} à jouer`, eu(st.a) + ' déjà payés', 'sep') : ''}</div>
      <div class="jz-card"><h3>Résultat par semaine${nfo('res')}</h3>${nft('res')}${C.W.slice(-10).reverse().map(s => lig(s.w === lundi(C.auj) ? 'Cette semaine' : `${jCourt(s.w)} au ${jCourt(s.js[6])}`, `<b class="${clr(s.res)}">${eus(s.res)}</b>`, 'sep')).join('')}${(b.nv || []).slice().reverse().map((x, i, a) => lig(`Achat : ${MAG[a.length - i].n}, ${jCourt(jourDe(x.t))}`, '− ' + eu(x.p), 'sep')).join('')}</div>
      <div class="jz-card"><h3>Mes prix</h3>${rg('ac', 'Achat d’un prono')}${rg('jk', 'Achat du joker')}${rg('lo', 'Loyer par semaine')}${rg('ob', 'Objectif par prono')}<p class="jz-mut">Un nouveau prix vaut pour tes prochains pronos, et pour le loyer à partir de lundi.</p></div>`;
  }
  function vueBoutique(l) {
    const b = bq();
    if (!b) return `<div class="jz-col"><div class="jz-card jz-ouv"><h2>Ma boutique</h2><p>Tes points deviennent ton chiffre d’affaires. C’est une simulation : l’argent est fictif.</p><ul class="jz-ul"><li><b>1 point gagné = 1 €</b> de ventes</li><li>Chaque prono s’achète <b>10 €</b>, le joker <b>10 €</b> de plus. L’achat est débité dès que tu valides, et remboursé si tu retires le prono ou si le match est reporté</li><li>Objectif : <b>15 €</b> de ventes par prono posé</li><li>Loyer : <b>50 €</b> par semaine où tu joues, le premier est offert</li><li>Un prono ⚠ coûte <b>20 % de moins</b> et se vend <b>25 % plus cher</b>, mais ne rapporte rien si le résultat est faux</li></ul><p>Tu démarres avec <b>500 €</b> en caisse. Les pronos que tu as déjà faits comptent aussi, et tes points ne changent pas.</p><button class="jz-ok jz-full" data-jz="qo">Ouvrir ma boutique</button></div></div>`;
    const C = compta(l, b);
    if (large()) return `<div class="jz-3 b"><div class="jz-main">${vueJour(C, b)}${vueBil(C, b)}</div><div class="jz-main">${vueSem(C)}</div><div class="jz-main">${vueMag(C, b)}</div></div>`;
    return `<div class="jz-seg">${[['jour', 'Jour'], ['sem', 'Semaine'], ['mag', 'Magasin'], ['bil', 'Bilan']].map(t => `<button class="${bT === t[0] ? 'on' : ''}" data-jz="qt" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>${bT === 'sem' ? vueSem(C) : bT === 'mag' ? vueMag(C, b) : bT === 'bil' ? vueBil(C, b) : vueJour(C, b)}`;
  }
  function pageTicket(l) {   // ticket du soir : s'affiche tout seul une fois, quand tous les matchs du jour sont finis
    const b = bq(); if (!b) return ''; const C = compta(l, b), j = bTk && C.D[bTk] && C.D[bTk].n && C.D[bTk].nr === C.D[bTk].n ? bTk : ticketPret(C, b); if (!j) return '';
    return `<div class="jz-col jz-tkp"><div class="jz-ct"><h2>Ticket du soir</h2></div>${carteTicket(C, b, j)}<button class="jz-ok" data-jz="qf" data-v="${j}">${bTk ? 'Fermer le ticket' : 'Fermer la caisse'}</button></div>`;
  }
  function clicBoutique(a, v, k, s) {
    const b = bq();
    if (a === 'qo') { if (!b) { const t = Date.now(); sauveBq({ id: BQ, t0: t, px: [{ t, ac: 10, jk: 10, lo: 50, ob: 15 }], nv: [], ops: {}, tk: plusJ(jourDe(t), -1) }); vivre(); bT = 'jour'; const n = liste().filter(x => x.r).length; toast('🏪 Ta boutique est ouverte' + (n ? ', avec ' + s1(n, 'prono') + ' déjà compté' + (n > 1 ? 's' : '') : '')); } }
    else if (a === 'qi') bI = bI === v ? null : v;
    else if (a === 'qt') { bT = v; lsSet('jz_bt', v); bUp = false; } else if (a === 'qj') bJ = v || null; else if (a === 'qw') bW = v || null;
    else if (a === 'qk') { bTk = v; window.scrollTo(0, 0); } else if (a === 'qu') bUp = true; else if (a === 'qux') bUp = false;
    else if (!b) return;
    else if (a === 'qf') { bTk = null; if (v > (b.tk || '')) { b.tk = v; sauveBq(b); } window.scrollTo(0, 0); }
    else if (a === 'quo') { const n = MAG[niveau(b, Date.now()) + 1], C = compta(liste(), b); bUp = false; if (n && C.caisse >= n.c) { b.nv = (b.nv || []).concat([{ t: Date.now(), p: n.c }]); sauveBq(b); toast('🎉 Bienvenue dans ton nouveau magasin : ' + n.n); vivre(); } }
    else if (a === 'qp') { const t = Date.now(), d = b.px[b.px.length - 1], P = { ac: [1, 50, 1], jk: [0, 50, 1], lo: [0, 500, 10], ob: [1, 60, 1] }[k]; if (!P) return; const nx = Object.assign({}, d, { [k]: Math.max(P[0], Math.min(P[1], d[k] + (s === '+' ? P[2] : -P[2]))) }); if (b.px.length > 1 && t - d.t < 6e5 && d.mod) b.px[b.px.length - 1] = nx; else b.px.push(Object.assign(nx, { t, mod: 1 })); sauveBq(b); }
  }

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
    let h = '<button class="jz-ghost jz-full jz-coller" data-jz="cop">📋 Coller mes pronos</button>';
    const B = bq(), CB = B ? compta(l, B) : null; if (B) h += `<div class="jz-card jz-cai"><b>En caisse</b><b class="${clr(CB.caisse)}">${eu(CB.caisse)}</b></div>` + carteOps(B);
    if (sans) h += `<div class="jz-rem">🔔 ${sans} match${sans > 1 ? 's' : ''} sans prono aujourd’hui</div>`;
    else if (L.some(o => jourDe(o.t) === jourDe(now))) h += '<div class="jz-rem ok">✅ Tous tes pronos du jour sont faits</div>';
    if (lgsPres.length > 1) h += `<div class="jz-chr"><button class="jz-chip ${ligue === 'all' ? 'on' : ''}" data-jz="lg" data-v="all">Tous</button>${lgsPres.map(g => `<button class="jz-chip ${ligue === g ? 'on' : ''}" data-jz="lg" data-v="${esc(g)}">${esc(nomLigue(g))}</button>`).join('')}</div>`;
    if (!shown.length) h += `<div class="jz-vide">Aucun match à pronostiquer pour le moment.<br><small>Les matchs viennent de l’onglet Foot de Statify : si la liste est vide, lance « Actualiser » (calendrier ESPN) dans les réglages.</small></div>`;
    const W = large(), S = W ? (shown.find(o => o.k === sel) || shown.find(o => !pris[o.k]) || shown[0]) : null;
    let cur = '';
    shown.forEach(o => { const j = jourDe(o.t); if (j !== cur) { cur = j; const q = CB && CB.D[j]; h += `<h3 class="jz-day">${esc(libJour(o.t))}${q && q.n ? `<small>${s1(q.n, 'prono')}, achats ${eu(q.ach)}, objectif ${eu(q.obj)}</small>` : ''}</h3>`; } h += W ? ligneMatch(o, pris[o.k], o === S) : carteProno(o, pris[o.k]); });
    if (L.some(o => o.t >= jusqua)) h += `<button class="jz-ghost jz-full" data-jz="plus">Voir les jours suivants</button>`;
    if (S) return `<div class="jz-3"><div class="jz-main">${h}</div><div class="jz-main jz-fix">${carteProno(S, pris[S.k])}</div><div class="jz-main jz-infos">${infos(S)}</div></div>`;
    return h;
  }
  function vueCours(l) {
    const idx = index(), a = l.filter(x => !x.r).map(x => ({ x, o: idx[x.id] })).filter(z => z.o && verrou(z.o.t, z.o.m)).sort((p, q) => p.o.t - q.o.t);
    if (!a.length) return '<div class="jz-vide">Aucun match en cours ou en attente de résultat.</div>';
    const B = bq(), C = B ? compta(l, B) : null;
    return (C && C.D[C.auj] && C.D[C.auj].nl ? evCarte() + carteCA(C, C.auj) : '') + a.map(z => carteProno(z.o, z.x)).join('');
  }
  function vueRes(l) {
    const r = l.filter(x => x.r).sort((a, b) => Date.parse(b.d) - Date.parse(a.d));
    if (!r.length) return '<div class="jz-vide">Tes résultats apparaîtront ici dès la fin de tes premiers matchs.</div>';
    let h = '', cur = '';
    r.slice(0, nbRes).forEach(x => {
      const t = Date.parse(x.d), j = jourDe(t); if (j !== cur) { cur = j; h += `<h3 class="jz-day">${esc(libJour(t))}</h3>`; }
      const cl = x.r.ex ? 'ex' : x.r.res ? 'ok' : 'ko';
      h += `<div class="jz-res ${cl}"><div class="jz-rl"><b>${esc(x.hn)} ${x.r.hs} – ${x.r.as} ${esc(x.an)}</b><span>Ton prono ${x.h}–${x.a}${x.jk ? ' · ⭐ Joker' : ''}${x.rq ? ' · ⚠ risqué' : ''}</span><small>${x.r.parts.length ? x.r.parts.map(p => esc(p[0]) + ' +' + p[1]).join(' · ') : 'Aucun point'}</small></div><div class="jz-pts">${x.r.pts ? '+' + x.r.pts : '0'}</div></div>`;
    });
    if (r.length > nbRes) h += `<button class="jz-ghost jz-full" data-jz="resplus">Voir plus</button>`;
    return h;
  }
  function vueRecords(T) {
    const lg = Object.keys(T.lgs).sort((a, b) => T.lgs[b].n - T.lgs[a].n).map(g => { const o = T.lgs[g]; return `<tr><td>${esc(nomLigue(g))}</td><td>${o.n}</td><td>${Math.round(100 * o.ok / o.n)}%</td><td>${o.ex}</td><td>${o.pts}</td></tr>`; }).join('');
    const eqs = Object.keys(T.eq).filter(n => T.eq[n].n >= 3).sort((a, b) => T.eq[b].ok / T.eq[b].n - T.eq[a].ok / T.eq[a].n || T.eq[b].n - T.eq[a].n);
    const best = eqs.slice(0, 3), pire = eqs.slice(-3).reverse().filter(n => !best.includes(n));
    const li = n => `<li>${esc(n)} <b>${Math.round(100 * T.eq[n].ok / T.eq[n].n)}%</b> <small>(${T.eq[n].n} matchs)</small></li>`;
    const regl = liste().filter(x => x.r), gq = f => { const a = regl.filter(f), n = a.length; return n ? { n, ok: a.filter(x => x.r.res).length, ex: a.filter(x => x.r.ex).length } : null; }, q1 = gq(x => !x.rq), q2 = gq(x => x.rq);
    const lq = (t, q) => `<tr><td>${t}</td><td>${q ? q.n : 0}</td><td>${q ? Math.round(100 * q.ok / q.n) + '%' : '–'}</td><td>${q ? q.ex : 0}</td></tr>`;
    const risq = q2 || liste().some(x => x.rq) ? `<div class="jz-card"><h3>⚠ Pronos risqués</h3><table class="jz-tb"><tr><th></th><th>Joués</th><th>Réussite</th><th>Exacts</th></tr>${lq('Normaux', q1)}${lq('Risqués ⚠', q2)}</table></div>` : '';
    return risq + `<div class="jz-card"><h3>🏆 Records</h3><ul class="jz-ul">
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
      <li>⭐ Joker : un match par jour dont les points sont <b>×2</b> (deux le samedi et le dimanche avec la boutique agrandie)</li>
      <li>Série : 3 bons résultats d’affilée <b>+10</b>, 5 d’affilée <b>+25</b> · journée parfaite (2 matchs ou plus) <b>+20</b></li>
      <li>Modifiable jusqu’au coup d’envoi, puis verrouillé. Score des 90 minutes + arrêts de jeu (pas de prolongation ni tirs au but). Match reporté : pas de point et prono effacé.</li></ul></div>`;
  }

  function html(l) {
    const T = totaux(l), nC = l.filter(x => !x.r && index()[x.id] && verrou(index()[x.id].t, index()[x.id].m)).length;
    const trois = tab === 'todo' && large();
    const tabs = [['todo', window.innerWidth < 700 ? 'À jouer' : 'À pronostiquer'], ['cours', 'En cours' + (nC ? ' (' + nC + ')' : '')], ['res', 'Résultats'], ['bou', 'Boutique'], ['rec', 'Records']];
    if (col) return `<div class="jz">${vueColler(l)}</div>`;
    const tk = pageTicket(l); if (tk) return `<div class="jz">${tk}</div>`;
    let corps = tab === 'bou' ? vueBoutique(l) : tab === 'cours' ? vueCours(l) : tab === 'res' ? vueRes(l) : tab === 'rec' ? vueRecords(T) : vueTodo(l);
    return `<div class="jz">${tab === 'bou' ? '' : entete(T)}<div class="jz-tabs">${tabs.map(t => `<button class="${tab === t[0] ? 'on' : ''}" data-jz="tab" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>
      <div class="jz-grid ${trois || tab === 'rec' || tab === 'bou' ? 'un' : ''}"><div class="jz-main">${corps}</div>${tab === 'rec' || tab === 'bou' || trois ? '' : `<aside class="jz-side">${regles()}</aside>`}</div></div>`;
  }

  function rendre(v) {
    if (!v) v = $('view'); if (!v) return;
    regler(); try { vivre(); } catch (e) { console.error(e); }
    css();
    if (col && !col.rows && document.activeElement && document.activeElement.id === 'jzTxt' && v.contains(document.activeElement)) return;   // on ne coupe pas la saisie en cours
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
    if (a === 'cop') { col = { txt: '', rows: null, err: '' }; window.scrollTo(0, 0); if (b.blur) b.blur(); rerendre(); const t = $('jzTxt'); if (t) t.focus(); return; }
    if (a[0] === 'c' && col) {
      const r = col.rows && b.dataset.i != null ? col.rows[+b.dataset.i] : null; if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if (a === 'cfer') col = null; else if (a === 'clire') { const t = $('jzTxt'); if (t) col.txt = t.value; lireColle(); window.scrollTo(0, 0); }
      else if (a === 'cmod') col.rows = null; else if (a === 'cx' && r) r.x = 1; else if (a === 'cch' && r) { col.rows.forEach(z => { if (z !== r && z.k === v) z.x = 1; }); r.k = v; } else if (a === 'cok') validerColle();
      rerendre(); return;
    }
    if (a[0] === 'q') { clicBoutique(a, v, k, s); rerendre(); return; }
    if (a === 'tab') { bUp = false; bJ = bW = null; tab = v; lsSet('jz_tab', tab); window.scrollTo(0, 0); }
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
    else if (a === 'rq') d.rq = +v;
    else if (a === 'jk') d.jk = d.jk ? 0 : 1;
    else if (a === 'same') { const z = dernier(); if (z) { d.h = z.h; d.a = z.a; d.t = 1; d.more = true; auto(d); } }
    else if (a === 'del') { if (!verrou(o.t, o.m)) { ecrire(l.filter(z => z.id !== k)); delete DR[k]; toast('Prono retiré' + (bq() ? ' et remboursé · en caisse ' + eu(enCaisse()) : '')); } }
    else if (a === 'save') sauve(o, d, l);
    rerendre();
  }
  function prendreJoker(o, l) {   // un joker par jour (deux le week-end avec la boutique agrandie) ; un joker déjà lancé ne se reprend pas
    const j = jourDe(o.t), cap = niveau(bq(), Date.now()) >= 1 && [0, 6].includes(new Date(o.t).getDay()) ? 2 : 1, autres = l.filter(z => z.id !== o.k && z.jk && jourDe(Date.parse(z.d)) === j);
    const lance = z => z.r || (index()[z.id] && verrou(index()[z.id].t, index()[z.id].m)), libres = autres.filter(z => !lance(z)).sort((a, b) => (a.t || 0) - (b.t || 0)); let n = autres.length;
    if (n - libres.length >= cap) return false;
    while (n >= cap && libres.length) { libres.shift().jk = 0; n--; } return true;
  }
  function fabrique(o, d) {
    const m = o.m, it = { id: o.k, lg: o.lg, hn: m.hn, an: m.an, d: m.d, h: d.h, a: d.a, t: Date.now() };
    if (d.bt) it.bt = d.bt; if (d.ou) it.ou = d.ou; if (d.ht) it.ht = { h: d.ht.h, a: d.ht.a }; if (d.jk) it.jk = 1; if (d.mb) it.mb = 1; if (d.mo) it.mo = 1; if (d.rq) it.rq = 1;
    return it;
  }
  function sauve(o, d, l) {
    if (verrou(o.t, o.m)) { toast('Trop tard : le match a commencé 🔒'); return; }
    const m = o.m; let note = '';
    if (d.jk && !prendreJoker(o, l)) { d.jk = 0; note = ' (joker déjà utilisé ce jour-là)'; }
    const it = fabrique(o, d);
    const i = l.findIndex(z => z.id === o.k); if (i >= 0) l[i] = it; else l.unshift(it);
    ecrire(l); delete DR[o.k]; sel = o.k; toast('✅ Prono enregistré : ' + m.hn + ' ' + d.h + ' – ' + d.a + ' ' + m.an + note + (bq() ? ' · en caisse ' + eu(enCaisse()) : ''));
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
    .jz-col{display:flex;flex-direction:column;gap:10px;width:100%;max-width:760px;margin:0 auto}
    .jz-ct{display:flex;justify-content:space-between;align-items:center}.jz-ct h2{margin:0;font-size:20px}.jz .jz-ct .jz-more{align-self:center;min-height:44px;padding:0 4px}
    .jz-col label{display:block;font-size:14px;margin-bottom:8px}
    .jz-col textarea{width:100%;box-sizing:border-box;min-height:300px;padding:11px;border-radius:12px;border:2px solid var(--line);background:var(--field);color:var(--txt);font:16px/1.5 inherit;font-family:inherit;resize:vertical}
    .jz-col textarea:focus{outline:0;border-color:var(--acc)}
    .jz-cerr{color:var(--bad);font-weight:700;font-size:14px;margin:6px 0 0}.jz-rq{color:var(--warn)!important;font-style:normal}
    .jz-pb{border-color:var(--warn)}.jz-pb p{margin:4px 0 9px;font-size:14px}.jz .jz-pb .jz-chip{min-height:40px;white-space:normal}
    .jz-cl{display:flex;align-items:center;gap:9px;padding:8px 0;border-top:1px solid var(--line)}.jz-cl>div{flex:1;min-width:0;font-size:14px}.jz-cl small{display:block;font-size:13px;color:var(--mut)}.jz-cl>small{white-space:nowrap}.jz-cl strong{font-size:17px;white-space:nowrap}
    .jz .jz-x{width:36px;height:40px;padding:0;border-radius:10px;background:none!important;border:0!important;color:var(--mut)!important;font-size:15px;flex:none}
    .jz-col>.jz-ok{flex:none}.jz-bas{position:sticky;bottom:12px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:10px}
    @media(max-width:700px){.jz-bas{position:fixed;left:10px;right:10px;bottom:76px;z-index:40;box-shadow:0 4px 18px rgba(0,0,0,.18)}.jz-col{padding-bottom:90px}}
    .jz-pos{color:var(--ok)!important}.jz-neg{color:var(--bad)!important}.jz-g{font-size:18px}.jz-mut2{color:var(--mut)}.jz-p{margin:8px 0 0;font-size:14px;line-height:1.45}
    .jz-ir.sep{border-top:1px solid var(--line);padding-top:8px;margin-top:4px}.jz-ir>span:last-child,.jz-ir>b{white-space:nowrap}.jz-ir small{font-size:13px}.jz-mg{display:inline-block;min-width:62px;text-align:right}
    .jz-3.b{grid-template-columns:repeat(3,minmax(0,1fr))}
    @media(max-width:700px){.jz-tabs{gap:4px}.jz-tabs button{flex:1 1 auto;padding:10px 3px;font-size:13px}}
    .jz-cai{display:flex;justify-content:space-between;align-items:center;padding:10px 16px}.jz-cai b:last-child{font-size:20px}
    .jz .jz-i{width:40px;height:32px;margin:-8px 0 -8px 2px;padding:0;background:none!important;border:0!important;vertical-align:middle;display:inline-flex;align-items:center;justify-content:center}.jz-i i{width:20px;height:20px;border-radius:50%;border:1.5px solid var(--blue);color:var(--blue);font:800 13px/17px Georgia,serif;text-align:center;box-sizing:border-box}.jz-i[aria-expanded=true] i{background:var(--blue);color:var(--card)}
    .jz-nft{background:var(--field);color:var(--txt);border-radius:12px;padding:10px 12px;margin:6px 0 10px;font-size:14px;font-weight:400;line-height:1.5}
    .jz-kc .jz-k3 div{border:0;background:var(--field)}
    .jz-seg{display:flex;gap:6px}.jz .jz-seg button{flex:1;min-height:42px;padding:8px 2px;border-radius:12px;font-size:14px;font-weight:700;background:var(--card)!important;color:var(--mut)!important}.jz .jz-seg button.on{background:color-mix(in srgb,var(--acc) 18%,var(--card))!important;color:var(--txt)!important;border-color:var(--acc)!important}
    .jz-nav{display:flex;align-items:center;justify-content:space-between;gap:8px}.jz-nav b{font-size:17px}.jz .jz-nav button{width:44px;height:42px;padding:0;border-radius:12px;font-size:22px;line-height:1;background:var(--card)!important}.jz .jz-nav button:disabled{opacity:.35;cursor:default}
    .jz-ca{display:flex;justify-content:space-between;align-items:flex-end}.jz-ca>b{font-size:42px;line-height:1.15}.jz-ca>span{font-size:20px;font-weight:800}
    .jz-jg{position:relative;height:12px;border-radius:9px;background:var(--field);margin:10px 0 7px}.jz-jg i{display:block;height:12px;border-radius:9px;background:var(--acc)}.jz-jg u{position:absolute;left:80%;top:-4px;width:3px;height:20px;background:var(--txt)}
    .jz-k3{display:flex;gap:8px}.jz-k3 div{flex:1;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:11px 6px;text-align:center;font-size:13px;color:var(--mut)}.jz-k3 b{display:block;font-size:19px;color:var(--txt)}
    .jz-ev{background:var(--txt);color:var(--bg);border-radius:12px;padding:11px 14px;font-size:14px;line-height:1.4}
    .jz-tag{display:inline-block;font-style:normal;font-size:12px;font-weight:800;border-radius:7px;padding:2px 7px;margin-left:6px;white-space:nowrap;color:var(--txt);background:color-mix(in srgb,var(--warn) 22%,var(--card))}.jz-tag.p{background:color-mix(in srgb,var(--blue) 22%,var(--card))}
    .jz-ops>div{display:flex;gap:8px}.jz-ops p{flex:1;margin:0;border-radius:12px;padding:10px;font-size:13px;line-height:1.35;background:color-mix(in srgb,var(--warn) 16%,var(--card))}.jz-ops p.p{background:color-mix(in srgb,var(--blue) 14%,var(--card))}.jz-ops p.off{background:var(--field);color:var(--mut)}.jz-ops b{display:block;font-size:15px}
    .jz-px{display:flex;gap:8px}.jz .jz-px button{flex:1;text-align:left;padding:10px;border-radius:12px;font-size:13px;font-weight:500;line-height:1.35;white-space:normal;background:var(--card)!important}.jz .jz-px button.on{outline:2px solid var(--acc);outline-offset:-2px;background:color-mix(in srgb,var(--acc) 9%,var(--card))!important}.jz-px b{display:block;font-size:15px}
    .jz-day small{display:block;text-transform:none;letter-spacing:0;font-size:13px;font-weight:500;margin-top:2px}
    .jz-tkp{max-width:460px}.jz-tk{background:var(--card);border-radius:6px;padding:20px 18px;box-shadow:0 6px 22px rgba(10,25,44,.16)}.jz-tk .h{text-align:center}.jz-tk .h b{display:block;font-size:19px}.jz-tk .h span{font-size:13px;color:var(--mut)}.jz-tk hr{border:0;border-top:2px dashed var(--line);margin:10px 0}
    .jz-bar{display:flex;gap:6px}.jz-bar>div{flex:1;text-align:center;font-size:12px;min-width:0}.jz-bar .b{height:140px;position:relative;border-bottom:1px solid var(--line)}.jz-bar .b i{position:absolute;left:14%;right:14%;bottom:0;border-radius:5px 5px 0 0;background:#7f96ab}.jz-bar .b i.ok,.jz-leg i.ok{background:var(--ok)}.jz-bar .b u{position:absolute;left:0;right:0;height:3px;background:var(--txt)}.jz-bar span{display:block;color:var(--mut);margin-top:5px}.jz-bar b{white-space:nowrap}
    .jz-leg{display:flex;gap:12px;flex-wrap:wrap;font-size:13px;color:var(--mut);margin-top:10px}.jz-leg i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:5px;background:#7f96ab}.jz-leg u{display:inline-block;width:14px;height:3px;margin:0 5px 4px 0;background:var(--txt)}
    .jz-niv{display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--line);font-size:13px}.jz-niv>i{width:24px;height:24px;flex:none;border-radius:50%;border:2px solid var(--line);display:flex;align-items:center;justify-content:center;font-style:normal;font-weight:800;box-sizing:border-box}.jz-niv.on>i{background:var(--acc);border-color:var(--acc);color:var(--onacc)}.jz-niv>div{flex:1}.jz-niv p{display:flex;justify-content:space-between;gap:8px;margin:0 0 2px;font-size:15px}.jz-niv small{font-size:13px;color:var(--mut)}
    .jz-pas{display:flex;gap:5px;margin-top:9px}.jz-pas i{flex:1;height:10px;border-radius:9px;background:var(--line)}.jz-pas i.on{background:var(--acc)}
    .jz-tro{display:grid;grid-template-columns:1fr 1fr;gap:8px}.jz-tro div{border-radius:12px;padding:9px 10px;font-size:13px;line-height:1.3;background:var(--field);color:var(--mut)}.jz-tro div.on{background:color-mix(in srgb,var(--ok) 18%,var(--card));color:var(--txt)}.jz-tro b{display:block;font-size:14px}
    .jz-rg{display:flex;align-items:center;gap:6px}.jz-rg b{min-width:52px;text-align:center}.jz .jz-rg button{width:42px;height:40px;padding:0;border-radius:10px;font-size:18px;font-weight:800}
    .jz-ouv h2{margin:0 0 6px;font-size:22px}.jz-ouv p{font-size:15px;line-height:1.45}.jz-bas .jz-p{flex-basis:100%;margin:0}
    #jzToast{position:fixed;left:50%;bottom:90px;transform:translate(-50%,20px);width:max-content;max-width:92vw;box-sizing:border-box;background:var(--txt);color:var(--bg);padding:11px 16px;border-radius:12px;font-weight:700;font-size:14px;opacity:0;pointer-events:none;transition:.25s;z-index:200}
    #jzToast.on{opacity:1;transform:translate(-50%,0)}`;
    document.head.appendChild(s);
  }

  let _w = large(); window.addEventListener('resize', () => { if (large() !== _w) { _w = large(); rerendre(); } });

  /* ---------- rafraîchissement régulier (verrouillage, règlement) ---------- */
  setInterval(() => { try { if (document.hidden) return; const c = regler(); vivre(); if (c || (window.__pzVue && $('view') && $('view').querySelector('.jz'))) rerendre(); } catch (e) {} }, 30000);

  /* jour en cours : nombre de matchs sans prono (pastille sur l'onglet) */
  function sansProno() {
    try { const pris = new Set(liste().map(x => x.id)), j = jourDe(Date.now()); return Object.values(index()).filter(o => jourDe(o.t) === j && !verrou(o.t, o.m) && !reporte(o.m) && !pris.has(o.k)).length; } catch (e) { return 0; }
  }
  window.JEU = { on: true, render: rendre, regler, sansProno, liste, totaux: () => totaux(liste()), calc, scoreFinal, lireListe, boutique: () => { const b = bq(); return b ? { b, C: compta(liste(), b), T: trophees(compta(liste(), b), b) } : null; }, vivre };
})();
