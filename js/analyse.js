// Analyse : son, synchro, paroles, transfert des temps de Whisper, propositions d'extraits.

// ---------- son ----------
export async function decoderAudio(fichier, onProgres) {
  // Petits fichiers : décodage direct. Gros fichiers : lecture en temps réel (évite de saturer la mémoire de l'iPhone).
  if (fichier.size < 300 * 1024 * 1024) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const buf = await ctx.decodeAudioData(await fichier.arrayBuffer());
      ctx.close();
      return await mono16k(buf);
    } catch (e) { console.warn("décodage direct impossible, lecture en temps réel", e); }
  }
  return await captureTempsReel(fichier, onProgres);
}

async function mono16k(buf) {
  const sr = 16000, n = Math.ceil(buf.duration * sr);
  const off = new OfflineAudioContext(1, n, sr);
  const src = off.createBufferSource();
  src.buffer = buf; src.connect(off.destination); src.start();
  const r = await off.startRendering();
  return { donnees: r.getChannelData(0), sr, duree: buf.duration };
}

async function captureTempsReel(fichier, onProgres) {
  const el = document.createElement("video");
  el.playsInline = true; el.src = URL.createObjectURL(fichier);
  await new Promise((ok, ko) => { el.onloadedmetadata = ok; el.onerror = () => ko(new Error("Fichier illisible")); });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  await ctx.resume();
  const src = ctx.createMediaElementSource(el);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const muet = ctx.createGain(); muet.gain.value = 0;
  const morceaux = [];
  proc.onaudioprocess = e => { if (!el.paused) morceaux.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  src.connect(proc); proc.connect(muet); muet.connect(ctx.destination);
  await el.play();
  await new Promise(ok => {
    el.ontimeupdate = () => onProgres && onProgres(el.currentTime / el.duration);
    el.onended = ok;
  });
  const total = morceaux.reduce((a, m) => a + m.length, 0);
  const tout = new Float32Array(total); let o = 0;
  for (const m of morceaux) { tout.set(m, o); o += m.length; }
  const buf = ctx.createBuffer(1, total, ctx.sampleRate); buf.copyToChannel(tout, 0);
  ctx.close(); URL.revokeObjectURL(el.src);
  return await mono16k(buf);
}

export function energie(x, sr, pas = 0.25) {
  const n = Math.floor(sr * pas), out = [];
  for (let i = 0; i + n <= x.length; i += n) {
    let s = 0; for (let k = i; k < i + n; k++) s += x[k] * x[k];
    out.push(+(10 * Math.log10(s / n + 1e-10)).toFixed(2));
  }
  return out;
}

function enveloppe(x, sr, hop = 0.01) {
  const n = Math.floor(sr * hop), f = Math.floor(x.length / n), e = new Float32Array(f);
  for (let i = 0; i < f; i++) { let s = 0; for (let k = i * n; k < (i + 1) * n; k++) s += x[k] * x[k]; e[i] = Math.log(Math.sqrt(s / n) + 1e-9); }
  const d = new Float32Array(f); let m = 0;
  for (let i = 1; i < f; i++) { d[i] = Math.max(0, e[i] - e[i - 1]); m += d[i]; }
  m /= f; let v = 0; for (let i = 0; i < f; i++) v += (d[i] - m) ** 2; v = Math.sqrt(v / f) || 1;
  for (let i = 0; i < f; i++) d[i] = (d[i] - m) / v;
  return d;
}

// Décalage D (s) tel que : temps dans le son master = temps dans la vidéo + D
export function calculerDecalage(camera, master, sr, maxDecalage = 60) {
  const hop = 0.01, a = enveloppe(master, sr, hop), b = enveloppe(camera, sr, hop);
  const max = Math.round(maxDecalage / hop);
  const recouvrementMin = Math.max(500, Math.floor(0.4 * Math.min(a.length, b.length)));
  let meilleur = 0, score = -Infinity, scores = [];
  for (let k = -max; k <= max; k++) {
    let s = 0;
    const i0 = Math.max(0, k), i1 = Math.min(a.length, b.length + k);
    if (i1 - i0 < recouvrementMin) continue;
    for (let i = i0; i < i1; i++) s += a[i] * b[i - k];
    s /= Math.max(1, i1 - i0);
    scores.push(Math.abs(s));
    if (s > score) { score = s; meilleur = k; }
  }
  scores.sort((x, y) => x - y);
  const med = scores[scores.length >> 1] || 1e-9;
  return { decalage: +(meilleur * hop).toFixed(3), confiance: +(score / med).toFixed(1) };
}

// ---------- paroles ----------
export function normaliser(m) {
  return m.toLowerCase().replace(/[’`]/g, "'").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}']/gu, "");
}

export function decouper(texte) {
  const lignes = [], mots = [];
  let strophe = true;
  for (let brute of texte.replace(/\r/g, "").split("\n")) {
    brute = brute.trim();
    if (!brute) { strophe = true; continue; }
    const idx = lignes.length, premier = mots.length;
    for (const m of brute.split(/\s+/)) mots.push({ m, ligne: idx, debut: null, fin: null });
    lignes.push({ texte: brute, premier, dernier: mots.length - 1, strophe });
    strophe = false;
  }
  return { lignes, mots };
}

function similarite(a, b) {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const n = a.length, m = b.length;
  let prec = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cour = [i];
    for (let j = 1; j <= m; j++) cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prec = cour;
  }
  return 1 - prec[m] / Math.max(n, m);
}

// Aligne nos mots (paroles écrites) avec les mots entendus par Whisper (Needleman-Wunsch souple)
export function transfererTemps(mots, entendus) {
  const A = mots.map(m => normaliser(m.m)), B = entendus.map(e => normaliser(e.texte));
  const n = A.length, m = B.length, TROU = -0.4;
  const S = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
  const D = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1)); // 1 diag, 2 haut, 3 gauche
  for (let i = 1; i <= n; i++) { S[i][0] = i * TROU; D[i][0] = 2; }
  for (let j = 1; j <= m; j++) { S[0][j] = j * TROU; D[0][j] = 3; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const sim = similarite(A[i - 1], B[j - 1]);
    const diag = S[i - 1][j - 1] + (sim >= 0.6 ? sim : sim - 0.8);
    const haut = S[i - 1][j] + TROU, gauche = S[i][j - 1] + TROU;
    if (diag >= haut && diag >= gauche) { S[i][j] = diag; D[i][j] = 1; }
    else if (haut >= gauche) { S[i][j] = haut; D[i][j] = 2; }
    else { S[i][j] = gauche; D[i][j] = 3; }
  }
  let i = n, j = m;
  mots.forEach(w => { w.debut = null; w.fin = null; delete w.estime; });
  while (i > 0 && j > 0) {
    if (D[i][j] === 1) {
      if (similarite(A[i - 1], B[j - 1]) >= 0.6) { mots[i - 1].debut = entendus[j - 1].debut; mots[i - 1].fin = entendus[j - 1].fin; }
      i--; j--;
    } else if (D[i][j] === 2) i--; else j--;
  }
  combler(mots);
}

export function combler(mots) {
  const n = mots.length;
  let i = 0;
  while (i < n) {
    if (mots[i].debut != null) { i++; continue; }
    let j = i; while (j < n && mots[j].debut == null) j++;
    let avant = i > 0 ? mots[i - 1].fin : (j < n ? mots[j].debut - 0.3 * (j - i) : 0);
    const apres = j < n ? mots[j].debut : avant + 0.3 * (j - i);
    avant = Math.max(0, avant);
    const pas = Math.max(0.05, (apres - avant) / (j - i));
    for (let k = i; k < j; k++) { mots[k].debut = +(avant + pas * (k - i)).toFixed(3); mots[k].fin = +(avant + pas * (k - i + 1)).toFixed(3); mots[k].estime = true; }
    i = j;
  }
  for (let k = 0; k < n - 1; k++) {
    if (mots[k].fin > mots[k + 1].debut) mots[k].fin = mots[k + 1].debut;
    if (mots[k].fin <= mots[k].debut) mots[k].fin = +(mots[k].debut + 0.05).toFixed(3);
  }
}

// ---------- extraits ----------
const moy = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const ecart = a => { const m = moy(a); return Math.sqrt(moy(a.map(x => (x - m) ** 2))) || 1; };

export function proposer(lignes, mots, en, { nombre = 6, dmin = 15, dmax = 30, cible = 22, pas = 0.25 } = {}) {
  if (!lignes.length) return [];
  const total = mots[mots.length - 1].fin + 1, eM = moy(en), eS = ecart(en), densG = mots.length / Math.max(1, total);
  const cle = l => l.texte.split(/\s+/).map(normaliser).join(" ");
  const compte = {}; lignes.forEach(l => compte[cle(l)] = (compte[cle(l)] || 0) + 1);
  const rep = lignes.map(l => compte[cle(l)] > 1);
  const cands = [];
  lignes.forEach((li, i) => {
    const debut = Math.max(0, mots[li.premier].debut - 0.25);
    for (let j = i; j < lignes.length; j++) {
      const lj = lignes[j];
      let fin = mots[lj.dernier].fin + 0.5;
      if (j + 1 < lignes.length) fin = Math.min(fin, mots[lignes[j + 1].premier].debut - 0.05);
      const d = fin - debut;
      if (d < dmin) continue;
      if (d > dmax) break;
      const ws = mots.slice(li.premier, lj.dernier + 1);
      let score = 0; const raisons = [];
      if (en.length) {
        const seg = en.slice(Math.floor(debut / pas), Math.max(Math.floor(debut / pas) + 1, Math.floor(fin / pas)));
        const ez = (moy(seg.length ? seg : [eM]) - eM) / eS; score += 0.8 * ez;
        if (ez > 0.5) raisons.push("son plus intense");
      }
      const dz = (ws.length / d - densG) / Math.max(0.5, densG * 0.35); score += 0.5 * dz;
      if (dz > 0.8) raisons.push("débit rapide"); else if (dz < -0.8) raisons.push("passage posé");
      if (li.strophe) { score += 0.6; raisons.push("début de couplet"); }
      if (j + 1 >= lignes.length || lignes[j + 1].strophe) { score += 0.6; raisons.push("fin de couplet"); }
      const r = rep.slice(i, j + 1).filter(Boolean).length;
      if (r) { score += Math.min(0.6, 0.3 * r); raisons.push("phrase qui revient"); }
      let trou = 0; for (let k = 0; k < ws.length - 1; k++) trou = Math.max(trou, ws[k + 1].debut - ws[k].fin);
      if (trou > 2.5) { score -= 1; raisons.push("blanc de plus de 2 s"); }
      score -= 1.5 * ws.filter(w => w.estime).length / ws.length;
      score -= Math.abs(d - cible) / 15;
      cands.push({ debut: +debut.toFixed(2), fin: +fin.toFixed(2), score, raisons });
    }
  });
  if (!cands.length) return [];
  const tri = [...cands].sort((a, b) => b.score - a.score), choisis = [];
  for (const c of tri) {
    if (choisis.every(x => c.fin <= x.debut || c.debut >= x.fin)) choisis.push(c);
    if (choisis.length >= nombre) break;
  }
  const smin = Math.min(...cands.map(c => c.score)), smax = Math.max(...cands.map(c => c.score));
  return choisis.sort((a, b) => a.debut - b.debut).map((c, k) => ({
    id: String(k + 1), debut: c.debut, fin: c.fin,
    note: Math.round(100 * (c.score - smin) / ((smax - smin) || 1)),
    raisons: c.raisons.length ? c.raisons : ["passage équilibré"], accroches: [], accroche: "",
  }));
}

// Extrait unique couvrant toute la vidéo (vidéos déjà courtes)
export function extraitEntier(mots, duree) {
  const d = Math.max(0, (mots[0]?.debut ?? 0.3) - 0.3);
  return { id: "1", debut: +d.toFixed(2), fin: +Math.min(duree, (mots.at(-1)?.fin ?? duree) + 0.6).toFixed(2), note: 100, raisons: ["vidéo entière"], accroches: [], accroche: "" };
}
