import type { CSSProperties } from 'react';
import { ASSET_URLS, type SmearAssets } from '../game/assets';
import { exportScoreCardPng, type RunSummary } from '../game/engine';
import { shareScore } from '../lib/telegram';

interface GameOverSheetProps {
  summary: RunSummary;
  username: string;
  assets: SmearAssets;
  savingScore: boolean;
  isNewBest: boolean;
  onReplay: () => void;
  onOpenLeaderboard: () => void;
}

export function GameOverSheet({
  summary,
  username,
  assets,
  savingScore,
  isNewBest,
  onReplay,
  onOpenLeaderboard
}: GameOverSheetProps) {
  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
    >
      <div
        className="paper-dialog"
        style={{ '--paper-sheet-url': `url(${ASSET_URLS.sheetPaper})` } as CSSProperties}
      >
        <div className="paper-dialog-inner">
          <div className="paper-hero">
            <img
              src={isNewBest ? ASSET_URLS.badgeBest : ASSET_URLS.badgeKo}
              alt={
                isNewBest
                  ? 'Smear standing on a podium wearing a folded graph-paper crown'
                  : 'Smear knocked out face-down in pink eraser shavings'
              }
              width={isNewBest ? 410 : 420}
              height={isNewBest ? 420 : 302}
              className={isNewBest ? 'paper-badge paper-badge-best' : 'paper-badge paper-badge-ko'}
            />
            <h2 id="gameover-title" className="paper-title">
              {isNewBest ? 'New personal best' : 'Smear fell off'}
            </h2>
            <p className="paper-sub">
              {savingScore ? 'Saving to leaderboard...' : `Logged as ${username}`}
            </p>
          </div>

          <dl className="paper-ledger">
            <div className="paper-ledger-row">
              <dt>Score</dt>
              <dd className="tabular">{summary.height}</dd>
            </div>
            <div className="paper-ledger-row">
              <dt>Best streak</dt>
              <dd className="tabular">{summary.bestStreak}</dd>
            </div>
            <div className="paper-ledger-row">
              <dt>Shavings left</dt>
              <dd className="tabular">{summary.shavingsGrams}g</dd>
            </div>
            <div className="paper-ledger-row">
              <dt>2026 erased</dt>
              <dd className="tabular">{summary.erasedPercent}%</dd>
            </div>
          </dl>

          <div className="paper-actions">
            <button
              type="button"
              className="btn btn-primary paper-primary-btn"
              onClick={onReplay}
              disabled={savingScore}
            >
              <img
                src={ASSET_URLS.iconReplay}
                alt=""
                aria-hidden="true"
                width={158}
                height={160}
                className="action-icon-sm"
              />
              <span>Stack again</span>
            </button>

            <div className="paper-icon-row">
              <button
                type="button"
                className="paper-icon-btn"
                onClick={() => exportScoreCardPng(summary, username, assets)}
              >
                <img
                  src={ASSET_URLS.iconCamera}
                  alt=""
                  aria-hidden="true"
                  width={160}
                  height={123}
                  className="action-icon"
                />
                <span>Save card</span>
              </button>

              <button
                type="button"
                className="paper-icon-btn"
                onClick={() => shareScore(summary.height, summary.erasedPercent)}
              >
                <img
                  src={ASSET_URLS.iconShare}
                  alt=""
                  aria-hidden="true"
                  width={160}
                  height={150}
                  className="action-icon"
                />
                <span>Share</span>
              </button>

              <button
                type="button"
                className="paper-icon-btn"
                onClick={onOpenLeaderboard}
              >
                <img
                  src={ASSET_URLS.iconTrophy}
                  alt=""
                  aria-hidden="true"
                  width={141}
                  height={160}
                  className="action-icon"
                />
                <span>Rankings</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
