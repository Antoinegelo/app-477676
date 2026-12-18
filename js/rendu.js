// Rendu : paroles animées et accroche dessinées sur un canvas, puis enregistrement en MP4.
import { FORMATS } from "./modeles.js";

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function rangs(textes, maxCar) {
  const out = []; let cour = [], long = 0;
  textes.forEach((m, i) => {
    let ajout = m.length + (cour.length ? 1 : 0);
    if (cour.length && long + ajout > maxCar) { out.push(cour); cour = []; long = 0; ajout = m.length; }
    cour.push(i); long += ajout;
  });
  if (cour.length) out.push(cour);
  return out;
}

// Prépare la mise en page une fois pour tout l'extrait
export function preparer(ctx, mots, debut, fin, W, H, modele, accroche) {
  const p = modele.paroles, a = modele.accroche || {}, base = Math.min(W, H), duree = fin - debut;
  const clip = mots.filter(m => m.debut >= debut - 0.1 && m.debut < fin).map(m => ({
    ...m, d: Math.max(0, m.debut - debut), f: Math.min(duree, m.fin - debut), m: p.majuscules ? m.m.toUpperCase() : m.m,
  }));
  const taille = p.taille * base;
  ctx.font = `${taille}px "${p.police}"`;
  const espace = ctx.measureText(" ").width, hLigne = taille * 1.18;
  const tenue = p.tenue ?? 0.6;
  const groupes = [];
  let i = 0;
  while (i < clip.length) {
    let j = i; while (j < clip.length && clip[j].ligne === clip[i].ligne) j++;
    const r = rangs(clip.slice(i, j).map(c => c.m), p.max_caracteres || 20).map(x => x.map(k => k + i));
    for (let g = 0; g < r.length; g += (p.lignes_max || 2)) groupes.push({ rangs: r.slice(g, g + (p.lignes_max || 2)) });
    i = j;
  }
  groupes.forEach((g, gi) => {
    const idx = g.rangs.flat();
    g.idx = idx; g.deb = clip[idx[0]].d;
    const finMots = clip[idx.at(-1)].f;
    const suivant = gi + 1 < groupes.length ? clip[groupes[gi + 1].rangs[0][0]].d : duree;
    g.fin = Math.min(duree, suivant - finMots > tenue ? Math.min(suivant, finMots + tenue) : suivant);
    // positions des mots (mise en page fixe, centrée)
    const y0 = H * (p.position_y ?? 0.7) - (g.rangs.length - 1) * hLigne / 2;
    g.pos = {};
    g.rangs.forEach((r, ri) => {
      const larg = r.map(k => ctx.measureText(clip[k].m).width);
      const total = larg.reduce((x, y) => x + y, 0) + espace * (r.length - 1);
      let x = W / 2 - total / 2;
      r.forEach((k, n) => { g.pos[k] = { x, y: y0 + ri * hLigne, w: larg[n] }; x += larg[n] + espace; });
    });
  });
  // accroche
  let acc = null;
  if (accroche && a.active !== false) {
    const t = a.majuscules ? accroche.toUpperCase() : accroche, ms = t.split(/\s+/);
    acc = { lignes: rangs(ms, a.max_caracteres || 24).map(r => r.map(k => ms[k]).join(" ")), fin: a.duree ? Math.min(duree, a.duree) : duree };
  }
  return { clip, groupes, acc, W, H, base, taille, duree, modele };
}

function texte(ctx, t, x, y, couleur, contourCouleur, contour, ombre, alpha) {
  if (alpha <= 0) return;
  ctx.globalAlpha = alpha;
  if (ombre > 0) { ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowOffsetX = ombre; ctx.shadowOffsetY = ombre; ctx.shadowBlur = ombre; }
  if (contour > 0) { ctx.lineWidth = contour * 2; ctx.strokeStyle = contourCouleur; ctx.lineJoin = "round"; ctx.strokeText(t, x, y); }
  ctx.shadowColor = "transparent";
  ctx.fillStyle = couleur; ctx.fillText(t, x, y);
  ctx.globalAlpha = 1;
}

