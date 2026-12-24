/* Uygulamanın dış dünya ile bağı: Google ile giriş, iki kişilik ortak kayıt (Firestore)
   ve fotoğraf okuma (Gemini). index.html bunlara window.platform.use(ad) ile ulaşır. */
{
const MODELS = ['gemini-3.5-flash', 'gemini-2.5-flash'];
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
let done; const ready = new Promise(r => done = r);
window.platform = { use: async name => (await ready)[name] ?? null };

const gate = el('<div id="gate" role="dialog" aria-modal="true" aria-label="Giriş"><div class="gatebox"></div></div>');
const box = gate.firstChild;
const show = (title, text, buttons = [], extra = '') => {
  if (!gate.isConnected) document.body.append(gate);
  box.innerHTML = '<h1></h1><p></p>' + extra + '<div class="stack"></div><p class="gerr" role="alert"></p>';
  box.querySelector('h1').textContent = title; box.querySelector('p').textContent = text;
  buttons.forEach(([label, fn, cls], i) => {
    const b = el(`<button class="${cls || (i ? 'sec' : 'pri')}"></button>`); b.textContent = label;
    b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { fail(e); } b.disabled = false; };
    box.querySelector('.stack').append(b);
  });
};
const TEXT = {
  'auth/popup-closed-by-user': 'Giriş tamamlanmadı. Tekrar deneyin.',
  'auth/bad-return': 'Giriş tamamlanamadı. Tekrar deneyin.',
  'auth/unauthorized-domain': 'Bu adres Firebase ayarlarında izinli alan adlarına eklenmemiş.',
  'permission-denied': 'Davet geçersiz ya da kapanmış. Yeni bir davet isteyin.',
};
const fail = e => { console.warn(e?.code || e); const p = box.querySelector('.gerr'); if (p) p.textContent = e?.text || TEXT[e?.code] || 'Olmadı. İnterneti kontrol edip tekrar deneyin.'; };
const code = () => [...crypto.getRandomValues(new Uint8Array(24))].map(n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
let install = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; }); addEventListener('appinstalled', () => { install = null; });

