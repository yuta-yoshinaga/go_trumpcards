import { fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shitheadApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { ShitheadResponse } from '../types/card';
import { ShitheadPage } from './ShitheadPage';

vi.mock('../api/gameApi', () => ({
  shitheadApi: { exec: vi.fn() },
  actionLogApi: { shithead: vi.fn() },
}));

const mockExec = vi.mocked(shitheadApi.exec);

const baseConfig = {
  magicTwo: true,
  magicSeven: true,
  magicEight: true,
  magicTen: true,
  fourOfAKindBurn: true,
  cpuDifficulty: 1,
};

const humanTurnState: ShitheadResponse = {
  players: [
    {
      id: 0,
      isHuman: true,
      isFinished: false,
      rank: -1,
      handCount: 3,
      handCards: [
        { design: 'SPADE', value: 5 },
        { design: 'HEART', value: 9 },
        { design: 'DIAMOND', value: 2 },
      ],
      faceUpCards: [
        { design: 'CLOVER', value: 11 },
        { design: 'CLOVER', value: 12 },
        { design: 'CLOVER', value: 13 },
      ],
      faceDownCount: 3,
    },
    {
      id: 1,
      isHuman: false,
      isFinished: false,
      rank: -1,
      handCount: 3,
      handCards: [],
      faceUpCards: [],
      faceDownCount: 3,
    },
  ],
  currentTurn: 0,
  currentSource: 'hand',
  discardPile: [{ design: 'HEART', value: 5 }],
  stockSize: 16,
  skipNext: false,
  sevenActive: false,
  gameEndFlag: false,
  config: baseConfig,
  cpuActions: [],
  message: '',
};

const cpuTurnState: ShitheadResponse = {
  ...humanTurnState,
  currentTurn: 1,
};

const gameEndState: ShitheadResponse = {
  ...humanTurnState,
  gameEndFlag: true,
  players: humanTurnState.players.map((p, i) => ({ ...p, isFinished: true, rank: i + 1 })),
};

beforeEach(() => {
  mockExec.mockResolvedValue(humanTurnState);
});

describe('ShitheadPage', () => {
  it('localizes result rankings in Japanese and English', async () => {
    for (const [language, expected] of [
      ['ja', 'あなた: 順位=1、CPU1: 順位=4（シットヘッド）'],
      ['en', 'You: Rank 1, CPU1: Rank 4 (Shithead)'],
    ] as const) {
      await i18n.changeLanguage(language);
      await waitFor(() => expect(document.documentElement.lang).toBe(language));
      mockExec.mockResolvedValue({
        ...gameEndState,
        rankings: [
          { seat: 0, rank: 1 },
          { seat: 1, rank: 4, shithead: true },
        ],
        messageCode: 'shithead.result.rankings',
        messageParams: {},
      });
      const { unmount } = renderWithProviders(<ShitheadPage />);
      const localizedRank = language === 'ja' ? 'あなた: 順位=1' : 'You: Rank 1';
      await waitFor(() =>
        expect(
          screen
            .getAllByRole('status')
            .some(
              (node) =>
                node.classList.contains('glass-panel') &&
                node.textContent?.includes(localizedRank) &&
                node.textContent.includes(expected.slice(expected.indexOf('CPU'))),
            ),
        ).toBe(true),
      );
      unmount();
    }
    await i18n.changeLanguage('ja');
  });

  it('shows the revealed card in the feed when a blind play picks up the pile', async () => {
    mockExec.mockResolvedValue({
      ...humanTurnState,
      humanAction: {
        playerIdx: 0,
        source: 'facedown',
        playedCards: [{ design: 'SPADE', value: 3 }],
        pickup: true,
        burned: false,
        skipped: false,
      },
    });
    renderWithProviders(<ShitheadPage />);

    expect(await screen.findByTestId('sh-action-0')).toHaveTextContent(
      'あなた が ♠ 3 をめくりましたが、出せないため場札を引き取りました',
    );
  });

  it('shows the discard pile count and describes the top card with it', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    const count = await screen.findByTestId('sh-discard-count');
    expect(count).toHaveTextContent('1枚');
    expect(screen.getByAltText('♥ 5')).toHaveAttribute('aria-describedby', count.id);
  });

  it('shows zero discard cards while preserving the empty pile marker', async () => {
    mockExec.mockResolvedValue({ ...humanTurnState, discardPile: [] });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('sh-discard-count')).toHaveTextContent('0枚');
    expect(screen.getByTestId('sh-discard-count').parentElement).toHaveTextContent('—');
  });

  it('shows loading message before state arrives', () => {
    mockExec.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Loading|読み込み/i)).toBeInTheDocument();
  });

  it('calls reset on mount with default config', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', {
        config: baseConfig,
      }),
    );
  });

  it('renders human player hand and play / pickup controls on human turn', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /出す/ })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /場札を引き取る/ })).toBeInTheDocument();
  });

  it('play button disabled until at least one card selected', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /出す/ })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /出す/ })).toBeDisabled();
  });

  it('dispatches play with selected indices', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /出す/ })).toBeInTheDocument());
    // Selectable hand cards are the buttons that expose aria-pressed.
    const cardButtons = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(cardButtons.length).toBeGreaterThan(0);
    fireEvent.click(cardButtons[0]);
    mockExec.mockClear();
    mockExec.mockResolvedValue(cpuTurnState);
    fireEvent.click(screen.getByRole('button', { name: /出す/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { indices: [0] }));
  });

  it('pickup dispatches play with empty indices', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /場札を引き取る/ })).toBeInTheDocument());
    mockExec.mockClear();
    mockExec.mockResolvedValue(cpuTurnState);
    fireEvent.click(screen.getByRole('button', { name: /場札を引き取る/ }));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { indices: [] }));
  });

  it('hides player controls when CPU has the turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getAllByText(/CPU 1/).length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: /出す/ })).not.toBeInTheDocument();
  });

  it('shows game end labels when game ends', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getAllByText(/順位|シットヘッド/).length).toBeGreaterThan(0));
  });

  it('shows magic seven indicator when sevenActive is true', async () => {
    mockExec.mockResolvedValue({ ...humanTurnState, sevenActive: true });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText(/7: 次は7以下/)).toBeInTheDocument());
  });

  it('shows magic eight indicator when skipNext is true', async () => {
    mockExec.mockResolvedValue({ ...humanTurnState, skipNext: true });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText(/8: 次プレイヤーをスキップ/)).toBeInTheDocument());
  });

  it('shows blind play button when currentSource is facedown', async () => {
    mockExec.mockResolvedValue({ ...humanTurnState, currentSource: 'facedown' });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /ブラインドで出す/ })).toBeInTheDocument());
  });

  it.each([
    ['hand', '出すソース: 手札'],
    ['faceup', '出すソース: 表向きの場札'],
    ['facedown', '出すソース: 裏向きの場札'],
  ])('translates the player source label for %s', async (currentSource, expectedLabel) => {
    mockExec.mockResolvedValue({ ...humanTurnState, currentSource });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText((_, element) => element?.getAttribute('data-tutorial') === 'sh-player-hand'),
    ).toHaveTextContent(expectedLabel);
  });

  it('does not show the current source after the game ends', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('あなた — 順位 1')).toBeInTheDocument();
    expect(screen.queryByText(/出すソース/)).not.toBeInTheDocument();
    expect(screen.queryByText(/hand|faceup|facedown/)).not.toBeInTheDocument();
  });

  it('shows the current-source banner on the human turn and reflects the source', async () => {
    mockExec.mockResolvedValue({ ...humanTurnState, currentSource: 'facedown' });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    const banner = await screen.findByTestId('sh-source-banner');
    expect(banner).toHaveTextContent(/裏向き/);
  });

  it('hides the source banner when it is not the human turn', async () => {
    mockExec.mockResolvedValue(cpuTurnState);
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(mockExec).toHaveBeenCalled());
    expect(screen.queryByTestId('sh-source-banner')).not.toBeInTheDocument();
  });

  it('renders magic-card badges for enabled magic ranks in the human hand', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('sh-magic-badge-2-2')).toBeInTheDocument());
    expect(screen.queryByTestId('sh-magic-badge-5-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sh-magic-badge-9-1')).not.toBeInTheDocument();
  });

  it('omits the magic badge when the rule is disabled in config', async () => {
    mockExec.mockResolvedValue({
      ...humanTurnState,
      config: { ...baseConfig, magicTwo: false },
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /出す/ })).toBeInTheDocument());
    expect(screen.queryByTestId('sh-magic-badge-2-2')).not.toBeInTheDocument();
  });

  it('renders magic-card badges on face-up cards too', async () => {
    mockExec.mockResolvedValue({
      ...humanTurnState,
      players: [
        {
          ...humanTurnState.players[0],
          faceUpCards: [
            { design: 'HEART', value: 10 }, // burn — magic
            { design: 'CLOVER', value: 11 }, // J — not magic
            { design: 'CLOVER', value: 12 }, // Q — not magic
          ],
        },
        humanTurnState.players[1],
      ],
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('sh-magic-badge-10-0')).toBeInTheDocument());
    expect(screen.queryByTestId('sh-magic-badge-11-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sh-magic-badge-12-2')).not.toBeInTheDocument();
  });

  it('exposes the magic-card effect to assistive tech via an sr-only span', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    // humanTurnState.handCards[2] is the 2 of diamonds; its sr-only text describes the reset effect.
    await waitFor(() => expect(screen.getByTestId('sh-magic-badge-2-2')).toBeInTheDocument());
    expect(screen.getByText('リセット: 次のプレイヤーは何でも出せます')).toBeInTheDocument();
  });

  it('renders face-down cards as card-back images rather than "?" buttons', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    // faceDownCount is 3 for the human player.
    await waitFor(() => expect(screen.getByTestId('sh-facedown-0')).toBeInTheDocument());
    expect(screen.getByTestId('sh-facedown-1')).toBeInTheDocument();
    expect(screen.getByTestId('sh-facedown-2')).toBeInTheDocument();
    // Each face-down slot renders a card-back image, not a literal "?".
    expect(screen.getAllByTestId('animated-card-back').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByTestId('sh-facedown-0')).not.toHaveTextContent('?');
  });

  it('gives each face-down slot a distinct accessible name', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    await screen.findByTestId('sh-facedown-0');
    expect(screen.getByRole('button', { name: '裏向きの場札 1/3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '裏向きの場札 2/3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '裏向きの場札 3/3' })).toBeInTheDocument();
  });

  it('makes face-down cards selectable with a ring when currentSource is facedown', async () => {
    mockExec.mockResolvedValue({ ...humanTurnState, currentSource: 'facedown' });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    const first = await screen.findByTestId('sh-facedown-0');
    expect(first).toBeEnabled();
    expect(first).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(first);
    await waitFor(() => expect(screen.getByTestId('sh-facedown-0')).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByTestId('sh-facedown-0').className).toContain('ring-ds-warning');
  });

  it('disables face-down cards when the current source is not facedown', async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    // Default humanTurnState currentSource is 'hand'.
    const first = await screen.findByTestId('sh-facedown-0');
    expect(first).toBeDisabled();
    expect(first).not.toHaveAttribute('aria-pressed');
  });

  it('resets via the API instead of reloading the page when the reset button is clicked', async () => {
    // Guard against a regression to window.location.reload(): spy on it and
    // assert it is never called, while the reset command drives a fresh game.
    const reloadSpy = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload: reloadSpy },
    });
    try {
      mockExec.mockResolvedValue(gameEndState);
      renderWithProviders(
        <MemoryRouter initialEntries={['/shithead']}>
          <ShitheadPage />
        </MemoryRouter>,
      );
      // At game end the button reads "次のゲーム" and fires the reset immediately.
      const resetButton = await screen.findByRole('button', { name: '次のゲーム' });
      mockExec.mockClear();
      mockExec.mockResolvedValue(humanTurnState);
      fireEvent.click(resetButton);
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset', { config: baseConfig }));
      expect(reloadSpy).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it('renders a joker discard top as a card image with an accessible label', async () => {
    mockExec.mockResolvedValue({
      ...humanTurnState,
      discardPile: [{ design: 'JOKER', value: 0 }],
    });
    renderWithProviders(
      <MemoryRouter initialEntries={['/shithead']}>
        <ShitheadPage />
      </MemoryRouter>,
    );
    // The discard top is now a card image; the joker img carries an accessible 'ジョーカー' alt.
    await waitFor(() => expect(screen.getAllByAltText('ジョーカー').length).toBeGreaterThan(0));
    expect(screen.queryByText(/\?0/)).not.toBeInTheDocument();
  });

  // **フックは設定機構を全部エクスポートしていたのに、ページが一切使っておらず
  // 常に既定値固定だった (#4747)。**マジックカードの有無はゲーム性そのものを
  // 変えるのに、Web からは touch できなかった。
  it('lets the player turn a magic card off, and reshuffles with the new rules', async () => {
    renderWithProviders(<ShitheadPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    const toggle = screen.getByLabelText(/10 のマジック/);
    expect(toggle).toBeChecked();

    mockExec.mockClear();
    fireEvent.click(toggle);

    // 配りが変わるので、設定変更は即リセットを伴う。
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith(
        'reset',
        expect.objectContaining({ config: expect.objectContaining({ magicTen: false }) }),
      ),
    );
  });

  it('lets the player change the CPU difficulty', async () => {
    renderWithProviders(<ShitheadPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalled());

    mockExec.mockClear();
    fireEvent.change(screen.getByLabelText('CPU難易度'), { target: { value: '2' } });

    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith(
        'reset',
        expect.objectContaining({ config: expect.objectContaining({ cpuDifficulty: 2 }) }),
      ),
    );
  });
  // 捨て札の一番上が変わるのを見るだけでは、CPU の手が場札を焼却したのか
  // スキップが出たのかが分からなかった。burned / skipped の両方を見る。
  it('reports a burn and a skip from the action feed', async () => {
    mockExec.mockResolvedValue({
      ...humanTurnState,
      cpuActions: [
        {
          playerIdx: 1,
          source: 'hand',
          playedCards: [{ design: 'SPADE', value: 10 }],
          pickup: false,
          burned: true,
          skipped: false,
        },
        {
          playerIdx: 1,
          source: 'hand',
          playedCards: [{ design: 'HEART', value: 8 }],
          pickup: false,
          burned: false,
          skipped: true,
        },
      ],
    });
    renderWithProviders(<ShitheadPage />);
    await waitFor(() => expect(screen.getByTestId('sh-action-feed')).toBeInTheDocument());
    expect(screen.getByTestId('sh-action-0')).toHaveTextContent('場札焼却');
    expect(screen.getByTestId('sh-action-1')).toHaveTextContent('次をスキップ');
    // 焼却した手にスキップ注記は付かない（逆も同じ）。
    expect(screen.getByTestId('sh-action-0')).not.toHaveTextContent('次をスキップ');
    expect(screen.getByTestId('sh-action-1')).not.toHaveTextContent('場札焼却');
  });

  // humanAction / 引き取り / 自席の呼び名 —— この 3 分岐は CPU の出し手だけを
  // 並べたテストでは一度も通らない（codecov が partial として拾った）。
  it('names your own pickup at the head of the feed', async () => {
    mockExec.mockResolvedValue({
      ...humanTurnState,
      humanAction: {
        playerIdx: 0,
        source: 'hand',
        playedCards: [],
        pickup: true,
        burned: false,
        skipped: false,
      },
      cpuActions: [
        {
          playerIdx: 1,
          source: 'hand',
          playedCards: [{ design: 'SPADE', value: 10 }],
          pickup: false,
          burned: false,
          skipped: false,
        },
      ],
    });
    renderWithProviders(<ShitheadPage />);
    await waitFor(() => expect(screen.getByTestId('sh-action-feed')).toBeInTheDocument());

    // 自分の手が先頭。自席は「あなた」と呼ぶ。
    expect(screen.getByTestId('sh-action-0')).toHaveTextContent('あなた');
    expect(screen.getByTestId('sh-action-0')).toHaveTextContent('引き取り');
    // CPU の手がその後ろに続く。
    expect(screen.getByTestId('sh-action-1')).toHaveTextContent('CPU1');
  });

  it('keeps an empty live region before anyone has acted', async () => {
    mockExec.mockResolvedValue(humanTurnState);
    renderWithProviders(<ShitheadPage />);
    await waitFor(() => expect(screen.getByTestId('phase-indicator')).toBeInTheDocument());
    const feed = screen.getByTestId('sh-action-feed');
    expect(feed).toHaveAttribute('role', 'status');
    expect(feed).toHaveAttribute('aria-live', 'polite');
    expect(feed).toBeEmptyDOMElement();
  });

  it('announces human and CPU actions through the live region', async () => {
    mockExec.mockResolvedValue({
      ...humanTurnState,
      humanAction: {
        playerIdx: 0,
        source: 'hand',
        playedCards: [{ design: 'CLOVER', value: 4 }],
        pickup: false,
        burned: false,
        skipped: false,
      },
      cpuActions: [
        {
          playerIdx: 1,
          source: 'hand',
          playedCards: [{ design: 'SPADE', value: 10 }],
          pickup: false,
          burned: true,
          skipped: true,
        },
      ],
    });
    renderWithProviders(<ShitheadPage />);

    const feed = await screen.findByTestId('sh-action-feed');
    await waitFor(() => expect(feed).toHaveTextContent('あなた'));
    expect(feed).toHaveTextContent('CPU1');
    expect(feed).toHaveTextContent('場札焼却');
    expect(feed).toHaveTextContent('次をスキップ');
  });
});

