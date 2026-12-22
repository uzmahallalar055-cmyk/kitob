// QR kitob — varaqlanadigan kitob + audio + video
{
const $ = id => document.getElementById(id);
const id = window.BOOK_ID || (location.pathname.match(/^\/([\w-]{1,40})\/?$/) || [])[1] || '1';
const base = `books/${id}/`, store = 'kitob-' + id;
const audio = $('audio'), mount = $('mount'), shell = $('shell');
let book, voice = null, marks = null, urls = [], ratio = .75, N = 0, flip = null, cur = 0, pageW = 0, pageH = 0, single = false, follow = true, jumping = 0, ctx;
const mem = { get() { try { return JSON.parse(localStorage.getItem(store)) || {}; } catch { return {}; } }, set(o) { try { localStorage.setItem(store, JSON.stringify({ ...mem.get(), ...o })); } catch {} } };
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

boot().catch(e => { console.error(e); $('load').innerHTML = '<span>Kitob ochilmadi. Internetni tekshirib, sahifani yangilang.</span>'; });

async function boot() {
  const r = await fetch(base + 'book.json', { cache: 'no-cache' }); if (!r.ok) throw Error('book.json ' + r.status);
  book = await r.json(); $('title').textContent = book.title; for (const [k, v] of Object.entries(book.theme || {})) document.documentElement.style.setProperty('--' + k, v); if (book.theme?.night) document.querySelector('meta[name=theme-color]').content = book.theme.night; document.title = book.title;
  const V0 = book.voices ||= book.audio ? [{ id: 'asosiy', name: '', audio: book.audio, marks: book.marks }] : []; book.videos ||= book.video ? [{ name: '', file: book.video, poster: book.poster }] : [];
  $('tListen').hidden = !V0.length; $('tWatch').hidden = !book.videos.length; if (V0.length) setVoice(V0.find(v => v.id === mem.get().voice) || V0[0]);
  $('tabs').style.gridTemplateColumns = `repeat(${1 + !!V0.length + !!book.videos.length},1fr)`; $('tabs').hidden = !V0.length && !book.videos.length;
  if (book.pdf && book.download !== false) { $('bDown').href = base + book.pdf; $('bDown').download = book.title + '.pdf'; $('bDown').hidden = false; }
  if (document.fullscreenEnabled) $('bFull').hidden = false;
  if (book.pages) { N = book.pages.length; urls = book.pages.map(p => base + p); ratio = book.ratio || await aspect(urls[0]); start(); }
  else await fromPdf();
}
const aspect = u => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i.naturalWidth / i.naturalHeight); i.onerror = no; i.src = u; });

// PDF sahifalarini rasmga aylantiradi: muqova tayyor bo'lishi bilan kitob ko'rinadi, qolgani orqada yuklanadi
async function fromPdf() {
  const lib = await import('./vendor/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.mjs';
  const task = lib.getDocument({ url: base + book.pdf }); task.onProgress = p => p.total && $('load').firstElementChild.style.setProperty('--p', 8 + 80 * p.loaded / p.total + '%');
  const doc = await task.promise; N = doc.numPages; urls = Array(N).fill('');
  const want = Math.min(2400, Math.max(1500, Math.round(Math.min(innerWidth, 760) * Math.min(devicePixelRatio || 1, 3) * 1.25)));
  for (let i = 0; i < N; i++) {
    const p = await doc.getPage(i + 1), v1 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: want / v1.width }), c = document.createElement('canvas');
    c.width = Math.round(v.width); c.height = Math.round(v.height); await p.render({ canvasContext: c.getContext('2d'), viewport: v, canvas: c }).promise;
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .94)); c.width = c.height = 0; p.cleanup(); urls[i] = URL.createObjectURL(blob);
    if (!i) { ratio = v1.width / v1.height; start(); } else fill(i);
  }
}
function fill(i) { const el = mount.querySelector(`[data-i="${i}"]`); if (el && !el.querySelector('img')) { el.innerHTML = ''; el.append(img(i), ...links(i)); } if (!$('grid').hidden) grid(); }
// hujjat qatorlari bosilsa, lex.uz ochiladi (telefonda o'z ekranidagi QR'ni skaner qilib bo'lmaydi)
function links(i) { return (book.links || []).filter(l => l.page === i + 1).map(l => { const x = document.createElement('a'); x.className = 'lnk'; x.href = l.url; x.target = '_blank'; x.rel = 'noopener'; x.setAttribute('aria-label', 'Hujjatni lex.uz saytida ochish'); const [p, q, w, h] = l.box; x.style.cssText = `left:${p * 100}%;top:${q * 100}%;width:${w * 100}%;height:${h * 100}%`; return x; }); }
function img(i) { const m = new Image(); m.src = urls[i]; m.alt = `${i + 1}-sahifa`; m.draggable = false; return m; }

