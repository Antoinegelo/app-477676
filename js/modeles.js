// Modèles par défaut : même format que l'appli du PC (fichiers modeles/*.json)
export const MODELES_DEFAUT = {
 "freestyle": {
  "nom": "Freestyle",
  "type": "freestyle",
  "paroles": {
   "animation": "mot-par-mot",
   "police": "Montserrat ExtraBold",
   "taille": 0.072,
   "couleur": "#FFFFFF",
   "couleur_active": "#BFE3FF",
   "contour_couleur": "#0B0F14",
   "contour": 0.005,
   "ombre": 0.002,
   "majuscules": true,
   "position_y": 0.66,
   "max_caracteres": 16,
   "lignes_max": 2,
   "fondu_ms": 80,
   "tenue": 0.6,
   "zoom": true
  },
  "accroche": {
   "active": true,
   "police": "Cormorant SemiBold",
   "taille": 0.072,
   "couleur": "#FFFFFF",
   "contour_couleur": "#000000",
   "contour": 0.002,
   "ombre": 0.003,
   "fond": "#000000",
   "fond_opacite": 0,
   "majuscules": false,
   "position_y": 0.2,
   "duree": 3.5,
   "max_caracteres": 22
  },
  "video": {
   "cadrage_x": 0.5,
   "assombrir": 0.12
  }
 },
 "live": {
  "nom": "Session live",
  "type": "live",
  "paroles": {
   "animation": "ligne",
   "police": "Inter SemiBold",
   "taille": 0.052,
   "couleur": "#FFFFFF",
   "couleur_active": "#FFFFFF",
   "contour_couleur": "#000000",
   "contour": 0.003,
   "ombre": 0.002,
   "majuscules": false,
   "position_y": 0.78,
   "max_caracteres": 26,
   "lignes_max": 2,
   "fondu_ms": 200,
   "tenue": 0.8,
   "zoom": false
  },
  "accroche": {
   "active": true,
   "police": "Inter SemiBold",
   "taille": 0.05,
   "couleur": "#111111",
   "fond": "#FFFFFF",
   "fond_opacite": 0.92,
   "majuscules": false,
   "position_y": 0.17,
   "duree": 4,
   "max_caracteres": 26
  },
  "video": {
   "cadrage_x": 0.5,
   "assombrir": 0
  }
 },
 "playback": {
  "nom": "Playback / clip",
  "type": "playback",
  "paroles": {
   "animation": "karaoke",
   "police": "Cormorant SemiBold",
   "taille": 0.08,
   "couleur": "#F2F2F2",
   "couleur_active": "#9FD3FF",
   "contour_couleur": "#000000",
   "contour": 0.002,
   "ombre": 0.004,
   "majuscules": false,
   "position_y": 0.72,
   "max_caracteres": 20,
   "lignes_max": 2,
   "fondu_ms": 150,
   "tenue": 0.8,
   "zoom": false
  },
  "accroche": {
   "active": true,
   "police": "Cormorant SemiBold",
   "taille": 0.07,
   "couleur": "#FFFFFF",
   "contour_couleur": "#000000",
   "contour": 0.0015,
   "ombre": 0.003,
   "fond": "#000000",
   "fond_opacite": 0,
   "majuscules": false,
   "position_y": 0.18,
   "duree": 4,
   "max_caracteres": 22
  },
  "video": {
   "cadrage_x": 0.5,
   "assombrir": 0.08
  }
 }
};

export const POLICES = {
 "Montserrat ExtraBold": "montserrat-latin-800-normal.woff2",
 "Montserrat Medium": "montserrat-latin-500-normal.woff2",
 "Inter SemiBold": "inter-latin-600-normal.woff2",
 "Bebas Neue": "bebas-neue-latin-400-normal.woff2",
 "Anton": "anton-latin-400-normal.woff2",
 "Cormorant SemiBold": "cormorant-garamond-latin-600-normal.woff2",
 "Playfair Bold": "playfair-display-latin-700-normal.woff2",
 "Courier Prime": "courier-prime-latin-400-normal.woff2"
};

export const FORMATS = { "9:16": [1080, 1920], "4:5": [1080, 1350], "1:1": [1080, 1080], "4:3": [1440, 1080], "16:9": [1920, 1080] };