it('preserves the selected difficulty for GUI and CLI resets', async () => {
  localStorage.removeItem('cli-mode-shithead');
  try {
    renderWithProviders(<ShitheadPage />);
    const select = await screen.findByLabelText('CPU難易度');
    fireEvent.change(select, { target: { value: '2' } });
    const config = { ...baseConfig, cpuDifficulty: 2 };
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config }));
    mockExec.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config }));
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    mockExec.mockClear();
    const prompt = screen.getByRole('textbox', { name: 'コマンドを入力...' });
    fireEvent.change(prompt, { target: { value: 'reset' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() => expect(mockExec).toHaveBeenLastCalledWith('reset', { config }));
  } finally {
    localStorage.removeItem('cli-mode-shithead');
  }
});

describe('ShitheadPage win celebration', () => {
  it('celebrates when the human wins', async () => {
    mockExec.mockResolvedValue(gameEndState);
    renderWithProviders(<ShitheadPage />);
    expect(await screen.findByTestId('win-celebration')).toBeInTheDocument();
  });

  it('does not celebrate when a CPU wins', async () => {
    mockExec.mockResolvedValue({
      ...gameEndState,
      players: gameEndState.players.map((player, idx) => ({ ...player, rank: idx === 0 ? 2 : 1 })),
    });
    renderWithProviders(<ShitheadPage />);
    await waitFor(() => expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByTestId('win-celebration')).not.toBeInTheDocument();
  });
});
