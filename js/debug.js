/* Pannello di debug della scena 3D: si apre e si chiude con il tasto D (si scarica solo in quel momento).
   I valori cambiano dal vivo ma non si salvano da soli: "Scarica" crea il file da mettere in data/scena.json. */
import { el } from './comune.js';

// [chiave, etichetta, minimo, massimo, passo]; senza numeri = colore
const GRUPPI = {
  Inquadratura: [['abbassa', 'Scena più in basso', -.2, .3, .005], ['zoom', 'Zoom', .5, 2, .01], ['parallasse', 'Parallasse col mouse (°)', 0, 30, .5], ['esposizione', 'Esposizione', .2, 3, .05]],
  Manichino: [['colore', 'Colore'], ['scala', 'Grandezza', .5, 1.5, .01], ['ruvidita', 'Ruvidità', 0, 1, .01], ['metallo', 'Metallo', 0, 1, .01], ['lucido', 'Strato lucido', 0, 1, .01], ['lucidoRuvido', 'Ruvidità strato lucido', 0, 1, .01]],
  Luci: [['luce', 'Intensità luce', 0, 8, .1], ['luceX', 'Luce: sinistra / destra', -10, 10, .5], ['luceY', 'Luce: altezza', -10, 10, .5], ['luceZ', 'Luce: dietro / davanti', -10, 10, .5], ['riflessi', 'Riflessi ambiente', 0, 4, .05]],
  Movimento: [['cammino', 'Velocità camminata (m/s)', .3, 2.4, .1], ['corsa', 'Velocità corsa (m/s)', 2.5, 12, .1], ['accelerazione', 'Accelerazione', .5, 10, .1], ['frenata', 'Frenata', .5, 12, .1], ['girata', 'Rapidità nel voltarsi', 1, 20, .5], ['passoCammino', 'Passo camminata (m)', .6, 2.5, .05], ['passoCorsa', 'Passo corsa (m)', 1.5, 5, .05], ['salto', 'Altezza del salto (m)', .1, 2.5, .05], ['gravita', 'Gravità', 1.5, 25, .1]],
  Linea: [['lineaDietro', 'Colore dietro'], ['lineaDavanti', 'Colore davanti'], ['lineaSpessore', 'Spessore', 1, 40, 1], ['lineaAltezza', 'Altezza da terra', 0, 300, 1]],
  Foto: [['soglia', 'Soglia bianco e nero', 0, 100, 1], ['inizio', 'Vuoto prima della prima (m)', 1, 20, .2], ['vuoto', 'Vuoto fra i gruppi (m)', 0, 25, .5]],
  Particelle: [['grana', 'Finezza', 12, 120, 1], ['volo', 'Durata del volo (s)', .2, 5, .05], ['ritardo', 'Ritardo fra i due lati (s)', 0, 4, .05], ['dispersione', 'Dispersione', 0, 5, .05], ['vortice', 'Vortice', 0, 15, .1], ['grandezza', 'Grandezza in volo', .05, 1.5, .05], ['profondita', 'Profondità', 0, .5, .01]],
  Musica: [['volume', 'Volume', 0, 1, .01]],
};
const CMS = ['colore', 'soglia'];  // stanno in data/sito.json

