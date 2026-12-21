import { useEffect, useRef, useState } from 'react';
import { PLAYER_SWATCHES } from '../game/Kite.js';

const DEFAULT_WISH = 'Is saal sab achha';
const BEST_KEY = 'patang_best_v1';

function readStoredBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const parsed = parseInt(raw || '0', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function DiamondSwatchIcon({ colors }) {
  return (
    <svg
      className="swatch-svg"
      viewBox="0 0 40 48"
      aria-hidden="true"
    >
      <polygon points="20,2 3,22 20,40" fill={colors.primary} />
      <polygon points="20,2 37,22 20,40" fill={colors.secondary} />
      <path
        d="M4.5,21 Q20,10 35.5,21"
        fill="none"
        stroke={colors.accent || '#3a1f14'}
        strokeWidth="1.4"
      />
      <line
        x1="20"
        y1="2"
        x2="20"
        y2="40"
        stroke={colors.accent || '#3a1f14'}
        strokeWidth="1.2"
      />
      <polygon points="20,39 14,46 26,46" fill={colors.secondary} />
      <circle cx="20" cy="19" r="1.8" fill="#3a1f14" />
    </svg>
  );
}

export default function Intro({ bestScore, initialWish, initialColors, onStart }) {
  const [wishText, setWishText] = useState(() =>
    typeof initialWish === 'string' && initialWish.length > 0
      ? initialWish.slice(0, 28)
      : DEFAULT_WISH
  );
  const [selectedIndex, setSelectedIndex] = useState(() => {
    if (initialColors) {
      const idx = PLAYER_SWATCHES.findIndex(
        (s) => s.primary === initialColors.primary && s.secondary === initialColors.secondary
      );
      if (idx >= 0) return idx;
    }
    return 0;
  });
  const startingRef = useRef(false);

  useEffect(() => {
    startingRef.current = false;
  }, []);

  const displayedBest = Math.max(Number(bestScore) || 0, readStoredBest());

  const handleSubmit = (event) => {
    event.preventDefault();
    if (startingRef.current) return;
    startingRef.current = true;

    const trimmed = wishText.trim().slice(0, 28);
    const chosen = PLAYER_SWATCHES[selectedIndex] || PLAYER_SWATCHES[0];
    onStart?.({
      wishText: trimmed || DEFAULT_WISH,
      colors: chosen,
    });
  };

  return (
    <div className="overlay-backdrop overlay-backdrop--intro">
      <section className="card intro-card" aria-labelledby="patang-title">
        <header className="intro-header">
          <h1 id="patang-title" className="intro-title">
            पतंग
          </h1>
          <p className="intro-subtitle">PATANG · Makar Sankranti</p>
          {displayedBest > 0 && (
            <div className="intro-best" aria-label={`Best score ${displayedBest}`}>
              <span>★ Best</span>
              <span>{displayedBest}</span>
            </div>
          )}
        </header>

        <form className="intro-form" onSubmit={handleSubmit}>
          <div className="intro-field">
            <div className="intro-label-row">
              <label htmlFor="wish-input" className="intro-label">
                अपनी ख्वाहिश लिखो
              </label>
              <span className="intro-counter" aria-hidden="true">
                {wishText.length}/28
              </span>
            </div>
            <input
              id="wish-input"
              className="intro-input"
              type="text"
              maxLength={28}
              value={wishText}
              onChange={(e) => setWishText(e.target.value.slice(0, 28))}
              placeholder={DEFAULT_WISH}
              autoComplete="off"
              spellCheck="false"
            />
          </div>

          <div
            className="intro-swatches"
            role="group"
            aria-label="Kite color swatches"
          >
            {PLAYER_SWATCHES.map((swatch, index) => {
              const active = index === selectedIndex;
              return (
                <button
                  key={swatch.name}
                  type="button"
                  className={`swatch-btn${active ? ' swatch-btn--active' : ''}`}
                  aria-label={`${swatch.name} kite color`}
                  aria-pressed={active}
                  title={swatch.name}
                  onClick={() => setSelectedIndex(index)}
                >
                  <DiamondSwatchIcon colors={swatch} />
                </button>
              );
            })}
          </div>

          <div className="intro-chips" aria-label="How to play">
            <span className="instruction-chip">Mouse hilao = patang udao</span>
            <span className="instruction-chip">Click dabake rakho = खींच (पेंच)</span>
            <span className="instruction-chip">काटो और लूट लो</span>
          </div>

          <button type="submit" className="btn-primary">
            <span>छत पर जाओ →</span>
          </button>
        </form>
      </section>
    </div>
  );
}
