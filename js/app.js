// Studio Extraits — version iPhone (appli web autonome)
import { MODELES_DEFAUT, POLICES, FORMATS } from "./modeles.js";
import * as A from "./analyse.js";
import * as R from "./rendu.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = s => { s = Math.max(0, s || 0); return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`; };
const DUREE_MAX = 240;

const PROFIL_DEFAUT = "Artiste indépendant francophone. Univers émotionnel, introspectif, poétique et spirituel, fait de contradictions (lumière et ombre, froid et chaud). Valeurs : authenticité, transparence, proximité, vulnérabilité assumée. Pas de putaclic, pas de fausse urgence, pas de culpabilisation.";
const etat = {
  projet: null, fichiers: {}, urls: {}, motChoisi: null, corrections: [],
  modeles: JSON.parse(localStorage.getItem("modeles") || "null") || structuredClone(MODELES_DEFAUT),
  reglages: Object.assign({ whisper: "onnx-community/whisper-base_timestamped", qualite: "1080", profil: PROFIL_DEFAUT }, JSON.parse(localStorage.getItem("reglages") || "{}")),
};

// Toute erreur imprévue s'affiche (utile pour me l'envoyer en capture d'écran)
window.addEventListener("error", e => toast("Erreur : " + (e.message || e.error), true));
window.addEventListener("unhandledrejection", e => toast("Erreur : " + (e.reason?.message || e.reason), true));

// ---------- stockage (IndexedDB : projets + fichiers) ----------
const db = new Promise((ok, ko) => {
  const r = indexedDB.open("studio-extraits", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("projets"); r.result.createObjectStore("fichiers"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
async function idb(magasin, mode, fn) {
  const d = await db;
  return new Promise((ok, ko) => {
    const tx = d.transaction(magasin, mode), req = fn(tx.objectStore(magasin));
    tx.oncomplete = () => ok(req?.result); tx.onerror = () => ko(tx.error); tx.onabort = () => ko(tx.error);
  });
}
const lireIDB = (m, k) => idb(m, "readonly", s => s.get(k));
const ecrireIDB = (m, k, v) => idb(m, "readwrite", s => s.put(v, k));
const supprIDB = (m, k) => idb(m, "readwrite", s => s.delete(k));
const clesIDB = m => idb(m, "readonly", s => s.getAllKeys());
async function sauver() { if (etat.projet) await ecrireIDB("projets", etat.projet.id, etat.projet); }
let minuterie; const sauverPlusTard = () => { clearTimeout(minuterie); minuterie = setTimeout(sauver, 800); };

// ---------- interface générale ----------
function toast(msg, erreur = false) {
  const t = $("#toast"); t.textContent = msg; t.className = erreur ? "erreur" : "";
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add("cache"), erreur ? 9000 : 3500);
}
const essai = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); toast(e.message || String(e), true); masquerTache(); } };
function tache(titre, p = 0) { const b = $("#tache"); b.classList.remove("cache"); $(".tache-texte", b).textContent = titre + (p ? ` ${Math.round(p * 100)} %` : ""); $(".barre div", b).style.width = `${Math.round(p * 100)}%`; }
const masquerTache = () => $("#tache").classList.add("cache");
async function copier(t) { try { await navigator.clipboard.writeText(t); toast("Copié. Colle-le dans Claude, puis recolle sa réponse ici."); } catch { prompt("Copie ce texte :", t); } }
function lireJSON(t) {
  t = t.trim(); if (t.includes("```")) { t = t.split("```")[1]; if (t.trimStart().toLowerCase().startsWith("json")) t = t.trimStart().slice(4); }
  const a = t.indexOf("{"), b = t.lastIndexOf("}"); if (a < 0 || b < 0) throw new Error("Je ne trouve pas de JSON dans le texte collé.");
  return JSON.parse(t.slice(a, b + 1));
}
const options = (obj, choisi) => Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}"${k === choisi ? " selected" : ""}>${esc(v)}</option>`).join("");

function montrer(vue) {
  $$(".vue").forEach(v => v.classList.toggle("visible", v.id === `v-${vue}`));
  $$("#nav button").forEach(b => b.classList.toggle("actif", b.dataset.vue === vue));
  ({ projets: afficherProjets, paroles: afficherParoles, calage: afficherCalage, extraits: afficherExtraits, modeles: afficherModele })[vue]?.();
  window.scrollTo(0, 0);
}
$$("#nav button").forEach(b => b.onclick = () => montrer(b.dataset.vue));
function majEntete() {
  $$(".besoin-projet").forEach(b => b.disabled = !etat.projet);
  $("#projet-courant").textContent = etat.projet ? etat.projet.nom : "";
  const noms = Object.fromEntries(Object.entries(etat.modeles).map(([k, m]) => [k, m.nom || k]));
  $$(".liste-modeles").forEach(s => { const v = s.value; s.innerHTML = options(noms, v); if (v && etat.modeles[v]) s.value = v; });
}

