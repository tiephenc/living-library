import type { AmbianceId } from "@/lib/types";

export interface Ambiance {
  label: string;
  sky: string;
  fogNear: number;
  fogFar: number;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  sun: string;
  sunPower: number;
  lamp: number;
  shaft: number;
  rain: number;
}

export const AMBIANCES: Record<AmbianceId, Ambiance> = {
  sun: { label: "Journée ensoleillée", sky: "#b9d6c4", fogNear: 7, fogFar: 26, hemiSky: "#eaf6e8", hemiGround: "#5a4a32", hemi: 1.7, sun: "#fff3d6", sunPower: 1.8, lamp: 0.2, shaft: 0.11, rain: 0 },
  golden: { label: "Fin d’après-midi", sky: "#d1a467", fogNear: 6, fogFar: 22, hemiSky: "#ffe0ac", hemiGround: "#4a3420", hemi: 1.35, sun: "#ffb45e", sunPower: 2.1, lamp: 1.2, shaft: 0.16, rain: 0 },
  evening: { label: "Soirée", sky: "#0f1d22", fogNear: 5, fogFar: 18, hemiSky: "#7f98ab", hemiGround: "#2a1c10", hemi: 0.75, sun: "#8fb0d0", sunPower: 0.35, lamp: 4.2, shaft: 0, rain: 0 },
  rain: { label: "Pluie tropicale", sky: "#61766f", fogNear: 3.5, fogFar: 17, hemiSky: "#c5d6d0", hemiGround: "#33302a", hemi: 1.25, sun: "#b7c9cc", sunPower: 0.6, lamp: 2.4, shaft: 0, rain: 1 },
};
