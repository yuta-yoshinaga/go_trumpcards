import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionLogApi, crazyeightsApi } from '../api/gameApi';
import { NETWORK_ERROR_MESSAGE } from '../constants/messages';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CrazyEightsResponse } from '../types/card';
import { CrazyEightsPage } from './CrazyEightsPage';

vi.mock('../api/gameApi', () => ({
  crazyeightsApi: { exec: vi.fn() },
  actionLogApi: { crazyeights: vi.fn() },
}));

const mockExec = vi.mocked(crazyeightsApi.exec);

const mobileState = vi.hoisted(() => ({ isMobile: true }));

vi.mock('../hooks/useCardDimensions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useCardDimensions')>()),
  useIsMobile: () => mobileState.isMobile,
}));

const playPhaseState: CrazyEightsResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      cardCount: 5,
      cards: [
        { design: 'SPADE', value: 1 },
        { design: 'HEART', value: 11 },
      ],
      roundScore: 0,
      cumulativeScore: 0,
    },
    { id: 1, isHuman: false, cardCount: 5, cards: [], roundScore: 3, cumulativeScore: 10 },
    { id: 2, isHuman: false, cardCount: 5, cards: [], roundScore: 5, cumulativeScore: 20 },
    { id: 3, isHuman: false, cardCount: 5, cards: [], roundScore: 0, cumulativeScore: 5 },
  ],
  phase: 0,
  roundNumber: 1,
  currentPlayerIdx: 0,
  validPlays: [1],
  discardTop: { design: 'HEART', value: 7 },
  discardPileCount: 3,
  drawPileCount: 30,
  chosenSuit: 0,
  gameEndFlag: false,
  winnerIdx: -1,
  message: '',
  config: { cpuDifficulty: 1, pointLimit: 200 },
};

const chooseSuitState: CrazyEightsResponse = {
  ...playPhaseState,
  phase: 1,
};

const roundEndState: CrazyEightsResponse = {
  ...playPhaseState,
  phase: 2,
};

const gameEndState: CrazyEightsResponse = {
  ...playPhaseState,
  phase: 3,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};

const gameEndByFlagState: CrazyEightsResponse = {
  ...playPhaseState,
  phase: 0,
  gameEndFlag: true,
  winnerIdx: 0,
  message: 'Game end!',
};

const cpuTurnState: CrazyEightsResponse = {
  ...playPhaseState,
  currentPlayerIdx: 1,
};

const chosenSuitState: CrazyEightsResponse = {
  ...playPhaseState,
  chosenSuit: 1,
};

const noDiscardState: CrazyEightsResponse = {
  ...playPhaseState,
  discardTop: null,
};

const unknownSuitState: CrazyEightsResponse = {
  ...playPhaseState,
  chosenSuit: 99,
};

const emptyPileWithoutLegalPlayState: CrazyEightsResponse = {
  ...playPhaseState,
  drawPileCount: 0,
  players: playPhaseState.players.map((player) =>
    player.isHuman
      ? {
          ...player,
          cards: [
            { design: 'SPADE', value: 1 },
            { design: 'DIAMOND', value: 4 },
          ],
        }
      : player,
  ),
};

const emptyPileWithLegalPlayState: CrazyEightsResponse = {
  ...playPhaseState,
  drawPileCount: 0,
};

beforeEach(() => {
  mockExec.mockResolvedValue(playPhaseState);
});