// ---------- polices ----------
// Chargées seulement quand on en a besoin (aperçu, export, modèles), pas au démarrage
const css = Object.entries(POLICES).map(([n, f]) => `@font-face{font-family:'${n}';src:url('fonts/${f}') format('woff2');font-display:swap}`).join("\n");
document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
let _polices = null;
const policesPretes = { then: (ok, ko) => (_polices ??= Promise.all(Object.keys(POLICES).map(n => document.fonts.load(`40px "${n}"`).catch(() => null)))).then(ok, ko) };

// ---------- projets ----------
async function afficherProjets() {
  const ids = await clesIDB("projets"), l = [];
  for (const id of ids) l.push(await lireIDB("projets", id));
  l.sort((a, b) => b.cree - a.cree);
  $("#liste-projets").innerHTML = l.length ? l.map(p => `<li><b>${esc(p.nom)}</b><span class="aide">${fmt(p.duree)}</span><span class="sep"></span>
    <button data-ouvrir="${p.id}">Ouvrir</button><button class="danger" data-suppr="${p.id}">✕</button></li>`).join("") : `<li class="aide">Aucun projet pour l'instant.</li>`;
  $$("[data-ouvrir]").forEach(b => b.onclick = essai(() => ouvrir(b.dataset.ouvrir)));
  $$("[data-suppr]").forEach(b => b.onclick = essai(async () => {
    if (!confirm("Supprimer ce projet de l'appli ? La vidéo d'origine reste dans tes Photos.")) return;
    const id = b.dataset.suppr;
    await supprIDB("projets", id); for (const k of ["video", "audio", "voix"]) await supprIDB("fichiers", `${id}:${k}`);
    if (etat.projet?.id === id) { etat.projet = null; localStorage.removeItem("projet"); majEntete(); }
    afficherProjets();
  }));
}

async function ouvrir(id, vue) {
  const p = await lireIDB("projets", id); if (!p) throw new Error("Projet introuvable.");
  etat.projet = p; etat.motChoisi = null; etat.corrections = [];
  for (const u of Object.values(etat.urls)) URL.revokeObjectURL(u);
  etat.urls = {}; etat.fichiers = {};
  for (const k of ["video", "audio"]) {
    const f = await lireIDB("fichiers", `${id}:${k}`);
    if (f) { etat.fichiers[k] = f; etat.urls[k] = URL.createObjectURL(f); }
  }
  if (!etat.fichiers.video) toast("La vidéo de ce projet n'a pas pu être gardée en mémoire. Recrée le projet.", true);
  $("#lecteur").src = etat.urls.video || ""; $("#rendu-video").src = etat.urls.video || "";
  $("#lecteur-audio").src = etat.urls.audio || ""; $("#rendu-audio").src = etat.urls.audio || "";
  localStorage.setItem("projet", id);
  majEntete();
  montrer(vue || (p.extraits?.length ? "extraits" : p.mots?.length ? "calage" : "paroles"));
}

$("#f-nouveau").onsubmit = essai(async e => {
  e.preventDefault();
  const fd = new FormData(e.target), video = fd.get("video"), audio = fd.get("audio");
  if (!video?.size) throw new Error("Choisis une vidéo.");
  const btn = $("button", e.target); btn.disabled = true;
  try {
    tache("Lecture de la vidéo…");
    const duree = await new Promise((ok, ko) => { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => ok(v.duration); v.onerror = () => ko(new Error("Vidéo illisible par Safari.")); v.src = URL.createObjectURL(video); });
    if (duree > DUREE_MAX && !confirm(`Cette vidéo dure ${fmt(duree)}. Au-delà de ${DUREE_MAX / 60} minutes, le téléphone risque de saturer : l'appli de l'ordinateur est plus adaptée. Continuer quand même ?`)) return;
    const id = `${Date.now().toString(36)}`;
    const p = { id, nom: fd.get("nom"), type_contenu: fd.get("type"), paroles: fd.get("paroles") || "", cree: Date.now(), lignes: [], mots: [], extraits: [], decalage: 0, aSon: !!audio?.size };
    tache("Analyse du son…");
    const principal = await A.decoderAudio(audio?.size ? audio : video, x => tache("Analyse du son (lecture)…", x));
    p.duree = principal.duree;
    if (audio?.size) {
      tache("Synchronisation du son avec la vidéo…");
      try {
        const cam = await A.decoderAudio(video, x => tache("Synchronisation (lecture de la vidéo)…", x));
        Object.assign(p, A.calculerDecalage(cam.donnees, principal.donnees, 16000));
      } catch (err) { console.warn(err); p.decalage = 0; p.confiance = 0; toast("Synchro automatique impossible : règle le décalage à la main dans Paroles.", true); }
    } else p.duree = duree;
    p.energie = A.energie(principal.donnees, 16000);
    tache("Enregistrement dans l'appli…");
    try {
      await ecrireIDB("fichiers", `${id}:video`, video);
      if (audio?.size) await ecrireIDB("fichiers", `${id}:audio`, audio);
    } catch (err) { throw new Error("Pas assez de place sur le téléphone pour garder cette vidéo dans l'appli."); }
    await ecrireIDB("fichiers", `${id}:voix`, principal.donnees);
    await ecrireIDB("projets", id, p);
    masquerTache(); e.target.reset();
    await ouvrir(id, "paroles");
  } finally { btn.disabled = false; masquerTache(); }
});

