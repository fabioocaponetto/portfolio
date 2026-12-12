/* Scena "omino": manichino 3D che cammina e corre fra le foto.
   Davanti a lui le foto sono in bianco e nero puro, quando le supera prendono colore.
   Foto, colore, soglia e musica arrivano da data/sito.json (modificabili dal CMS),
   tutti gli altri valori da data/scena.json: il tasto D apre il pannello per regolarli (js/debug.js). */
import * as T from './vendor/three.min.js';
import { leggi, url } from './comune.js';

const PX = 1 / 205;              // 205 "pixel" di un fotogramma alto 1080 = 1 metro
const TERRA = 860;               // altezza del suolo nel fotogramma
const ALTEZZA = 1080 * PX;       // metri inquadrati in verticale
const FOV = 20, DIST = ALTEZZA / 2 / Math.tan(FOV * Math.PI / 360);
const CENTRO = (TERRA - 540) * PX;
const FONDO = -0.6;              // profondità delle foto dietro l'omino

/* ---------- valori regolabili ---------- */
// di partenza; data/scena.json li sostituisce
const V = {
  abbassa: .08, zoom: 1, parallasse: 20, esposizione: 1,
  ruvidita: 0, metallo: 0, lucido: 1, lucidoRuvido: 0, scala: 1.11,
  luce: 1, luceX: 3, luceY: 6, luceZ: 5, riflessi: 1,
  cammino: 1.9, corsa: 5, accelerazione: 2, frenata: 6, girata: 4, passoCammino: 1.35, passoCorsa: 2.75,
  salto: .55, gravita: 10,
  lineaDietro: '#ff5c00', lineaDavanti: '#ffffff', lineaSpessore: 6, lineaAltezza: 44,
  inizio: 5.2, vuoto: 10,
  grana: 98, ritardo: .8, volo: 0.9, dispersione: 0.8, vortice: 14.4, grandezza: 0.35, profondita: 0.5,
  volume: 1,
};

const G = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const liscio = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const smorza = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

/* ---------- andatura: angoli in gradi lungo un ciclo (0 = appoggio del piede) ---------- */
const PASSI = {
  cammino: {
    anca:     [[0, 27], [.12, 22], [.3, 4], [.5, -14], [.6, -8], [.73, 18], [.87, 30]],
    ginocchio:[[0, 5], [.12, 17], [.3, 8], [.42, 5], [.5, 14], [.62, 42], [.73, 60], [.87, 28], [.95, 6]],
    caviglia: [[0, 2], [.07, -6], [.3, 5], [.45, 10], [.55, -4], [.62, -16], [.75, 0]],
  },
  corsa: {
    anca:     [[0, 36], [.15, 20], [.32, -10], [.42, -20], [.55, 0], [.7, 40], [.85, 56]],
    ginocchio:[[0, 18], [.12, 38], [.28, 22], [.39, 15], [.52, 62], [.65, 108], [.78, 88], [.91, 34]],
    caviglia: [[0, 4], [.15, 20], [.33, -12], [.43, -28], [.6, -12], [.8, 4]],
  },
};
// curva periodica che passa per i punti chiave (Hermite)
function curva(k, t) {
  const n = k.length;
  t = ((t % 1) + 1) % 1;
  let i = n - 1;
  for (let j = 0; j < n; j++) if (k[j][0] <= t) i = j;
  const p = j => { const g = Math.floor(j / n), q = k[j - g * n]; return [q[0] + g, q[1]]; };
  const a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
  const h = c[0] - b[0], u = (t - b[0]) / h;
  const m1 = (c[1] - a[1]) / (c[0] - a[0]) * h, m2 = (d[1] - b[1]) / (d[0] - b[0]) * h;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * c[1] + (u3 - u2) * m2;
}

