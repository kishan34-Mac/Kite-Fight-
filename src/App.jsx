import { useCallback, useEffect, useRef, useState } from 'react';
import { Game } from './game/Game.js';
import Intro from './ui/Intro.jsx';
import Hud from './ui/Hud.jsx';
import PauseOverlay from './ui/PauseOverlay.jsx';
import EndCard from './ui/EndCard.jsx';
import PullButton from './ui/PullButton.jsx';

export default function App() {
  const canvasRef = useRef(null);
  const gameRef = useRef(null);
  const [snapshot, setSnapshot] = useState(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const game = new Game(canvas);
    gameRef.current = game;

    const unsubscribe = game.subscribe((next) => {
      setSnapshot(next);
    });

    if (typeof game.getSnapshot === 'function') {
      setSnapshot(game.getSnapshot());
    }

    return () => {
      unsubscribe?.();
      game.destroy();
      gameRef.current = null;
    };
  }, []);

  const handleStart = useCallback((config) => {
    gameRef.current?.startSession(config);
  }, []);

  const handleRestart = useCallback(() => {
    gameRef.current?.restartSession();
  }, []);

  const handleTogglePause = useCallback(() => {
    gameRef.current?.togglePause();
  }, []);

  const handleResume = useCallback(() => {
    gameRef.current?.setPaused(false);
  }, []);

  const handleToggleMute = useCallback(() => {
    gameRef.current?.toggleMute();
  }, []);

  const handleTouchPull = useCallback((down) => {
    gameRef.current?.setTouchPull(down);
  }, []);

  const handleSpawnRival = useCallback(() => {
    gameRef.current?.spawnDebugRival();
  }, []);

  const hideCursor = Boolean(
    snapshot && snapshot.phase === 'playing' && !snapshot.isTouch
  );

  return (
    <div className="app-shell">
      <canvas
        ref={canvasRef}
        className={`game-canvas${hideCursor ? ' game-canvas--hide-cursor' : ''}`}
      />

      {snapshot && snapshot.phase === 'intro' && (
        <Intro
          bestScore={snapshot.bestScore}
          initialWish={snapshot.wishText}
          initialColors={snapshot.colors}
          onStart={handleStart}
        />
      )}

      {snapshot && (snapshot.phase === 'playing' || snapshot.phase === 'paused') && (
        <Hud
          state={snapshot}
          onToggleMute={handleToggleMute}
          onTogglePause={handleTogglePause}
          onSpawnRival={handleSpawnRival}
        />
      )}

      {snapshot && snapshot.phase === 'paused' && (
        <PauseOverlay onResume={handleResume} />
      )}

      {snapshot && snapshot.isTouch && snapshot.phase === 'playing' && (
        <PullButton active={Boolean(snapshot.kheench)} onChange={handleTouchPull} />
      )}

      {snapshot && snapshot.phase === 'ended' && (
        <EndCard state={snapshot} onRestart={handleRestart} />
      )}
    </div>
  );
}