// ---------- paroles ----------
function afficherParoles() {
  const p = etat.projet; if (!p) return;
  $("#paroles").value = p.paroles || "";
  afficherCorrections();
  $("#carte-synchro").innerHTML = p.aSon ? `<h2>Synchro son / vidéo</h2>
    <p class="aide">Décalage trouvé : <b>${(p.decalage || 0).toFixed(2)} s</b>${p.confiance ? ` (fiabilité ${p.confiance > 12 ? "bonne" : p.confiance > 6 ? "moyenne" : "faible : vérifie à l'écoute"})` : ""}.</p>
    <div class="actions"><input id="in-decalage" type="number" step="0.01" value="${p.decalage || 0}" style="width:110px;margin:0"><button id="b-decalage">Appliquer</button></div>
    <p class="aide">Positif : le son master est en avance sur la vidéo.</p>` : `<p class="aide">Pas de son master : le son de la vidéo est utilisé.</p>`;
  const b = $("#b-decalage"); if (b) b.onclick = () => { p.decalage = parseFloat($("#in-decalage").value) || 0; sauver(); toast("Décalage appliqué."); };
}
function enregistrerParoles() {
  const t = $("#paroles").value, p = etat.projet;
  if (t === p.paroles) return true;
  if (p.mots?.length && !confirm("Modifier les paroles efface le calage et les extraits. Continuer ?")) { $("#paroles").value = p.paroles; return false; }
  p.paroles = t; p.mots = []; p.lignes = []; p.extraits = []; sauver(); return true;
}
$("#paroles").addEventListener("blur", () => etat.projet && enregistrerParoles());
function afficherCorrections() {
  const ul = $("#corrections"), t = $("#paroles").value;
  ul.innerHTML = etat.corrections.map((c, i) => `<li class="corr"><span class="aide">…${esc(t.slice(Math.max(0, c.debut - 20), c.debut))}<span class="avant">${esc(c.avant)}</span>${esc(t.slice(c.debut + c.longueur, c.debut + c.longueur + 20))}…</span>
    <span class="msg">${esc(c.raison)} (${c.source})</span>${c.propositions.map((x, k) => `<button data-appl="${i}" data-k="${k}">${esc(x)}</button>`).join("")}<button data-ign="${i}">Ignorer</button></li>`).join("");
  $$("[data-appl]").forEach(b => b.onclick = () => {
    const i = +b.dataset.appl, c = etat.corrections[i], ta = $("#paroles"), v = ta.value;
    if (v.slice(c.debut, c.debut + c.longueur) === c.avant) {
      const r = c.propositions[+b.dataset.k]; ta.value = v.slice(0, c.debut) + r + v.slice(c.debut + c.longueur);
      etat.corrections.forEach(x => { if (x.debut > c.debut) x.debut += r.length - c.longueur; });
    }
    etat.corrections.splice(i, 1); afficherCorrections(); enregistrerParoles();
  });
  $$("[data-ign]").forEach(b => b.onclick = () => { etat.corrections.splice(+b.dataset.ign, 1); afficherCorrections(); });
}
$("#b-lt").onclick = essai(async () => {
  if (!enregistrerParoles()) return;
  const texte = etat.projet.paroles; toast("Vérification…");
  const r = await fetch("https://api.languagetool.org/v2/check", { method: "POST", body: new URLSearchParams({ text: texte, language: "fr" }) });
  if (!r.ok) throw new Error(`LanguageTool indisponible (${r.status}).`);
  const ignores = new Set(["PUNCTUATION", "TYPOGRAPHY", "STYLE", "CASING", "REDUNDANCY", "REPETITIONS_STYLE"]);
  etat.corrections = (await r.json()).matches.filter(m => !ignores.has(m.rule?.category?.id) && m.replacements?.length && !/WHITESPACE|UPPERCASE_SENTENCE_START|APOS_TYP/.test(m.rule?.id))
    .map(m => ({ debut: m.offset, longueur: m.length, avant: texte.substr(m.offset, m.length), propositions: m.replacements.slice(0, 4).map(x => x.value), raison: m.message, source: "LanguageTool" }));
  afficherCorrections(); toast(`${etat.corrections.length} correction(s) proposée(s).`);
});
$("#b-copier-corr").onclick = () => {
  if (!enregistrerParoles()) return;
  const num = etat.projet.paroles.split("\n").map((l, i) => `${i + 1}| ${l}`).join("\n");
  copier("Tu relis les paroles d'un morceau de rap / chanson en français. Corrige UNIQUEMENT les vraies fautes d'orthographe, d'accord et de conjugaison. Ne touche pas au style : garde l'argot, le verlan, les élisions volontaires (j'sais, t'as, y'a…), les anglicismes, les répétitions et l'absence de ponctuation. Ne reformule rien. Pour chaque faute, donne le numéro de ligne, le passage exact fautif (copié tel quel), la correction et une raison courte.\n\nParoles (numéro| texte) :\n" + num +
    '\n\nRéponds uniquement avec du JSON de la forme : {"corrections": [{"ligne": 1, "avant": "...", "apres": "...", "raison": "..."}]}');
};
$("#b-colle-corr").onclick = essai(() => {
  const data = lireJSON($("#colle-corr").value), texte = etat.projet.paroles, lignes = texte.split("\n");
  const debuts = []; let pos = 0; lignes.forEach(l => { debuts.push(pos); pos += l.length + 1; });
  etat.corrections = (data.corrections || []).map(c => {
    const n = c.ligne - 1; let off = n >= 0 && n < lignes.length && lignes[n].includes(c.avant) ? debuts[n] + lignes[n].indexOf(c.avant) : texte.indexOf(c.avant);
    return off < 0 || !c.avant || c.avant === c.apres ? null : { debut: off, longueur: c.avant.length, avant: c.avant, propositions: [c.apres], raison: c.raison || "", source: "Claude" };
  }).filter(Boolean);
  afficherCorrections(); toast(`${etat.corrections.length} correction(s) lue(s).`);
});

