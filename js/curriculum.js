import { leggi, el, url, tornaSu, errore } from './comune.js';

const main = document.getElementById('curriculum');
const sezione = s => el('section', {}, el('h2', {}, s.titolo), el('p', {}, s.testo));

tornaSu();
leggi('curriculum').then(c => {
  document.getElementById('header-ruolo').textContent = c.intestazione;
  main.append(
    el('div', { class: 'cv-testa' },
      el('div', { class: 'cv-foto' }, el('img', { src: url(c.foto), alt: 'Ritratto di Fabio Caponetto' })),
      el('p', { class: 'cv-dati' }, c.anagrafica)),
    el('div', { class: 'cv-corpo' },
      el('div', { class: 'cv-sezioni' }, ...c.sezioni.map(sezione)),
      el('div', { class: 'cv-competenze' }, ...c.competenze.map(sezione))));
  document.body.classList.remove('carica');
}).catch(e => errore(main, e));
