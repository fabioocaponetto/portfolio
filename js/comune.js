// Funzioni condivise da tutte le pagine

export const leggi = nome => fetch(`data/${nome}.json`).then(r => {
  if (!r.ok) throw new Error(`data/${nome}.json: ${r.status}`);
  return r.json();
});

// el('p', { class: 'x' }, 'testo', altroElemento)
export function el(tag, attr = {}, ...figli) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) {
    if (v === false || v == null) continue;
    if (k in n && typeof v === 'boolean') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...figli.filter(f => f != null));
  return n;
}

// i nomi dei file possono contenere spazi
export const url = p => /^https?:/.test(p) ? p : encodeURI(p);

export const isVideo = p => /\.(mp4|webm|mov)$/i.test(p || '');

// Immagine o video, con dimensioni note in anticipo così la pagina non "salta"
export function media(percorso, info = {}, { alt = '', controlli = false, subito = false } = {}) {
  const { w, h, poster } = info[percorso] || {};
  if (!isVideo(percorso))
    return el('img', { src: url(percorso), alt, width: w, height: h, loading: subito ? 'eager' : 'lazy', decoding: 'async', fetchpriority: subito ? 'high' : null });
  const v = el('video', {
    'data-src': url(percorso), poster: subito && poster ? url(poster) : null, 'data-poster': poster ? url(poster) : null,
    width: w, height: h, loop: true, playsinline: '', preload: 'none', controls: controlli, 'aria-label': alt || null,
  });
  v.muted = true;
  osservaVideo(v);
  return v;
}

// I video si scaricano solo quando stanno per entrare nello schermo e si fermano quando escono
let vicini, visibili;
function osservaVideo(v) {
  vicini ??= new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const t = e.target;
    vicini.unobserve(t);
    if (t.dataset.poster) t.poster = t.dataset.poster;
    t.src = t.dataset.src;
  }), { rootMargin: '100% 0px' });
  visibili ??= new IntersectionObserver(es => es.forEach(({ target: t, isIntersecting }) => {
    if (isIntersecting) t.play().catch(() => {}); else t.pause();
  }), { threshold: 0.2 });
  vicini.observe(v);
  visibili.observe(v);
}

export function tornaSu() {
  const b = document.querySelector('.torna-su');
  addEventListener('scroll', () => b.classList.toggle('visibile', scrollY > innerHeight * 0.8), { passive: true });
  b.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));
}

export function errore(dove, e) {
  console.error(e);
  document.body.classList.remove('carica');
  dove.replaceChildren(el('p', { class: 'errore' }, 'Non riesco a caricare i contenuti. Ricarica la pagina.'));
}