let worker = null;
$("#b-caler").onclick = essai(async () => {
  if (!enregistrerParoles()) return;
  const p = etat.projet; if (!p.paroles.trim()) throw new Error("Ajoute d'abord les paroles.");
  const voix = await lireIDB("fichiers", `${p.id}:voix`); if (!voix) throw new Error("Son du projet introuvable : recrée le projet.");
  worker ??= new Worker("js/whisper-worker.js", { type: "module" });
  tache("Préparation de Whisper…");
  const entendus = await new Promise((ok, ko) => {
    worker.onmessage = ({ data }) => {
      if (data.type === "etat") tache(data.message);
      else if (data.type === "telechargement") tache(`Téléchargement du modèle (${data.mo} Mo)…`, data.progression);
      else if (data.type === "fini") ok(data.mots);
      else if (data.type === "erreur") ko(new Error("Whisper : " + data.message));
    };
    worker.onerror = e => ko(new Error("Whisper n'a pas pu démarrer : " + (e.message || "erreur inconnue")));
    worker.postMessage({ audio: voix, modele: etat.reglages.whisper });
  });
  const { lignes, mots } = A.decouper(p.paroles);
  if (!entendus.length) throw new Error("Whisper n'a reconnu aucun mot. La voix est-elle audible ?");
  A.transfererTemps(mots, entendus);
  p.lignes = lignes; p.mots = mots; p.extraits = [];
  await sauver(); masquerTache();
  const est = mots.filter(m => m.estime).length;
  toast(`${mots.length} mots calés${est ? `, dont ${est} estimés (en orange) à vérifier` : ""}.`);
  montrer("calage");
});

// ---------- lecteur synchronisé (vidéo muette + son master, ou vidéo seule) ----------
const lv = $("#lecteur"), la = $("#lecteur-audio");
const L = {
  get horloge() { return etat.projet?.aSon ? la : lv; },
  get t() { return this.horloge.currentTime; },
  aller(t) { if (etat.projet?.aSon) { la.currentTime = Math.max(0, t); lv.currentTime = Math.max(0, t - etat.projet.decalage); } else lv.currentTime = Math.max(0, t); },
  async lire(t) { if (t != null) this.aller(t); lv.muted = !!etat.projet?.aSon; await Promise.all([lv.play(), etat.projet?.aSon ? la.play() : null]); $("#b-lire").textContent = "❚❚"; },
  pause() { lv.pause(); la.pause(); $("#b-lire").textContent = "▶"; },
};
$("#b-lire").onclick = essai(() => L.horloge.paused ? L.lire() : L.pause());
$("#tl").oninput = () => L.aller(parseFloat($("#tl").value) * (etat.projet?.duree || 1));

