import { served, trainerSprites } from '../served.ts';
import { createLive } from './live.ts';

type Face = [x: number, y: number, size: number];

export interface FaceFrame {
  fx: number;
  fy: number;
  zoom: number;
}

const FACE_SHARE = 52;
const BASE_OF = new Map<string, string>(trainerSprites.TRAINER_VARIANTS.map((variant: { key: string; base: string }) => [variant.key, variant.base]));

const [faces, setFaces] = createLive<Record<string, Face>>({});

export const facesLoaded: Promise<void> = fetch(served('/trainers/faces.json'))
  .then((res) => (res.ok ? res.json() : {}))
  .then(setFaces)
  .catch(() => undefined);

export function faceOf(key: string): FaceFrame | null {
  const face = faces()[BASE_OF.get(key) ?? key];
  return face ? { fx: face[0], fy: face[1], zoom: Math.round(FACE_SHARE / face[2]) } : null;
}
