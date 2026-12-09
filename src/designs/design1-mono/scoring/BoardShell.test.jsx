import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { parse } from 'postcss';
import { createRef } from 'react';
import SpectatorOptions from '../live/SpectatorOptions';
import { BoardBar, BoardHeader, BoardOptionsSheet, BoardSheetGroup } from './BoardShell';

// The scorer chrome every sport's board reuses (Kit F0). Sport-specific boards are tested on
// their own (TeamSetsBoard.test.jsx); this pins what the shell promises any of them.

const shellCss = readFileSync(`${import.meta.dirname}/boardShell.css`, 'utf8');
const cricketCss = readFileSync(`${import.meta.dirname}/cricketBoard.css`, 'utf8');
const watchCss = readFileSync(`${import.meta.dirname}/../live/watchMatch.css`, 'utf8');

describe('BoardHeader', () => {
  it('shows the title, Live only while shared, and a neutral Finish control', () => {
    const onFinish = vi.fn();
    const { rerender } = render(<BoardHeader title="Sharks v Jets" subtitle="Volleyball" onFinish={onFinish} />);
    expect(screen.getByText('Sharks v Jets')).toBeInTheDocument();
    expect(screen.queryByText('Live')).toBeNull();
    const finish = screen.getByRole('button', { name: 'Finish' });
    expect(finish).toHaveClass('se-ctl');
    fireEvent.click(finish);
    expect(onFinish).toHaveBeenCalledTimes(1);

    rerender(<BoardHeader title="Sharks v Jets" subtitle="Volleyball" isLive onFinish={onFinish} />);
    expect(screen.getByText('Live')).toHaveClass('sb-live');
  });

  it('keeps the sport subtitle as plain text when an existing caller passes a sport colour', () => {
    render(<BoardHeader title="A v B" subtitle="Cricket" sportColour="var(--sport-core)" onFinish={() => {}} />);
    expect(screen.getByText('Cricket').children).toHaveLength(0);
  });
});

