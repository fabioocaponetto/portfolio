import { leggi, el, url, errore } from './comune.js';

const $ = id => document.getElementById(id);

// Ricaricando la pagina si riparte sempre dall'inizio
const nav = performance.getEntriesByType('navigation')[0];
if (nav?.type === 'reload' && location.hash) history.replaceState(null, '', location.pathname);
const hash = location.hash;

/* ---------- caricamento ---------- */
const loader = $('loader'), quadrati = loader.children;
const passo = n => { for (let i = 0; i < n; i++) quadrati[i].classList.add('ok'); };
if (hash) loader.remove();

const sito = leggi('sito'), progetti = leggi('progetti');
sito.then(() => passo(1)).catch(() => {});
Promise.all([sito, progetti]).then(async ([s, p]) => {
  passo(2);
  creaHome(s);
  creaProgetti(p.progetti.filter(x => !x.archiviato));
  creaContatti(s.contatti);
  // al massimo 2,5 s di attesa per la foto di apertura, anche con connessioni lente
  if (!hash) await Promise.race([$('home-sfondo').decode().catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
  passo(3);
  document.body.classList.remove('carica');
  if (hash) { try { document.querySelector(hash)?.scrollIntoView({ behavior: 'instant' }); } catch { /* hash non valido */ } }
  else setTimeout(() => { loader.classList.add('via'); setTimeout(() => loader.remove(), 450); }, 250);
  osservaOmino(s.omino);
}).catch(e => { loader.remove(); errore(document.querySelector('main'), e); });

/* ---------- home ---------- */
function creaHome({ home }) {
  $('header-ruolo').textContent = home.ruolo;
  $('home-titolo').textContent = home.titolo;
  $('home-benvenuto').textContent = home.benvenuto;
  $('home-sfondo').src = url(home.sfondo);
  const colore = $('home-colore');
  colore.src = url(home.sfondo_colore);

  muoviRiquadro($('home'), colore);
}

/* Il riquadro a colori segue il mouse. Senza mouse vaga piano da solo, a caso,
   e quando si tocca lo schermo scivola fino al dito. */
function muoviRiquadro(box, colore) {
  const senzaMouse = matchMedia('(hover: none), (pointer: coarse)').matches;
  const fermo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LENTO = .45, RAPIDO = 5.5, SOSTA = 2000;   // prontezza della molla; attesa dopo il tocco (ms)
  let w = box.clientWidth, h = box.clientHeight;
  let x = w * .4, y = h * .35, vx = 0, vy = 0, mx = x, my = y;   // posizione, velocita', meta
  let prontezza = LENTO, toccato = -Infinity, dito = false, prima = 0, inCoda = false, visibile = false;

  const disegna = () => {
    colore.style.clipPath = `inset(${y / 2}px ${Math.max(0, w - x - 200)}px ${Math.max(0, h - y - 200)}px ${x / 2}px)`;
  };
  const nuovaMeta = () => {
    do { mx = w * (.05 + Math.random() * .9); my = h * (.05 + Math.random() * .8); }
    while (Math.hypot((mx - x) / w, (my - y) / h) < .35);   // sempre abbastanza lontana da vedersi
  };
  // molla senza rimbalzo: parte e arriva dolcemente anche se la meta cambia a meta' strada
  const ciclo = t => {
    if (!visibile) return;
    const dt = Math.min(.05, (t - prima) / 1000);
    prima = t;
    const vaga = !dito && t - toccato > SOSTA;
    if (vaga && Math.hypot(mx - x, my - y) < 40) nuovaMeta();
    prontezza = vaga ? LENTO : prontezza + (RAPIDO - prontezza) * Math.min(1, dt * 8);   // al tocco accelera, poi riparte piano
    vx += (prontezza * prontezza * (mx - x) - 2 * prontezza * vx) * dt;
    vy += (prontezza * prontezza * (my - y) - 2 * prontezza * vy) * dt;
    x += vx * dt; y += vy * dt;
    disegna();
    requestAnimationFrame(ciclo);
  };

  const punta = e => {
    const px = e.clientX, py = e.clientY - box.getBoundingClientRect().top;
    if (!senzaMouse || fermo) {   // subito, un solo aggiornamento per fotogramma
      x = mx = px; y = my = py;
      if (!inCoda) { inCoda = true; requestAnimationFrame(() => { inCoda = false; w = box.clientWidth; h = box.clientHeight; disegna(); }); }
    } else { mx = px; my = py; toccato = performance.now(); }
  };
  box.addEventListener('pointermove', punta, { passive: true });
  if (!senzaMouse) return;

  box.addEventListener('pointerdown', e => { dito = true; punta(e); }, { passive: true });
  for (const tipo of ['pointerup', 'pointercancel']) addEventListener(tipo, () => { dito = false; });
  new ResizeObserver(() => {
    const pw = w, ph = h;
    w = box.clientWidth; h = box.clientHeight;
    if (pw && ph) { x *= w / pw; mx *= w / pw; y *= h / ph; my *= h / ph; }
    disegna();
  }).observe(box);
  disegna();
  if (fermo) return;
  nuovaMeta();
  new IntersectionObserver(([e]) => {
    const era = visibile;
    visibile = e.isIntersecting;
    if (visibile && !era) { prima = performance.now(); requestAnimationFrame(ciclo); }
  }).observe(box);
}

/* ---------- nome della sezione nell'intestazione ---------- */
const titoloSezione = $('header-sezione');
titoloSezione.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));
const sezioni = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) titoloSezione.textContent = e.target.dataset.label || 'FABIO CAPONETTO';
}), { rootMargin: '0px 0px -99% 0px' });
document.querySelectorAll('main > section').forEach(s => sezioni.observe(s));