/* ---------- modello ---------- */
async function caricaModello(materiale) {
  const r = await fetch('modelli/omino.bin');
  if (!r.ok) throw new Error('modello non trovato');
  const buf = await r.arrayBuffer();
  const n = new Uint32Array(buf, 0, 1)[0];
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  let o = 4 + n;
  const prendi = (Tipo, q) => { const a = new Tipo(buf, o, q); o += a.byteLength; return a; };
  const v = info.v;
  const pos16 = prendi(Int16Array, v * 4), nor = prendi(Int8Array, v * 4);
  const idx = prendi(Uint8Array, v * 4), pesi = prendi(Uint8Array, v * 4), tri = prendi(Uint16Array, info.i);
  const pos = new Float32Array(v * 3);
  for (let i = 0; i < v; i++) for (let j = 0; j < 3; j++) pos[i * 3 + j] = pos16[i * 4 + j] / 10000;

  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.BufferAttribute(nor, 4, true));
  g.setAttribute('skinIndex', new T.BufferAttribute(idx, 4));
  g.setAttribute('skinWeight', new T.BufferAttribute(pesi, 4, true));
  g.setIndex(new T.BufferAttribute(tri, 1));

  const ossa = {}, lista = info.ossa.map(b => {
    const osso = new T.Bone();
    osso.name = b.n;
    osso.rotation.order = 'ZXY';
    osso.position.fromArray(b.t);
    if (b.p >= 0) { const p = info.ossa[b.p]; osso.position.sub(new T.Vector3().fromArray(p.t)); ossa[p.n].add(osso); }
    ossa[b.n] = osso;
    return osso;
  });
  const mesh = new T.SkinnedMesh(g, materiale);
  mesh.frustumCulled = false;
  mesh.add(lista[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(lista));
  return { mesh, ossa };
}

/* ---------- posa ---------- */
const BRACCIO = 34 * G;          // apertura delle braccia nel modello a riposo
const asseGomito = { L: new T.Vector3(0, Math.sin(BRACCIO), Math.cos(BRACCIO)), R: new T.Vector3(0, -Math.sin(BRACCIO), Math.cos(BRACCIO)) };
const suola = [['foot', -.06, -.08], ['toe', -.015, -.025], ['toe', .068, -.024]];
const tmp = new T.Vector3();

// aria: 0 a terra, 1 in volo; piega: ginocchia flesse prima e dopo il salto
function posa(ossa, fase, velocita, tempo, sguardo, aria = 0, piega = 0) {
  const v = Math.abs(velocita), moto = liscio(0, 1, v), corre = liscio(2.4, 4, v);
  const respiro = Math.sin(tempo * 1.7) * (1 - moto);
  const ang = (nome, f) => lerp(curva(PASSI.cammino[nome], f), curva(PASSI.corsa[nome], f), corre) * moto;
  const onda = Math.cos(fase * 2 * Math.PI); // +1: gamba sinistra avanti

  for (const [l, f, s] of [['L', fase, 1], ['R', fase + .5, -1]]) {
    const avanti = s * onda * moto;  // in volo: gambe raccolte da fermo, aperte in corsa
    const anca = lerp(ang('anca', f) + lerp(0, 4, corre), 30 + avanti * 38, aria) + 48 * piega;
    const ginocchio = lerp(ang('ginocchio', f) + 2 * (1 - moto), 58 - avanti * 12, aria) + 88 * piega;
    const caviglia = lerp(ang('caviglia', f) + 2 * (1 - moto), -24, aria) + 38 * piega;
    ossa['upleg' + l].rotation.set(0, 0, anca * G);
    ossa['leg' + l].rotation.z = -ginocchio * G;
    ossa['foot' + l].rotation.z = caviglia * G;
    // le dita si piegano quando il tallone si stacca
    const spinta = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, ((((f % 1) + 1) % 1) - .3) / .32))));
    ossa['toe' + l].rotation.z = spinta * 28 * moto * (1 - aria) * G;

    const osc = -s * onda * moto;  // il braccio va opposto alla gamba
    const spalla = lerp(osc * lerp(22, 46, corre) - lerp(2, 12, corre) * moto, 75 + osc * 45, aria) - 38 * piega;
    const gomito = lerp(lerp(12, lerp(22 + osc * 12, 92 + osc * 22, corre), moto), 42, aria) + 14 * piega;
    ossa['arm' + l].rotation.set(s * (BRACCIO - lerp(9, 13, corre) * G + respiro * .6 * G), 0, spalla * G);
    ossa['fore' + l].quaternion.setFromAxisAngle(asseGomito[l], gomito * G);
    ossa['hand' + l].rotation.z = 6 * G;
  }
  const giro = onda * moto;
  ossa.hips.rotation.set(0, giro * lerp(5, 9, corre) * G, -lerp(1, 7, corre) * moto * G);
  ossa.spine.rotation.set(0, -giro * lerp(5, 9, corre) * G, -(lerp(1, 5, corre) * moto + respiro * .3 + 16 * piega) * G);
  ossa.chest.rotation.set(0, -giro * lerp(6, 13, corre) * G, -(lerp(1, 5, corre) * moto - respiro * .5 + 16 * piega) * G);
  ossa.neck.rotation.set(0, sguardo.x * .4, (lerp(0, 5, corre) * moto) * G + sguardo.y * .4);
  ossa.head.rotation.set(0, giro * lerp(4, 10, corre) * G + sguardo.x * .6, (lerp(0, 9, corre) * moto) * G + sguardo.y * .6);

  // il piede più basso tocca sempre terra; nella corsa c'è una breve fase di volo
  ossa.hips.position.y = .95;
  ossa.hips.updateWorldMatrix(true, true);
  let min = Infinity;
  for (const l of 'LR') for (const [n, x, y] of suola) min = Math.min(min, tmp.set(x, y, 0).applyMatrix4(ossa[n + l].matrixWorld).y);
  const meta = (((fase % .5) + .5) % .5 - .38) / .12;
  ossa.hips.position.y = lerp(.95 - min + (meta > 0 ? Math.sin(Math.PI * meta) * .05 * corre : 0), .95, aria);
}