// Dessine les textes à l'instant t (secondes depuis le début de l'extrait)
export function dessiner(ctx, L, t) {
  const { modele, base, taille, W, H } = L, p = modele.paroles, a = modele.accroche || {};
  ctx.textBaseline = "middle"; ctx.textAlign = "left";
  const contour = (p.contour || 0) * base, ombre = (p.ombre || 0) * base;
  const fondu = (p.fondu_ms ?? 90) / 1000, anim = p.animation || "mot-par-mot";

  if (L.acc && t < L.acc.fin) {
    const at = a.taille * base, alpha = clamp(t / 0.25, 0, 1) * clamp((L.acc.fin - t) / 0.3, 0, 1);
    ctx.font = `${at}px "${a.police}"`; ctx.textAlign = "center";
    const y0 = H * (a.position_y ?? 0.16) - (L.acc.lignes.length - 1) * at * 0.6;
    L.acc.lignes.forEach((l, i) => {
      const y = y0 + i * at * 1.2;
      if ((a.fond_opacite || 0) > 0) {
        const w = ctx.measureText(l).width, pad = base * 0.018;
        ctx.globalAlpha = alpha * a.fond_opacite; ctx.fillStyle = a.fond || "#000";
        ctx.fillRect(W / 2 - w / 2 - pad, y - at * 0.6 - pad / 2, w + pad * 2, at * 1.2 + pad);
        texte(ctx, l, W / 2, y, a.couleur, "#000", 0, 0, alpha);
      } else texte(ctx, l, W / 2, y, a.couleur, a.contour_couleur || "#000", (a.contour || 0.002) * base, (a.ombre || 0.002) * base, alpha);
    });
    ctx.textAlign = "left";
  }

  ctx.font = `${taille}px "${p.police}"`;
  if (anim === "mot-unique") {
    const c = L.clip; const tenue = p.tenue ?? 0.6;
    for (let i = 0; i < c.length; i++) {
      let fin = i + 1 < c.length ? c[i + 1].d : Math.min(L.duree, c[i].f + tenue);
      if (i + 1 < c.length && c[i + 1].d - c[i].f > tenue) fin = c[i].f + tenue;
      fin = Math.max(fin, c[i].d + 0.12);
      if (t >= c[i].d && t < fin) {
        const k = t - c[i].d, s = p.zoom !== false ? 1 + 0.25 * (1 - clamp(k / 0.11, 0, 1)) : 1;
        ctx.save(); ctx.translate(W / 2, H * (p.position_y ?? 0.7)); ctx.scale(s, s); ctx.textAlign = "center";
        texte(ctx, c[i].m, 0, 0, p.couleur, p.contour_couleur || "#000", contour, ombre, p.zoom !== false ? 1 : clamp(k / fondu, 0, 1));
        ctx.restore();
      }
    }
    return;
  }
  const g = L.groupes.find(g => t >= g.deb && t < g.fin);
  if (!g) return;
  const sortie = clamp((g.fin - t) / 0.12, 0, 1);
  const entree = clamp((t - g.deb) / Math.max(fondu, 0.001), 0, 1);
  for (let n = 0; n < g.idx.length; n++) {
    const k = g.idx[n], m = L.clip[k], pos = g.pos[k];
    const suiv = n + 1 < g.idx.length ? L.clip[g.idx[n + 1]].d : g.fin;
    let couleur = p.couleur, alpha = 1;
    if (anim === "mot-par-mot") alpha = n === 0 ? clamp((t - g.deb) / Math.max(fondu, 0.001), 0, 1) : clamp((t - m.d) / Math.max(fondu, 0.001), 0, 1);
    else if (anim === "karaoke") {
      alpha = entree;
      if (t >= m.d && t < suiv) couleur = p.couleur_active || p.couleur;
      else if (t < m.d && n > 0) alpha *= 0.44;
      else if (n === 0 && t < m.d) couleur = p.couleur_active || p.couleur;
    } else alpha = entree; // ligne
    texte(ctx, m.m, pos.x, pos.y, couleur, p.contour_couleur || "#000", contour, ombre, alpha * sortie);
  }
}