/* ---------- progetti ---------- */
function creaProgetti(lista) {
  const griglia = $('griglia');
  griglia.append(...lista.map(p => el('a', { class: 'scheda', href: `progetto.html?p=${encodeURIComponent(p.slug)}`, 'data-ambito': p.ambito },
    el('img', { src: url(p.anteprima), alt: '', loading: 'lazy', decoding: 'async' }),
    el('h3', {}, el('span', {}, p.titolo)),
    el('p', {}, el('span', {}, p.descrizione)),
    el('p', {}, el('span', {}, p.anno)),
    el('span', { class: 'scheda-info' }, '[more info]'))));

  const filtri = document.querySelectorAll('.filtri button');
  // un filtro senza progetti visibili non serve
  filtri.forEach(b => { b.hidden = !!b.dataset.ambito && !lista.some(p => p.ambito === b.dataset.ambito); });
  filtri.forEach(b => b.addEventListener('click', () => {
    const ambito = b.dataset.ambito;
    filtri.forEach(f => f.setAttribute('aria-pressed', f === b));
    for (const s of griglia.children) {
      const scelta = s.dataset.ambito === ambito;
      s.classList.toggle('spenta', !!ambito && !scelta);
      s.classList.toggle('accesa', !!ambito && scelta);
      s.tabIndex = ambito && !scelta ? -1 : 0;
    }
  }));
}

/* ---------- contatti ---------- */
function creaContatti(c) {
  $('contatti-link').append(
    el('a', { href: `mailto:${c.email.toLowerCase()}` }, c.email),
    el('a', { href: `tel:${c.telefono.replace(/\s/g, '')}` }, c.telefono),
    ...c.link.map(l => el('a', { href: l.url, rel: 'me' }, `↘ ${l.nome}`)));
}

/* ---------- omino: il 3D si scarica solo quando ci si avvicina alla sezione ---------- */
function osservaOmino(dati) {
  $('omino-crediti').textContent = dati.crediti_musica;
  const box = $('omino');
  new IntersectionObserver((es, o) => {
    if (!es.some(e => e.isIntersecting)) return;
    o.disconnect();
    import('./omino.js').then(m => m.avvia(box, dati)).catch(e => { console.error(e); striscia(box, dati); });
  }, { rootMargin: '60% 0px' }).observe(box);
}
// Dispositivi senza grafica 3D: le foto restano visibili in una striscia scorrevole
function striscia(box, dati) {
  box.classList.add('striscia');
  box.replaceChildren(...dati.foto.map(f => el('img', { src: url(f.immagine), alt: f.titolo || '', loading: 'lazy' })));
}
