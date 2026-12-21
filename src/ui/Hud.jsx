import { useEffect, useRef, useState } from 'react';

function formatTime(seconds) {
  const safe = Math.max(0, Math.ceil(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function LifeKiteIcon({ alive, colors }) {
  const primary = alive ? colors?.primary || '#ff9a3c' : '#b79e8d';
  const secondary = alive ? colors?.secondary || '#e0527a' : '#ccb9ab';
  return (
    <svg
      className={`life-kite${alive ? '' : ' life-kite--lost'}`}
      viewBox="0 0 24 28"
      aria-hidden="true"
    >
      <polygon points="12,1 2,13 12,24" fill={primary} />
      <polygon points="12,1 22,13 12,24" fill={secondary} />
      <line x1="12" y1="1" x2="12" y2="24" stroke="#3a1f14" strokeWidth="1" opacity="0.55" />
      <polygon points="12,23 9,27 15,27" fill={secondary} />
    </svg>
  );
}

function MuteIcon({ muted }) {
  if (muted) {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        <line x1="22" y1="9" x2="16" y2="15" />
        <line x1="16" y1="9" x2="22" y2="15" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5L6 9H2v6h4l5 4V5z" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}

function PauseIcon({ paused }) {
  if (paused) {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <polygon points="6,4 20,12 6,20" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="4" width="4.5" height="16" rx="1.2" />
      <rect x="13.5" y="4" width="4.5" height="16" rx="1.2" />
    </svg>
  );
}

export default function Hud({ state, onToggleMute, onTogglePause, onSpawnRival }) {
  const maxLives = state.maxLives || 3;
  const lives = Math.max(0, state.lives ?? maxLives);
  const streak = state.streak || 0;
  const isPaused = state.phase === 'paused';
  const lowTime = state.timeLeft > 0 && state.timeLeft <= 15 && !isPaused;

  const popKeyRef = useRef(0);
  const prevPopIdRef = useRef(null);
  const [popKey, setPopKey] = useState(0);

  const isPopObject = Boolean(state.popText && typeof state.popText === 'object');
  const popLabel = isPopObject ? state.popText.text || '' : state.popText || '';
  const popId = isPopObject ? state.popText.id : popLabel;

  useEffect(() => {
    if (popLabel && popId !== prevPopIdRef.current) {
      popKeyRef.current += 1;
      setPopKey(popKeyRef.current);
    }
    prevPopIdRef.current = popLabel ? popId : null;
  }, [popLabel, popId]);

  const popStyle = isPopObject
    ? {
        transform: `translate(-50%, -50%) scale(${state.popText.scale ?? 1})`,
        opacity: state.popText.alpha ?? 1,
      }
    : undefined;

  const rawContacts = state.debugInfo?.contacts;
  const contactList = Array.isArray(rawContacts) ? rawContacts : [];

  return (
    <div className="hud">
      <div className="hud-top">
        <div className="hud-top-left">
          <div className="chip hud-score-chip" aria-label={`Score ${state.score}, ${lives} of ${maxLives} lives left`}>
            <span className="hud-score-label">Score</span>
            <span className="hud-score-value">{state.score ?? 0}</span>
            <div className="hud-lives">
              {Array.from({ length: maxLives }).map((_, i) => (
                <LifeKiteIcon key={i} alive={i < lives} colors={state.colors} />
              ))}
            </div>
          </div>

          {streak >= 2 && (
            <div
              className={`hud-streak${streak >= 3 ? ' hud-streak--hot' : ''}`}
              aria-live="polite"
            >
              <span>x{streak} streak</span>
            </div>
          )}
        </div>

        <div className="hud-top-center">
          <div
            className={`chip hud-timer${lowTime ? ' hud-timer--low' : ''}`}
            aria-label={`Time remaining ${formatTime(state.timeLeft)}`}
          >
            {formatTime(state.timeLeft)}
          </div>
        </div>

        <div className="hud-top-right">
          <div className="hud-actions">
            <button
              type="button"
              className="hud-icon-btn"
              onClick={onToggleMute}
              aria-label={state.muted ? 'Unmute sound' : 'Mute sound'}
              aria-pressed={Boolean(state.muted)}
              title={state.muted ? 'Unmute (M)' : 'Mute (M)'}
            >
              <MuteIcon muted={Boolean(state.muted)} />
            </button>
            <button
              type="button"
              className="hud-icon-btn"
              onClick={onTogglePause}
              aria-label={isPaused ? 'Resume game' : 'Pause game'}
              aria-pressed={isPaused}
              title={isPaused ? 'Resume (P)' : 'Pause (P)'}
            >
              <PauseIcon paused={isPaused} />
            </button>
          </div>

          {state.debugEnabled && (
            <aside className="chip debug-panel" aria-label="Debug panel">
              <div className="debug-row">
                <span>FPS</span>
                <strong>{Math.round(state.debugInfo?.fps || 0)}</strong>
              </div>
              <div className="debug-row">
                <span>Rivals</span>
                <strong>{state.debugInfo?.rivalCount ?? 0}</strong>
              </div>
              {state.godmode && (
                <div className="debug-row">
                  <span>Mode</span>
                  <span className="debug-badge">Godmode</span>
                </div>
              )}

              {contactList.length > 0 && (
                <div className="debug-contacts">
                  {contactList.map((c, idx) => (
                    <div key={c.id ?? idx} className="debug-contact-item">
                      <span>
                        <span
                          className="debug-swatch-dot"
                          style={{ background: c.rivalColor || '#e0527a' }}
                        />
                        #{c.id ?? idx + 1}
                      </span>
                      <span>
                        P:{Number(c.meterPlayer || 0).toFixed(2)} R:{Number(c.meterRival || 0).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                className="debug-btn"
                onClick={onSpawnRival}
              >
                Spawn rival
              </button>
            </aside>
          )}
        </div>
      </div>

      {popLabel && (
        <div
          key={popKey}
          className={`hud-pop${isPopObject ? ' hud-pop--manual' : ''}`}
          style={popStyle}
          role="status"
          aria-live="assertive"
        >
          {popLabel}
        </div>
      )}

      <div className="hud-bottom">
        {state.toast && (
          <div className="chip hud-toast" role="status" aria-live="polite">
            {state.toast}
          </div>
        )}
      </div>
    </div>
  );
}