describe('CrazyEightsPage', () => {
  it('renders skeleton when no state', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<CrazyEightsPage />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
  });

  it('calls reset on mount', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 200,
      }),
    );
  });

  it('renders play phase with human cards', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByAltText('\u2660 A')).toBeInTheDocument();
      expect(screen.getByAltText('\u2665 J')).toBeInTheDocument();
    });
  });

  it('shows the leftover-card penalty legend during play', async () => {
    renderWithProviders(<CrazyEightsPage />);
    const legend = await screen.findByTestId('crazyeights-point-legend');
    expect(legend).toHaveTextContent('手札に残った札の失点');
    expect(legend).toHaveTextContent('8');
    expect(legend).toHaveTextContent('50');
    expect(legend).toHaveTextContent('A');
    expect(legend).toHaveTextContent('1');
    expect(legend).toHaveTextContent('J / Q / K');
    expect(legend).toHaveTextContent('10');
    expect(legend).toHaveTextContent('その他');
    expect(legend).toHaveTextContent('額面どおり');
    expect(legend.textContent).not.toContain('{{');
  });

  it('collapses CPU seats and scores on mobile, and opens scores on desktop', async () => {
    mobileState.isMobile = true;
    const { unmount } = renderWithProviders(<CrazyEightsPage />);
    const cpuAccordion = await screen.findByTestId('cpu-accordion');
    const mobileScores = screen.getByTestId('ce-score-table');

    expect(cpuAccordion).not.toHaveAttribute('open');
    expect(mobileScores).not.toHaveAttribute('open');
    expect(within(mobileScores).getByText('プレイヤー')).not.toBeVisible();

    unmount();
    mobileState.isMobile = false;
    renderWithProviders(<CrazyEightsPage />);
    expect(await screen.findByTestId('cpu-accordion')).toHaveAttribute('open');
    expect(screen.getByTestId('ce-score-table')).toHaveAttribute('open');
    mobileState.isMobile = true;
  });

  it('uses server legality even when it contradicts the Crazy Eights rules', async () => {
    // On ♥7, the old mirror rejects ♠A and allows ♥J; the server deliberately says otherwise.
    mockExec.mockResolvedValue({ ...playPhaseState, validPlays: [0] });
    renderWithProviders(<CrazyEightsPage />);
    const serverLegal = await screen.findByLabelText('♠ A');
    const serverIllegal = screen.getByLabelText('♥ J');
    expect(serverLegal).toHaveAttribute('data-legal', 'true');
    expect(serverLegal.className).toContain('ring-ds-success');
    expect(serverIllegal).toHaveAttribute('data-legal', 'false');
    expect(serverIllegal.className).toContain('opacity-50');
    expect(serverIllegal).toHaveAttribute('title', 'このカードは出せません（スート・数字・8 のいずれも不一致）');
  });

  it('does not mark card legality on a CPU turn', async () => {
    mockExec.mockResolvedValue({ ...cpuTurnState, validPlays: [0, 1] });
    renderWithProviders(<CrazyEightsPage />);
    const card = await screen.findByLabelText('♥ J');
    expect(card).not.toHaveAttribute('data-legal');
  });

  it('renders play and draw buttons when human turn', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '出す' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '引く' })).toBeInTheDocument();
    });
  });

  it('keeps the draw label when the draw pile is empty and the discard pile can be recycled', async () => {
    mockExec.mockResolvedValue({ ...emptyPileWithoutLegalPlayState, discardPileCount: 3 });
    renderWithProviders(<CrazyEightsPage />);
    expect(await screen.findByRole('button', { name: '引く' })).toBeInTheDocument();
  });

  it('shows the pass label when both piles are empty after preserving the top discard', async () => {
    mockExec.mockResolvedValue({ ...emptyPileWithLegalPlayState, discardPileCount: 1 });
    renderWithProviders(<CrazyEightsPage />);
    expect(await screen.findByRole('button', { name: 'パス' })).toBeInTheDocument();
  });

  it('keeps the draw label when cards remain in the pile', async () => {
    mockExec.mockResolvedValue({ ...emptyPileWithoutLegalPlayState, drawPileCount: 2 });
    renderWithProviders(<CrazyEightsPage />);
    expect(await screen.findByRole('button', { name: '引く' })).toBeInTheDocument();
  });

  it('shows the pass label in English', async () => {
    await i18n.changeLanguage('en');
    mockExec.mockResolvedValue({ ...emptyPileWithoutLegalPlayState, discardPileCount: 1 });
    renderWithProviders(<CrazyEightsPage />);
    expect(await screen.findByRole('button', { name: 'Pass' })).toBeInTheDocument();
    await i18n.changeLanguage('ja');
  });

  it('play button disabled when not 1 card selected', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeDisabled());
  });

  it('play button enabled when 1 card selected', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: '出す' })).not.toBeDisabled();
  });

  it('allows hand selection during the human play turn', async () => {
    renderWithProviders(<CrazyEightsPage />);
    const card = await screen.findByLabelText('♠ A');
    expect(card.closest('button')).not.toHaveAttribute('aria-disabled');
    fireEvent.click(card.closest('button') as HTMLButtonElement);
    expect(card.closest('button')).toHaveAttribute('aria-pressed', 'true');
  });

  it('calls play command when play button is clicked', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    fireEvent.click(screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement);
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
  });

  it('calls draw command when draw button is clicked', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '引く' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '引く' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('draw'));
  });

  it('does not show play/draw buttons when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '引く' })).not.toBeInTheDocument();
  });

  it('renders choose suit phase with 4 suit buttons', async () => {
    mockExec.mockResolvedValue(chooseSuitState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '♠ スペード' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '♣ クローバー' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '♥ ハート' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '♦ ダイヤ' })).toBeInTheDocument();
    });
  });

  it('prevents hand selection while choosing a suit', async () => {
    mockExec.mockResolvedValue(chooseSuitState);
    renderWithProviders(<CrazyEightsPage />);
    const card = await screen.findByLabelText('♠ A');
    const cardButton = card.closest('button') as HTMLButtonElement;
    expect(cardButton).toHaveAttribute('aria-disabled', 'true');
    expect(cardButton).toHaveAttribute('aria-describedby', 'ce-card-selection-unavailable');
    expect(cardButton).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cardButton);
    expect(cardButton).toHaveAttribute('aria-pressed', 'false');
  });

  it('calls suit command when suit button is clicked', async () => {
    mockExec.mockResolvedValue(chooseSuitState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♠ スペード' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '♠ スペード' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('suit', undefined, 1));
  });

  it('calls suit command for clover', async () => {
    mockExec.mockResolvedValue(chooseSuitState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♣ クローバー' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '♣ クローバー' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('suit', undefined, 2));
  });

  it('calls suit command for heart', async () => {
    mockExec.mockResolvedValue(chooseSuitState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♥ ハート' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '♥ ハート' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('suit', undefined, 3));
  });

  it('calls suit command for diamond', async () => {
    mockExec.mockResolvedValue(chooseSuitState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '♦ ダイヤ' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '♦ ダイヤ' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('suit', undefined, 4));
  });

  it('shows next round button on round end', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());
  });

  it('calls nextround when next round button is clicked', async () => {
    mockExec.mockResolvedValue(roundEndState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '次のラウンド' })).toBeInTheDocument());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '次のラウンド' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('shows game end with action log button', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows game end via gameEndFlag with non-3 phase', async () => {
    mockExec.mockResolvedValue(gameEndByFlagState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByText('Game end!')).toBeInTheDocument();
      expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
    });
  });

  it('shows error alert', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockReset();
    mockExec.mockRejectedValue(new Error('network error'));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() => expect(screen.getByText(NETWORK_ERROR_MESSAGE())).toBeInTheDocument());
  });

  it('shows CPU player areas', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByText(/CPU 1.*5枚/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 2.*5枚/)).toBeInTheDocument();
      expect(screen.getByText(/CPU 3.*5枚/)).toBeInTheDocument();
    });
  });

  it('score table shows all players', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByText('スコア')).toBeInTheDocument();
      expect(screen.getByText('あなた')).toBeInTheDocument();
      expect(screen.getByText('CPU 1')).toBeInTheDocument();
      expect(screen.getByText('CPU 2')).toBeInTheDocument();
      expect(screen.getByText('CPU 3')).toBeInTheDocument();
    });
  });

  it('score table headers have scope="col" for accessibility', async () => {
    const { container } = renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('あなた')).toBeInTheDocument());
    const ths = container.querySelectorAll('th');
    ths.forEach((th) => {
      expect(th).toHaveAttribute('scope', 'col');
    });
  });

  it('shows discard top card', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByText('捨て札')).toBeInTheDocument();
      expect(screen.getByAltText('\u2665 7')).toBeInTheDocument();
    });
  });

  it('does not show discard top when null', async () => {
    mockExec.mockResolvedValue(noDiscardState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByText('捨て札')).not.toBeInTheDocument();
  });

  it('shows chosen suit when chosenSuit > 0', async () => {
    mockExec.mockResolvedValue(chosenSuitState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByText(/指定スート/)).toBeInTheDocument();
      expect(screen.getByText(/指定スート: ♠/)).toBeInTheDocument();
    });
  });

  it('does not show chosen suit when chosenSuit is 0', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('捨て札')).toBeInTheDocument());
    expect(screen.queryByText('指定スート')).not.toBeInTheDocument();
  });

  it('renders large suit watermark behind discard pile when chosenSuit > 0', async () => {
    mockExec.mockResolvedValue(chosenSuitState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      const watermark = screen.getByTestId('chosen-suit-watermark');
      expect(watermark).toBeInTheDocument();
      expect(watermark.textContent).toBe('♠');
      // motion-safe: prefix is load-bearing — it pins the keyframe to users who haven't
      // enabled prefers-reduced-motion. Substring on 'animate-suit-watermark' alone would
      // silently pass even if the prefix were dropped.
      expect(watermark.className).toContain('motion-safe:animate-suit-watermark');
      expect(watermark.className).toContain('opacity-15');
    });
  });

  it('does not render watermark when chosenSuit is 0', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('捨て札')).toBeInTheDocument());
    expect(screen.queryByTestId('chosen-suit-watermark')).not.toBeInTheDocument();
  });

  it('shows fallback ? for unknown suit value', async () => {
    mockExec.mockResolvedValue(unknownSuitState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByText(/指定スート: \?/)).toBeInTheDocument();
    });
  });

  it('announces the chosen suit in a polite live region when chosenSuit > 0', async () => {
    mockExec.mockResolvedValue(chosenSuitState); // chosenSuit: 1 → spade
    renderWithProviders(<CrazyEightsPage />);
    const region = await screen.findByTestId('ce-suit-live-region');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('スートが スペード に変更されました');
  });

  it('keeps the suit live region empty when no suit is chosen', async () => {
    renderWithProviders(<CrazyEightsPage />);
    const region = await screen.findByTestId('ce-suit-live-region');
    expect(region).toHaveTextContent('');
  });

  it('keeps the suit live region empty for an unknown suit value', async () => {
    mockExec.mockResolvedValue(unknownSuitState); // chosenSuit: 99
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText(/指定スート: \?/)).toBeInTheDocument());
    expect(screen.getByTestId('ce-suit-live-region')).toHaveTextContent('');
  });

  it('associates the illegal-play reason with illegal cards via aria-describedby', async () => {
    // Discard top ♥7; ♠A is illegal on the human turn.
    renderWithProviders(<CrazyEightsPage />);
    const illegal = await screen.findByLabelText('♠ A');
    expect(illegal).toHaveAttribute('aria-describedby', 'ce-illegal-reason');
    const reason = document.getElementById('ce-illegal-reason');
    expect(reason).toHaveTextContent('このカードは出せません（スート・数字・8 のいずれも不一致）');
  });

  it('does not set aria-describedby on legal cards', async () => {
    renderWithProviders(<CrazyEightsPage />);
    const legal = await screen.findByLabelText('♥ J');
    expect(legal).not.toHaveAttribute('aria-describedby');
  });

  it('describes and disables cards during a CPU turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<CrazyEightsPage />);
    const card = await screen.findByLabelText('♠ A');
    expect(card).toHaveAttribute('aria-disabled', 'true');
    expect(card).toHaveAttribute('aria-describedby', 'ce-card-selection-unavailable');
  });

  it('card selection toggle via aria-pressed', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(cardBtn);
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('card buttons have aria-label with card name', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-label', '\u2660 A');

    const cardBtn2 = screen.getByAltText('\u2665 J').closest('button') as HTMLButtonElement;
    expect(cardBtn2).toHaveAttribute('aria-label', '\u2665 J');
  });

  it('labels the hand as a named region while preserving card selection state', async () => {
    renderWithProviders(<CrazyEightsPage />);
    const hand = await screen.findByRole('region', { name: 'あなたの手札' });
    const card = within(hand).getByRole('button', { name: '♠ A' });
    expect(card).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-pressed', 'true');
  });

  it('reset button calls exec with confirm', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 200,
      }),
    );
  });

  it('shows confirm dialog when reset button is clicked', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('dismisses confirm dialog on cancel', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('settings panel changes cpuDifficulty', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '2' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 2,
        pointLimit: 200,
      }),
    );
  });

  it('settings panel changes pointLimit', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());

    fireEvent.click(screen.getByText('設定'));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '300' } });

    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', undefined, undefined, {
        cpuDifficulty: 1,
        pointLimit: 300,
      }),
    );
  });

  it('round info displayed', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => {
      expect(screen.getByText('ラウンド 1')).toBeInTheDocument();
      expect(screen.getByText('山札: 30枚')).toBeInTheDocument();
    });
  });

  it('does not show message when empty', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByText('Game end!')).not.toBeInTheDocument();
  });

  it('shows loading state', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    let resolve!: (value: CrazyEightsResponse) => void;
    const slow = new Promise<CrazyEightsResponse>((r) => {
      resolve = r;
    });
    mockExec.mockReturnValueOnce(slow);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    expect(screen.getByRole('button', { name: 'リセット' })).toBeDisabled();

    resolve(playPhaseState);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
  });

  it('sets aria-busy on container', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    const container = screen.getByRole('button', { name: 'リセット' }).closest('[aria-busy]') as HTMLElement;
    expect(container).toHaveAttribute('aria-busy', 'false');
  });

  it('no human cards renders empty hand area', async () => {
    const noHuman: CrazyEightsResponse = {
      ...playPhaseState,
      players: playPhaseState.players.map((p) => ({ ...p, isHuman: false })),
    };
    mockExec.mockResolvedValue(noHuman);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByAltText('\u2660 A')).not.toBeInTheDocument();
  });

  it('isHumanTurn false when currentPlayerIdx points to cpu', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
  });

  it('handles action log visibility and API fetch', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());

    vi.mocked(actionLogApi.crazyeights).mockResolvedValueOnce({ entries: [] });
    fireEvent.click(screen.getByText('棋譜を見る'));

    await waitFor(() => expect(actionLogApi.crazyeights).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('棋譜')).toBeInTheDocument();

    fireEvent.click(screen.getByText('閉じる'));
    await waitFor(() => expect(screen.queryByText(/^棋譜$/)).not.toBeInTheDocument());
    expect(screen.getByText('棋譜を見る')).toBeInTheDocument();
  });

  it('does not show action log button when not game end', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByText('棋譜を見る')).not.toBeInTheDocument();
  });

  it('disables buttons while loading', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());

    let resolve!: (value: CrazyEightsResponse) => void;
    const slow = new Promise<CrazyEightsResponse>((r) => {
      resolve = r;
    });
    mockExec.mockReturnValueOnce(slow);
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));

    expect(screen.getByRole('button', { name: 'リセット' })).toBeDisabled();

    resolve(playPhaseState);
    await waitFor(() => expect(screen.getByRole('button', { name: 'リセット' })).not.toBeDisabled());
  });

  it('prevents hand selection while a request is loading', async () => {
    renderWithProviders(<CrazyEightsPage />);
    const card = await screen.findByLabelText('♠ A');
    const cardButton = card.closest('button') as HTMLButtonElement;
    let resolve!: (value: CrazyEightsResponse) => void;
    mockExec.mockReturnValueOnce(
      new Promise<CrazyEightsResponse>((r) => {
        resolve = r;
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '引く' }));
    expect(cardButton).not.toHaveAttribute('aria-disabled');
    expect(cardButton).not.toHaveAttribute('aria-describedby', 'ce-card-selection-unavailable');
    fireEvent.click(cardButton);
    expect(cardButton).toHaveAttribute('aria-pressed', 'false');
    resolve(playPhaseState);
  });

  // -- PhaseIndicator coverage --

  it('phase indicator shows your turn when human play turn', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('あなたのターン'));
  });

  it('phase indicator shows your turn in choose suit phase', async () => {
    mockExec.mockResolvedValue(chooseSuitState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('あなたのターン'));
  });

  it('phase indicator shows waiting when cpu turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toHaveTextContent('待機中'));
  });

  // -- Keyboard navigation --

  it('pressing number key toggles card in play phase', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('Enter key triggers play in play phase', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    fireEvent.keyDown(document, { key: '1' });
    mockExec.mockClear();
    mockExec.mockResolvedValue(playPhaseState);

    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 0));
  });

  it('Escape key clears selection', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByAltText('\u2660 A')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('keyboard nav disabled when not human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('CPU 1')).toBeInTheDocument());

    const cardBtn = screen.getByAltText('\u2660 A').closest('button') as HTMLButtonElement;
    fireEvent.keyDown(document, { key: '1' });
    expect(cardBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('reset hides the action log panel if open', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('棋譜を見る')).toBeInTheDocument());

    vi.mocked(actionLogApi.crazyeights).mockResolvedValueOnce({ entries: [] });
    fireEvent.click(screen.getByText('棋譜を見る'));
    await waitFor(() => expect(screen.getByText('棋譜')).toBeInTheDocument());

    mockExec.mockResolvedValue(playPhaseState);
    fireEvent.click(screen.getByRole('button', { name: '次のゲーム' }));

    await waitFor(() => expect(screen.queryByText('棋譜')).not.toBeInTheDocument());
  });

  it('renders tutorial button', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
  });

  it('starts tutorial when tutorial button is clicked', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
  });

  it('tutorial can be skipped', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'チュートリアル' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'チュートリアル' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('renders accessible h1 heading', async () => {
    mockExec.mockResolvedValue(playPhaseState);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
  });

  // -- Hand sort toggle (display-only) --

  // Human hand where sorting visibly reorders: original order is [♥5, ♠3],
  // but suit-sorted display is [♠3, ♥5]. The ♠3 stays at original index 1.
  const sortableHandState: CrazyEightsResponse = {
    ...playPhaseState,
    players: [
      {
        id: 0,
        isHuman: true,
        cardCount: 2,
        cards: [
          { design: 'HEART', value: 5 },
          { design: 'SPADE', value: 3 },
        ],
        roundScore: 0,
        cumulativeScore: 0,
      },
      ...playPhaseState.players.slice(1),
    ],
  };

  /** Returns the human hand's card aria-labels in current DOM (display) order. */
  const handOrder = (container: HTMLElement): string[] =>
    Array.from(container.querySelectorAll<HTMLElement>('[data-tutorial="ce-player-hand"] button[aria-label]')).map(
      (b) => b.getAttribute('aria-label') ?? '',
    );

  it('renders the three sort-mode toggles with original selected by default', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(sortableHandState);
    renderWithProviders(<CrazyEightsPage />);
    const original = await screen.findByTestId('ce-sort-original');
    expect(original).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('ce-sort-rank')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('ce-sort-suit')).toHaveAttribute('aria-pressed', 'false');
  });

  it('suit sort reorders the displayed hand while original order is served', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(sortableHandState);
    const { container } = renderWithProviders(<CrazyEightsPage />);
    await screen.findByTestId('ce-sort-suit');
    // Original (served) order.
    expect(handOrder(container)).toEqual(['♥ 5', '♠ 3']);

    fireEvent.click(screen.getByTestId('ce-sort-suit'));
    // Display re-sorted ♠ before ♥.
    expect(handOrder(container)).toEqual(['♠ 3', '♥ 5']);
    expect(screen.getByTestId('ce-sort-suit')).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps legal highlighting tied to original hand indices after sorting', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue({ ...sortableHandState, validPlays: [0] });
    const { container } = renderWithProviders(<CrazyEightsPage />);
    await screen.findByTestId('ce-sort-suit');
    fireEvent.click(screen.getByTestId('ce-sort-suit'));
    const spade = screen.getByLabelText('♠ 3');
    const heart = screen.getByLabelText('♥ 5');
    expect(handOrder(container)).toEqual(['♠ 3', '♥ 5']);
    expect(spade).toHaveAttribute('data-legal', 'false');
    expect(heart).toHaveAttribute('data-legal', 'true');
  });

  it('plays the correct ORIGINAL index after the display is sorted', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(sortableHandState);
    renderWithProviders(<CrazyEightsPage />);
    await screen.findByTestId('ce-sort-suit');

    // Sort by suit: ♠3 now renders first, but its original server index is 1.
    fireEvent.click(screen.getByTestId('ce-sort-suit'));
    fireEvent.click(screen.getByLabelText('♠ 3').closest('button') as HTMLButtonElement);

    mockExec.mockClear();
    mockExec.mockResolvedValue(sortableHandState);
    fireEvent.click(screen.getByRole('button', { name: '出す' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 1));
  });

  it('keyboard digit selection follows the sorted display order', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(sortableHandState);
    renderWithProviders(<CrazyEightsPage />);
    await screen.findByTestId('ce-sort-suit');

    fireEvent.click(screen.getByTestId('ce-sort-suit'));
    // Digit "1" selects the visually first card (♠3 = original index 1).
    fireEvent.keyDown(document, { key: '1' });
    const spade = screen.getByLabelText('♠ 3').closest('button') as HTMLButtonElement;
    expect(spade).toHaveAttribute('aria-pressed', 'true');

    mockExec.mockClear();
    mockExec.mockResolvedValue(sortableHandState);
    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', 1));
  });

  it('persists the chosen sort mode to localStorage', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(sortableHandState);
    renderWithProviders(<CrazyEightsPage />);
    await screen.findByTestId('ce-sort-rank');

    fireEvent.click(screen.getByTestId('ce-sort-rank'));
    expect(localStorage.getItem('crazyeights-sort-mode')).toBe('rank');
  });

  it('does not render sort toggles when the human has no cards', async () => {
    localStorage.clear();
    const noCards: CrazyEightsResponse = {
      ...playPhaseState,
      players: [
        { id: 0, isHuman: true, cardCount: 0, cards: [], roundScore: 0, cumulativeScore: 0 },
        ...playPhaseState.players.slice(1),
      ],
    };
    mockExec.mockResolvedValue(noCards);
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByText('スコア')).toBeInTheDocument());
    expect(screen.queryByTestId('ce-sort-original')).not.toBeInTheDocument();
  });

  // **Hearts / Spades はサーバー計算の理由付きヒントを返すのに、CrazyEights には
  // ヒントボタンすら無く、全ゲーム共通の簡易ヒューリスティックしか無かった (#4737)。**
  it('fetches a server hint and shows the recommended card with its reason', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByTestId('ce-hint-button')).toBeInTheDocument());

    mockExec.mockResolvedValueOnce({ ...playPhaseState, hint: { cardIndex: 1, reason: 'match_suit' } });
    fireEvent.click(screen.getByTestId('ce-hint-button'));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('hint'));
    const shown = await screen.findByTestId('ce-server-hint');
    expect(shown).toHaveAttribute('role', 'status');
    expect(shown).toHaveAttribute('aria-live', 'polite');
    expect(shown).toHaveTextContent('1');
    expect(shown).toHaveTextContent('スートが合う');
  });

  it('shows the recommended suit during the choose-suit phase', async () => {
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.getByTestId('ce-hint-button')).toBeInTheDocument());

    mockExec.mockResolvedValueOnce({ ...playPhaseState, hint: { suit: 3, reason: 'choose_longest_suit' } });
    fireEvent.click(screen.getByTestId('ce-hint-button'));

    const shown = await screen.findByTestId('ce-server-hint');
    expect(shown).toHaveTextContent('手札に一番多いスート');
  });

  it('keeps an empty polite live region before the button is pressed', async () => {
    renderWithProviders(<CrazyEightsPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    const region = screen.getByTestId('ce-server-hint');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();
  });
});