// ovozlar oldindan to'liq yuklanadi: server Range'ni qo'llamasa ham istalgan joyga o'tish ishlaydi
async function preload() { for (const v of book.voices) try { const r = await fetch(base + v.audio); if (!r.ok) continue; v.blob = URL.createObjectURL(await r.blob()); if (v === voice && audio.paused && !audio.currentTime) audio.src = v.blob; } catch {} }
function start() { if (!window.STREAM) preload();
  $('load').remove(); $('bg').style.backgroundImage = `url("${book.bg ? base + book.bg : urls[0]}")`; build(0); requestAnimationFrame(() => shell.classList.add('on'));
  const m = mem.get(); if (m.page > 1 && m.page < N - 1) { const b = $('resume'); b.textContent = `${m.page + 1}-sahifadan davom etish`; b.hidden = false; b.onclick = () => { b.hidden = true; go(m.page); }; setTimeout(() => b.hidden = true, 7000); }
  else if (matchMedia('(pointer:coarse)').matches && !TOUCH()) note('Barmog‘ingiz bilan varaqlang');
  let t, w = innerWidth, h = innerHeight; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (innerWidth !== w || Math.abs(innerHeight - h) > 90) { w = innerWidth; h = innerHeight; build(cur); } }, 180); });
}
function build(at) {
  const st = $('stage').getBoundingClientRect(), narrow = st.width < 700; single = st.width / st.height < ratio * 1.45;
  const aw = st.width - (narrow ? 28 : 170), ah = st.height - (innerWidth <= 700 ? 104 : narrow ? 26 : 44);
  pageW = Math.floor(Math.min(single ? aw : aw / 2, ah * ratio) / 2) * 2; pageH = Math.floor(pageW / ratio);
  if (flip) { try { flip.destroy(); } catch {} } mount.innerHTML = ''; const host = document.createElement('div'); mount.append(host);
  const W = single ? pageW : pageW * 2; shell.style.width = host.style.width = W + 'px'; shell.style.height = host.style.height = pageH + 'px';
  const els = urls.map((u, i) => { const d = document.createElement('div'); d.className = 'pg' + (i ? i === N - 1 ? ' bk' : '' : ' cov'); d.dataset.i = i; d.dataset.density = i && i < N - 1 ? 'soft' : 'hard'; if (u) d.append(img(i), ...links(i)); else d.innerHTML = '<div class="wait"></div>'; host.append(d); return d; });
  flip = new St.PageFlip(host, { width: pageW, height: pageH, size: 'fixed', showCover: true, usePortrait: true, startPage: at, flippingTime: single ? 750 : 850, useMouseEvents: !TOUCH(), maxShadowOpacity: .55, drawShadow: true, mobileScrollSupport: false, swipeDistance: 18, showPageCorners: !narrow, startZIndex: 0, autoSize: false });
  flip.loadFromHTML(els); cur = at;
  flip.on('flip', e => { cur = e.data; pose(); mem.set({ page: cur }); if (Date.now() > jumping) turned(); });
  flip.on('changeState', e => { if (e.data === 'flipping') rustle(); if (e.data === 'read' && pend) { const f = pend; pend = null; setTimeout(f, 0); } }); pose();
}
const shown = () => { if (single || cur === 0) return [cur, cur]; const a = cur % 2 ? cur : cur - 1; return [a, Math.min(a + 1, N - 1)]; };
// o'quvchi o'zi varaqlasa, ovoz shu sahifadan davom etadi; ovozi hali yo'q sahifada to'xtab turadi
let held = false, noteT;
function turned() {
  if (!marks || (audio.paused && !held)) return; const [a, b] = shown();
  if (mark(a) === Infinity && mark(b) === Infinity) { held = true; audio.pause(); note(marks && a >= marks.length ? 'Ovozli qism shu yerda tugadi' : 'Bu sahifaning ovozi tez kunda qo‘shiladi'); return; }
  follow = true; jumping = Date.now() + 700; const s = mark(a) === Infinity ? mark(b) : mark(a); if (audio.currentTime < s || audio.currentTime >= mark(b + 1)) audio.currentTime = s + .01; if (held) { held = false; $('hint').hidden = true; audio.play().catch(() => {}); }
}
function note(t) { const h = $('hint'); h.textContent = t; h.hidden = true; void h.offsetWidth; h.hidden = false; clearTimeout(noteT); noteT = setTimeout(() => h.hidden = true, 4000); }
const mark = i => i >= N ? Infinity : marks?.[i] ?? Infinity;
// yopiq kitob o'rtada turadi; chetlarida varaqlar qalinligi ko'rinadi
// telefon: surish va bosishni o'zimiz ushlaymiz, kutubxonaniki tez surganda o'tkazib yuborardi
const TOUCH = () => innerWidth <= 700; let pend = null, busyT = 0;
{ let s = null; mount.addEventListener('touchstart', e => { s = TOUCH() && e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  mount.addEventListener('touchcancel', () => s = null);
  mount.addEventListener('touchend', e => { if (!s) return; const t = e.changedTouches[0], x = t.clientX - s[0], y = t.clientY - s[1]; s = null;
    if (Math.abs(x) > 24 && Math.abs(x) > Math.abs(y)) { e.preventDefault(); x < 0 ? next() : prev(); }
    else if (Math.abs(x) < 10 && Math.abs(y) < 10 && !e.target.closest('a')) { e.preventDefault(); t.clientX > innerWidth / 2 ? next() : prev(); } }, { passive: false }); }
// varaq hali aylanayotgan bo'lsa, keyingi bosish yo'qolmaydi, navbatda kutadi
function wait(f) { if (flip.getState() !== 'read' && Date.now() - busyT < 1500) { pend = f; return true; } busyT = Date.now(); return false; }
function pose(to = cur, moving) {
  const first = to <= 0, last = to >= N - 1, half = single ? 0 : first ? -pageW / 2 : last && N % 2 === 0 ? pageW / 2 : 0; shell.style.transform = `translateX(${half}px)`;
  if (moving) { if (cur === 0 || to <= 0 || to >= N - 1 || cur >= N - 1) document.querySelectorAll('.edge').forEach((e, i) => { if (i === (to > cur ? 0 : 1) || first || last) e.style.width = 0; }); }
  else {
  const T = Math.min(10, 3 + N * .3), k = to / (N - 1); const [l, r] = document.querySelectorAll('.edge'); l.style.width = single || first || last ? 0 : 1 + T * k + 'px'; r.style.width = last ? 0 : first ? T + 'px' : 1 + T * (1 - k) + 'px'; }
  $('floor').style.left = !single && first ? '52%' : '4%'; $('floor').style.right = !single && last ? '52%' : '4%'; $('prev').disabled = $('pPrev').disabled = first; $('next').disabled = $('pNext').disabled = last; $('pNum').textContent = `${to + 1} / ${N}`;
}
function next() { if (wait(next)) return; $('hint').hidden = true; if (cur < N - 1) { pose(Math.min(N - 1, cur + (single || !cur ? 1 : 2)), true); flip.flipNext('bottom'); } }
function prev() { if (wait(prev)) return; if (cur > 0) { pose(Math.max(0, cur - (single ? 1 : 2)), true); flip.flipPrev('bottom'); } }
function go(i) { const [a, b] = shown(); if (i >= a && i <= b) return; pose(i, true); Math.abs(i - cur) <= 2 ? flip.flip(i) : (flip.turnToPage(i), rustle()); }

// varaq shitirlashi — fayl emas, kod bilan hosil qilinadi
function rustle() {
  try { ctx ||= new (window.AudioContext || webkitAudioContext)(); if (ctx.state === 'suspended') return void ctx.resume(); const d = .42, n = ctx.sampleRate * d, b = ctx.createBuffer(1, n, ctx.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++) { const t = i / n; a[i] = (Math.random() * 2 - 1) * (Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 2) * .5 + (t > .72 ? Math.exp(-(t - .72) * 34) * .8 : 0)); }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = 'bandpass'; f.Q.value = .6; f.frequency.setValueAtTime(1500, ctx.currentTime); f.frequency.linearRampToValueAtTime(4200, ctx.currentTime + d); g.gain.value = audio.paused ? .16 : .05; s.connect(f).connect(g).connect(ctx.destination); s.start(); } catch {}
}
addEventListener('pointerdown', () => { try { ctx ||= new (window.AudioContext || webkitAudioContext)(); ctx.resume(); } catch {} }, { once: true });

// ---- tinglash ----
// ovoz almashganda tinglovchi o'sha sahifaning boshida qoladi
function setVoice(v) {
  const was = voice, playing = !audio.paused, t = audio.currentTime; let at = 0;
  if (was && marks && v.marks && t) { let p = 0; while (p + 1 < marks.length && marks[p + 1] <= t) p++; const a = marks[p], b = marks[p + 1] ?? audio.duration ?? a + 1; at = v.marks[p] + (p + 1 < v.marks.length ? (t - a) / (b - a) * (v.marks[p + 1] - v.marks[p]) : 0); }
  voice = v; marks = v.marks; audio.src = v.blob || base + v.audio; rate(mem.get().rate || 1); if (at) { audio.currentTime = at; audio.addEventListener('loadedmetadata', () => { audio.currentTime = at; }, { once: true }); } if (playing) audio.play().catch(() => {});
  if (was) mem.set({ voice: v.id, time: at }); seg($('voice'), book.voices.length > 1 ? book.voices : [], v, setVoice);
}
function seg(box, list, cur, pick) { box.innerHTML = ''; for (const o of list) { const b = document.createElement('button'); b.textContent = o.name; b.setAttribute('aria-pressed', o === cur); if (o === cur) b.className = 'cur'; b.onclick = () => o !== cur && pick(o); box.append(b); } }
const tab = t => { for (const k of ['tRead', 'tListen', 'tWatch']) $(k).setAttribute('aria-pressed', k === t); };
function listen() { $('player').hidden = $('voice').hidden = false; tab('tListen'); $('resume').hidden = true; const m = mem.get(), at = marks && cur ? mark(shown()[0]) : Infinity; if (at < Infinity && (audio.currentTime < at || audio.currentTime >= mark(shown()[1] + 1))) audio.currentTime = at + .01; else if (!audio.currentTime && m.time > 3 && m.time < (audio.duration || 1e9) - 4) audio.currentTime = m.time; follow = true; audio.play().catch(() => {}); setTimeout(refit, 30); }
function refit() { const h = $('stage').clientHeight; if (innerWidth <= 700 ? h < pageH + 100 : Math.abs(h - pageH) < 30 || h < pageH + 20 || h > pageH + 100) build(cur); }
audio.addEventListener('play', () => $('play').classList.add('on')); audio.addEventListener('pause', () => $('play').classList.remove('on'));
audio.addEventListener('loadedmetadata', () => { $('time').textContent = fmt(audio.duration); if (marks) $('marks').innerHTML = marks.slice(1).map(m => `<i style="left:${m / audio.duration * 100}%"></i>`).join(''); });
audio.addEventListener('timeupdate', () => {
  const d = audio.duration || 1, v = audio.currentTime / d; if (!dragging) { $('seek').value = v * 1000; $('seek').style.setProperty('--v', v * 100 + '%'); } $('time').textContent = fmt(audio.currentTime); if (!audio.paused) mem.set({ time: audio.currentTime });
  if (marks && follow && !audio.paused && flip) { let p = 0; while (p + 1 < N && mark(p + 1) - .5 <= audio.currentTime) p++; const [a, b] = shown(); if ((p < a || p > b) && Date.now() > jumping) { jumping = Date.now() + 1300; go(p); } }
});
audio.addEventListener('ended', () => mem.set({ time: 0 }));
let dragging = false; $('seek').addEventListener('input', e => { dragging = true; e.target.style.setProperty('--v', e.target.value / 10 + '%'); }); $('seek').addEventListener('change', e => { audio.currentTime = e.target.value / 1000 * (audio.duration || 0); dragging = false; });
$('play').onclick = () => { follow = true; held = false; audio.paused ? audio.play() : audio.pause(); };
const RATES = [[.75, 'sekin'], [.9, 'sal sekin'], [1, 'oddiy'], [1.1, 'sal tez'], [1.25, 'tez'], [1.5, 'juda tez']], rtxt = r => String(r).replace('.', ',') + '×';
function rate(r) { audio.defaultPlaybackRate = audio.playbackRate = r; audio.preservesPitch = true; $('speed').textContent = rtxt(r); mem.set({ rate: r }); $('rates').innerHTML = ''; for (const [v, n] of RATES) { const b = document.createElement('button'), s = document.createElement('small'); s.textContent = n; b.append(rtxt(v), s); if (v === r) b.className = 'cur'; b.onclick = () => { rate(v); $('rates').hidden = true; }; $('rates').append(b); } }
$('speed').onclick = () => { $('rates').hidden = !$('rates').hidden; }; rate(mem.get().rate || 1);
$('pClose').onclick = () => { held = false; $('rates').hidden = true; audio.pause(); $('player').hidden = $('voice').hidden = true; tab('tRead'); setTimeout(() => build(cur), 30); };
$('tListen').onclick = () => $('player').hidden || audio.paused ? listen() : audio.pause();
$('tRead').onclick = () => { if (!$('player').hidden) $('pClose').click(); if (!cur) next(); };

// ---- ko'rish ----
const vid = $('video').querySelector('video');
let film = null, vv = null;
function setFilm(f, v) {
  const keep = film === f && vid.currentTime > 1 && vid.duration ? vid.currentTime / vid.duration : 0; film = f; vv = v || vv || voice; const src = f.files ? f.files[vv.id] || Object.values(f.files)[0] : f.file;
  vid.poster = f.poster ? base + f.poster : ''; vid.src = base + src; if (keep) vid.addEventListener('loadedmetadata', () => { vid.currentTime = keep * vid.duration; }, { once: true });
  seg($('vList'), book.videos.length > 1 ? book.videos : [], f, x => setFilm(x)); seg($('vVoice'), f.files ? book.voices.filter(x => f.files[x.id]).map(x => x) : [], vv, x => setFilm(film, x)); vid.play().catch(() => {});
}
$('tWatch').onclick = () => { $('vTurn').querySelector('span').textContent = innerWidth > innerHeight ? 'To‘liq ekran' : 'Yonboshlatib ko‘rish'; audio.pause(); $('video').hidden = false; tab('tWatch'); film ? vid.play().catch(() => {}) : setFilm(book.videos[0], voice); };
const V = $('video'); let idle;
const wake = () => { V.classList.remove('idle'); clearTimeout(idle); if (V.classList.contains('full') && !vid.paused) idle = setTimeout(() => V.classList.add('idle'), 2600); };
// yonboshiga: telefon tik bo'lsa video CSS bilan 90° buriladi, shuning uchun iPhone'da ham ishlaydi
function turn(on) { V.classList.toggle('full', on); $('vTurn').setAttribute('aria-label', on ? 'Tik holatga qaytarish' : 'Yonboshlatib ko‘rish'); if (on) V.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); wake(); }
$('vTurn').onclick = e => { e.stopPropagation(); turn(!V.classList.contains('full')); };
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && V.classList.contains('full')) turn(false); });
const vp = () => vid.paused ? vid.play().catch(() => {}) : vid.pause(); $('vPlay').onclick = vp; vid.onclick = () => V.classList.contains('idle') ? wake() : V.classList.contains('full') && !vid.paused ? V.classList.add('idle') : vp();
vid.onplay = vid.onpause = () => { $('vPlay').classList.toggle('on', !vid.paused); wake(); }; V.addEventListener('pointermove', wake);
vid.ontimeupdate = () => { const d = vid.duration || 1, v = vid.currentTime / d; $('vSeek').value = v * 1000; $('vSeek').style.setProperty('--v', v * 100 + '%'); $('vTime').textContent = fmt(vid.currentTime); };
$('vSeek').oninput = e => { vid.currentTime = e.target.value / 1000 * (vid.duration || 0); wake(); };
function shut() { if (V.classList.contains('full')) turn(false); for (const s of document.querySelectorAll('.sheet')) s.hidden = true; vid.pause(); tab($('player').hidden ? 'tRead' : 'tListen'); }
document.querySelectorAll('.x').forEach(b => b.onclick = shut); $('video').onclick = e => e.target === $('video') && shut();