// Google ile giriş: sayfa Google'a gider ve geri döner. Açılır pencere kullanılmaz, telefonlar engelliyor.
const SIGN = 'market-giris';
function goGoogle(clientId) {
  const state = code(); localStorage.setItem(SIGN, JSON.stringify({ state, hash: location.hash, at: Date.now() }));
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: clientId, redirect_uri: new URL('./', location.href).href,
    response_type: 'token', scope: 'openid email profile', state, prompt: 'select_account' }));
  return new Promise(() => {});
}
// Dönüşte adresteki geçici belgeyi hemen okuyup adresten siler; yalnızca bu telefonun başlattığı girişi kabul eder
const back = (() => {
  const q = new URLSearchParams(location.hash.slice(1)); if (!q.has('state')) return null;
  let s = null; try { s = JSON.parse(localStorage.getItem(SIGN)); } catch {}
  localStorage.removeItem(SIGN);
  const mineOk = !!s && s.state === q.get('state') && Date.now() - s.at < 6e5;
  history.replaceState(null, '', location.pathname + (mineOk && /^#katil-/.test(s.hash) ? s.hash : ''));
  if (mineOk && q.get('access_token')) return { token: q.get('access_token') };
  return { error: { code: q.get('error') === 'access_denied' ? 'auth/popup-closed-by-user' : 'auth/bad-return' } };
})();
const invited = () => (location.hash.match(/^#katil-([a-z0-9]{20,40})$/) || [])[1];

async function boot() {
  const cfg = window.MARKET_CONFIG;
  if (!cfg) return show('Kurulum bitmedi', 'Ortak kayıt alanı henüz bağlanmadı (config.js).');
  const [A, U, F] = await Promise.all([import('./vendor/firebase-app.js'), import('./vendor/firebase-auth.js'), import('./vendor/firebase-firestore.js')]);
  const app = A.initializeApp(cfg), auth = U.getAuth(app);
  const fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  if (cfg.emulator) { U.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(fs, '127.0.0.1', 8080);
    window.__signIn = sub => U.signInWithCredential(auth, U.GoogleAuthProvider.credential(JSON.stringify({ sub, email: sub + '@test.dev', email_verified: true, name: sub }))); }
  let started = false, oops = back?.error;
  if (back?.token) { show('Marketimiz', 'Giriş yapılıyor…');
    try { await U.signInWithCredential(auth, U.GoogleAuthProvider.credential(null, back.token)); } catch (e) { oops = e; } }
  U.onAuthStateChanged(auth, async user => {
    if (started) return location.reload();
    if (!user) { show('Marketimiz', invited() ? 'Ortak listeye katılmak için Google hesabınızla giriş yapın.' : 'Listeniz iki telefonda aynı kalsın diye Google hesabınızla giriş yapın.',
      [['Google ile giriş yap', () => goGoogle(cfg.clientId)]]); if (oops) fail(oops); oops = null; return; }
    try { await enter(user); } catch (e) { show('Bağlanılamadı', 'Ortak kayıtlara ulaşılamadı.', [['Tekrar dene', () => location.reload()]]); fail(e); }
  });

  const mine = u => F.doc(fs, 'users', u.uid), home = h => F.doc(fs, 'homes', h);
  const name = u => (u.displayName || u.email || 'Üye').split(' ')[0].slice(0, 30);
  async function join(u, h) {
    const s = await F.getDoc(home(h));
    if (!s.exists()) throw { text: 'Davet bulunamadı. Bağlantıyı yeniden isteyin.' };
    if (!s.data().members[u.uid]) await F.updateDoc(home(h), { [`members.${u.uid}`]: name(u), open: false });
    await F.setDoc(mine(u), { home: h });
  }
  async function enter(u) {
    const inv = invited(), h = (await F.getDoc(mine(u))).data()?.home;
    if (inv && inv !== h) return show('Ortak listeye katıl', h ? 'Şu anki listenizden çıkıp davet edildiğiniz listeye geçeceksiniz.' : 'Davet edildiğiniz listeyi birlikte kullanacaksınız.',
      [['Katıl', async () => { await join(u, inv); history.replaceState(null, '', location.pathname); await enter(u); }], ['Vazgeç', async () => { history.replaceState(null, '', location.pathname); await enter(u); }]]);
    if (inv) history.replaceState(null, '', location.pathname);
    if (h) return start(u, h);
    show('Hoş geldiniz', 'Yeni bir liste başlatıp eşinizi davet edin ya da size gelen davet kodunu yazın.', [
      ['Yeni liste başlat', async () => { const id = code(); await F.setDoc(home(id), { members: { [u.uid]: name(u) }, open: false, at: Date.now() }); await F.setDoc(mine(u), { home: id }); await enter(u); }],
      ['Davet koduyla katıl', async () => { const v = document.getElementById('gcode').value.trim().replace(/^.*#katil-/, ''); if (!/^[a-z0-9]{20,40}$/.test(v)) throw { text: 'Davet kodunu ya da bağlantısını yapıştırın.' }; await join(u, v); await enter(u); }],
    ], '<label>Davet kodu veya bağlantısı<input id="gcode" autocomplete="off"></label>');
  }

  async function start(u, h) {
    started = true; gate.remove();
    let info = { members: {} };
    F.onSnapshot(home(h), s => { info = s.data() || info; }, e => console.warn(e.code));
    const ref = p => F.doc(fs, 'homes', h, ...p.split('/'));
    // Çevrimdışıyken Firestore yazmayı telefonda saklar ve sonra gönderir; ekranı bekletmeyiz
    const wrote = p => navigator.onLine === false ? (p.catch(e => console.warn(e.code)), Promise.resolve()) : Promise.race([p, new Promise(r => setTimeout(r, 5000))]);
    const db = {
      doc: p => ({ set: d => wrote(F.setDoc(ref(p), d)), update: d => wrote(F.updateDoc(ref(p), d)), delete: () => wrote(F.deleteDoc(ref(p))) }),
      collection: c => ({ onSnapshot: (next, error) => F.onSnapshot(F.collection(fs, 'homes', h, c), { includeMetadataChanges: true }, s =>
        next({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })), metadata: { fromCache: s.metadata.fromCache && navigator.onLine !== false } }), error) }),
    };
    const keyRef = ref('private/ai');
    const b64 = b => new Promise((r, j) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.onerror = j; f.readAsDataURL(b); });
    const sample = {
      limits: async () => ({ images: { maxCount: 8 } }),
      async json(prompt, { images = [], signal } = {}) {
        const key = (await F.getDoc(keyRef)).data()?.key;
        if (!key) throw { code: 'no_key' };
        const parts = [{ text: prompt }, ...await Promise.all(images.map(async b => ({ inline_data: { mime_type: b.type, data: await b64(b) } })))];
        for (const m of MODELS) {
          let res;
          try { res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json' } }) }); }
          catch (e) { throw { code: signal?.aborted ? 'cancelled' : 'upstream_error' }; }
          if (res.status === 404) continue;
          const j = await res.json().catch(() => ({}));
          if (res.status === 429) throw { code: 'rate_limited' };
          if (res.status === 401 || res.status === 403 || /api.?key/i.test(j.error?.message || '')) throw { code: 'bad_key' };
          if (!res.ok) throw { code: 'upstream_error' };
          const t = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
          try { return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { throw { code: 'invalid_json' }; }
        }
        throw { code: 'upstream_error' };
      },
    };
    const user = { id: async () => u.uid, canEdit: async () => true, profiles: async ids => Object.fromEntries(ids.map(i => [i, { name: info.members[i] || '' }])) };
    done({ db, sample, user });

    // Paylaş menüsünden gelen görüntü veya yazıyı sw.js saklar; giriş bittikten sonra burada bir kez okunur
    if (window.caches) try {
      const all = await Promise.all((await (await caches.open('market-gelen')).matchAll()).map(async r => ({ at: +r.headers.get('x-at'), kind: r.headers.get('x-kind'), body: await r.blob() })));
      await caches.delete('market-gelen');
      const fresh = all.filter(x => Date.now() - x.at < 36e5), files = fresh.filter(x => x.kind === 'image').map(x => x.body);
      const text = (await Promise.all(fresh.filter(x => x.kind === 'text').map(x => x.body.text()))).join('\n');
      if (files.length || text) dispatchEvent(new CustomEvent('market-gelen', { detail: { files, text } }));
    } catch (e) { console.warn(e); }

    // Eski uygulamadan veya yedekten alınan kayıtları ekler; var olan kayıtların üzerine yazmaz
    async function restore(text) {
      let j; try { j = JSON.parse(text); } catch { throw { text: 'Metin eksik görünüyor. Tamamını yapıştırın.' }; }
      if (j?.ortakMarket !== 1 || typeof j.data !== 'object' || !j.data) throw { text: 'Bu metin uygulamanın yedeği değil.' };
      const todo = [];
      for (const c of ['items', 'trips', 'budgets', 'snooze']) {
        const have = new Set((await F.getDocs(F.collection(fs, 'homes', h, c))).docs.map(d => d.id));
        for (const [id, d] of Object.entries(j.data[c] || {})) if (/^[\w-]{1,200}$/.test(id) && d && typeof d === 'object' && !Array.isArray(d) && !have.has(id))
          todo.push([ref(`${c}/${id}`), 'by' in d ? { ...d, by: d.by === j.me ? u.uid : info.members[d.by] ? d.by : '' } : d]);
      }
      for (let i = 0; i < todo.length; i += 400) { const w = F.writeBatch(fs); todo.slice(i, i + 400).forEach(([r, d]) => w.set(r, d)); await w.commit(); }
      return todo.length;
    }

    // Ayarlar: davet, fotoğraf okuma anahtarı, çıkış
    document.getElementById('set').onclick = async () => {
      const names = Object.values(info.members), full = names.length > 1, has = (await F.getDoc(keyRef).catch(() => null))?.data()?.key;
      const say = m => { box.querySelector('.gerr').textContent = m; };
      show('Ayarlar', full ? `Bu listeyi birlikte kullananlar: ${names.join(', ')}.` : 'Bu listeyi şimdilik yalnız kullanıyorsunuz.', [
        ...(full ? [] : [['Eşini davet et', async () => {
          await F.updateDoc(home(h), { open: true });
          const link = location.origin + location.pathname + '#katil-' + h;
          if (navigator.share) { try { await navigator.share({ title: 'Marketimiz', text: 'Marketimiz listemize sen de katıl:', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
          try { await navigator.clipboard.writeText(link); say('Davet bağlantısı kopyalandı. Eşinize gönderin.'); } catch { say(link); }
        }]]),
        ['Anahtarı kaydet', async () => { const v = document.getElementById('gkey').value.trim(); if (v.length < 20) throw { text: 'Anahtarın tamamını yapıştırın.' }; await wrote(F.setDoc(keyRef, { key: v })); document.getElementById('gkey').value = ''; say('Anahtar kaydedildi. İki telefonda da geçerli.'); }, 'sec'],
        ...(install ? [['Uygulamayı telefona yükle', async () => { const p = install; install = null; await p.prompt(); }, 'sec']] : []),
        ['Yedekten veya eski uygulamadan kayıt al', () => show('Kayıtları al', 'Eski uygulamada Harcama sekmesinin en altındaki "Tüm kayıtları kopyala" düğmesine basın, sonra metni buraya yapıştırın.', [
          ['Kayıtları ekle', async () => { const n = await restore(document.getElementById('gimp').value.trim()); document.getElementById('gimp').value = ''; box.querySelector('.gerr').textContent = n ? `${n} kayıt eklendi.` : 'Eklenecek yeni kayıt yok.'; }],
          ['Kapat', () => gate.remove(), 'sec']], '<label>Kopyalanan metin<input id="gimp" autocomplete="off"></label>'), 'sec'],
        ['Kapat', () => gate.remove(), 'sec'],
        ['Çıkış yap', () => U.signOut(auth), 'txt'],
      ], `<label>Yapay zekâ anahtarı (Gemini)<input id="gkey" type="password" autocomplete="off"></label><p class="sub">${has ? 'Bir anahtar kayıtlı. Yenisini yazarsanız değişir.' : 'Fiş okumak ve yemek önermek için gerekir.'} <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:inherit">Ücretsiz anahtar al</a>. Ücretsiz anahtarda Google, gönderilen fotoğrafları ve beslenme programlarını ürünlerini geliştirmek için kullanabilir.</p>`);
    };
  }
}
document.addEventListener('DOMContentLoaded', () => boot().catch(e => { show('Açılamadı', 'Uygulama başlatılamadı.', [['Tekrar dene', () => location.reload()]]); fail(e); }));
if ('serviceWorker' in navigator && !window.MARKET_CONFIG?.emulator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