function afficherCalage() {
  const p = etat.projet; if (!p) return;
  if (!p.mots?.length) { $("#mots").innerHTML = `<p class="aide">Pas encore de calage : va dans « Paroles ».</p>`; return; }
  $("#mots").innerHTML = `<p class="aide">${p.mots.length} mots · ${p.mots.filter(m => m.estime).length} estimés (orange)</p>` + p.lignes.map(l =>
    `<div class="ligne-mots${l.strophe ? " strophe" : ""}">${p.mots.slice(l.premier, l.dernier + 1).map((m, k) =>
      `<span class="mot${m.estime ? " estime" : ""}" data-i="${l.premier + k}">${esc(m.m)}<small>${fmt(m.debut)}</small></span>`).join("")}</div>`).join("");
  $$(".mot").forEach(el => el.onclick = () => choisirMot(+el.dataset.i, true));
  if (etat.motChoisi != null) choisirMot(etat.motChoisi, false);
}
function choisirMot(i, jouer) {
  const m = etat.projet.mots[i]; if (!m) return;
  etat.motChoisi = i;
  $$(".mot.choisi").forEach(e => e.classList.remove("choisi"));
  $(`.mot[data-i="${i}"]`)?.classList.add("choisi");
  $("#mot-choisi").innerHTML = `Mot : <b>${esc(m.m)}</b> · ${fmt(m.debut)}${m.estime ? " · <span style='color:var(--orange)'>estimé</span>" : ""}`;
  if (jouer) L.lire(Math.max(0, m.debut - 0.5)).catch(() => { });
}
function deplacer(i, debut) {
  const ms = etat.projet.mots, m = ms[i], d = Math.max(0.08, m.fin - m.debut);
  m.debut = +Math.max(0, debut).toFixed(3); m.fin = +(m.debut + d).toFixed(3);
  if (ms[i + 1] && m.fin > ms[i + 1].debut) m.fin = ms[i + 1].debut;
  if (ms[i - 1] && ms[i - 1].fin > m.debut) ms[i - 1].fin = m.debut;
  delete m.estime;
  const el = $(`.mot[data-i="${i}"]`); if (el) { el.classList.remove("estime"); $("small", el).textContent = fmt(m.debut); }
  sauverPlusTard();
}
$$("[data-nudge]").forEach(b => b.onclick = () => {
  const i = etat.motChoisi; if (i == null) return toast("Touche d'abord un mot.", true);
  deplacer(i, etat.projet.mots[i].debut + parseFloat(b.dataset.nudge)); choisirMot(i, true);
});
$("#b-ici").onclick = () => {
  const i = etat.motChoisi; if (i == null) return toast("Touche d'abord un mot.", true);
  deplacer(i, L.t - 0.08); if (i + 1 < etat.projet.mots.length) choisirMot(i + 1, false);
};
(function boucle() {
  const p = etat.projet;
  if (p && $("#v-calage").classList.contains("visible")) {
    const t = L.t;
    if (p.aSon && !la.paused && Math.abs(lv.currentTime + p.decalage - t) > 0.2) lv.currentTime = t - p.decalage;
    $("#tl-temps").textContent = fmt(t);
    if (document.activeElement !== $("#tl")) $("#tl").value = t / (p.duree || 1);
    const ms = p.mots || [], i = ms.findIndex(m => m.fin > t);
    let html = "";
    $$(".mot.joue").forEach(e => e.classList.remove("joue"));
    if (i >= 0 && ms[i].debut - t < 1.2) {
      const l = p.lignes[ms[i].ligne];
      for (let k = l.premier; k <= l.dernier; k++) html += `<span class="${k === i && ms[k].debut <= t ? "actif" : ""}">${esc(ms[k].m)}</span> `;
      if (ms[i].debut <= t) $(`.mot[data-i="${i}"]`)?.classList.add("joue");
    }
    $("#sur-lecteur").innerHTML = html;
  }
  requestAnimationFrame(boucle);
})();