/* ---------- luci: riflessi da "studio" sulla plastica lucida ---------- */
function ambiente(renderer) {
  const s = new T.Scene();
  const box = new T.BoxGeometry();
  const pannello = (i, x, y, z, w, h, d) => {
    const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(i, i, i) }));
    m.position.set(x, y, z); m.scale.set(w, h, d); s.add(m);
  };
  const stanza = new T.Mesh(box, new T.MeshBasicMaterial({ color: 0x0b0d12, side: T.BackSide }));
  stanza.scale.setScalar(30); s.add(stanza);
  pannello(14, 2, 9, 4, 5, .2, 3);
  pannello(7, 9, 3, 5, .2, 7, 1.2);
  pannello(3, -9, 4, 3, .2, 7, 2);
  const p = new T.PMREMGenerator(renderer), t = p.fromScene(s, .03).texture;
  p.dispose();
  return t;
}

/* ---------- foto ---------- */
// le foto si compongono da particelle quando entrano nello schermo (tempi in secondi)
const composta = () => V.ritardo + .4 + V.volo;
// valori dell'effetto letti dallo shader, in comune a tutte le foto
const effetto = Object.fromEntries(['ritardo', 'volo', 'dispersione', 'vortice', 'grandezza', 'profondita'].map(k => [k, { value: 0 }]));
const FERMO = matchMedia('(prefers-reduced-motion: reduce)');
const VERT = `varying vec2 u; varying float x;
#ifdef PARTICELLE
uniform float t, lato, ritardo, volo, dispersione, vortice, grandezza, profondita; attribute vec2 centro;
vec3 caso(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973) * 917.); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
#endif
void main(){
  u = uv; vec3 p = position, via = vec3(0.);
#ifdef PARTICELLE
  // ogni tassello parte sparso e piccolo, poi vola al suo posto: prima il lato che entra nello schermo
  vec3 c = caso(centro + 1.7);
  float q = clamp((t - (centro.x * lato + .5) * ritardo - c.x * .4) / volo, 0., 1.), e = 1. - pow(1. - q, 3.), v = 1. - e;
  if (q < 1.) p.xy = centro + (p.xy - centro) * smoothstep(0., .15, q) * mix(grandezza, 1., smoothstep(.6, 1., q));
  float g = c.y * 6.283 + v * vortice;
  via = vec3((vec2(cos(g), sin(g)) * (.32 + c.z) + vec2(.45 * lato, 0.)) * dispersione, profondita * c.x) * v;
#endif
  vec4 w = modelMatrix * vec4(p, 1.); w.xyz += via; x = w.x; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = `uniform sampler2D mappa; uniform float soglia; varying vec2 u; varying float x;
