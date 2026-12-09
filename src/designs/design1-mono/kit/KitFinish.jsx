// Kit S3 Finish: the winner moment (plan 2026-10-22 §9 S3, Kit Craft polish 2026-12-06).
// One presentational screen for every result: quick matches (MonoQuickMatch) and tournament
// results (MonoMatchResult). It renders a FinishModel (finishModel.js) and owns no sport rule.
//
// Colour: both cards use their own team gradient (teamColour.js); the winner is marked by the
// gold Winner tag and by being the big card, never by colour. Hand-drawn layer (trophy and
// confetti, never the name loop — it cut through winner names): scores, names, text and every
// control edge stay crisp; the header (navigation chrome) is never drawn.
// Motion plays once and is off under prefers-reduced-motion (confetti gone, trophy drawn still).
import { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useScoringBoard } from '../scoring/scoringProgressContext';
import { NEUTRAL, colourVars, deriveTeamColours } from '../../../lib/teamColour';
import { sportIdentityVars } from '../../../lib/sportIdentity';
import ShareScoreCardButton from '../components/ShareScoreCardButton';
import { GoArrow } from './KitParts';
import '../scoring/boardShell.css';
import './finish.css';

/** OS reduced-motion setting; a boolean override (tests, previews) wins. */
export function useReducedMotion(override) {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => (
    typeof override === 'boolean' ? override : Boolean(globalThis.matchMedia?.(query)?.matches)
  ));
  useEffect(() => {
    if (typeof override === 'boolean') { setReduced(override); return undefined; }
    const mq = globalThis.matchMedia?.(query);
    if (!mq) return undefined;
    const onChange = () => setReduced(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [override]);
  return reduced;
}

// moment-confetti.svg: arcs, waves, sparks, dashes, hooks and dabs (never letter-like loops), each
// on a 12-unit box. Placed in the card's right column only, so no piece ever sits under text.
const CONFETTI_SHAPES = {
  arc: 'M2 9.6C3.4 5 7.4 2.6 10.6 3.4',
  wave: 'M1.2 6.6C2.7 3.8 4.4 3.9 5.6 6.4C6.8 8.9 8.6 8.9 10.6 6',
  spark: 'M6 1.4C6.1 2.9 6.1 4.2 6 5.5M2 4.4C3.1 5.2 3.9 6 4.6 7M10 4.2C8.9 5.1 8.1 5.9 7.4 6.9',
  dash: 'M1.5 7.2C4.2 5.9 7.3 5.3 10.5 5.6',
  hook: 'M2 3C5.2 3.4 8.6 5.6 9.6 9.8',
  dab: 'M5.4 6.3C5.7 5.7 6.4 5.6 6.6 6.2',
};
// [shape, x%, y%, rotation, size px, gold?] — the on-colour plus three gold.
const CONFETTI = [
  ['arc', 4, 6, -20, 18], ['dab', 16, 30, 0, 15, true], ['spark', 4, 50, 10, 20],
  ['hook', 34, 50, -40, 19], ['wave', 62, 52, 30, 20], ['dash', 86, 46, -10, 18],
  ['arc', 20, 70, 120, 20], ['dash', 50, 68, 20, 22, true], ['spark', 76, 66, -15, 18],
  ['wave', 2, 86, -60, 17], ['hook', 36, 84, 70, 18], ['dab', 64, 88, 0, 15, true], ['arc', 88, 84, 40, 16],
];

function Confetti() {
  return (
    <div className="kit-fin-confetti" aria-hidden="true" data-testid="finish-confetti">
      {CONFETTI.map(([shape, x, y, r, size, gold], i) => (
        <span
          key={`${shape}-${x}-${y}`}
          className={gold ? 'is-gold' : undefined}
          style={{ left: `${x}%`, top: `${y}%`, '--r': `${r}deg`, '--d': `${i * 40}ms` }}
        >
          <svg width={size} height={size} viewBox="0 0 12 12" focusable="false">
            <path d={CONFETTI_SHAPES[shape]} strokeWidth={shape === 'dab' ? 3.4 : 1.35} />
          </svg>
        </span>
      ))}
    </div>
  );
}

// moment-trophy.svg, non-scaling 2.6px, in the card's on-colour.
const TROPHY = [
  'M13.2 9.4C13 17 14.6 24.4 23.8 25.2C33 25 35.2 17.4 34.8 9',
  'M10.8 9.9C19.3 8.8 28.6 8.6 37.3 9.3',
  'M13.6 12.6C9.4 11.4 6.6 13.4 7.4 16.6C8.2 19.6 11.4 20.6 15.3 19.8',
  'M34.4 12.4C38.6 11.2 41.6 13.2 40.8 16.4C40 19.4 36.8 20.6 32.9 19.8',
  'M23.6 25.4C23.9 27.6 23.7 30 24.1 32.3',
  'M17 32.6C16.6 34.6 16.7 36.4 16.6 38.4C21.6 38.8 26.6 38.7 31.6 38.3C31.4 36.4 31.4 34.4 31 32.4C26.4 32 21.6 32.1 15.6 32.6',
  'M17.6 12.8C17.5 15.2 18 17.3 19.3 19.1',
  'M40.6 2.6C40.9 4 41 5.2 40.9 6.4',
  'M43.6 6.4C44.6 5.8 45.6 5.4 46.6 5.2',
  'M43.2 9.6C44.2 9.8 45.2 10.2 46 10.8',
];

function Trophy() {
  return (
    <svg className="kit-fin-trophy" viewBox="0 0 48 42" aria-hidden="true" focusable="false" data-testid="finish-trophy">
      {TROPHY.map((d) => <path key={d} d={d} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

// The unit word under a set sport's own score (the model keeps unit null there, so the screen
// says it: "3 sets", "1 set"). Goals sports show bare totals (34 | 31); cricket carries overs.
const SET_SCORE_NOUN = {
  volleyball: ['set', 'sets'],
  tennis: ['set', 'sets'],
  badminton: ['game', 'games'],
  tabletennis: ['game', 'games'],
};

function setCaption(sportId, score, hasSetChips) {
  if (!hasSetChips) return null;
  const nouns = SET_SCORE_NOUN[sportId];
  if (!nouns) return null;
  return Number(score) === 1 ? nouns[0] : nouns[1];
}

const sideTeam = (model, side) => (side === 'team1' ? model.team1 : model.team2);
const other = (side) => (side === 'team1' ? 'team2' : 'team1');

// A name never splits inside a word: single long words shrink a step instead.
function nameSizeClass(name) {
  const longest = String(name || '').split(/\s+/).reduce((n, word) => Math.max(n, word.length), 0);
  if (longest > 16) return 'is-xlong';
  if (longest > 12) return 'is-long';
  return '';
}

// Score tiers by estimated rendered width, not character count (#315): a Test score
// ("210/all & 150/all") mixes narrow '/'/'l' glyphs with spaces, while 11 digits are
// all full tabular width. Widths are per-glyph em fractions for the condensed numeral
// face; the budget is the 60% text column of the winner card at a 360px phone
// (328px card − 36px padding, × 0.6 ≈ 175px), so tiers fit the narrowest phone first
// and hold at wider ones. The xlong tier wraps as the final fallback.
const GLYPH_EM = { '/': 0.3, '&': 0.58, ' ': 0.26, '.': 0.26, '-': 0.34, '–': 0.34, '—': 0.5, 'l': 0.24, 'i': 0.26, 'd': 0.5, 'a': 0.5, 'n': 0.52, 'o': 0.52 };

function scoreWidthUnits(score) {
  let units = 0;
  for (const ch of String(score ?? '')) units += GLYPH_EM[ch] ?? 0.48;
  return units;
}

function scoreSizeClass(score) {
  const units = scoreWidthUnits(score);
  if (units * 57.6 > 175) return units * 40 > 175 ? 'is-xlong' : 'is-long';
  return '';
}

function TeamRow({ team, prefix, label }) {
  const sizeClass = scoreSizeClass(team.score);
  return (
    <div className="kit-fin-row" style={{ '--row-tint': `var(${prefix}-tint)`, '--row-dot': `var(${prefix}-core)` }}>
      <i aria-hidden="true" />
      <span className="kit-fin-row-name">{label ? <span className="sr-only">{label}</span> : null}{team.name}</span>
      <span className={`kit-fin-row-score${sizeClass ? ` ${sizeClass}` : ''}`}>
        {team.score}
        {team.unit && <small>{team.unit}</small>}
      </span>
    </div>
  );
}
TeamRow.propTypes = {
  team: PropTypes.shape({ name: PropTypes.string, score: PropTypes.string, unit: PropTypes.string }).isRequired,
  prefix: PropTypes.string.isRequired,
  label: PropTypes.string,
};

/**
 * @param {object} props
 * @param {import('./finishModel').FinishModel} props.model
 * @param {string} props.sportId registry id (header badge)
 * @param {string} props.sportName
 * @param {string} [props.meta] the header's second line after the sport ("Best of 5 · 1h 12m")
 * @param {string} [props.team1Colour] team 1's picked colour (any hex; the engine gates it)
 * @param {string} [props.team2Colour]
 * @param {{label: string, onClick: Function}} [props.primary] the one Go (Rematch / Back to bracket); omit to hide it
 * @param {Array<{label: string, ariaLabel?: string, onClick?: Function, disabled?: boolean}>} props.secondary working navigation actions only — no handler, no button (never a disabled dead control).
 *   A short one-line `label` may carry the full wording in `ariaLabel` so uneven
 *   two-line buttons never break the row's symmetry.
 * @param {import('react').ReactNode} [props.notices] save/sync status, under the actions
 * @param {import('react').ReactNode} [props.footer] e.g. a quiet Sign in
 * @param {boolean} [props.reduceMotion] override for prefers-reduced-motion
 */
export default function KitFinish({
  model, sportId, sportName, meta, date, venue, team1Colour, team2Colour,
  primary, secondary = [], notices, footer, reduceMotion,
}) {
  useScoringBoard();
  const headingRef = useRef(null);
  const reduced = useReducedMotion(reduceMotion);
  const won = model.outcome === 'win' && (model.winnerSide === 'team1' || model.winnerSide === 'team2');

  // Focus lands on the outcome (a11y): a screen reader hears the result, and keyboard focus is
  // never left inside the finished scorer.
  useEffect(() => { headingRef.current?.focus(); }, []);

  const style = useMemo(() => {
    const { A, B } = deriveTeamColours(team1Colour, team2Colour);
    const vars = {
      ...sportIdentityVars(sportId),
      ...colourVars(A, '--kit-t1'),
      ...colourVars(B, '--kit-t2'),
      // Text on a team tint is the engine's fixed ink (tints are absolute, so this holds in dark).
      '--kit-fin-tint-ink': NEUTRAL.ink,
    };
    if (won) {
      const [win, lose] = model.winnerSide === 'team1' ? [A, B] : [B, A];
      Object.assign(vars, colourVars(win, '--kit-win'), colourVars(lose, '--kit-lose'));
    }
    return vars;
  }, [sportId, team1Colour, team2Colour, won, model.winnerSide]);

  const winner = won ? sideTeam(model, model.winnerSide) : null;
  const loser = won ? sideTeam(model, other(model.winnerSide)) : null;
  const metaLine = [sportName, meta].filter(Boolean).join(' · ');
  const hasSetChips = model.chips.some((chip) => chip.key.startsWith('set-'));
  const winnerCaption = winner ? (winner.unit || setCaption(sportId, winner.score, hasSetChips)) : null;
  const loserCaption = loser ? (loser.unit || setCaption(sportId, loser.score, hasSetChips)) : null;
  const winnerScoreTier = winner ? scoreSizeClass(winner.score) : '';
  const loserScoreTier = loser ? scoreSizeClass(loser.score) : '';
  const levelScore = `${model.team1.score}–${model.team2.score}`;
  const levelScoreTier = scoreSizeClass(levelScore);
  // Only working actions reach the DOM: no handler (or a disabled flag) means no button, never
  // a dead control.
  const actions = secondary.filter((action) => action && typeof action.onClick === 'function' && !action.disabled);
  const chipsLabel = hasSetChips ? 'Set scores'
    : sportId === 'cricket' ? 'Match summary'
      : sportId === 'kabaddi' ? 'Points breakdown' : 'Match summary';

  return (
    <section className="sb kit-screen kit-finish" data-team-board data-screen="finish" role="region" aria-label="Match result" style={style}>
      <header className="sb-top">
        <span className="kit-badge kit-fin-badge" aria-hidden="true" />
        <div className="sb-title">
          <b>{model.outcome === 'none' ? 'No result' : 'Full time'}</b>
          {metaLine && <small>{metaLine}</small>}
        </div>
      </header>

      <div className="fin-body">
        {won ? (
          <div className={`kit-fin-win${reduced ? '' : ' is-animated'}`} data-testid="winner-card">
            <Trophy />
            {!reduced && <Confetti />}
            <span className="kit-fin-medallion" aria-hidden="true">Winner</span>
            <h1 className={`kit-fin-name ${nameSizeClass(winner.name)}`.trim()} tabIndex={-1} ref={headingRef}>
              <span className="sr-only">Winner:</span>{' '}
              {winner.name}
            </h1>
            {model.detail && <p className="kit-fin-detail">{model.detail}</p>}
            <p className={winnerScoreTier ? `kit-fin-big ${winnerScoreTier}` : 'kit-fin-big'}>
              <span className="sr-only">{`${winner.name} `}</span>
              {winner.score}
              {winnerCaption && <small>{winnerCaption}</small>}
            </p>
          </div>
        ) : (
          <div className="kit-fin-level" data-testid="level-card">
            <h1 className="kit-fin-level-title" tabIndex={-1} ref={headingRef}>{model.headline}</h1>
            {!model.team1.unit && (
              <p className={levelScoreTier ? `kit-fin-level-big ${levelScoreTier}` : 'kit-fin-level-big'}>{levelScore}</p>
            )}
          </div>
        )}

        {won ? (
          <div
            className="kit-fin-win kit-fin-runner"
            style={{
              '--kit-win-hi': 'var(--kit-lose-hi)',
              '--kit-win-core': 'var(--kit-lose-core)',
              '--kit-win-lo': 'var(--kit-lose-lo)',
              '--kit-win-on': 'var(--kit-lose-on)',
            }}
          >
            <span className={`runner-name ${nameSizeClass(loser.name)}`.trim()}><span className="sr-only">Runner-up: </span>{loser.name}</span>
            <span className={loserScoreTier ? `runner-score ${loserScoreTier}` : 'runner-score'}>
              {loser.score}
              {loserCaption && <small>{loserCaption}</small>}
            </span>
          </div>
        ) : (
          <div className="kit-fin-rows">
            <TeamRow team={model.team1} prefix="--kit-t1" />
            <TeamRow team={model.team2} prefix="--kit-t2" />
          </div>
        )}

        {model.chips.length > 0 && (
          <ul className="kit-fin-chips" aria-label={chipsLabel}>
            {model.chips.map((chip) => (
              <li
                key={chip.key}
                className={`kit-fin-chip${chip.side ? '' : ' plain'}${chip.wide ? ' wide' : ''}`}
                style={chip.side ? { '--dot': `var(--kit-${chip.side === 'team1' ? 't1' : 't2'}-core)` } : undefined}
              >
                <span>{chip.label}</span> <b>{chip.score}</b>
                {chip.side && <span className="sr-only">{`, ${sideTeam(model, chip.side).name}`}</span>}
              </li>
            ))}
          </ul>
        )}

        <p className="sr-only" role="status" aria-live="polite">{model.ariaSummary}</p>

        <div className="kit-fin-actions">
          {primary && (
            <button type="button" className="se-go" onClick={primary.onClick}>
              {primary.label}
              <GoArrow />
            </button>
          )}
          <ShareScoreCardButton card={{ model, sportId, sportName, meta, date, venue, team1Colour, team2Colour }} />
          {actions.length > 0 && (
            <div className={`fin-nav fin-nav-${Math.min(actions.length, 3)}`}>
              {actions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  className="se-ctl"
                  onClick={action.onClick}
                  aria-label={action.ariaLabel || undefined}
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}
          {footer}
        </div>
        {notices && <div className="kit-fin-notices">{notices}</div>}
      </div>
    </section>
  );
}

KitFinish.propTypes = {
  model: PropTypes.shape({
    outcome: PropTypes.oneOf(['win', 'draw', 'none']).isRequired,
    winnerSide: PropTypes.oneOf(['team1', 'team2', null]),
    headline: PropTypes.string.isRequired,
    detail: PropTypes.string,
    team1: PropTypes.shape({ name: PropTypes.string, score: PropTypes.string, unit: PropTypes.string }).isRequired,
    team2: PropTypes.shape({ name: PropTypes.string, score: PropTypes.string, unit: PropTypes.string }).isRequired,
    chips: PropTypes.arrayOf(PropTypes.shape({
      key: PropTypes.string, label: PropTypes.string, score: PropTypes.string, side: PropTypes.string,
      wide: PropTypes.bool,
    })).isRequired,
    ariaSummary: PropTypes.string,
  }).isRequired,
  sportId: PropTypes.string,
  sportName: PropTypes.string,
  date: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  venue: PropTypes.string,
  meta: PropTypes.string,
  team1Colour: PropTypes.string,
  team2Colour: PropTypes.string,
  primary: PropTypes.shape({ label: PropTypes.string.isRequired, onClick: PropTypes.func }),
  secondary: PropTypes.arrayOf(PropTypes.shape({
    label: PropTypes.string.isRequired, ariaLabel: PropTypes.string, onClick: PropTypes.func, disabled: PropTypes.bool,
  })),
  notices: PropTypes.node,
  footer: PropTypes.node,
  reduceMotion: PropTypes.bool,
};
