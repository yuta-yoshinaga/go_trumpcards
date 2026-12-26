import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cometApi } from '../api/gameApi';
import { renderWithProviders } from '../test/renderWithProviders';
import { makeCometState } from '../test/stateFactories';
import { CometPage } from './CometPage';

vi.mock('../api/gameApi', () => ({
  cometApi: { exec: vi.fn() },
  actionLogApi: { comet: vi.fn() },
}));

const mockExec = vi.mocked(cometApi.exec);

const playState = makeCometState();

beforeEach(() => {
  mockExec.mockReset();
  mockExec.mockResolvedValue(playState);
});

afterEach(() => localStorage.removeItem('cli-mode-comet'));

describe('CometPage', () => {
  it('preserves GUI settings on CLI reset and updates the panel after a CLI setting', async () => {
    renderWithProviders(<CometPage />);
    await screen.findByTestId('comet-pile');
    fireEvent.click(screen.getByText('設定'));
    fireEvent.change(screen.getByLabelText('席数'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
    const prompt = await screen.findByRole('textbox', { name: /入力|command/i });
    fireEvent.change(prompt, { target: { value: 'reset' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', {
        config: { cpuDifficulty: 1, players: 3, targetScore: 100 },
      }),
    );
    fireEvent.change(prompt, { target: { value: 'sd 2' } });
    fireEvent.keyDown(prompt, { key: 'Enter' });
    await waitFor(() =>
      expect(mockExec).toHaveBeenLastCalledWith('reset', {
        config: { cpuDifficulty: 2, players: 3, targetScore: 100 },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
    expect(await screen.findByLabelText('CPU難易度')).toHaveValue('2');
  });
  it('shows a waiting notice only during an opponent turn in play', async () => {
    mockExec.mockResolvedValue(makeCometState({ isHumanTurn: false }));
    renderWithProviders(<CometPage />);
    expect(await screen.findByTestId('comet-waiting')).toHaveTextContent(
      '相手の手番です。次の手番までお待ちください。',
    );

    mockExec.mockResolvedValue(makeCometState({ isHumanTurn: true }));
    renderWithProviders(<CometPage />);
    await screen.findByTestId('comet-pile');
    expect(screen.getAllByTestId('comet-waiting')).toHaveLength(1);

    mockExec.mockResolvedValue(makeCometState({ phase: 'gameEnd', gameEndFlag: true, isHumanTurn: false }));
    renderWithProviders(<CometPage />);
    await screen.findByTestId('comet-winner');
    expect(screen.getAllByTestId('comet-waiting')).toHaveLength(1);
  });

  it('marks the Comet in the hand and pile accessibly', async () => {
    const state = makeCometState({
      players: [
        { ...makeCometState().players[0], cards: [{ design: 'DIAMOND', value: 9 }] },
        ...makeCometState().players.slice(1),
      ],
      pile: [{ design: 'DIAMOND', value: 9 }],
    });
    mockExec.mockResolvedValue(state);
    renderWithProviders(<CometPage />);
    expect(await screen.findAllByText('★')).toHaveLength(2);
    expect(screen.getAllByTitle('ワイルド（コメット）: どのランクの代わりにもなります')).toHaveLength(2);
  });
  it('calls reset on mount with the configured table', async () => {
    renderWithProviders(<CometPage />);
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', {
        config: { cpuDifficulty: 1, players: 4, targetScore: 100 },
      }),
    );
  });

  it('marks changed settings as next-game settings and clears the notice when reverted or reset', async () => {
    renderWithProviders(<CometPage />);
    await screen.findByTestId('comet-pile');
    fireEvent.click(screen.getByText('設定'));
    const notice = screen.getByTestId('comet-settings-status');
    expect(notice).not.toHaveTextContent('次のゲームで適用');

    fireEvent.change(screen.getByLabelText('席数'), { target: { value: '3' } });
    expect(notice).toHaveTextContent('次のゲームで適用');
    expect(notice).toHaveTextContent('現在の対局には影響しません');

    fireEvent.change(screen.getByLabelText('席数'), { target: { value: '4' } });
    expect(notice).not.toHaveTextContent('次のゲームで適用');

    fireEvent.change(screen.getByLabelText('席数'), { target: { value: '3' } });
    mockExec.mockResolvedValue(makeCometState({ config: { cpuDifficulty: 1, players: 3, targetScore: 100 } }));
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    fireEvent.click(await screen.findByRole('button', { name: '確認' }));
    await waitFor(() =>
      expect(mockExec).toHaveBeenCalledWith('reset', {
        config: { cpuDifficulty: 1, players: 3, targetScore: 100 },
      }),
    );
    expect(notice).not.toHaveTextContent('次のゲームで適用');
  });

  it('shows the round and the dead hand', async () => {
    renderWithProviders(<CometPage />);
    expect(await screen.findByText('局 1（100 点勝負）')).toBeInTheDocument();
    // **死に手の枚数は見せる。** ここに眠った札で連なりが止まる。
    expect(screen.getByTestId('comet-dead')).toHaveTextContent('3');
  });

  it('leaves the lead instruction to GameMessageBox and names the needed rank otherwise', async () => {
    mockExec.mockResolvedValue(makeCometState({ message: '新しい連なりの先頭です。好きな札を出せます。' }));
    renderWithProviders(<CometPage />);
    await screen.findByTestId('comet-pile');
    expect(screen.queryByTestId('comet-need')).not.toBeInTheDocument();
    expect(screen.getByText('新しい連なりの先頭です。好きな札を出せます。')).toBeInTheDocument();

    mockExec.mockResolvedValue(makeCometState({ need: 8, playableIdxs: [0] }));
    renderWithProviders(<CometPage />);
    await waitFor(() => {
      const needs = screen.getAllByTestId('comet-need');
      expect(needs[needs.length - 1]).toHaveTextContent('8');
    });
  });

  it('shows the sequence, empty at first', async () => {
    renderWithProviders(<CometPage />);
    expect(await screen.findByTestId('comet-pile')).toBeInTheDocument();

    mockExec.mockResolvedValue(
      makeCometState({
        pile: [
          { design: 'SPADE', value: 5, color: 'black' },
          { design: 'HEART', value: 6, color: 'red' },
        ],
        need: 7,
      }),
    );
    renderWithProviders(<CometPage />);
    await waitFor(() => {
      const piles = screen.getAllByTestId('comet-pile');
      expect(piles[piles.length - 1].querySelectorAll('ol > li')).toHaveLength(2);
    });
  });

  it('labels the ordered sequence and describes omitted leading cards', async () => {
    const pile = Array.from({ length: 9 }, (_, value) => ({
      design: 'SPADE' as const,
      value,
      color: 'black' as const,
    }));
    mockExec.mockResolvedValue(makeCometState({ pile }));
    renderWithProviders(<CometPage />);

    const list = await screen.findByRole('list', { name: '連なり' });
    expect(list).toHaveAttribute('aria-describedby', 'comet-pile-omitted');
    expect(list.querySelectorAll(':scope > li')).toHaveLength(8);
    expect(screen.getByTestId('comet-pile-omitted')).toHaveTextContent('先頭の 1 枚を省略');
  });

  it('shows how many leading cards are omitted when the sequence exceeds eight cards', async () => {
    const pile = Array.from({ length: 9 }, (_, value) => ({
      design: 'SPADE' as const,
      value,
      color: 'black' as const,
    }));
    mockExec.mockResolvedValue(makeCometState({ pile }));
    renderWithProviders(<CometPage />);

    expect(await screen.findByTestId('comet-pile-omitted')).toHaveTextContent('先頭の 1 枚を省略');
    expect(screen.getByTestId('comet-pile').querySelectorAll('img')).toHaveLength(8);
  });

  it('does not show an omission notice for a sequence of eight cards', async () => {
    const pile = Array.from({ length: 8 }, (_, value) => ({
      design: 'SPADE' as const,
      value,
      color: 'black' as const,
    }));
    mockExec.mockResolvedValue(makeCometState({ pile }));
    renderWithProviders(<CometPage />);

    await screen.findByTestId('comet-pile');
    expect(screen.queryByTestId('comet-pile-omitted')).not.toBeInTheDocument();
    expect(screen.getByTestId('comet-pile').querySelectorAll('img')).toHaveLength(8);
  });

  it('plays the card that is clicked', async () => {
    renderWithProviders(<CometPage />);
    const cards = await screen.findAllByRole('button', { name: /♠|♥|♦|♣/ });
    fireEvent.click(cards[1]);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { handIndex: 1 }));
  });

  // **パスは出せる札が無いときだけ。** 常に出しておくと、出せるのに押して
  // 弾かれるだけのボタンになる。
  it('offers pass only when nothing is playable', async () => {
    renderWithProviders(<CometPage />);
    await screen.findByTestId('comet-pile');
    expect(screen.queryByTestId('comet-pass')).not.toBeInTheDocument();

    mockExec.mockResolvedValue(makeCometState({ need: 8, playableIdxs: [] }));
    renderWithProviders(<CometPage />);
    const pass = await screen.findByTestId('comet-pass');
    fireEvent.click(pass);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  it('shows every seat with its card count and score', async () => {
    renderWithProviders(<CometPage />);
    const scores = await screen.findByTestId('comet-scores');
    expect(scores).toHaveTextContent('手札 3 枚');
    expect(scores).toHaveTextContent('得点 0');
  });

  it('shows the round result with cards left breakdown and advances', async () => {
    mockExec.mockResolvedValue(
      makeCometState({
        phase: 'roundEnd',
        isHumanTurn: false,
        lastResult: {
          winnerIdx: 0,
          cardsLeft: [0, 2, 3, 1],
          gained: [13, 0, 0, 0],
          unplayedKings: 2,
          heldWildIdx: 2,
        },
      }),
    );
    renderWithProviders(<CometPage />);
    const result = await screen.findByTestId('comet-round-result');
    expect(result).toHaveTextContent('13');
    // **出なかった K は取り分の一部なので、内訳に出す。**
    expect(result).toHaveTextContent('2');
    expect(screen.getByTestId('comet-held-wild')).toBeInTheDocument();

    // 4人分の残り札枚数の一覧
    expect(screen.getByTestId('comet-cards-left-0')).toHaveTextContent('あなた: 残り 0 枚');
    expect(screen.getByTestId('comet-cards-left-1')).toHaveTextContent('CPU 1: 残り 2 枚');
    expect(screen.getByTestId('comet-cards-left-2')).toHaveTextContent('CPU 2: 残り 3 枚');
    expect(screen.getByTestId('comet-cards-left-3')).toHaveTextContent('CPU 3: 残り 1 枚');
    expect(result.textContent).not.toContain('{{');

    fireEvent.click(screen.getByTestId('comet-next-round'));
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('nextround'));
  });

  it('shows each seat round gain alongside its cumulative score for variable seat counts', async () => {
    const players = makeCometState().players.map((player, idx) => ({
      ...player,
      score: [33, 10, 8, 3, 7][idx],
    }));
    players.push({ id: 4, isHuman: false, cards: [], cardCount: 0, score: 7, isDealer: false });
    mockExec.mockResolvedValue(
      makeCometState({
        players,
        phase: 'roundEnd',
        isHumanTurn: false,
        lastResult: {
          winnerIdx: 0,
          cardsLeft: [0, 2, 3, 1, 4],
          gained: [13, 0, 0, -1, 7],
          unplayedKings: 2,
          heldWildIdx: 3,
        },
        config: { cpuDifficulty: 1, players: 5, targetScore: 100 },
      }),
    );

    renderWithProviders(<CometPage />);
    await screen.findByTestId('comet-round-result');
    expect(screen.getByTestId('comet-round-score-0')).toHaveTextContent('あなた: 今回 +13 点 / 累計 33 点');
    expect(screen.getByTestId('comet-round-score-1')).toHaveTextContent('CPU 1: 今回 ±0 点 / 累計 10 点');
    expect(screen.getByTestId('comet-round-score-2')).toHaveTextContent('CPU 2: 今回 ±0 点 / 累計 8 点');
    expect(screen.getByTestId('comet-round-score-3')).toHaveTextContent('CPU 3: 今回 -1 点 / 累計 3 点');
    expect(screen.getByTestId('comet-round-score-4')).toHaveTextContent('CPU 4: 今回 +7 点 / 累計 7 点');
  });

  it('updates cards left breakdown when values change (positive control)', async () => {
    mockExec.mockResolvedValue(
      makeCometState({
        phase: 'roundEnd',
        isHumanTurn: false,
        lastResult: {
          winnerIdx: 1,
          cardsLeft: [4, 0, 5, 2],
          gained: [0, 12, 0, 0],
          unplayedKings: 0,
          heldWildIdx: -1,
        },
      }),
    );
    renderWithProviders(<CometPage />);
    const result = await screen.findByTestId('comet-round-result');
    expect(screen.getByTestId('comet-cards-left-0')).toHaveTextContent('あなた: 残り 4 枚');
    expect(screen.getByTestId('comet-cards-left-1')).toHaveTextContent('CPU 1: 残り 0 枚');
    expect(screen.getByTestId('comet-cards-left-2')).toHaveTextContent('CPU 2: 残り 5 枚');
    expect(screen.getByTestId('comet-cards-left-3')).toHaveTextContent('CPU 3: 残り 2 枚');
    expect(result.textContent).not.toContain('残り 3 枚');
  });

  it('omits round result and cards left outside roundEnd/gameEnd (negative control)', async () => {
    mockExec.mockResolvedValue(
      makeCometState({
        phase: 'play',
        isHumanTurn: true,
        lastResult: {
          winnerIdx: 0,
          cardsLeft: [0, 2, 3, 1],
          gained: [13, 0, 0, 0],
          unplayedKings: 2,
          heldWildIdx: 2,
        },
      }),
    );
    renderWithProviders(<CometPage />);
    await screen.findByTestId('comet-pile');
    expect(screen.queryByTestId('comet-round-result')).not.toBeInTheDocument();
    expect(screen.queryByTestId('comet-cards-left-0')).not.toBeInTheDocument();
  });

  it('omits the comet penalty line when nobody held it', async () => {
    mockExec.mockResolvedValue(
      makeCometState({
        phase: 'roundEnd',
        isHumanTurn: false,
        lastResult: { winnerIdx: 0, cardsLeft: [0, 1, 1, 1], gained: [4, 0, 0, 0], unplayedKings: 0, heldWildIdx: -1 },
      }),
    );
    renderWithProviders(<CometPage />);
    await screen.findByTestId('comet-round-result');
    expect(screen.queryByTestId('comet-held-wild')).not.toBeInTheDocument();
  });

  it('shows the winner at game end', async () => {
    mockExec.mockResolvedValue(makeCometState({ phase: 'gameEnd', gameEndFlag: true, winnerIdx: 0 }));
    renderWithProviders(<CometPage />);
    expect(await screen.findByTestId('comet-winner')).toBeInTheDocument();
  });

  // **ヒントのライブ領域は常設。** 出る側と出ない側の両方を見る。
  it('announces a requested hint, and stays quiet otherwise', async () => {
    renderWithProviders(<CometPage />);
    expect(await screen.findByTestId('comet-hint-live')).toBeEmptyDOMElement();

    mockExec.mockResolvedValue(
      makeCometState({ messageCode: 'comet.hintRequested', hintHandIdx: 2, hintReason: 'comet' }),
    );
    renderWithProviders(<CometPage />);
    await waitFor(() => {
      const lives = screen.getAllByTestId('comet-hint-live');
      expect(lives[lives.length - 1]).not.toBeEmptyDOMElement();
    });
  });

  it('shows the translated phase name, not the raw phase key', async () => {
    renderWithProviders(<CometPage />);
    expect(await screen.findByText('プレイ', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('play', { selector: 'strong' })).not.toBeInTheDocument();
  });
});
