import heroSetUrl from '../assets/hero-set.webp';
import stageBgUrl from '../assets/stage-bg.webp';
import smearIdleUrl from '../assets/smear-idle.webp';
import smearWobbleUrl from '../assets/smear-wobble.webp';
import smearStrainUrl from '../assets/smear-strain.webp';
import smearDefeatUrl from '../assets/smear-defeat.webp';
import blockCleanUrl from '../assets/block-clean.webp';
import blockSmudgedUrl from '../assets/block-smudged.webp';
import shavingsPileUrl from '../assets/shavings-pile.webp';
import undoNoteUrl from '../assets/undo-note.webp';
import badgeKoUrl from '../assets/badge-ko.webp';
import badgeBestUrl from '../assets/badge-best.webp';
import iconReplayUrl from '../assets/icon-replay.webp';
import iconTrophyUrl from '../assets/icon-trophy.webp';
import iconCameraUrl from '../assets/icon-camera.webp';
import iconShareUrl from '../assets/icon-share.webp';
import sheetPaperUrl from '../assets/sheet-paper.webp';

export const ASSET_URLS = {
  heroSet: heroSetUrl,
  stageBg: stageBgUrl,
  smearIdle: smearIdleUrl,
  smearWobble: smearWobbleUrl,
  smearStrain: smearStrainUrl,
  smearDefeat: smearDefeatUrl,
  blockClean: blockCleanUrl,
  blockSmudged: blockSmudgedUrl,
  shavingsPile: shavingsPileUrl,
  undoNote: undoNoteUrl,
  badgeKo: badgeKoUrl,
  badgeBest: badgeBestUrl,
  iconReplay: iconReplayUrl,
  iconTrophy: iconTrophyUrl,
  iconCamera: iconCameraUrl,
  iconShare: iconShareUrl,
  sheetPaper: sheetPaperUrl
} as const;

export interface SmearAssets {
  stageBg: HTMLImageElement;
  smearIdle: HTMLImageElement;
  smearWobble: HTMLImageElement;
  smearStrain: HTMLImageElement;
  smearDefeat: HTMLImageElement;
  blockClean: HTMLImageElement;
  blockSmudged: HTMLImageElement;
  shavingsPile: HTMLImageElement;
  undoNote: HTMLImageElement;
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to decode compiled asset: ${src}`));
    img.src = src;
  });
}

let cachedPromise: Promise<SmearAssets> | null = null;

export function loadSmearAssets(): Promise<SmearAssets> {
  if (cachedPromise) return cachedPromise;
  cachedPromise = Promise.all([
    loadImg(stageBgUrl),
    loadImg(smearIdleUrl),
    loadImg(smearWobbleUrl),
    loadImg(smearStrainUrl),
    loadImg(smearDefeatUrl),
    loadImg(blockCleanUrl),
    loadImg(blockSmudgedUrl),
    loadImg(shavingsPileUrl),
    loadImg(undoNoteUrl)
  ]).then(
    ([
      stageBg,
      smearIdle,
      smearWobble,
      smearStrain,
      smearDefeat,
      blockClean,
      blockSmudged,
      shavingsPile,
      undoNote
    ]) => ({
      stageBg,
      smearIdle,
      smearWobble,
      smearStrain,
      smearDefeat,
      blockClean,
      blockSmudged,
      shavingsPile,
      undoNote
    })
  );
  return cachedPromise;
}
