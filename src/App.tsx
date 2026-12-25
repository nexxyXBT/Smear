import { useEffect, useRef, useState } from 'react';
import { GameOverSheet } from './components/GameOverSheet';
import { LeaderboardModal } from './components/LeaderboardModal';
import { ASSET_URLS, loadSmearAssets, type SmearAssets } from './game/assets';
import { smearAudio } from './game/audio';
import { SmearStackEngine, type RunSummary } from './game/engine';
import {
  fetchLeaderboard,
  isSupabaseConfigured,
  submitScore,
  type LeaderboardEntry
} from './lib/supabase';
import { initTelegramMiniApp } from './lib/telegram';

type Screen = 'home' | 'play';

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [assets, setAssets] = useState<SmearAssets | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [identity, setIdentity] = useState(() => initTelegramMiniApp());
  const [handleInput, setHandleInput] = useState(identity.username);
  const [handleError, setHandleError] = useState('');

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(true);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  const [hud, setHud] = useState({ height: 0, streak: 0, massPct: 100 });
  const [hasTapped, setHasTapped] = useState(false);
  const [muted, setMuted] = useState(false);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [savingScore, setSavingScore] = useState(false);
  const [newBestFlag, setNewBestFlag] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SmearStackEngine | null>(null);

  useEffect(() => {
    loadSmearAssets()
      .then(setAssets)
      .catch((err: unknown) => {
        setAssetError(err instanceof Error ? err.message : 'Could not load 2D game sprites.');
      });
    refreshLeaderboard();
  }, []);

  async function refreshLeaderboard() {
    setLoadingBoard(true);
    const { entries, error } = await fetchLeaderboard(20);
    setLeaderboard(entries);
    setBoardError(error);
    setLoadingBoard(false);
  }

  useEffect(() => {
    if (screen !== 'play' || !canvasRef.current || !assets) return;

    setSummary(null);
    setHasTapped(false);
    setNewBestFlag(false);

    const currentBest =
      leaderboard.find((r) => r.player_key === identity.playerKey)?.best_height ?? 0;

    const engine = new SmearStackEngine(
      canvasRef.current,
      assets,
      {
        onHud: (height, streak, massPct) => setHud({ height, streak, massPct }),
      onGameOver: async (run) => {
        setSummary(run);
        setSavingScore(true);
        const res = await submitScore({
          playerKey: identity.playerKey,
          telegramId: identity.telegramId,
          username: identity.username,
          initData: identity.initData,
          height: run.height,
          streak: run.bestStreak,
          shavingsGrams: run.shavingsGrams,
          erasedPercent: run.erasedPercent
        });
        setNewBestFlag(res.isNewBest);
        setSavingScore(false);
        refreshLeaderboard();
      }
      },
      currentBest
    );

    engineRef.current = engine;
    engine.start();

    const onResize = () => engine.resize();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowDown') {
        e.preventDefault();
        setHasTapped(true);
        engine.drop();
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      engine.stop();
      engineRef.current = null;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [screen, assets, identity]);

  function handleCanvasTap() {
    if (!engineRef.current || summary) return;
    setHasTapped(true);
    engineRef.current.drop();
  }

  function handleReplay() {
    if (!engineRef.current) return;
    setSummary(null);
    setHasTapped(false);
    setNewBestFlag(false);
    engineRef.current.reset(personalBest);
  }

  function toggleMute() {
    const next = !muted;
    smearAudio.muted = next;
    setMuted(next);
  }

  function saveGuestHandle() {
    const cleaned = handleInput.trim();
    if (cleaned.length < 2 || cleaned.length > 24) {
      setHandleError('Enter 2 to 24 characters for your scoreboard name.');
      return;
    }
    setHandleError('');
    localStorage.setItem('smear_player_name', cleaned);
    setIdentity((prev) => ({ ...prev, username: cleaned }));
  }

  const personalBest =
    leaderboard.find((r) => r.player_key === identity.playerKey)?.best_height ?? 0;

  if (screen === 'play' && assets) {
    return (
      <main className="game-shell">
        <header className="game-hud">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setScreen('home')}
            aria-label="Back to homepage"
          >
            Back
          </button>

          <div className="hud-score-box" aria-live="polite">
            <div className="hud-height tabular">{hud.height}</div>
            <div className="hud-sub tabular">
              {hud.streak >= 2 ? `Streak ×${hud.streak}` : `Slab ${hud.massPct}%`}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={toggleMute}
            aria-pressed={muted}
          >
            {muted ? 'Muted' : 'Sound'}
          </button>
        </header>

        <div className="game-canvas-wrap" onPointerDown={handleCanvasTap}>
          <canvas ref={canvasRef} className="game-canvas" />
          <div className={`tap-hint ${hasTapped ? 'hidden' : ''}`}>
            Tap anywhere to drop the eraser
          </div>
        </div>

        {summary && (
          <GameOverSheet
            summary={summary}
            username={identity.username}
            assets={assets}
            savingScore={savingScore}
            isNewBest={newBestFlag}
            onReplay={handleReplay}
            onOpenLeaderboard={() => {
              setScreen('home');
              setShowLeaderboard(true);
            }}
          />
        )}
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="top-bar">
        <div className="brand-mark">
          <img
            src={ASSET_URLS.smearIdle}
            alt="Smear mascot"
            width={221}
            height={407}
            className="brand-sprite"
          />
          <div className="brand-copy">
            <span className="brand-name">Smear Stack</span>
            <span className="brand-ticker">$SMEAR</span>
          </div>
        </div>

        <nav className="top-nav" aria-label="Primary">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setShowLeaderboard(true)}
          >
            Leaderboard
          </button>
        </nav>
      </header>

      <section className="hero-sheet" aria-label="Game start">
        <div className="hero-art-frame">
          <img
            src={ASSET_URLS.heroSet}
            alt="Smear balancing nervously on a crooked stack of worn pink erasers over graph paper"
            width={1152}
            height={864}
            className="hero-art-img"
            fetchPriority="high"
          />
        </div>

        <div className="hero-copy">
          <h1 className="hero-title">Trying to erase 2026.</h1>
          <p className="hero-lead">
            Stack worn pink eraser slabs toward UNDO. Every overhang shaves off into crumbs,
            leaves a graphite smudge, and ends up{' '}
            <span className="proof-mark">making it worse</span>.
          </p>
        </div>

        <div className="identity-row">
          <span className="identity-label">
            {identity.isTelegram ? 'Telegram player' : 'Playing as'}
          </span>
          <span className="identity-value tabular">
            {identity.username} (Best {personalBest})
          </span>
        </div>

        {assetError && <p className="field-error">{assetError}</p>}

        <button
          type="button"
          className="btn btn-primary"
          disabled={!assets}
          onClick={() => setScreen('play')}
        >
          {assets ? 'Start stacking' : 'Loading 2D sprites...'}
        </button>
      </section>

      <section className="ledger-panel" aria-labelledby="top-stackers-heading">
        <div className="ledger-head">
          <h2 id="top-stackers-heading" className="ledger-title">Top stackers</h2>
          <span className="ledger-note">
            {isSupabaseConfigured ? 'Live Supabase board' : 'Local preview board'}
          </span>
        </div>

        {boardError && (
          <div className="empty-state">
            <p>{boardError}</p>
            <button type="button" className="btn btn-ghost" onClick={refreshLeaderboard}>
              Retry connection
            </button>
          </div>
        )}

        {loadingBoard ? (
          <p className="ledger-note">Loading scores...</p>
        ) : leaderboard.length === 0 ? (
          <div className="empty-state">
            <p>No runs recorded yet. Start stacking to set the first benchmark.</p>
          </div>
        ) : (
          <table className="lb-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th className="col-num">Height</th>
                <th className="col-num">Erased</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.slice(0, 5).map((entry, idx) => (
                <tr
                  key={entry.player_key}
                  className={entry.player_key === identity.playerKey ? 'lb-row-me' : ''}
                >
                  <td className="tabular">{idx + 1}</td>
                  <td>{entry.username}</td>
                  <td className="col-num">{entry.best_height}</td>
                  <td className="col-num">{Number(entry.erased_percent).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setShowLeaderboard(true)}
        >
          Open full rankings
        </button>
      </section>

      <section className="ledger-panel" aria-labelledby="rules-heading">
        <h2 id="rules-heading" className="ledger-title">How the eraser works</h2>

        <ul className="mechanics-rows">
          <li className="mechanic-row">
            <div className="mechanic-sprite-box">
              <img
                src={ASSET_URLS.blockClean}
                alt="Clean pink eraser slab"
                width={375}
                height={212}
                className="mechanic-sprite"
              />
            </div>
            <p className="mechanic-text">
              <strong>Tap or press Space</strong> when the sliding slab lines up with the tower.
            </p>
          </li>

          <li className="mechanic-row">
            <div className="mechanic-sprite-box">
              <img
                src={ASSET_URLS.shavingsPile}
                alt="Pile of curled pink eraser shavings"
                width={461}
                height={268}
                className="mechanic-sprite"
              />
            </div>
            <p className="mechanic-text">
              <strong>Overhang shaves away</strong> into pink crumbs, shrinking your next drop
              and smudging the seam.
            </p>
          </li>

          <li className="mechanic-row">
            <div className="mechanic-sprite-box">
              <img
                src={ASSET_URLS.undoNote}
                alt="Torn graph paper note reading UNDO"
                width={419}
                height={348}
                className="mechanic-sprite"
              />
            </div>
            <p className="mechanic-text">
              <strong>Perfect drops score 2× (+2)</strong>, and <strong>3+ in a row score 3× (+3)</strong> while wiping graphite off and widening the slab.
            </p>
          </li>
        </ul>

        {!identity.isTelegram && (
          <div className="field-group">
            <label htmlFor="guest-handle" className="field-label">
              Scoreboard name (browser mode)
            </label>
            <div className="modal-row-actions">
              <input
                id="guest-handle"
                type="text"
                className="text-input"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                onBlur={saveGuestHandle}
                placeholder="@yourhandle"
                autoCapitalize="none"
                autoCorrect="off"
                enterKeyHint="done"
                maxLength={24}
              />
              <button type="button" className="btn btn-ghost" onClick={saveGuestHandle}>
                Update name
              </button>
            </div>
            {handleError && <span className="field-error">{handleError}</span>}
          </div>
        )}
      </section>

      <footer className="site-footer">
        <span>$SMEAR on Solana</span>
        <span>Telegram Mini App</span>
      </footer>

      {showLeaderboard && (
        <LeaderboardModal
          entries={leaderboard}
          currentPlayerKey={identity.playerKey}
          onClose={() => setShowLeaderboard(false)}
        />
      )}
    </main>
  );
}