// #5499: スコア表の色分けは `p.isHuman` だけで、**誰が勝ったかは行に出ていなかった**。
// winnerIdx はサーバから届いていて GameMessageBox の文には反映されているのに、表は
// 使っていない。CUI は勝者名を color.Green のバナーで出しており、CUI のほうが
// 「誰が勝ったか」を明確に伝えていた。
describe('CrazyEightsPage winner highlight', () => {
  it('celebrates when the human wins and not when a CPU wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<CrazyEightsPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 2 });
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });

  it('marks the human winner row', async () => {
    mockExec.mockResolvedValue(gameEndState); // winnerIdx: 0 = human
    renderWithProviders(<CrazyEightsPage />);
    const row = await screen.findByTestId('ce-score-row-0');
    expect(row).toHaveAttribute('data-winner', 'true');
    expect(row).toHaveClass('bg-ds-surface', 'border-ds-success', 'font-bold');
    expect(row).toHaveClass('text-ds-success');
    expect(row).not.toHaveClass('text-ds-accent');
    // スクリーンリーダーにも勝者だと分かること。色だけでは伝わらない。
    expect(row.textContent).toContain('勝者');
  });

  // **CPU が勝った場合も同じように出る。** 人間かどうかの色分けと混ざっていると、
  // 「自分の行が強調されている」のか「勝者の行が強調されている」のか区別できない。
  it('marks a CPU winner row too', async () => {
    mockExec.mockResolvedValue({ ...gameEndState, winnerIdx: 2 });
    renderWithProviders(<CrazyEightsPage />);
    const row = await screen.findByTestId('ce-score-row-2');
    expect(row).toHaveAttribute('data-winner', 'true');
    // 人間の行 (0) には付かない。
    expect(screen.getByTestId('ce-score-row-0')).not.toHaveAttribute('data-winner', 'true');
  });

  // **決着前は出さない。** 途中経過の首位を勝者として見せると誤解を招く。
  it('marks nothing while the game is still running', async () => {
    mockExec.mockResolvedValue(playPhaseState); // winnerIdx: -1
    renderWithProviders(<CrazyEightsPage />);
    const row = await screen.findByTestId('ce-score-row-0');
    expect(row).not.toHaveAttribute('data-winner', 'true');
  });

  // 今のサーバはこの状態を作らない (winnerIdx が入るのは checkGameEnd の中だけで、
  // そこで gameEndFlag も立つ)。**将来ラウンド勝者に winnerIdx を流用しても、
  // ゲームの勝者として表示されないようにする**ためのガード。
  it('does not treat a winnerIdx without a game end as the game winner', async () => {
    mockExec.mockResolvedValue({ ...playPhaseState, winnerIdx: 1 });
    renderWithProviders(<CrazyEightsPage />);
    const row = await screen.findByTestId('ce-score-row-1');
    expect(row).not.toHaveAttribute('data-winner', 'true');
  });

  it('shows how close the leading score is to ending the game', async () => {
    // 77 rather than the fixture's 20: "20" is a substring of the limit "200",
    // so asserting it would pass even if the leader were never selected.
    mockExec.mockResolvedValue({
      ...playPhaseState,
      players: playPhaseState.players.map((p) => (p.id === 2 ? { ...p, cumulativeScore: 77 } : p)),
    });
    renderWithProviders(<CrazyEightsPage />);
    // Reaching pointLimit ends the game, but the limit lived only in the
    // settings panel -- the score table showed bare numbers.
    const line = await screen.findByTestId('ce-limit-progress');
    expect(line.textContent).toContain('200');
    expect(line.textContent).toContain('77');
    // Pin which seat was chosen, not just that a number appeared.
    expect(line.textContent).toContain('CPU 2');
  });

  it('shows remaining points to the limit in every player row', async () => {
    mockExec.mockResolvedValue({
      ...playPhaseState,
      players: playPhaseState.players.map((p) => ({ ...p, cumulativeScore: p.cumulativeScore + 5 })),
    });
    renderWithProviders(<CrazyEightsPage />);

    expect(await screen.findByTestId('ce-score-row-0')).toHaveTextContent('残り 195 点');
    expect(screen.getByTestId('ce-score-row-1')).toHaveTextContent('残り 185 点');
    expect(screen.getByTestId('ce-score-row-2')).toHaveTextContent('残り 175 点');
    expect(screen.getByTestId('ce-score-row-3')).toHaveTextContent('残り 190 点');
  });

  it('omits the limit line when no point limit is set', async () => {
    mockExec.mockResolvedValue({
      ...playPhaseState,
      config: { cpuDifficulty: 1, pointLimit: 0 },
    });
    renderWithProviders(<CrazyEightsPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('ce-limit-progress')).not.toBeInTheDocument();
    expect(screen.getByTestId('ce-score-row-0')).not.toHaveTextContent('残り');
  });
});