void main(){
  vec3 c = texture2D(mappa, u).rgb;
  float l = dot(c, vec3(.299, .587, .114)), e = fwidth(l) * .7 + .004;
  vec3 bn = vec3(smoothstep(soglia - e, soglia + e, l));
  gl_FragColor = vec4(mix(bn, c, step(x, 0.)), 1.);
}`;

// rettangolo 1x1 diviso in tasselli staccati, circa quadrati; le foto con le stesse proporzioni lo condividono
let tasselli = {};
function particelle(rapporto) {
  const nx = Math.round(V.grana * Math.sqrt(rapporto)), ny = Math.round(V.grana / Math.sqrt(rapporto)), chiave = nx + 'x' + ny;
  if (tasselli[chiave]) return tasselli[chiave];
  const n = nx * ny, pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), centro = new Float32Array(n * 8), indici = new Uint16Array(n * 6);
  for (let i = 0; i < n; i++) {
    const cx = i % nx, cy = Math.floor(i / nx);
    for (let j = 0; j < 4; j++) {
      const a = (cx + (j & 1)) / nx, b = (cy + (j >> 1)) / ny, v = i * 4 + j;
      pos[v * 3] = a - .5; pos[v * 3 + 1] = b - .5;
      uv[v * 2] = a; uv[v * 2 + 1] = b;
      centro[v * 2] = (cx + .5) / nx - .5; centro[v * 2 + 1] = (cy + .5) / ny - .5;
    }
    indici.set([0, 1, 2, 2, 1, 3].map(j => i * 4 + j), i * 6);
  }
  const g = new T.BufferGeometry();
  for (const [nome, dati, passo] of [['position', pos, 3], ['uv', uv, 2], ['centro', centro, 2]]) g.setAttribute(nome, new T.BufferAttribute(dati, passo));
  g.setIndex(new T.BufferAttribute(indici, 1));
  return tasselli[chiave] = g;
}

function creaFoto(dati, scena, anisotropia) {
  const carica = new T.TextureLoader(), piano = new T.PlaneGeometry(1, 1), soglia = (dati.soglia ?? 45) / 100;
  const k = 1 - FONDO / DIST;    // compensa la profondità: a schermo le misure restano quelle impostate
  const foto = dati.foto.filter(f => f.immagine).map((f, i) => {
    const uniforms = { mappa: { value: null }, soglia: { value: soglia }, t: { value: 0 }, lato: { value: 1 }, ...effetto };
    const base = { vertexShader: VERT, fragmentShader: FRAG, transparent: true, uniforms };
    const intera = new T.ShaderMaterial(base), sparsa = new T.ShaderMaterial({ ...base, defines: { PARTICELLE: 1 } });
    sparsa.uniforms = intera.uniforms;
    const mesh = new T.Mesh(piano, intera);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scena.add(mesh);
    const o = { mesh, dati: f, largo: 0, x: 0, nuovo: i > 0 && f.nuovo_gruppo, pronta: false, t: 0, grana: null };
    // t = 0 nascosta, poi particelle, infine la foto intera (molto piu' leggera da disegnare)
    o.componi = (t, lato) => {
      o.t = t;
      if (lato) intera.uniforms.lato.value = lato;
      intera.uniforms.t.value = t;
      const finita = t >= composta();
      mesh.geometry = finita ? piano : o.grana;
      mesh.material = finita ? intera : sparsa;
    };
    const alto = (f.altezza || 45) * 10.8 * PX, cima = (TERRA - (f.alto ?? (i % 2 ? 28 : 8)) * 10.8) * PX;
    o.misura = rapporto => { o.largo = alto * rapporto; mesh.scale.set(o.largo * k, alto * k, 1); };
    o.misura(.8);
    mesh.position.set(0, (cima - alto / 2 - CENTRO) * k + CENTRO, FONDO + (f.livello || 0) * .01);
    mesh.renderOrder = 10 + (f.livello || 0);
    carica.load(url(f.immagine), t => {
      t.minFilter = T.LinearFilter; t.generateMipmaps = false; t.anisotropy = anisotropia;
      intera.uniforms.mappa.value = t; o.pronta = true;
      o.rapporto = t.image.width / t.image.height;
      o.misura(o.rapporto);
      o.grana = particelle(o.rapporto);
      disponi();
    });
    return o;
  });
  const gruppo = { foto, lunghezza: 12, k, disponi,
    // dopo un cambio di grana: nuovi tasselli per tutte le foto
    sgrana() {
      Object.values(tasselli).forEach(g => g.dispose());
      tasselli = {};
      for (const o of foto) if (o.pronta) { o.grana = particelle(o.rapporto); o.componi(0); }
    } };
  function disponi() {
    let x = V.inizio;                 // spazio vuoto prima della prima foto
    foto.forEach((o, i) => {
      if (i) x += o.nuovo ? V.vuoto : (o.dati.distanza ?? -3) * 10.8 * PX;
      o.x = x + o.largo / 2;
      x += o.largo;
    });
    gruppo.lunghezza = x + 5;
  }
  disponi();
  return gruppo;
}

/* ---------- avvio ---------- */
export async function avvia(box, dati) {
  Object.assign(V, await leggi('scena').catch(() => ({})));
  V.colore = dati.colore || '#0650b4';
  V.soglia = dati.soglia ?? 45;
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  let dpr = Math.min(devicePixelRatio, 2);

  const scena = new T.Scene(), camera = new T.PerspectiveCamera(FOV, 1, 1, 60);
  scena.environment = ambiente(renderer);
  const luce = new T.DirectionalLight(0xffffff, 1.6);
  scena.add(luce);
  const plastica = new T.MeshPhysicalMaterial({ clearcoat: 1 });
  const { mesh: omino, ossa } = await caricaModello(plastica);
  omino.renderOrder = 100;
  scena.add(omino);

  const linea = () => {
    const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ toneMapped: false, transparent: true }));
    m.position.z = FONDO + .1;
    m.renderOrder = 50;
    scena.add(m);
    return m;
  };
  const bianca = linea(), arancio = linea();
  const foto = creaFoto(dati, scena, renderer.capabilities.getMaxAnisotropy());

  box.replaceChildren(renderer.domElement);

  /* dimensioni */
  let mezza = 5, schermo = 4.7, ritmo = 1;
  const ridimensiona = () => {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.zoom = V.zoom;
    camera.setViewOffset(w, h, 0, -h * V.abbassa, w, h); // aggiorna anche la proiezione
    schermo = ALTEZZA / 2 * camera.aspect / V.zoom;
    ritmo = Math.min(1.5, Math.max(1, 3.5 / schermo));  // schermi stretti: le foto si compongono piu' in fretta
    mezza = schermo * 1.1 + .3;
    // arancio dietro l'omino, bianca davanti: sempre piena fino al bordo
    for (const [m, s] of [[arancio, -1], [bianca, 1]]) { m.scale.x = mezza * 1.3; m.position.x = s * mezza * .65; }
  };

  // porta nella scena i valori di V
  function applica(quale) {
    renderer.toneMappingExposure = V.esposizione;
    plastica.color.set(V.colore);
    plastica.roughness = V.ruvidita; plastica.metalness = V.metallo;
    plastica.clearcoat = V.lucido; plastica.clearcoatRoughness = V.lucidoRuvido;
    omino.scale.setScalar(V.scala);
    luce.intensity = V.luce; luce.position.set(V.luceX, V.luceY, V.luceZ);
    scena.environmentIntensity = V.riflessi;
    arancio.material.color.set(V.lineaDietro); bianca.material.color.set(V.lineaDavanti);
    for (const m of [arancio, bianca]) { m.scale.y = V.lineaSpessore * PX; m.position.y = V.lineaAltezza * PX; }
    for (const k in effetto) effetto[k].value = V[k];
    for (const o of foto.foto) o.mesh.material.uniforms.soglia.value = V.soglia / 100;
    if (quale === 'grana') foto.sgrana();
    if (quale === 'inizio' || quale === 'vuoto') foto.disponi();
    ridimensiona();
  }
  applica();

  new ResizeObserver(() => { ridimensiona(); if (!attivo) disegna(0); }).observe(box);

  /* comandi: tastiera, mouse, dito */
  const tasti = new Set();
  let dito = 0, auto = 0, rallenta = 1, attivo = false, visibile = 0;
  const puntatore = { x: 0, y: 0 };
  const DIREZIONE = { ArrowRight: 1, ArrowLeft: -1 };
  const direzione = () => dito || (tasti.size ? DIREZIONE[[...tasti].at(-1)] : auto);

  addEventListener('keydown', e => {
    if (e.target.closest?.('.debug')) return;             // le frecce regolano i cursori del pannello
    const spazio = e.code === 'Space';
    if (!(spazio || e.code in DIREZIONE) || visibile < .5 || e.metaKey || e.ctrlKey || e.altKey) return;
    if (spazio && e.target.closest?.('a, button, input, textarea')) return;
    e.preventDefault();
    if (spazio) { if (!e.repeat) salta(); return; }
    tasti.add(e.code);
    suono();
  });
  addEventListener('keyup', e => { tasti.delete(e.code); suono(); });
  const rilascia = () => { dito = 0; tasti.clear(); suono(); };
  addEventListener('blur', rilascia);
  document.addEventListener('visibilitychange', () => document.hidden && rilascia());

  const lato = e => { const r = box.getBoundingClientRect(); return e.clientX - r.left < r.width * .4 ? -1 : 1; };
  box.addEventListener('pointerdown', e => {
    if (e.button) return;
    dito = lato(e);
    box.setPointerCapture(e.pointerId);
    suono();
  });
  box.addEventListener('pointermove', e => {
    if (dito) dito = lato(e);
    if (e.pointerType !== 'mouse') return;
    const r = box.getBoundingClientRect();
    puntatore.x = (e.clientX - r.left) / r.width * 2 - 1;
    puntatore.y = (e.clientY - r.top) / r.height * 2 - 1;
  }, { passive: true });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(t, () => { dito = 0; suono(); });
  box.addEventListener('contextmenu', e => e.preventDefault());

  /* salto: si piega un attimo, stacca, e ammortizza quando atterra */
  let quota = 0, spinta = 0, carica = 0, atterra = 0, piega = 0, ancora = false;
  function salta() {
    if (quota > 0) ancora = spinta < 0;   // premuto mentre scende: risalta appena tocca terra
    else if (!carica) carica = .09;
  }
  function muoviSalto(dt) {
    if (carica > 0 && (carica = Math.max(0, carica - dt)) === 0) { spinta = Math.sqrt(2 * V.gravita * V.salto); quota = .0001; }
    if (quota > 0) {
      quota += spinta * dt - V.gravita * dt * dt / 2;
      spinta -= V.gravita * dt;
      if (quota <= 0) { quota = 0; atterra = .1; if (ancora) { ancora = false; carica = .09; } }
    }
    atterra = Math.max(0, atterra - dt);
    const fermo = 1 - .55 * liscio(0, V.cammino, Math.abs(velocita));  // in movimento si piega meno
    piega = smorza(piega, carica || atterra ? fermo : 0, carica || atterra ? 16 : 11, dt);
    omino.position.y = quota;
    return liscio(0, Math.min(.35, V.salto * .6), quota);
  }

  /* musica: si scarica solo alla prima corsa */
  const musica = new Audio();
  musica.loop = true; musica.preload = 'none';
  let volume = 0;
  function suono() {
    const va = direzione() !== 0;
    box.parentElement.classList.toggle('in-corsa', va);
    if (!va || !dati.musica) return;
    if (!musica.src) musica.src = url(dati.musica);
    if (musica.paused) musica.play().catch(() => {});
  }

  // Sui telefoni l'audio si sblocca solo quando il dito si alza: lo prepariamo al primo tocco
  box.addEventListener('touchend', () => {
    if (!dati.musica || !musica.paused) return;
    if (!musica.src) musica.src = url(dati.musica);
    musica.play().then(() => direzione() || musica.pause()).catch(() => {});
  }, { once: true });

  /* pannello di debug: tasto D */
  let pannello;
  addEventListener('keydown', async e => {
    if (e.key.toLowerCase() !== 'd' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.matches?.('textarea, input[type=text]')) return;
    if (pannello) { (await pannello).alterna(visibile >= .25); return; }
    if (visibile < .25) return;
    pannello = import('./debug.js').then(m => m.creaPannello(box.parentElement, V, {
      applica,
      corri(d) { auto = d; suono(); },
      rallenta(f) { rallenta = f; },
      ricomponi() { for (const o of foto.foto) if (o.t) o.componi(0); },
      stato: () => ({ velocita, strada: foto.lunghezza ? ((strada % foto.lunghezza) + foto.lunghezza) % foto.lunghezza : 0, lunghezza: foto.lunghezza, dpr, triangoli: renderer.info.render.triangles, chiamate: renderer.info.render.calls }),
    }));
    pannello.catch(err => { console.error(err); pannello = null; });
  });

  /* ciclo */
  let strada = 0, velocita = 0, fase = .12, tempo = 0, verso = 1, precedente = 0, lento = 0;
  const cam = { x: 0, y: 0 }, sguardo = { x: 0, y: 0 };

  function disegna(dt) {
    tempo += dt;
    const dir = direzione(), L = foto.lunghezza;
    let vicino = false;
    for (const o of foto.foto) {
      const dietro = mezza + o.largo;
      let r = (((o.x - strada) % L) + L) % L;
      if (r > L - dietro) r -= L;
      o.mesh.position.x = r * foto.k;
      const fuori = Math.abs(r) - o.largo / 2 - schermo;   // < 0: almeno un bordo e' nello schermo
      if (o.pronta) {
        if (fuori > .9) { if (o.t) o.componi(0); }          // uscita: la prossima volta si ricompone
        else if (o.t || fuori < .15) { if (o.t < composta()) o.componi(FERMO.matches ? composta() : o.t + dt * ritmo, o.t ? 0 : Math.sign(r)); }
      }
      o.mesh.visible = o.t > 0;
      const bordo = r * (dir || 1);
      if (bordo - o.largo / 2 < 3 && bordo + o.largo / 2 > -.2) vicino = true;
    }
    // davanti alle foto cammina, nei tratti vuoti corre
    velocita = smorza(velocita, dir * (vicino ? V.cammino : V.corsa), dir ? V.accelerazione : V.frenata, dt);
    if (Math.abs(velocita) < .01 && !dir) velocita = 0;
    strada += velocita * dt;
    const v = Math.abs(velocita), aria = muoviSalto(dt);
    fase = (fase + v * dt * (1 - .8 * aria) / lerp(V.passoCammino, V.passoCorsa, liscio(1.6, 4.6, v))) % 1;

    if (dir) verso = dir;
    omino.rotation.y = smorza(omino.rotation.y, verso > 0 ? 0 : Math.PI, V.girata, dt);
    sguardo.x = smorza(sguardo.x, -puntatore.x * verso * .12 - .25 * Math.max(0, 1 - v) * verso * (puntatore.x || puntatore.y ? 1 : 0), 4, dt);
    sguardo.y = smorza(sguardo.y, -puntatore.y * .22, 4, dt);
    posa(ossa, fase, velocita, tempo, sguardo, aria, piega);

    // leggera parallasse con il mouse
    cam.x = smorza(cam.x, puntatore.x * V.parallasse * G, 3, dt);
    cam.y = smorza(cam.y, -puntatore.y * V.parallasse * .36 * G, 3, dt);
    camera.position.set(Math.sin(cam.x) * DIST, CENTRO + Math.sin(cam.y) * DIST, Math.cos(cam.x) * DIST);
    camera.lookAt(0, CENTRO, 0);

    volume = smorza(volume, dir ? 1 : 0, dir ? 3 : 6, dt);
    musica.volume = Math.min(1, volume * V.volume);
    if (!dir && volume < .02 && !musica.paused) musica.pause();
    renderer.render(scena, camera);
  }
  function ciclo(t) {
    if (!attivo) return;
    const dt = Math.min(.05, (t - precedente) / 1000 || 0);
    precedente = t;
    disegna(dt * rallenta);
    // se il dispositivo fatica, riduce la risoluzione invece di andare a scatti
    lento = dt > .036 ? lento + 1 : Math.max(0, lento - .5);
    if (lento > 40 && dpr > 1) { dpr = Math.max(1, dpr * .75); lento = 0; ridimensiona(); }
    requestAnimationFrame(ciclo);
  }
  new IntersectionObserver(([e]) => {
    visibile = e.intersectionRatio;
    const prima = attivo;
    attivo = e.isIntersecting;
    if (!attivo) { rilascia(); musica.pause(); volume = 0; }
    else if (!prima) { precedente = performance.now(); requestAnimationFrame(ciclo); }
    if (visibile < .5 && direzione()) rilascia();
  }, { threshold: [0, .25, .5, .75] }).observe(box);
  ridimensiona();
  disegna(0);
}
