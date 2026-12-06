import { useState } from 'react';
import '../kit/kit.css';
import '../kit/setup.css';

// C6b opening-lineup / innings-break setup step. A FULL-SCREEN step (not a bottom
// sheet) in the Kit Craft setup language (kit/setup.css + kit/kit.css): the labelled
// fields, segmented squad picks and Go confirm read as the same surface as the
// Cricket rules step. Picks the opening striker, non-striker, and bowler for the
// upcoming innings. Squads are [{id,name}] (may be empty -> free-text entry like the
// PlayerPickerSheet). Confirm is disabled until striker != non-striker and a
// bowler is chosen.

// Accept a squad entry as { id, name } or a bare string; normalize to { id, name }.
function normOption(p) {
  if (p && typeof p === 'object') {
    const id = p.id ?? p.name;
    return { id, name: p.name ?? p.id ?? id };
  }
  return { id: p, name: p };
}

// One role field: squad options as a Kit segmented control + a free-text fallback.
// `excludeId` disables the option already taken by the sibling batter.
function RoleField({ label, options, value, onChange, excludeId = null, testid }) {
  const inSquad = value && options.some((o) => o.id === value.id);
  return (
    <div className="kit-setup-field" data-testid={testid}>
      <span className="kit-setup-label">{label}</span>
      {options.length ? (
        <div
          className="kit-seg"
          role="group"
          aria-label={label}
          style={{ '--kit-seg-cols': Math.min(3, Math.max(1, options.length)) }}
        >
          {options.map((o) => {
            const disabled = excludeId != null && o.id === excludeId;
            const on = value?.id === o.id;
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={on ? 'true' : 'false'}
                disabled={disabled}
                onClick={() => onChange({ id: o.id, name: o.name })}
              >
                {o.name}
              </button>
            );
          })}
        </div>
      ) : null}
      <input
        type="text"
        className="kit-setup-input kit-lineup-input"
        placeholder={options.length ? 'Or add a name' : 'Enter name'}
        aria-label={label}
        value={value && !inSquad ? value.name : ''}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v.trim() ? { id: v.trim(), name: v.trim() } : null);
        }}
      />
    </div>
  );
}

export default function MonoCricketInningsSetup({
  title,
  subtitle = null,
  battingSquad = [],
  bowlingSquad = [],
  onConfirm,
}) {
  const batOptions = (battingSquad || []).map(normOption);
  const bowlOptions = (bowlingSquad || []).map(normOption);

  const [striker, setStriker] = useState(null);
  const [nonStriker, setNonStriker] = useState(null);
  const [bowler, setBowler] = useState(null);

  const valid = !!(striker && nonStriker && bowler && striker.id !== nonStriker.id);

  const confirm = () => {
    if (!valid) return;
    onConfirm?.({ striker, nonStriker, bowler });
  };

  return (
    <div className="kit-innings-setup" data-testid="innings-setup">
      <style>{STYLES}</style>
      <div className="kit-setup-title">
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>

      <RoleField
        label="Striker"
        testid="setup-striker"
        options={batOptions}
        value={striker}
        onChange={setStriker}
        excludeId={nonStriker?.id ?? null}
      />
      <RoleField
        label="Non-striker"
        testid="setup-nonstriker"
        options={batOptions}
        value={nonStriker}
        onChange={setNonStriker}
        excludeId={striker?.id ?? null}
      />
      <RoleField
        label="Opening bowler"
        testid="setup-bowler"
        options={bowlOptions}
        value={bowler}
        onChange={setBowler}
      />

      {striker && nonStriker && striker.id === nonStriker.id ? (
        <p className="kit-lineup-warn" role="alert">
          Striker and non-striker must be different players.
        </p>
      ) : null}

      <div className="kit-setup-field">
        <button
          type="button"
          className="se-go"
          data-testid="setup-confirm"
          disabled={!valid}
          onClick={confirm}
        >
          Confirm line-up
        </button>
      </div>
    </div>
  );
}

// Only what Kit doesn't ship: the step shell, the segmented fallback when a squad
// is empty, the danger-hint and the disabled Go. Everything else is kit/setup.css,
// kit/kit.css and index.css (.se-go) — Kit tokens only, no raw colours.
const STYLES = `
.kit-innings-setup { max-width: 390px; margin: 0 auto; display: flex; flex-direction: column; padding: 16px 14px calc(16px + var(--se-safe-bottom)); }
.kit-innings-setup .kit-setup-title { margin-bottom: 2px; }
.kit-innings-setup .kit-lineup-input { margin-top: 8px; }
.kit-innings-setup .kit-seg button:disabled { opacity: 0.4; cursor: not-allowed; }
.kit-lineup-warn { margin: 2px 2px 0; color: var(--se-color-danger); font-size: 0.82rem; font-weight: 700; }
.kit-innings-setup .se-go:disabled { opacity: 0.45; cursor: not-allowed; box-shadow: inset 0 0 0 1px var(--se-color-line-soft); }
`;