export function creaPannello(dove, V, api) {
  const iniziali = { ...V }, righe = {};

  const aggiorna = k => {
    const { cursore, numero, riga } = righe[k];
    cursore.value = V[k];
    if (numero) numero.value = V[k];
    riga.classList.toggle('diverso', V[k] !== iniziali[k]);
  };
  const imposta = (k, v) => { V[k] = v; aggiorna(k); api.applica(k); };

  const riga = ([k, nome, min, max, step]) => {
    const colore = min === undefined, id = 'debug-' + k;
    const cursore = el('input', colore ? { id, type: 'color' } : { id, type: 'range', min, max, step });
    const numero = colore ? null : el('input', { type: 'number', min, max, step, 'aria-label': nome });
    const etichetta = el('label', { for: id, title: 'Doppio clic: valore di partenza' }, nome);
    const r = el('div', { class: 'debug-riga' }, etichetta, cursore, numero);
    righe[k] = { cursore, numero, riga: r };
    cursore.addEventListener('input', () => imposta(k, colore ? cursore.value : +cursore.value));
    numero?.addEventListener('change', () => {
      const v = parseFloat(numero.value);
      imposta(k, Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : V[k]);
    });
    etichetta.addEventListener('dblclick', () => imposta(k, iniziali[k]));
    return r;
  };

  const bottone = (testo, azione) => { const b = el('button', { type: 'button' }, testo); b.addEventListener('click', () => azione(b)); return b; };
  const scelta = (voci, azione, attiva) => {
    const bottoni = voci.map(([testo, v]) => bottone(testo, () => { azione(v); segna(v); }));
    const segna = v => bottoni.forEach((b, i) => b.setAttribute('aria-pressed', voci[i][1] === v));
    segna(attiva);
    return el('div', { class: 'debug-bottoni' }, ...bottoni);
  };
  const testo = () => JSON.stringify(Object.fromEntries(Object.entries(V).filter(([k]) => !CMS.includes(k))), null, 2) + '\n';
  const avvisa = (b, t) => { const prima = b.dataset.testo ??= b.textContent; b.textContent = t; clearTimeout(b.timer); b.timer = setTimeout(() => { b.textContent = prima; }, 1500); };

  const stato = el('p', { class: 'debug-stato' });
  const chiudi = bottone('×', () => alterna());
  chiudi.setAttribute('aria-label', 'Chiudi il pannello');
  const pannello = el('aside', { class: 'debug', 'aria-label': 'Parametri della scena 3D' },
    el('header', {}, el('strong', {}, 'SCENA 3D'), chiudi),
    stato,
    scelta([['← indietro', -1], ['fermo', 0], ['avanti →', 1]], api.corri, 0),
    scelta([['1×', 1], ['0,5×', .5], ['0,2×', .2], ['pausa', 0]], api.rallenta, 1),
    el('div', { class: 'debug-bottoni' }, bottone('Ricomponi le foto', api.ricomponi)),
    ...Object.entries(GRUPPI).map(([nome, voci]) => el('details', { open: true }, el('summary', {}, nome), ...voci.map(riga))),
    el('footer', {},
      el('div', { class: 'debug-bottoni' },
        bottone('Copia', b => navigator.clipboard.writeText(testo()).then(() => avvisa(b, 'Copiato'), () => avvisa(b, 'Non riuscito'))),
        bottone('Scarica', () => {
          const a = el('a', { href: URL.createObjectURL(new Blob([testo()], { type: 'application/json' })), download: 'scena.json' });
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }),
        bottone('Azzera', () => { Object.assign(V, iniziali); Object.keys(righe).forEach(aggiorna); api.applica('grana'); api.applica('vuoto'); })),
      el('p', {}, 'Per salvare: metti scena.json nella cartella data. Colore del manichino e soglia si salvano dal CMS.')));

  // dopo aver trascinato un cursore le frecce tornano a muovere l'omino
  pannello.addEventListener('pointerup', e => { if (e.target.matches('input[type=range], button')) e.target.blur(); });
  Object.keys(righe).forEach(aggiorna);
  dove.append(pannello);

  let fotogrammi = 0, da = performance.now();
  function misura(t) {
    if (pannello.hidden) return;
    fotogrammi++;
    if (t - da > 500) {
      const s = api.stato(), n = (v, d = 0) => v.toLocaleString('it', { maximumFractionDigits: d });
      stato.textContent = `${n(fotogrammi * 1000 / (t - da))} fps · ${n(s.velocita, 1)} m/s · ${n(s.strada)}/${n(s.lunghezza)} m\n${n(s.triangoli)} triangoli · ${s.chiamate} oggetti · pixel ${n(s.dpr, 2)}×`;
      fotogrammi = 0; da = t;
    }
    requestAnimationFrame(misura);
  }
  requestAnimationFrame(misura);

  function alterna(puoAprire = true) {
    if (pannello.hidden && !puoAprire) return;
    pannello.hidden = !pannello.hidden;
    if (!pannello.hidden) { fotogrammi = 0; da = performance.now(); requestAnimationFrame(misura); }
    else if (pannello.contains(document.activeElement)) document.activeElement.blur();
  }
  return { alterna };
}
