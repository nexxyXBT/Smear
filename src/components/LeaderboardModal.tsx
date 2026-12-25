import type { LeaderboardEntry } from '../lib/supabase';

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  currentPlayerKey: string;
  onClose: () => void;
}

export function LeaderboardModal({
  entries,
  currentPlayerKey,
  onClose
}: LeaderboardModalProps) {
  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="full-lb-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-dialog">
        <div className="ledger-head">
          <h2 id="full-lb-title" className="ledger-title">2026 Leaderboard</h2>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Close
          </button>
        </div>

        {entries.length === 0 ? (
          <div className="empty-state">
            <p>No scores logged yet. Finish a run to claim the top line.</p>
          </div>
        ) : (
          <table className="lb-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th className="col-num">Height</th>
                <th className="col-num">Streak</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, idx) => (
                <tr
                  key={entry.player_key}
                  className={entry.player_key === currentPlayerKey ? 'lb-row-me' : ''}
                >
                  <td className="tabular">{idx + 1}</td>
                  <td>{entry.username}</td>
                  <td className="col-num">{entry.best_height}</td>
                  <td className="col-num">{entry.best_streak}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