// ---------- extraits ----------
function texteExtrait(e) {
  const out = []; let cour = -1;
  for (const m of etat.projet.mots || []) if (m.debut >= e.debut - 0.1 && m.debut < e.fin) { if (m.ligne !== cour) { out.push([]); cour = m.ligne; } out.at(-1).push(m.m); }
  return out.map(l => l.join(" ")).join("\n");
}
function afficherExtraits() {
  const p = etat.projet; if (!p) return;
  const noms = Object.fromEntries(Object.entries(etat.modeles).map(([k, m]) => [k, m.nom || k]));
  const fmts = Object.fromEntries(Object.keys(FORMATS).map(f => [f, f]));
  $("#cartes-extraits").innerHTML = (p.extraits || []).map(e => `
    <div class="extrait" data-id="${e.id}">
      <div class="entete-ligne"><b>Extrait ${e.id}</b><span class="aide">${fmt(e.debut)} → ${fmt(e.fin)} · ${(e.fin - e.debut).toFixed(1)} s</span><span class="note">${e.note}/100</span></div>
      <div>${e.raisons.map(r => `<span class="raison">• ${esc(r)}</span>`).join("")}</div>
      <div class="texte">${esc(texteExtrait(e))}</div>
      <div class="actions serre"><button data-a="d-">Début −0,5</button><button data-a="d+">+0,5</button><button data-a="f-">Fin −0,5</button><button data-a="f+">+0,5</button></div>
      <h3>Accroche</h3>
      <div class="puces">${(e.accroches || []).map((a, k) => `<span class="puce${a.texte === e.accroche ? " choisie" : ""}" data-acc="${k}">${esc(a.texte)}<i>${esc(a.angle || "")}</i></span>`).join("") || `<span class="aide">Pas encore d'accroches : « Accroches : demander à Claude ».</span>`}</div>
      <input data-champ="accroche" value="${esc(e.accroche || "")}" placeholder="Accroche (vide = aucune)">
      <div class="grille">
        <label>Format<select data-champ="format">${options(fmts, e.format || "9:16")}</select></label>
        <label>Modèle<select data-champ="modele">${options(noms, e.modele || p.type_contenu)}</select></label>
      </div>
      <label>Cadrage ← → <input type="range" min="0" max="1" step="0.01" data-champ="cadrage_x" value="${e.cadrage_x ?? 0.5}"></label>
      <div class="actions"><button data-a="apercu">▶ Aperçu</button><button data-a="export" class="principal">Exporter la vidéo</button></div>
    </div>`).join("") || `<div class="carte"><p class="aide">${p.mots?.length ? "Touche « Proposer des extraits »." : "Cale d'abord les paroles."}</p></div>`;
  $$(".extrait").forEach(brancher);
}
function brancher(carte) {
  const id = carte.dataset.id, e = () => etat.projet.extraits.find(x => x.id === id);
  $$("[data-champ]", carte).forEach(inp => inp.onchange = () => { e()[inp.dataset.champ] = inp.type === "range" ? parseFloat(inp.value) : inp.value; sauver(); });
  $$("[data-acc]", carte).forEach(pc => pc.onclick = () => {
    const x = e(); x.accroche = x.accroches[+pc.dataset.acc].texte; $("[data-champ=accroche]", carte).value = x.accroche;
    $$(".puce", carte).forEach(q => q.classList.toggle("choisie", q === pc)); sauver();
  });
  $$("[data-a]", carte).forEach(b => b.onclick = essai(async () => {
    const x = e(), a = b.dataset.a, duree = etat.projet.duree;
    const borne = () => { x.debut = +Math.max(0, x.debut).toFixed(2); x.fin = +Math.min(duree, x.fin).toFixed(2); if (x.fin - x.debut < 3) throw new Error("Extrait trop court."); sauver(); afficherExtraits(); };
    if (a === "d-") { x.debut -= 0.5; borne(); } else if (a === "d+") { x.debut += 0.5; borne(); }
    else if (a === "f-") { x.fin -= 0.5; borne(); } else if (a === "f+") { x.fin += 0.5; borne(); }
    else if (a === "apercu") await rendre(x, true);
    else if (a === "export") await rendre(x, false);
  }));
}
$("#b-proposer").onclick = essai(async () => {
  const p = etat.projet; if (!p.mots?.length) throw new Error("Cale d'abord les paroles.");
  if (p.extraits?.length && !confirm("Remplacer les extraits actuels ?")) return;
  const fin = p.mots.at(-1).fin - p.mots[0].debut;
  p.extraits = fin <= 35 ? [A.extraitEntier(p.mots, p.duree)] : A.proposer(p.lignes, p.mots, p.energie || [], { nombre: Math.min(8, Math.max(2, Math.floor(p.duree / 20))) });
  if (!p.extraits.length) p.extraits = [A.extraitEntier(p.mots, p.duree)];
  p.extraits.forEach(e => { e.format = "9:16"; e.modele = p.type_contenu; });
  await sauver(); afficherExtraits(); toast(`${p.extraits.length} extrait(s) proposé(s).`);
});
const TYPES = { freestyle: "un extrait de freestyle (rap, performance brute, face caméra)", playback: "un extrait de clip en playback", live: "un extrait de session live" };
$("#b-copier-acc").onclick = () => {
  const p = etat.projet; if (!p.extraits?.length) return toast("Propose d'abord des extraits.", true);
  const blocs = p.extraits.map(e => `[Extrait ${e.id}] (${Math.round(e.fin - e.debut)} s)\n${texteExtrait(e)}`).join("\n\n");
  copier(`Profil de l'artiste : ${etat.reglages.profil}\n\nPour chaque extrait ci-dessous (${TYPES[p.type_contenu] || p.type_contenu}), propose 5 accroches à incruster en haut de la vidéo pendant les premières secondes, pour TikTok / Instagram Reels.
Règles :
- en français, 9 mots maximum, lisibles en 2 secondes ;
- l'accroche doit donner envie de rester sans mentir sur le contenu : pas de putaclic, pas de fausse urgence, pas de « attends la fin », pas d'emoji obligatoire ;
- varie les angles : une phrase forte reprise des paroles, une question qui touche l'auditeur, un contexte (où / quand / pourquoi ce texte), une émotion, une adresse directe ;
- reste dans l'univers de l'artiste : sincère, poétique, parfois brut ;
- indique l'angle en un mot (paroles, question, contexte, émotion, adresse).

${blocs}

Réponds uniquement avec du JSON : {"extraits": [{"id": "1", "accroches": [{"texte": "...", "angle": "..."}]}]}`);
};
$("#b-colle-acc").onclick = essai(async () => {
  const d = lireJSON($("#colle-acc").value), res = Object.fromEntries((d.extraits || []).map(x => [String(x.id), x.accroches || []]));
  etat.projet.extraits.forEach(e => { if (res[e.id]) e.accroches = res[e.id]; });
  await sauver(); afficherExtraits(); toast("Accroches ajoutées.");
});

// ---------- rendu et export ----------
let media = null;
function preparerMedia() {
  if (!media) {
    const ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
    media = { video: $("#rendu-video"), ctxAudio, sources: {} };
  }
  // une source audio par élément (le navigateur n'en autorise qu'une), créée à la demande
  const el = etat.projet.aSon ? $("#rendu-audio") : $("#rendu-video");
  const cle = etat.projet.aSon ? "audio" : "video";
  media.sources[cle] ??= media.ctxAudio.createMediaElementSource(el);
  media.sourceAudio = media.sources[cle];
  media.audio = etat.projet.aSon ? $("#rendu-audio") : null;
  return media;
}
async function rendre(x, apercuSeul) {
  L.pause();
  const m = preparerMedia();
  m.ctxAudio.resume();
  $("#rendu-video").muted = !!m.audio;
  await policesPretes;
  const zone = $("#zone-rendu"); zone.classList.remove("cache"); zone.scrollIntoView({ behavior: "smooth" });
  $("#titre-rendu").textContent = apercuSeul ? `Aperçu de l'extrait ${x.id}` : `Export de l'extrait ${x.id} en cours : laisse l'écran allumé et l'appli ouverte.`;
  const modele = etat.modeles[x.modele] || Object.values(etat.modeles)[0];
  const blob = await R.enregistrer({
    media: m, mots: etat.projet.mots, extrait: x, modele, format: x.format || "9:16", qualite: etat.reglages.qualite,
    decalage: etat.projet.decalage || 0, canvas: $("#canvas"), apercuSeul,
    onProgres: p => { if (!apercuSeul) tache(`Export de l'extrait ${x.id}`, p); },
  });
  masquerTache();
  if (!blob) return;
  const ext = blob.type.includes("mp4") ? "mp4" : "webm";
  const nom = `${etat.projet.nom.replace(/[^\p{L}\p{N}]+/gu, "-")}_extrait-${x.id}_${(x.format || "9:16").replace(":", "x")}.${ext}`;
  const fichier = new File([blob], nom, { type: blob.type });
  $("#titre-rendu").innerHTML = `Extrait ${x.id} prêt (${(blob.size / 1e6).toFixed(1)} Mo). <button id="b-partager" class="principal">Enregistrer / partager</button>`;
  $("#b-partager").onclick = essai(async () => {
    if (navigator.canShare?.({ files: [fichier] })) await navigator.share({ files: [fichier], title: nom }).catch(err => { if (err.name !== "AbortError") throw err; });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(fichier); a.download = nom; a.click(); }
  });
  toast("Vidéo prête : touche « Enregistrer / partager » puis « Enregistrer la vidéo ».");
}

