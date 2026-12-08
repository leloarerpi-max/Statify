/* Statify : synchronisation Firebase.
   • Mode « code secret » (sans compte) : les données sont rangées sous sync/<empreinte de ton code>/d. Le code n'est jamais envoyé, seulement son empreinte (SHA-256).
   • Mode « Google » (facultatif) : les données sont rangées sous users/<ton id>/sync. */
(function () {
  const cfg = window.STATIFY_FB, CH = 250000, V = '10.14.1', BASE = 'https://www.gstatic.com/firebasejs/' + V + '/';
  const F = window.FBS = { configured: !!(cfg && cfg.apiKey && cfg.projectId), user: null, ready: false, err: '' };
  let M = null, auth = null, db = null, starting = null;
  const CK = 'suivi-fb-code';
  try { const h = localStorage.getItem(CK); if (h && F.configured) F.user = { uid: h, email: '', mode: 'code' }; } catch (e) {}
  const emit = () => { try { document.dispatchEvent(new CustomEvent('fbs-auth')); } catch (e) {} };
  async function load() {
    if (M) return M;
    const [A, Au, Fs] = await Promise.all([import(BASE + 'firebase-app.js'), import(BASE + 'firebase-auth.js'), import(BASE + 'firebase-firestore.js')]);
    const app = A.initializeApp(cfg); auth = Au.getAuth(app); db = Fs.getFirestore(app); M = { A, Au, Fs }; return M;
  }
  F.init = function () {
    if (!F.configured) return Promise.resolve();
    if (starting) return starting;
    starting = load().then(m => new Promise(res => {
      let first = true;
      m.Au.onAuthStateChanged(auth, u => { if (!(F.user && F.user.mode === 'code' && !u)) F.user = u ? { uid: u.uid, email: u.email || '', mode: 'google' } : null; F.ready = true; if (first) { first = false; res(); } emit(); });
    })).catch(e => { F.err = String(e && e.message || e); F.ready = true; emit(); });
    return starting;
  };
  F.signIn = async function () {
    const m = await load(); F.err = '';
    try { await m.Au.signInWithPopup(auth, new m.Au.GoogleAuthProvider()); }
    catch (e) { F.err = e && e.code === 'auth/popup-closed-by-user' ? '' : String(e && e.message || e); throw e; }
  };
  F.signInCode = async function (code) {
    code = String(code || '').trim(); if (code.length < 8) throw new Error('Choisis un code d\'au moins 8 caractères');
    const b = new TextEncoder().encode('statify-v1:' + code), d = await crypto.subtle.digest('SHA-256', b);
    const h = Array.from(new Uint8Array(d)).map(x => x.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(CK, h); } catch (e) {}
    F.user = { uid: h, email: '', mode: 'code' }; emit();
  };
  F.signOut = async function () {
    if (F.user && F.user.mode === 'code') { try { localStorage.removeItem(CK); } catch (e) {} F.user = null; emit(); return; }
    const m = await load(); await m.Au.signOut(auth);
  };
  const ref = name => F.user.mode === 'code' ? M.Fs.doc(db, 'sync', F.user.uid, 'd', name) : M.Fs.doc(db, 'users', F.user.uid, 'sync', name);
  F.setBlob = async function (name, str) {
    if (!F.user) throw new Error('Entre d\'abord ton code de synchro');
    await load(); const n = Math.max(1, Math.ceil(str.length / CH));
    for (let i = 0; i < n; i++) await M.Fs.setDoc(ref(name + '_' + i), { s: str.slice(i * CH, (i + 1) * CH) });
    await M.Fs.setDoc(ref(name), { n, len: str.length, maj: Date.now() });
  };
  F.getBlob = async function (name) {
    if (!F.user) throw new Error('Entre d\'abord ton code de synchro');
    await load(); const meta = await M.Fs.getDoc(ref(name)); if (!meta.exists()) return null;
    let out = ''; for (let i = 0; i < meta.data().n; i++) { const d = await M.Fs.getDoc(ref(name + '_' + i)); if (!d.exists()) throw new Error('Données incomplètes dans le cloud'); out += d.data().s; }
    return out;
  };
  F.init();
})();