// Dessine l'image vidéo recadrée (cover) + assombrissement
export function dessinerImage(ctx, video, W, H, cadrageX = 0.5, assombrir = 0) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (vw && vh) {
    const s = Math.max(W / vw, H / vh), dw = vw * s, dh = vh * s;
    ctx.drawImage(video, (W - dw) * cadrageX, (H - dh) / 2, dw, dh);
  } else { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); }
  if (assombrir > 0) { ctx.fillStyle = `rgba(0,0,0,${assombrir})`; ctx.fillRect(0, 0, W, H); }
}

export function dimensions(format, qualite) {
  const [W, H] = FORMATS[format] || FORMATS["9:16"];
  if (qualite === "720") { const s = 720 / Math.min(W, H); return [Math.round(W * s / 2) * 2, Math.round(H * s / 2) * 2]; }
  return [W, H];
}

const attendre = (el, ev) => new Promise(ok => el.addEventListener(ev, ok, { once: true }));
async function aller(el, t) { if (Math.abs(el.currentTime - t) < 0.01) return; el.currentTime = t; await attendre(el, "seeked"); }

function typeMime() {
  for (const t of ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"])
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(t)) return t;
  throw new Error("Ce navigateur ne sait pas enregistrer de vidéo (MediaRecorder).");
}

// Export en temps réel : la vidéo est lue et redessinée, le canvas est enregistré.
// media = { video: HTMLVideoElement, audio: HTMLAudioElement|null, ctxAudio: AudioContext, sourceAudio: MediaElementAudioSourceNode }
export async function enregistrer({ media, mots, extrait, modele, format, qualite, decalage, canvas, onProgres, apercuSeul }) {
  const [W, H] = dimensions(format, qualite);
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const L = preparer(ctx, mots, extrait.debut, extrait.fin, W, H, modele, extrait.accroche);
  const v = media.video, horloge = media.audio || v;
  const debutVideo = extrait.debut - (media.audio ? decalage : 0);
  if (debutVideo < 0) throw new Error("Cet extrait commence avant le début de la vidéo.");
  const cx = extrait.cadrage_x ?? modele.video?.cadrage_x ?? 0.5, sombre = modele.video?.assombrir || 0;

  v.pause(); if (media.audio) media.audio.pause();
  await aller(v, debutVideo); if (media.audio) await aller(media.audio, extrait.debut);
  dessinerImage(ctx, v, W, H, cx, sombre); dessiner(ctx, L, 0);

  let rec = null, morceaux = [];
  if (!apercuSeul) {
    const flux = canvas.captureStream(30);
    const dest = media.ctxAudio.createMediaStreamDestination();
    media.sourceAudio.connect(dest);
    flux.addTrack(dest.stream.getAudioTracks()[0]);
    const mime = typeMime();
    rec = new MediaRecorder(flux, { mimeType: mime, videoBitsPerSecond: qualite === "720" ? 6e6 : 12e6, audioBitsPerSecond: 192000 });
    rec.ondataavailable = e => e.data.size && morceaux.push(e.data);
    rec.mime = mime;
    rec._dest = dest;
  }
  media.sourceAudio.connect(media.ctxAudio.destination);

  let verrou = null;
  try { verrou = await navigator.wakeLock?.request("screen"); } catch { }
  await media.ctxAudio.resume();
  const t0 = extrait.debut, duree = extrait.fin - extrait.debut;
  if (rec) rec.start(250);
  await Promise.all([v.play(), media.audio ? media.audio.play() : null]);

  await new Promise(ok => {
    const image = () => {
      const t = media.audio ? horloge.currentTime - t0 : horloge.currentTime - debutVideo;
      if (media.audio && Math.abs((v.currentTime + decalage) - horloge.currentTime) > 0.15) v.currentTime = horloge.currentTime - decalage;
      dessinerImage(ctx, v, W, H, cx, sombre);
      dessiner(ctx, L, t);
      onProgres && onProgres(clamp(t / duree, 0, 1));
      if (t >= duree || horloge.ended) return ok();
      requestAnimationFrame(image);
    };
    requestAnimationFrame(image);
  });
  v.pause(); if (media.audio) media.audio.pause();
  try { verrou && verrou.release(); } catch { }
  if (!rec) { media.sourceAudio.disconnect(); return null; }
  const fini = attendre(rec, "stop");
  rec.stop(); await fini;
  media.sourceAudio.disconnect();
  return new Blob(morceaux, { type: rec.mime.split(";")[0] });
}