// ---------- modèles ----------
const CHAMPS = [
  ["Paroles"],
  ["paroles.animation", "Animation", "select", { "mot-par-mot": "Mot par mot", "karaoke": "Karaoké", "mot-unique": "Un mot à la fois", "ligne": "Ligne entière" }],
  ["paroles.police", "Police", "police"], ["paroles.taille", "Taille", "range", [0.03, 0.14, 0.002]],
  ["paroles.couleur", "Couleur", "color"], ["paroles.couleur_active", "Mot chanté", "color"],
  ["paroles.contour_couleur", "Contour", "color"], ["paroles.contour", "Épaisseur contour", "range", [0, 0.012, 0.0005]],
  ["paroles.position_y", "Hauteur", "range", [0.1, 0.9, 0.01]], ["paroles.ombre", "Ombre", "range", [0, 0.01, 0.0005]],
  ["paroles.max_caracteres", "Caractères / ligne", "number"], ["paroles.lignes_max", "Lignes max", "number"],
  ["paroles.majuscules", "Majuscules", "checkbox"], ["paroles.zoom", "Effet zoom", "checkbox"],
  ["Accroche"],
  ["accroche.police", "Police", "police"], ["accroche.taille", "Taille", "range", [0.03, 0.12, 0.002]],
  ["accroche.couleur", "Couleur", "color"], ["accroche.fond", "Fond", "color"],
  ["accroche.fond_opacite", "Opacité du fond", "range", [0, 1, 0.05]], ["accroche.position_y", "Hauteur", "range", [0.05, 0.9, 0.01]],
  ["accroche.duree", "Durée (s, 0 = tout)", "number"], ["accroche.majuscules", "Majuscules", "checkbox"],
  ["Vidéo"],
  ["video.assombrir", "Assombrir l'image", "range", [0, 0.6, 0.02]],
];
const lire = (o, ch) => ch.split(".").reduce((a, k) => a?.[k], o);
const ecrire = (o, ch, v) => { const k = ch.split("."); let a = o; k.slice(0, -1).forEach(x => a = a[x] ??= {}); a[k.at(-1)] = v; };
let modEdite = null, modNom = null;
function afficherModele() {
  majEntete();
  modNom = $("#mod-choix").value || Object.keys(etat.modeles)[0];
  $("#mod-choix").value = modNom;
  modEdite = structuredClone(etat.modeles[modNom]);
  $("#f-modele").className = "grille";
  $("#f-modele").innerHTML = `<label style="grid-column:1/-1">Nom<input data-ch="nom" value="${esc(modEdite.nom || modNom)}"></label>` + CHAMPS.map(([ch, lib, type, opt]) => {
    if (!lib) return `<h3>${ch}</h3>`;
    const v = lire(modEdite, ch);
    if (type === "select") return `<label>${lib}<select data-ch="${ch}">${options(opt, v)}</select></label>`;
    if (type === "police") return `<label>${lib}<select data-ch="${ch}">${Object.keys(POLICES).map(p => `<option${p === v ? " selected" : ""}>${esc(p)}</option>`).join("")}</select></label>`;
    if (type === "checkbox") return `<label><input type="checkbox" data-ch="${ch}"${v ? " checked" : ""}> ${lib}</label>`;
    if (type === "range") return `<label>${lib}<input type="range" data-ch="${ch}" min="${opt[0]}" max="${opt[1]}" step="${opt[2]}" value="${v ?? opt[0]}"></label>`;
    if (type === "color") return `<label>${lib}<input type="color" data-ch="${ch}" value="${v || "#ffffff"}"></label>`;
    return `<label>${lib}<input type="number" step="any" data-ch="${ch}" value="${v ?? ""}"></label>`;
  }).join("");
  $$("[data-ch]", $("#f-modele")).forEach(inp => inp.oninput = () => {
    ecrire(modEdite, inp.dataset.ch, inp.type === "checkbox" ? inp.checked : ["range", "number"].includes(inp.type) ? parseFloat(inp.value) : inp.value);
    dessinerApercuModele();
  });
  dessinerApercuModele();
  $("#r-whisper").value = etat.reglages.whisper; $("#r-qualite").value = etat.reglages.qualite; $("#r-profil").value = etat.reglages.profil;
}
let animApercu = null;
async function dessinerApercuModele() {
  await policesPretes;
  const c = $("#mod-apercu"), [W, H] = [540, 960], ctx = c.getContext("2d");
  c.width = W; c.height = H;
  const mots = "Chaque nuit je parle au ciel sans savoir s'il m'entend".split(" ").map((m, i) => ({ m, ligne: 0, debut: 0.3 + i * 0.35, fin: 0.6 + i * 0.35 }));
  const Lp = R.preparer(ctx, mots, 0, 4.5, W, H, modEdite, "Ce texte, je l'ai écrit à 4h du matin");
  cancelAnimationFrame(animApercu);
  const t0 = performance.now();
  const image = () => {
    const t = ((performance.now() - t0) / 1000) % 4.5;
    const g = ctx.createLinearGradient(0, 0, W * 0.4, H); g.addColorStop(0, "#2b3a4d"); g.addColorStop(0.6, "#0d1218"); g.addColorStop(1, "#1a1410");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (modEdite.video?.assombrir) { ctx.fillStyle = `rgba(0,0,0,${modEdite.video.assombrir})`; ctx.fillRect(0, 0, W, H); }
    R.dessiner(ctx, { ...Lp, acc: Lp.acc && { ...Lp.acc, fin: 4.5 } }, t);
    if ($("#v-modeles").classList.contains("visible")) animApercu = requestAnimationFrame(image);
  };
  image();
}
$("#mod-choix").onchange = afficherModele;
const sauverModeles = () => { localStorage.setItem("modeles", JSON.stringify(etat.modeles)); majEntete(); };
$("#b-mod-sauver").onclick = () => { etat.modeles[modNom] = structuredClone(modEdite); sauverModeles(); toast("Modèle enregistré."); };
$("#b-mod-copie").onclick = () => {
  const n = prompt("Nom du nouveau modèle :"); if (!n) return;
  const cle = n.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "modele";
  modEdite.nom = n; modEdite.type = cle; etat.modeles[cle] = structuredClone(modEdite); sauverModeles();
  $("#mod-choix").value = cle; afficherModele(); toast("Modèle créé.");
};
$("#b-mod-suppr").onclick = () => {
  if (Object.keys(etat.modeles).length <= 1) return toast("Garde au moins un modèle.", true);
  if (!confirm(`Supprimer « ${modEdite.nom} » ?`)) return;
  delete etat.modeles[modNom]; sauverModeles(); $("#mod-choix").value = Object.keys(etat.modeles)[0]; afficherModele();
};
$("#b-mod-exporter").onclick = essai(async () => {
  const f = new File([JSON.stringify(modEdite, null, 2)], `${modNom}.json`, { type: "application/json" });
  if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }).catch(() => { });
  else { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); }
});
$("#in-mod-import").onchange = essai(async e => {
  const f = e.target.files[0]; if (!f) return;
  const m = JSON.parse(await f.text()); if (!m.paroles) throw new Error("Ce fichier n'est pas un modèle.");
  const cle = f.name.replace(/\.json$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  etat.modeles[cle] = m; sauverModeles(); $("#mod-choix").value = cle; afficherModele(); toast(`Modèle « ${m.nom || cle} » importé.`);
});
$("#b-reglages").onclick = () => {
  etat.reglages = { whisper: $("#r-whisper").value, qualite: $("#r-qualite").value, profil: $("#r-profil").value };
  localStorage.setItem("reglages", JSON.stringify(etat.reglages)); toast("Réglages enregistrés.");
};

// ---------- démarrage ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { });
(async () => {
  majEntete();
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
    const id = localStorage.getItem("projet");
    if (id && await lireIDB("projets", id)) await ouvrir(id); else montrer("projets");
  } catch (e) { console.error(e); montrer("projets"); }
})();
