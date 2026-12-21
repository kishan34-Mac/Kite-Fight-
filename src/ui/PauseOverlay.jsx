export default function PauseOverlay({ onResume }) {
  return (
    <div className="overlay-backdrop overlay-backdrop--dim" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <div className="card pause-card">
        <h2 id="pause-title" className="pause-title">
          रुका हुआ
        </h2>
        <p className="pause-hint">Press P or tap Resume to keep flying.</p>
        <button type="button" className="btn-primary" onClick={onResume}>
          Resume
        </button>
      </div>
    </div>
  );
}
