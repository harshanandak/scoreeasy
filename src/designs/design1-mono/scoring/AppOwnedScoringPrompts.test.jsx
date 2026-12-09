import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { AppScoringConfirmDialog, AppScoringNotice, useAppScoringPrompt } from '../components/AppScoringPrompt';
import { isTopmostModalSurface } from '../components/appConfirmUtils';
import MonoSheet from '../components/MonoSheet';

const scoringComponents = [
  'MonoCricketLiveScore.jsx',
  'MonoCricketTestLiveScore.jsx',
  'MonoGoalsLiveScore.jsx',
  'MonoSetsLiveScore.jsx',
  'MonoTennisLiveScore.jsx',
];

describe('app-owned scoring prompts', () => {
  it('renders dismissible in-app notices for scoring feedback', () => {
    const onDismiss = vi.fn();

    render(
      <AppScoringNotice
        message="Draft saved. You can resume this match later."
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Draft saved');
    expect(screen.getByText('Saved locally')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders in-app confirmation dialogs instead of browser prompts', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <AppScoringConfirmDialog
        cancelLabel="Keep scoring"
        confirmLabel="Discard"
        message="Your unsaved scoring changes will be lost."
        onCancel={onCancel}
        onConfirm={onConfirm}
        tone="danger"
        title="Discard changes?"
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Discard changes?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveClass('app-confirm-danger');

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cancels confirmation dialogs from the safe action, escape key, and backdrop', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    const { rerender } = render(
      <AppScoringConfirmDialog
        cancelLabel="Keep scoring"
        confirmLabel="Discard"
        message="Your unsaved scoring changes will be lost."
        onCancel={onCancel}
        onConfirm={onConfirm}
        title="Discard changes?"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Keep scoring' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    rerender(
      <AppScoringConfirmDialog
        cancelLabel="Keep scoring"
        confirmLabel="Discard"
        message="Your unsaved scoring changes will be lost."
        onCancel={onCancel}
        onConfirm={onConfirm}
        title="Discard changes?"
      />,
    );
    fireEvent.keyDown(globalThis, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByLabelText('Cancel prompt'));
    expect(onCancel).toHaveBeenCalledTimes(3);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('keeps keyboard focus and scorer hotkeys inside the confirmation dialog', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <AppScoringConfirmDialog
        cancelLabel="Keep scoring"
        confirmLabel="Discard"
        message="Your unsaved scoring changes will be lost."
        onCancel={onCancel}
        onConfirm={onConfirm}
        title="Discard changes?"
      />,
    );

    const cancelButton = screen.getByRole('button', { name: 'Keep scoring' });
    const confirmButton = screen.getByRole('button', { name: 'Discard' });

    expect(document.activeElement).toBe(cancelButton);

    fireEvent.keyDown(cancelButton, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(confirmButton);

    const hotkeyListener = vi.fn();
    globalThis.addEventListener('keydown', hotkeyListener);

    fireEvent.keyDown(confirmButton, { key: 'q' });
    expect(hotkeyListener).not.toHaveBeenCalled();

    globalThis.removeEventListener('keydown', hotkeyListener);

    const modifiedShortcutListener = vi.fn();
    globalThis.addEventListener('keydown', modifiedShortcutListener);

    fireEvent.keyDown(confirmButton, { key: 'w', ctrlKey: true });
    expect(modifiedShortcutListener).toHaveBeenCalledTimes(1);

    globalThis.removeEventListener('keydown', modifiedShortcutListener);
  });

  it('only lets the topmost app confirmation dialog handle escape', () => {
    const lowerCancel = vi.fn();
    const topCancel = vi.fn();

    render(
      <>
        <AppScoringConfirmDialog
          confirmLabel="Discard"
          message="Lower dialog"
          onCancel={lowerCancel}
          onConfirm={vi.fn()}
          title="Lower confirm"
        />
        <AppScoringConfirmDialog
          confirmLabel="Leave"
          message="Top dialog"
          onCancel={topCancel}
          onConfirm={vi.fn()}
          title="Top confirm"
        />
      </>,
    );

    fireEvent.keyDown(globalThis, { key: 'Escape' });

    expect(topCancel).toHaveBeenCalledTimes(1);
    expect(lowerCancel).not.toHaveBeenCalled();
  });

  it('raises an app confirm above an open MonoSheet and gives it topmost interaction', () => {
    const sheetClose = vi.fn();
    const confirmCancel = vi.fn();

    // A destructive/route confirm raised from within an open bottom sheet.
    render(
      <>
        <MonoSheet open onClose={sheetClose} title="Match options">
          <button type="button">Share match</button>
        </MonoSheet>
        <AppScoringConfirmDialog
          cancelLabel="Keep scoring"
          confirmLabel="Discard"
          message="Your unsaved scoring changes will be lost."
          onCancel={confirmCancel}
          onConfirm={vi.fn()}
          title="Discard changes?"
        />
      </>,
    );

    const confirmDialog = screen.getByRole('dialog', { name: 'Discard changes?' });
    const sheetDialog = screen.getByRole('dialog', { name: 'Match options' });

    // The confirm — raised last — must be the topmost modal surface, not the
    // sheet behind it (both must be portaled to the body so DOM order reflects
    // stacking order).
    expect(isTopmostModalSurface(confirmDialog)).toBe(true);
    expect(isTopmostModalSurface(sheetDialog)).toBe(false);
    // Confirm stacks after the sheet in the document body.
    expect(sheetDialog.compareDocumentPosition(confirmDialog) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy();

    // The confirm owns focus and interaction...
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep scoring' }));

    // ...and Escape dismisses the confirm, never the sheet behind it.
    fireEvent.keyDown(globalThis, { key: 'Escape' });
    expect(confirmCancel).toHaveBeenCalledTimes(1);
    expect(sheetClose).not.toHaveBeenCalled();
  });

  it('layers the app confirm backdrop above the mono sheet backdrop', () => {
    const monoCss = readFileSync(`${import.meta.dirname}/../mono.css`, 'utf8');

    const confirmZ = Number(
      /\.app-confirm-backdrop\s*\{[^}]*z-index:\s*(\d+)/.exec(monoCss)?.[1],
    );
    const sheetZ = Number(
      /\.mono-sheet-backdrop\s*\{[^}]*z-index:\s*(\d+)/.exec(monoCss)?.[1],
    );

    expect(Number.isNaN(confirmZ)).toBe(false);
    expect(Number.isNaN(sheetZ)).toBe(false);
    // App confirms sit on a strictly higher tier than open sheets.
    expect(confirmZ).toBeGreaterThan(sheetZ);
  });

  it('keeps the shared app confirmation shell mobile-safe and app-owned', () => {
    const source = readFileSync(`${import.meta.dirname}/../index.jsx`, 'utf8');
    const monoCss = readFileSync(`${import.meta.dirname}/../mono.css`, 'utf8');
    const confirmUtils = readFileSync(`${import.meta.dirname}/../components/appConfirmUtils.js`, 'utf8');

    expect(source).toContain('handleAppConfirmKeyDown');
    expect(source).toContain("addEventListener('keydown', handleKeyDown, true)");
    expect(confirmUtils).toContain('APP_CONFIRM_BLOCKED_KEYS');
    expect(confirmUtils).toContain('APP_CONFIRM_FOCUSABLE_SELECTOR');
    expect(confirmUtils).toContain('isTopmostAppConfirmDialog');
    expect(confirmUtils).toContain('stopImmediatePropagation');
    expect(confirmUtils).toContain('!hasBrowserModifier');
    expect(source).toContain('tabIndex={-1}');
    expect(source).toContain("tone: 'danger'");
    expect(source).toContain('.app-scoring-notice');
    // The confirm dialog shell lives in mono.css (colour audit migration PR 6).
    expect(monoCss).toContain('.app-confirm-danger');
    expect(monoCss).toMatch(/@media \(max-width: 767px\)\s*\{\s*\.app-confirm-backdrop/);
    expect(monoCss).toMatch(/\.app-confirm-backdrop\s*\{[^}]*var\(--se-safe-bottom\)/);
  });

  it('keeps active scorer layouts compact and thumb-reachable on mobile', () => {
    const monoCss = readFileSync(`${import.meta.dirname}/../mono.css`, 'utf8');
    const quickMatchSource = readFileSync(`${import.meta.dirname}/../MonoQuickMatch.jsx`, 'utf8');
    const sourceByComponent = Object.fromEntries(scoringComponents.map((componentFile) => [
      componentFile,
      readFileSync(new URL(componentFile, import.meta.url), 'utf8'),
    ]));

    expect(monoCss).toContain('.mono-scorer-screen');
    expect(monoCss).toContain('.mono-scorer-control-strip');
    expect(monoCss).toMatch(/\.mono-scorer-control-strip\s*\{[\s\S]*position:\s*sticky/);
    expect(monoCss).toMatch(/\.mono-scorer-control-strip\s*\{[\s\S]*bottom:\s*0/);
    expect(monoCss).toContain('var(--se-safe-bottom)');
    expect(monoCss).toContain('clamp(2.75rem, 16vw, 3.5rem)');
    expect(monoCss).toContain('grid-template-columns: repeat(7, minmax(0, 1fr))');
    expect(monoCss).toContain('@media (max-width: 640px) and (max-height: 740px)');

    for (const [componentFile, source] of Object.entries(sourceByComponent)) {
      if (componentFile === 'MonoTennisLiveScore.jsx') {
        expect(source).toContain('sb tsb tennis-board');
        expect(source).toContain('<BoardBar');
        expect(source).toContain('className="tsb-big mono-score-animate"');
        const shellCss = readFileSync(`${import.meta.dirname}/boardShell.css`, 'utf8');
        expect(shellCss).toContain('min-height: calc(100dvh - var(--se-safe-top))');
        expect(shellCss).toMatch(/\.sb-bar\.sb-bar-progress :is\(\.sb-undo, \.sb-more\)\s*\{[^}]*min-height: 52px/);
        expect(shellCss).toContain('var(--se-safe-bottom)');
        continue;
      }
      if (componentFile === 'MonoGoalsLiveScore.jsx') {
        // Kit Craft: every tournament goals mode renders the shared board;
        // the thumb bar lives in TeamGoalsBoard (BoardBar + options sheet).
        expect(source, componentFile).toContain('<TeamGoalsBoard');
        expect(source, componentFile).toContain('colourStyle={colourStyle}');
        const boardSource = readFileSync(`${import.meta.dirname}/TeamGoalsBoard.jsx`, 'utf8');
        expect(boardSource).toContain('<BoardBar');
        expect(boardSource).toContain('tgb-score');
        continue;
      }
      expect(source, componentFile).toContain('mono-scorer-screen');
      expect(source, componentFile).toContain('mono-scorer-score-value');
      // Cricket now uses the shared thumb bar, including its Undo action and
      // labelled options trigger. Other scorers retain their existing strip.
      if (componentFile === 'MonoCricketTestLiveScore.jsx' || componentFile === 'MonoCricketLiveScore.jsx') {
        expect(source, componentFile).toContain('<BoardBar');
        expect(source, componentFile).toContain('canUndo={history.length > 0');
        expect(source, componentFile).toContain('onUndo={undo}');
        expect(source, componentFile).toContain('onMore={() =>');
      } else {
        expect(source, componentFile).toContain('mono-scorer-control-strip');
      }
    }

    expect(sourceByComponent['MonoCricketLiveScore.jsx']).toContain('mono-scorer-run-grid');
    expect(sourceByComponent['MonoCricketLiveScore.jsx']).toContain('mono-scorer-run-button');
    expect(sourceByComponent['MonoCricketTestLiveScore.jsx']).toContain('mono-cricket-keypad');
    expect(sourceByComponent['MonoCricketTestLiveScore.jsx']).toContain('mono-cricket-key');
    expect(sourceByComponent['MonoCricketTestLiveScore.jsx']).not.toContain('className="max-w-2xl mx-auto text-center"');
    expect(sourceByComponent['MonoCricketTestLiveScore.jsx']).not.toMatch(/if \(followOnPrompt\)[\s\S]*className="min-h-screen px-6 py-10"/);
    expect(sourceByComponent['MonoCricketTestLiveScore.jsx']).not.toMatch(/if \(matchComplete && matchResult\)[\s\S]*className="min-h-screen px-6 py-10"/);
    expect(quickMatchSource).not.toMatch(/mono-scorer-run-button[\s\S]{0,240}width: '56px'/);
    expect(quickMatchSource).not.toContain("background: '#fffbeb'");
    expect(sourceByComponent['MonoCricketLiveScore.jsx']).not.toContain("background: '#fffbeb'");
    expect(sourceByComponent['MonoCricketTestLiveScore.jsx']).not.toContain("background: '#fffbeb'");
    // The quick-match, Test and tournament limited-overs cricket scorers all
    // use the line-divided keypad (mono-cricket-*); only the wide/no-ball
    // runs-off-the-delivery resolution rows keep the run-button grid.
    expect(quickMatchSource).toContain('mono-cricket-keypad');
    expect(quickMatchSource).toContain('mono-cricket-key-six');
    expect(sourceByComponent['MonoCricketLiveScore.jsx']).toContain('mono-cricket-keypad');
    expect(sourceByComponent['MonoCricketLiveScore.jsx']).toContain('mono-cricket-key-six');
    expect(sourceByComponent['MonoCricketLiveScore.jsx']).toContain('mono-scorer-run-button-accent');
    expect(sourceByComponent['MonoCricketTestLiveScore.jsx']).toContain('mono-cricket-key-six');
    expect(quickMatchSource).toContain('mono-cricket-out-line');
    expect(sourceByComponent['MonoCricketLiveScore.jsx']).toContain('mono-cricket-out-line');
    expect(sourceByComponent['MonoCricketTestLiveScore.jsx']).toContain('mono-cricket-out-line');
    expect(quickMatchSource).not.toContain('autoFocus');

    // Goals scorer (football / basketball / hockey / kabaddi): every mode
    // renders the shared Kit Craft TeamGoalsBoard. Quick-button sports use
    // the board's inline action row / basketball points picker, and scoring
    // locks through the board's scoringLocked prop instead of ad-hoc
    // disabled/opacity hacks on the old arena buttons.
    const goalsSource = sourceByComponent['MonoGoalsLiveScore.jsx'];
    expect(goalsSource).toContain('<TeamGoalsBoard');
    expect(goalsSource).toContain('onCorrect={correctScore}');
    expect(goalsSource).not.toContain('mono-arena-half-display');
    expect(goalsSource).not.toMatch(/disabled=\{quickButtons \? true/);
    const goalsBoardSource = readFileSync(`${import.meta.dirname}/TeamGoalsBoard.jsx`, 'utf8');
    expect(goalsBoardSource).toContain('tgb-actions');
    expect(goalsBoardSource).toContain('Choose points for');
    expect(goalsBoardSource).not.toContain('mono-btn text-sm py-2');
    expect(goalsSource).not.toMatch(/opacity: isTimeUp \|\| scoringPrompt\.isInteractionLocked \? 0\.4/);
  });

  it('locks scorer interaction while the post-save redirect is pending', () => {
    vi.useFakeTimers();
    const navigateAfterSave = vi.fn();
    const { result } = renderHook(() => useAppScoringPrompt());

    act(() => {
      result.current.scheduleDraftRedirect(navigateAfterSave);
    });

    expect(result.current.isInteractionLocked).toBe(true);

    act(() => {
      vi.advanceTimersByTime(450);
    });

    expect(navigateAfterSave).toHaveBeenCalledTimes(1);
    expect(result.current.isInteractionLocked).toBe(false);

    vi.useRealTimers();
  });

  it('marks discard prompts as destructive app actions', () => {
    const { result } = renderHook(() => useAppScoringPrompt());

    act(() => {
      result.current.requestDiscardPrompt();
    });

    expect(result.current.pendingPrompt).toMatchObject({
      cancelLabel: 'Keep scoring',
      confirmLabel: 'Discard',
      tone: 'danger',
      title: 'Discard changes?',
    });
  });

  it('locks all sets scorer controls during delayed draft redirects', () => {
    const setsComponentFile = 'MonoSetsLiveScore.jsx';
    const source = readFileSync(new URL(setsComponentFile, import.meta.url), 'utf8');

    expect(source).toContain('const isInteractionLocked = scoringPrompt.isInteractionLocked');
    expect(source).toMatch(/const handleSwapSides = \(\) => \{\s+if \(isInteractionLocked\) return;/);
    expect(source).toMatch(/const handleToggleScoringMode = \(\) => \{\s+if \(isInteractionLocked\) return;/);
    expect(source).toContain('disabled={isInteractionLocked}');
    // Score halves are native <button>s now (arena structure); the locked/redirect
    // state disables them via canScoreCurrentSet (which includes isInteractionLocked),
    // which also removes them from the tab order — no manual tabIndex needed.
    expect(source).toContain('disabled={!canScoreCurrentSet}');
    expect(source).toMatch(/isInteractionLocked\r?\n {4}\? 'Scoring is temporarily locked'/);
    expect(source).toMatch(/isInteractionLocked\r?\n {4}\? 'Scoring locked'/);
  });

  it('locks completion actions while post-save redirects are pending', () => {
    const sourceByComponent = Object.fromEntries(scoringComponents.map((componentFile) => [
      componentFile,
      readFileSync(new URL(componentFile, import.meta.url), 'utf8'),
    ]));

    expect(sourceByComponent['MonoCricketLiveScore.jsx']).toContain('if (!tournament || !match || (!confirmed && scoringPrompt.isInteractionLocked)) return;');
    expect(sourceByComponent['MonoGoalsLiveScore.jsx']).toMatch(/const saveMatch = \(confirmed = false\) => \{\s+confirmed = confirmed === true;\s+if \(!confirmed && scoringPrompt\.isInteractionLocked\) return;/);
    expect(sourceByComponent['MonoSetsLiveScore.jsx']).toMatch(/const saveMatch = \(confirmed = false\) => \{\s+confirmed = confirmed === true;\s+if \(!confirmed && isInteractionLocked\) return;/);
    expect(sourceByComponent['MonoTennisLiveScore.jsx']).toMatch(/const saveMatch = \(confirmed = false\) => \{\s+confirmed = confirmed === true;\s+if \(!confirmed && scoringPrompt\.isInteractionLocked\) return;/);
    expect(sourceByComponent['MonoTennisLiveScore.jsx']).toMatch(/const canScoreCurrentSet =.*!scoringPrompt\.isInteractionLocked/);
    expect(sourceByComponent['MonoTennisLiveScore.jsx']).toMatch(/scoringPrompt\.isInteractionLocked\r?\n {4}\? 'Scoring is temporarily locked'/);
    expect(sourceByComponent['MonoCricketTestLiveScore.jsx']).toMatch(/const saveCompleteMatch = \(\) => \{\s+if \(scoringPrompt\.pendingPrompt\) return;/);
  });

  it('routes timed-goal completion through the shared lock and cancellable navigation', () => {
    const goalsComponentFile = 'MonoGoalsLiveScore.jsx';
    const source = readFileSync(new URL(goalsComponentFile, import.meta.url), 'utf8');

    expect(source).toContain('if (!tournament || !sportConfig || scoringPrompt.isInteractionLocked) return undefined;');
    expect(source).toContain('finishMatch(score1, score2);');
    expect(source).toContain('completion.complete(() => {');
    const completionFile = '../../../hooks/useMatchCompletion.js';
    const completionSource = readFileSync(new URL(completionFile, import.meta.url), 'utf8');
    expect(completionSource).toContain('globalThis.clearTimeout(timeout.current)');
  });

  it('keeps live scoring files free of browser-owned alerts and confirms', () => {
    for (const componentFile of scoringComponents) {
      const source = readFileSync(new URL(componentFile, import.meta.url), 'utf8');

      expect(source).not.toMatch(/\b(?:alert|confirm)\s*\(/);
    }
  });
});
