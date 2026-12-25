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
      <div className="sheet-dialog">
        <div className="defeat-preview">
          <img
            src={ASSET_URLS.smearDefeat}
            alt="Smear lying face-down defeated"
            width={426}
            height={206}
            className="defeat-sprite"
          />
          <div>
            <h2 id="gameover-title" className="ledger-title">
              {isNewBest ? 'Fell off — new personal best' : 'Smear fell off the stack'}
            </h2>
            <p className="ledger-note">
              {savingScore ? 'Saving score to leaderboard...' : `Logged as ${username}`}
            </p>
          </div>
        </div>

        <div className="stats-grid">
          <div className="stat-cell">
            <span className="stat-value tabular">{summary.height}</span>
            <span className="stat-label">Tower height</span>
          </div>
          <div className="stat-cell">
            <span className="stat-value tabular">{summary.bestStreak}</span>
            <span className="stat-label">Best streak</span>
          </div>
          <div className="stat-cell">
            <span className="stat-value tabular">{summary.shavingsGrams}g</span>
            <span className="stat-label">Pink shavings left</span>
          </div>
          <div className="stat-cell">
            <span className="stat-value tabular">{summary.erasedPercent}%</span>
            <span className="stat-label">2026 erased</span>
          </div>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onReplay}
            disabled={savingScore}
          >
            Stack again
          </button>
          <div className="modal-row-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => exportScoreCardPng(summary, username, assets)}
            >
              Save card
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => shareScore(summary.height, summary.erasedPercent)}
            >
              Share run
            </button>
          </div>
          <button type="button" className="btn btn-quiet" onClick={onOpenLeaderboard}>
            View full leaderboard
          </button>
        </div>
      </div>
    </div>
  );
}
