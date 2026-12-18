// Worker : reconnaissance vocale Whisper dans le navigateur (transformers.js), avec horodatage mot par mot.
import { pipeline } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";

let transcripteur = null, modeleCharge = null;

self.onmessage = async ({ data }) => {
  try {
    const { audio, modele } = data;
    if (!transcripteur || modeleCharge !== modele) {
      const webgpu = !!self.navigator?.gpu && !!(await self.navigator.gpu.requestAdapter().catch(() => null));
      self.postMessage({ type: "etat", message: `Chargement du modèle (${webgpu ? "carte graphique" : "processeur"}). Le premier lancement le télécharge, ensuite il reste en mémoire.` });
      const fichiers = {};
      transcripteur = await pipeline("automatic-speech-recognition", modele, {
        device: webgpu ? "webgpu" : "wasm",
        dtype: webgpu ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
        progress_callback: p => {
          if (p.status === "progress" && p.total) {
            fichiers[p.file] = [p.loaded, p.total];
            const v = Object.values(fichiers), l = v.reduce((a, x) => a + x[0], 0), t = v.reduce((a, x) => a + x[1], 0);
            self.postMessage({ type: "telechargement", progression: l / t, mo: Math.round(t / 1e6) });
          }
        },
      });
      modeleCharge = modele;
    }
    self.postMessage({ type: "etat", message: "Écoute de la voix…" });
    const r = await transcripteur(audio, {
      language: "french", task: "transcribe", return_timestamps: "word",
      chunk_length_s: 30, stride_length_s: 5,
    });
    const mots = (r.chunks || []).filter(c => c.text.trim()).map(c => ({
      texte: c.text.trim(), debut: c.timestamp[0], fin: c.timestamp[1] ?? c.timestamp[0] + 0.3,
    }));
    self.postMessage({ type: "fini", mots, texte: r.text });
  } catch (e) {
    self.postMessage({ type: "erreur", message: String(e?.message || e) });
  }
};
