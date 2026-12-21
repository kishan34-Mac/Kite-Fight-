import { useRef, useState } from 'react';
import { downloadScoreCard } from '../game/ScoreCard.js';

function MiniKite({ colors }) {
  return (
    <svg width="20" height="24" viewBox="0 0 24 28" aria-hidden="true">
      <polygon points="12,1 2,13 12,24" fill={colors?.primary || '#ff9a3c'} />
      <polygon points="12,1 22,13 12,24" fill={colors?.secondary || '#e0527a'} />
      <line x1="12" y1="1" x2="12" y2="24" stroke="#3a1f14" strokeWidth="1" opacity="0.55" />
      <polygon points="12,23 9,27 15,27" fill={colors?.secondary || '#e0527a'} />
    </svg>
  );
}

export default function EndCard({ state, onRestart }) {
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const restartingRef = useRef(false);

  const title = state.endReason === 'time' ? 'शाम ढल गई' : 'डोर कट गई';

  const handleRestart = () => {
    if (restartingRef.current) return;
    restartingRef.current = true;
    onRestart?.();
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    setFeedback(null);
    try {
      await downloadScoreCard({
        score: state.score ?? 0,
        kitesCut: state.kitesCut ?? 0,
        kitesLooted: state.kitesLooted ?? 0,
        bestStreak: state.bestStreak ?? 0,
        bestScore: state.bestScore ?? 0,
        wishText: state.wishText || '',
        colors: state.colors,
        endReason: state.endReason,
      });
      setFeedback({ type: 'ok', text: 'Score card saved!' });
    } catch {
      setFeedback({ type: 'error', text: 'Could not generate score card. Please try again.' });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="overlay-backdrop overlay-backdrop--dim" role="dialog" aria-modal="true" aria-labelledby="end-title">
      <section className="card end-card">
        <h2 id="end-title" className="end-title">
          {title}
        </h2>

        {state.wishText && (
          <div className="end-wish-pill">
            <MiniKite colors={state.colors} />
            <span className="end-wish-text">{state.wishText}</span>
          </div>
        )}

        <div className="end-stats" aria-label="Session stats">
          <div className="stat-tile stat-tile--wide">
            <div className="stat-value">{state.score ?? 0}</div>
            <div className="stat-label">Score</div>
          </div>
          <div className="stat-tile">
            <div className="stat-value">{state.kitesCut ?? 0}</div>
            <div className="stat-label">Kites cut</div>
          </div>
          <div className="stat-tile">
            <div className="stat-value">{state.kitesLooted ?? 0}</div>
            <div className="stat-label">Kites looted</div>
          </div>
          <div className="stat-tile">
            <div className="stat-value">{state.bestStreak ?? 0}</div>
            <div className="stat-label">Best streak</div>
          </div>
          <div className="stat-tile">
            <div className="stat-value">{state.bestScore ?? 0}</div>
            <div className="stat-label">Best score</div>
          </div>
        </div>

        <div className="end-actions">
          <button type="button" className="btn-primary" onClick={handleRestart}>
            फिर से उड़ाओ
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleDownload}
            disabled={downloading}
          >
            {downloading ? 'Preparing score card…' : 'Score card download'}
          </button>
        </div>

        {feedback && (
          <p
            className={`end-feedback${feedback.type === 'error' ? ' end-feedback--error' : ''}`}
            role="status"
            aria-live="polite"
          >
            {feedback.text}
          </p>
        )}
      </section>
    </div>
  );
}