describe('BoardBar', () => {
  it('always shows Undo; disabled says there is nothing to undo', () => {
    const props = { undoHint: 'back to 3–2', onUndo: vi.fn(), sheetId: 's', sheetOpen: false, onMore: vi.fn(), progress: <span>Set 2</span> };
    const { rerender } = render(<BoardBar canUndo {...props} />);
    const undo = screen.getByRole('button', { name: 'Undo last action' });
    expect(undo).toHaveClass('se-ctl');
    expect(undo).toHaveTextContent('back to 3–2');
    expect(undo).toHaveAccessibleDescription('back to 3–2');
    expect(undo).toHaveAttribute('title', 'back to 3–2');
    expect(undo.querySelector('.sr-only')).toHaveTextContent('back to 3–2');
    rerender(<BoardBar canUndo={false} {...props} />);
    expect(undo).toBeDisabled();
    expect(undo).toHaveTextContent('Nothing to undo');
    expect(undo.querySelector('.sr-only')).toHaveTextContent('Nothing to undo');
    expect(screen.getByRole('button', { name: 'Match options' })).toHaveTextContent('More');
    fireEvent.click(screen.getByRole('button', { name: 'Match options' }));
    expect(props.onMore).toHaveBeenCalledTimes(1);
  });

  it('uses the 3-part progress bar when supplied and keeps the legacy bar for callers without progress', () => {
    const props = { canUndo: true, undoHint: 'back to 3–2', onUndo: vi.fn(), sheetId: 's', sheetOpen: false, onMore: vi.fn() };
    const view = render(<BoardBar {...props} progress={<span>Set 2</span>} />);
    expect(screen.getByRole('group', { name: 'Match progress' })).toHaveTextContent('Set 2');
    expect(screen.getByRole('group', { name: 'Match tools' })).toHaveClass('sb-bar-progress');
    expect(screen.getByRole('button', { name: 'Match options' })).toHaveTextContent('More');
    view.rerender(<BoardBar {...props} />);
    expect(screen.queryByRole('group', { name: 'Match progress' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Match tools' })).not.toHaveClass('sb-bar-progress');
    expect(screen.getByRole('button', { name: 'Undo last action' }).querySelector('.sb-undo-w')).toHaveTextContent('back to 3–2');
    expect(screen.getByRole('button', { name: 'Match options' })).not.toHaveTextContent('More');
  });
});

describe('BoardOptionsSheet', () => {
  it('renders the board content, then Discard last in its own group, and closes before discarding', () => {
    const onClose = vi.fn();
    const onDiscard = vi.fn();
    render(
      <BoardOptionsSheet id="opts" open onClose={onClose} onDiscard={onDiscard}>
        <BoardSheetGroup><button type="button" className="sb-row">Swap sides</button></BoardSheetGroup>
      </BoardOptionsSheet>,
    );
    const rows = screen.getAllByRole('button').filter((b) => b.classList.contains('sb-row'));
    expect(rows.map((b) => b.textContent)).toEqual(['Swap sides', 'Discard match']);
    expect(rows[1]).toHaveClass('sb-row-danger');
    expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus();
    fireEvent.click(rows[1]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('shows the configured match rules read-only inside the sheet (#303)', () => {
    render(
      <BoardOptionsSheet id="opts" open onClose={vi.fn()} rulesSummary="25 points to win · Win by 2 · Draws allowed">
        <BoardSheetGroup><button type="button" className="sb-row">Swap sides</button></BoardSheetGroup>
      </BoardOptionsSheet>,
    );
    const rules = screen.getByRole('group', { name: 'Match rules' });
    expect(rules).toHaveTextContent('Match rules');
    expect(rules).toHaveTextContent('25 points to win · Win by 2 · Draws allowed');
    // Read-only: no control inside the summary, and it sits above the board content.
    expect(rules.querySelectorAll('button, a, input, select')).toHaveLength(0);
    const sheet = screen.getByRole('dialog', { name: 'Match options' });
    expect(sheet.textContent.indexOf('25 points to win')).toBeLessThan(sheet.textContent.indexOf('Swap sides'));
  });

  it('omits the rules summary when the board passes none', () => {
    render(
      <BoardOptionsSheet id="opts" open onClose={vi.fn()}>
        <BoardSheetGroup><button type="button" className="sb-row">Swap sides</button></BoardSheetGroup>
      </BoardOptionsSheet>,
    );
    expect(screen.queryByRole('group', { name: 'Match rules' })).toBeNull();
    expect(screen.queryByText('Match rules')).toBeNull();
  });
});

describe('boardShell.css', () => {
  it('keeps every shell row thumb-sized and adds no raw colour', () => {
    const code = shellCss.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/i);
    for (const [, px] of code.matchAll(/min-height:\s*(\d+)px/g)) expect(Number(px)).toBeGreaterThanOrEqual(48);
  });

  it('never shrinks a .se-ctl below its 48px minimum', () => {
    expect(shellCss).not.toMatch(/\.sb-(finish|sheet-close)\s*\{[^}]*min-height/);
  });

  it('applies Craft to team boards in the shell and to Cricket in cricketBoard.css (#302)', () => {
    const { container } = render(<>
      <div className="sb" data-team-board=""><button className="se-ctl" disabled /><button className="se-go" disabled /><button className="se-go" /></div>
      <div className="mono-scorer-screen cricket-board"><div className="sb crb"><button className="se-ctl" /><button className="se-go" /></div></div>
      <SpectatorOptions buttonRef={createRef()} token="preview" tv={false} onSwitchView={vi.fn()} />
    </>);
    const [teamUndo, teamLocked, teamForward, cricketUndo, cricketForward] = container.querySelectorAll('.sb button');
    const spectatorMenu = screen.getByRole('button', { name: 'Match options' });
    fireEvent.click(spectatorMenu);
    const spectatorSheet = screen.getByRole('dialog', { name: 'Match options' });
    expect(spectatorSheet).toHaveClass('mono-sheet');
    expect(spectatorSheet.closest('.sb')).toBeNull();

    // The shell no longer carries .crb branches, and the bar icon rule is
    // progress-only, so legacy Cricket/Kabaddi bars keep their native icons.
    expect(shellCss).not.toContain('.crb');
    expect(shellCss).not.toMatch(/\.sb-bar svg/);
    expect(shellCss).toContain('.sb-bar-progress svg');

    const collect = (css) => {
      const washes = []; const lifts = []; const hairlines = []; const reducedPresses = [];
      parse(css).walkRules((rule) => {
        rule.walkDecls((declaration) => {
          if (declaration.prop === 'background' && declaration.value.includes('radial-gradient(')) washes.push(rule.selector);
          if (declaration.prop === 'box-shadow' && /inset 0 0 0 1px var\(--sb-hair\), var\(--s[be]-lift\)/.test(declaration.value)) lifts.push(rule.selector);
          if (declaration.prop === 'box-shadow' && declaration.value === 'inset 0 0 0 1px var(--sb-hair)') hairlines.push(rule.selector);
          if (declaration.prop === 'transform' && declaration.value === 'none' && rule.parent.params === '(prefers-reduced-motion: reduce)') {
            reducedPresses.push(rule.selector.replace(':active', ''));
          }
        });
      });
      return { washes, lifts, hairlines, reducedPresses };
    };
    const shell = collect(shellCss);
    const cricket = collect(cricketCss);
    const matches = (rules, elements) => elements.map(element => rules.some(selector => element.matches(selector)));
    // Wash: shell paints team boards; cricketBoard.css paints the full-bleed
    // .mono-scorer-screen.cricket-board root behind the header.
    expect(matches(shell.washes, [teamUndo.closest('.sb'), cricketUndo.closest('.mono-scorer-screen'), spectatorSheet])).toEqual([true, false, false]);
    expect(matches(cricket.washes, [cricketUndo.closest('.mono-scorer-screen'), teamUndo.closest('.sb')])).toEqual([true, false]);
    // Lift: team controls from the shell, cricket .se-go from cricketBoard.css.
    expect(matches(shell.lifts, [teamForward, spectatorMenu])).toEqual([true, false]);
    expect(matches(cricket.lifts, [cricketForward, teamForward])).toEqual([true, false]);
    // Disabled hairline: shell for team boards; cricket .se-ctl uses its own edge rule.
    expect(matches(shell.hairlines, [teamUndo, teamLocked, cricketUndo, teamForward])).toEqual([true, true, false, false]);
    // Reduced-motion press: shell for team boards, cricketBoard.css for cricket keys.
    expect(matches(shell.reducedPresses, [teamForward, cricketForward, spectatorMenu])).toEqual([true, false, false]);
    expect(matches(cricket.reducedPresses, [cricketUndo, teamForward])).toEqual([true, false]);
    expect(watchCss).toMatch(/:is\(\.watch-heading, \.kw-top, \.tv-controls\) \.sb-more, \.watch-load\s*\{[^}]*border:\s*1px[^}]*box-shadow:\s*var\(--se-lift\)/s);
    expect(watchCss).toMatch(/:is\(\.watch-heading, \.kw-top, \.tv-controls\) \.sb-more:active:not\(:disabled\), \.watch-load:active:not\(:disabled\)\s*\{[^}]*box-shadow:\s*none/s);
  });
});