// ---- sahifalar ro'yxati va kattalashtirish ----
function grid() { const g = $('grid').querySelector('.cells'); g.innerHTML = ''; const [a, b] = shown(); urls.forEach((u, i) => { if (!u) return; const c = document.createElement('button'); c.append(img(i), i ? i === N - 1 ? 'Orqa muqova' : String(i + 1) : 'Muqova'); if (i >= a && i <= b) c.className = 'cur'; c.onclick = () => { shut(); go(i); }; g.append(c); }); }
$('bGrid').onclick = () => { $('grid').hidden = false; grid(); };
$('bZoom').onclick = () => { const p = $('zoom').querySelector('.pan'); p.innerHTML = ''; const [a, b] = shown(), w = single ? innerWidth * 1.9 : Math.max(innerWidth * .62, pageW * 1.7); for (let i = a; i <= b; i++) { const m = img(i); m.style.width = w + 'px'; p.append(m); } $('zoom').hidden = false; p.scrollLeft = (p.scrollWidth - p.clientWidth) / 2; p.scrollTop = 0; };
{ const p = $('zoom').querySelector('.pan'); let s = null; p.onpointerdown = e => { if (e.pointerType === 'mouse') { s = [e.clientX, e.clientY, p.scrollLeft, p.scrollTop]; p.setPointerCapture(e.pointerId); } }; p.onpointermove = e => { if (s) { p.scrollLeft = s[2] - e.clientX + s[0]; p.scrollTop = s[3] - e.clientY + s[1]; } }; p.onpointerup = p.onpointercancel = () => s = null; }
$('bFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
$('next').onclick = $('pNext').onclick = () => next(); $('prev').onclick = $('pPrev').onclick = () => prev();
addEventListener('keydown', e => { if (e.key === 'Escape') return shut(); if ([...document.querySelectorAll('.sheet')].some(s => !s.hidden) || e.target.type === 'range' || !flip) return; if (e.key === 'ArrowRight' || e.key === 'PageDown') next(); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') prev(); });
}
