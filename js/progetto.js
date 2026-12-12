import { leggi, el, media, tornaSu, errore } from './comune.js';

const main = document.getElementById('progetto');
const slug = new URLSearchParams(location.search).get('p');

tornaSu();
Promise.all([leggi('progetti'), leggi('media').catch(() => ({}))]).then(([{ progetti }, info]) => {
  const p = progetti.find(x => x.slug === slug && !x.archiviato);
  if (!p) { location.replace('index.html#progetti'); return; }

  document.title = `${p.titolo} - Fabio Caponetto`;
  document.getElementById('header-ruolo').textContent = `${p.titolo} - © ${p.anno}`;
  document.documentElement.style.setProperty('--accento', p.colore);
  document.documentElement.style.setProperty('--accento-testo', p.colore_testo);

  main.append(
    el('section', { class: 'apertura' },
      el('div', { class: 'apertura-testi' },
        el('div', {},
          el('h1', {}, p.titolo),
          el('p', { class: 'sottotitolo' }, p.sottotitolo),
          p.link ? el('a', { class: 'link-sito', href: p.link }, '[IL SITO]') : null),
        el('p', { class: 'crediti' }, p.crediti)),
      el('div', { class: 'copertina' }, media(p.copertina, info, { alt: p.titolo, subito: true }))),
    el('section', { class: 'contenuti' }, ...p.contenuti.map(b => blocco(b, info)).filter(Boolean)));
  document.body.classList.remove('carica');
}).catch(e => errore(main, e));

function blocco(b, info) {
  const cls = `blocco${b.attaccata ? ' attaccata' : ''}`;
  switch (b.tipo) {
    case 'testo': return el('p', { class: 'testo' }, b.testo);
    case 'immagine': return el('div', { class: cls }, media(b.file, info, { alt: b.alt }));
    case 'video': return el('div', { class: cls }, media(b.file, info, { controlli: b.controlli }));
    case 'vimeo': return el('div', { class: cls }, el('iframe', {
      src: `https://player.vimeo.com/video/${encodeURIComponent(b.id)}?dnt=1`, title: b.titolo || 'Video', loading: 'lazy',
      allow: 'fullscreen; picture-in-picture', allowfullscreen: true }));
  }
}
