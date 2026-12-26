import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { curdsandwheyApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { ActionShortcutsPanel } from '../components/ActionShortcutsPanel';
import { CardImage } from '../components/CardImage';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useActionKeyboardNav } from '../hooks/useActionKeyboardNav';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { curdsAndWheyWinRate, useCurdsAndWheyStats } from '../hooks/useCurdsAndWheyStats';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useGiveUpConfirm } from '../hooks/useGiveUpConfirm';
import { useMountReset } from '../hooks/useMountReset';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { btnPrimary, btnSecondary } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { Card, CurdsAndWheyResponse } from '../types/card';
import { CurdsAndWheyPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { CURDSANDWHEY_HELP, parseCurdsAndWheyCommand } from '../utils/cli/commands/curdsandwheyCommands';
import { formatCurdsAndWheyState } from '../utils/cli/formatters/curdsandwheyFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Curds and Whey tutorial step definitions. */
const CW_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="cw-columns"]', messageKey: 'tutorial.columns', placement: 'top', advanceOn: 'next' },
  {
    target: '[data-tutorial="cw-controls"]',
    messageKey: 'tutorial.actionButtons',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="cw-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="cw-columns"]',
    messageKey: 'tutorial.rules',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Maps numeric Curds and Whey phases to i18n phase-label keys. */
const CW_PHASE_KEYS: Readonly<Record<number, string>> = {
  [CurdsAndWheyPhase.PLAYING]: 'playing',
  [CurdsAndWheyPhase.GAME_CLEAR]: 'gameClear',
  [CurdsAndWheyPhase.GAME_OVER]: 'gameOver',
};

/** A selected move source: a card index within a column. */
interface Selection {
  col: number;
  idx: number;
}

/** Renders the Curds and Whey game page. */
export const CurdsAndWheyPage = withTutorial(CurdsAndWheyPageContent, 'curdsandwhey', CW_TUTORIAL_STEPS);

/** Inner content of the Curds and Whey page, wrapped by TutorialProvider. */
function CurdsAndWheyPageContent() {
  const {
    t,
    tc,
    actionLog,
    showActionLog,
    hideActionLog,
    confirmOpen,
    requestConfirm,
    confirmReset,
    cancelReset,
    giveUpConfirmOpen,
    requestGiveUpConfirm,
    confirmGiveUp,
    cancelGiveUp,
  } = useGamePageSetup('curdsandwhey');
  const { state, loading, error, exec, retry } = useGameApi(curdsandwheyApi.exec);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('curdsandwhey');
  const cliConfig: CliGameConfig<CurdsAndWheyResponse, Parameters<typeof curdsandwheyApi.exec>> = useMemo(
    () => ({
      gameName: 'curdsandwhey',
      parseCommand: (input) => parseCurdsAndWheyCommand(input, state),
      formatResponse: formatCurdsAndWheyState,
      helpText: CURDSANDWHEY_HELP,
    }),
    [state],
  );
  const { handleCommand } = useCliGame(exec, cliConfig, state, { addInput, addOutput, addError, clearLog });
  const { stats, recordResult } = useCurdsAndWheyStats();
  const recordedEnd = useRef(false);

  const handleHint = useCallback(() => {
    exec('hint');
  }, [exec]);

  const handleUndo = useCallback(() => {
    exec('u');
  }, [exec]);

  // **ギブアップは取り消せない。**リセットには確認が挟まるのに、同じフッターの
  // ギブアップは即座に対局を打ち切っていた ── 誤タップへの保護がリセットより
  // 薄かった (#6475)。47 ページが既に使っている `useGiveUpConfirm` に揃える。
  const handleGiveUp = useCallback(() => {
    exec('g');
  }, [exec]);
  const confirmGiveUpAction = useGiveUpConfirm(handleGiveUp, requestGiveUpConfirm);

  const actionBindings = useMemo(
    () => [
      { key: 'h', action: handleHint, label: 'hint' },
      { key: 'g', action: confirmGiveUpAction, label: 'giveUp' },
      { key: 'z', action: handleUndo, label: 'undo', enabled: state?.canUndo ?? false },
    ],
    [handleHint, confirmGiveUpAction, handleUndo, state?.canUndo],
  );

  const isClear = state?.phase === CurdsAndWheyPhase.GAME_CLEAR;
  const isEnd = isClear || state?.phase === CurdsAndWheyPhase.GAME_OVER;
  const canAct = !!state && !isEnd;

  useEffect(() => {
    if (!isEnd || !state || recordedEnd.current) return;
    // 1ゲームは最初に終わった結果だけを記録する。undo 後の再終了は数えず、reset で再開する。
    recordedEnd.current = true;
    recordResult({ won: state.phase === CurdsAndWheyPhase.GAME_CLEAR, moves: state.moveCount });
  }, [isEnd, recordResult, state]);

  useActionKeyboardNav({
    bindings: actionBindings,
    enabled: (canAct || (state?.phase === CurdsAndWheyPhase.GAME_OVER && state.canUndo)) && !loading,
  });

  const [selected, setSelected] = useState<Selection | null>(null);
  // Transient notice shown when a double-click auto-move finds no destination.
  const [autoMoveNotice, setAutoMoveNotice] = useState<string | null>(null);

  // Escape drops the chosen source without moving (same binding shape as CanfieldPage).
  const escapeBindings = useMemo(
    () => [{ key: 'Escape', action: () => setSelected(null), enabled: selected !== null }],
    [selected],
  );
  useActionKeyboardNav({
    bindings: escapeBindings,
    enabled: !loading && !confirmOpen && !giveUpConfirmOpen && actionLog === null,
  });

  useMountReset(exec);

  // Clear a stale selection and any auto-move notice whenever the board changes
  // (move, undo).
  // biome-ignore lint/correctness/useExhaustiveDependencies: deps are the change-trigger, not read in the body.
  useEffect(() => {
    setSelected(null);
    setAutoMoveNotice(null);
  }, [state?.moveCount]);

  const phaseNames = usePhaseNames('curdsandwhey', CW_PHASE_KEYS);
  const { cardWidth } = useCardDimensions();
  const w = Math.round(cardWidth * 0.58);

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('curdsandwhey', state);

  if (!state) return <GameSkeleton gameKey="curdsandwhey" layout={{ kind: 'tableau', topRow: 0, tableau: 13 }} />;

  const phaseName = phaseNames[state.phase] ?? '';

  const handleReset = () => {
    hideActionLog();
    setSelected(null);
    recordedEnd.current = false;
    exec('reset');
  };

  // Double-click a grabbable run: auto-move it to the best legal destination
  // (same-suit link > rank-only link > empty column). If none exists, deselect
  // and show a notice. Single-click selection is preserved via the e.detail
  // guard in the card's onClick.
  const autoMoveCard = (col: number, idx: number) => {
    if (!state.runStarts[col].includes(idx)) return;
    const targets = state.legalTargets[`tableau-${col}-${idx}`];
    const toCol = targets ? targets.tableau[0] : null;
    if (toCol === null) {
      setSelected(null);
      setAutoMoveNotice(t('noAutoMove'));
      return;
    }
    setAutoMoveNotice(null);
    exec('m', { fromCol: col, cardIndex: idx, toCol });
    setSelected(null);
  };

  // Click a card: select it as the source, or — if a source in another column is
  // already selected — move that run onto this column.
  const clickCard = (col: number, idx: number) => {
    if (selected && selected.col !== col) {
      exec('m', { fromCol: selected.col, cardIndex: selected.idx, toCol: col });
      setSelected(null);
      return;
    }
    // Only a valid movable run (same-suit descending to the tail) can be grabbed
    // as a source; ignore clicks on cards above the run boundary.
    if (!state.runStarts[col].includes(idx)) return;
    setSelected({ col, idx });
  };

  // Click an (empty) column: move the selected run onto it.
  const clickColumn = (col: number) => {
    if (!canAct || !selected || selected.col === col) return;
    exec('m', { fromCol: selected.col, cardIndex: selected.idx, toCol: col });
    setSelected(null);
  };

  const renderColumn = (column: Card[], col: number) => {
    const isDestination = Boolean(selected && selected.col !== col);
    const runStart = state.runStarts[col][0] ?? column.length;
    return (
      <div
        key={`col-${col}`}
        className={`flex flex-col items-center rounded p-0.5 ${isDestination ? 'ring-1 ring-ds-success' : ''} ${frontendHint && state.hint?.toCol === col ? 'ring-2 ring-ds-info' : ''}`}
        style={{ minHeight: Math.round(w * 1.4) }}
        data-testid={`column-${col}`}
      >
        {column.length === 0 ? (
          <button
            type="button"
            className="rounded border border-dashed border-white/25 bg-black/20"
            style={{ width: w, height: Math.round(w * 1.4) }}
            onClick={canAct ? () => clickColumn(col) : undefined}
            disabled={!canAct}
            title={t('empty')}
            aria-label={t('emptyColAria', { col: col + 1 })}
            data-testid={`column-${col}-drop`}
          />
        ) : (
          column.map((c, i) => {
            const inSelectedRun = Boolean(selected && selected.col === col && i >= Math.max(selected.idx, runStart));
            // Grabbable = head of a valid movable run in this column. In a
            // destination column every card just forwards to the move.
            const grabbable = state.runStarts[col].includes(i);
            const clickable = isDestination || grabbable;
            // Highlight the movable-run boundary only while this column can be a
            // source (no selection, or the selection is here).
            const showRunHint = !isDestination && grabbable && !inSelectedRun;
            const ring = inSelectedRun ? 'ring-2 ring-ds-warning' : showRunHint ? 'ring-1 ring-ds-success/70' : '';
            return (
              <button
                type="button"
                key={`col-${col}-${i}`}
                className={`rounded ${ring} ${clickable ? '' : 'cursor-not-allowed'}`}
                style={{ marginTop: i === 0 ? 0 : -Math.round(w * 1.05) }}
                onClick={
                  canAct
                    ? (e) => {
                        // The 2nd click of a double-click also fires onClick
                        // (detail === 2); ignore it so onDoubleClick owns the
                        // auto-move and single-click selection is preserved.
                        if (e.detail >= 2) return;
                        clickCard(col, i);
                      }
                    : undefined
                }
                onDoubleClick={canAct ? () => autoMoveCard(col, i) : undefined}
                disabled={!canAct || !clickable}
                data-testid={`card-${col}-${i}`}
                data-grabbable={grabbable}
                aria-label={t('cardPosAria', { card: cardAlt(c), col: col + 1, pos: i + 1 })}
                aria-pressed={inSelectedRun}
              >
                <CardImage card={c} width={w} />
              </button>
            );
          })
        )}
      </div>
    );
  };

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.curdsandwhey')}
      gameThemeBg={gameTheme.curdsandwhey.bg}
      phaseName={phaseName}
      gamePath="/curdsandwhey"
      gameEndFlag={isEnd}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
      winShow={isClear}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      giveUpConfirmOpen={giveUpConfirmOpen}
      confirmGiveUp={confirmGiveUp}
      cancelGiveUp={cancelGiveUp}
    >
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto pt-3 px-2 lg:px-6">
            <div className="text-ds-text-muted text-xs mb-1">
              {t('completedSuits', { count: state.completedSuits })} · {t('moveCount', { count: state.moveCount })}
            </div>
            <div className="text-ds-text-muted text-xs mb-1" data-testid="cw-stats">
              {t('statsSummary', {
                winRate: t('winRate', { rate: curdsAndWheyWinRate(stats) }),
                fewestMoves:
                  stats.fewestMoves === null ? t('fewestMovesNone') : t('fewestMoves', { moves: stats.fewestMoves }),
              })}
            </div>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1 items-start" data-tutorial="cw-columns">
              {state.columns.map((column, i) => renderColumn(column, i))}
            </div>
            {canAct && (
              <div className="mt-2 text-ds-text-primary text-xs" role="status" data-testid="cw-guidance">
                {selected === null ? t('selectSource') : t('selectDestination')}
              </div>
            )}
            {canAct && autoMoveNotice && (
              <div className="mt-1 text-ds-text-muted text-xs" role="status" data-testid="cw-automove-notice">
                {autoMoveNotice}
              </div>
            )}

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            {settingsPanel}

            <ActionLogSection
              isEndPhase={isEnd}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          <GameFooter className={`${gameTheme.curdsandwhey.footer} px-3 py-2.5`}>
            <ErrorAlert message={error} onRetry={retry} />
            <div className="flex flex-wrap gap-2 items-center" data-tutorial="cw-controls">
              {state.canUndo && (
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={handleUndo}
                  disabled={loading}
                  aria-keyshortcuts="z"
                  data-testid="undo-button"
                >
                  {t('undo')}
                </button>
              )}
              {canAct && (
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={handleHint}
                  disabled={loading}
                  data-testid="hint-button"
                >
                  {t('hint')}
                </button>
              )}
              {canAct && (
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={confirmGiveUpAction}
                  disabled={loading}
                  data-testid="giveup-button"
                >
                  {t('giveup')}
                </button>
              )}
              <GameResetButton
                isGameEnd={isEnd}
                onReset={handleReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="cw-reset-button"
              />
            </div>
            <ActionShortcutsPanel bindings={actionBindings} data-testid="cw-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
