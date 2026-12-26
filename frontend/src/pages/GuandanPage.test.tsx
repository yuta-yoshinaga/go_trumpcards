import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guandanApi } from '../api/gameApi';
import i18n from '../i18n';
import { renderWithProviders } from '../test/renderWithProviders';
import type { CardDesign, GuandanPlayer, GuandanResponse } from '../types/card';
import { GuandanPhase } from '../types/phases';
import { GuandanPage } from './GuandanPage';

vi.mock('../api/gameApi', () => ({
  guandanApi: { exec: vi.fn() },
  actionLogApi: { guandan: vi.fn() },
}));

const mockExec = vi.mocked(guandanApi.exec);

const card = (design: CardDesign, value: number) => ({ design, value });

function seat(id: number, isHuman: boolean, overrides?: Partial<GuandanPlayer>): GuandanPlayer {
  return {
    id,
    isHuman,
    team: id % 2,
    cardCount: 27,
    cards: isHuman ? [card('SPADE', 2), card('HEART', 5), card('CLOVER', 13)] : [],
    finishedRank: 0,
    isCurrentTurn: id === 0,
    ...overrides,
  };
}

function makeState(overrides?: Partial<GuandanResponse>): GuandanResponse {
  return {
    players: [seat(0, true), seat(1, false), seat(2, false), seat(3, false)],
    phase: GuandanPhase.PLAY,
    handNumber: 1,
    currentPlayerIdx: 0,
    level: 2,
    teamLevels: [2, 2],
    declarerTeam: 0,
    lastCombo: null,
    lastPlayerIdx: -1,
    finished: [],
    tributes: [],
    tributeCancelled: false,
    lastResult: null,
    minLevel: 2,
    maxLevel: 14,
    advanceFirstSecond: 4,
    advanceFirstThird: 2,
    advanceFirstFourth: 1,
    gameEndFlag: false,
    winnerTeam: -1,
    message: '',
    config: {},
    ...overrides,
  };
}

describe('GuandanPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExec.mockResolvedValue(makeState());
  });

  it('opts into the taller mobile footer for its 27-card hand', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    expect(screen.getByRole('contentinfo').className).toContain('max-h-[60vh]');
  });

  it('resets on mount', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
  });

  it('renders without a human player and shows no hand cards', async () => {
    mockExec.mockResolvedValue(
      makeState({ players: makeState().players.map((player) => ({ ...player, isHuman: false })) }),
    );

    renderWithProviders(<GuandanPage />);

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('reset'));
    await waitFor(() => expect(screen.getByTestId('guandan-info')).toBeInTheDocument());
    expect(screen.queryByTestId('hand-card-0')).toBeNull();
  });

  it('renders desktop hand cards through PlayerHandSection', async () => {
    renderWithProviders(<GuandanPage />);
    const cardButton = await screen.findByTestId('hand-card-0');
    expect(cardButton).toHaveAttribute('data-hand-card-index', '0');
  });

  // **レベル札が A より強いことがこのゲームの肝。**画面に書いていないと読めない。
  it('says the level cards beat aces and which of them are wild', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('guandan-level-note')).toBeInTheDocument());
    const note = screen.getByTestId('guandan-level-note');
    expect(note).toHaveTextContent('Aより強く');
    expect(note).toHaveTextContent('♥の2枚はワイルド');
  });

  // **昇級量は 1 / 2 / 4。**3 段階は存在しない。
  it('states the advance table, including that three levels is impossible', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('guandan-advance-note')).toBeInTheDocument());
    const note = screen.getByTestId('guandan-advance-note');
    expect(note).toHaveTextContent('1着2着の独占で4段階');
    expect(note).toHaveTextContent('1着3着で2段階');
    expect(note).toHaveTextContent('1着4着で1段階');
    expect(note).toHaveTextContent('3段階上がることはありません');
  });

  // **このレベルを担っているのは提供チーム。**どちらが守り、どちらが昇級を狙うかが読めない。
  it('names the declaring team that owns the current level', async () => {
    mockExec.mockResolvedValue(makeState({ declarerTeam: 1 }));
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('guandan-info')).toBeInTheDocument());
    expect(screen.getByTestId('guandan-info')).toHaveTextContent('提供チーム: チーム1');
  });

  // 提供チームが交代したら表示も入れ替わる。
  it('follows the declaring team when it changes hands', async () => {
    mockExec.mockResolvedValue(makeState({ declarerTeam: 0 }));
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('guandan-info')).toBeInTheDocument());
    const info = screen.getByTestId('guandan-info');
    expect(info).toHaveTextContent('提供チーム: チーム0');
    expect(info).not.toHaveTextContent('提供チーム: チーム1');
  });

  // **レベルは 2〜A。**数字のままでは読めない。
  it('labels the face levels with letters', async () => {
    mockExec.mockResolvedValue(makeState({ level: 14, teamLevels: [14, 11] }));
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('guandan-info')).toBeInTheDocument());
    const info = screen.getByTestId('guandan-info');
    expect(info).toHaveTextContent('この局のレベル: A');
    expect(info).toHaveTextContent('チーム1: J');
  });

  it('shows every seat with its team and card count', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getAllByTestId('guandan-player')).toHaveLength(4));
    // **パートナーは向かい合わせ。**席 0/2 が同じチーム。
    const players = screen.getAllByTestId('guandan-player');
    expect(players[0]).toHaveTextContent('チーム0');
    expect(players[0]).toHaveTextContent('味方');
    expect(players[0]).toHaveTextContent('27枚');
    expect(players[1]).toHaveTextContent('チーム1');
    expect(players[1]).toHaveTextContent('相手');
    expect(players[1]).toHaveTextContent('27枚');
    expect(players[2]).toHaveTextContent('チーム0');
    expect(players[2]).toHaveTextContent('味方');
  });

  it('shows the finishing position once a seat is out', async () => {
    mockExec.mockResolvedValue(
      makeState({ players: [seat(0, true, { finishedRank: 2 }), seat(1, false), seat(2, false), seat(3, false)] }),
    );
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getAllByTestId('guandan-player')[0]).toHaveTextContent('着順2'));
  });

  it('reports the table, empty or otherwise', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('guandan-table')).toHaveTextContent('流れています'));

    mockExec.mockResolvedValue(makeState({ lastCombo: { kind: 8, rank: 9, size: 4 }, lastPlayerIdx: 2 }));
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getAllByTestId('guandan-table')[1]).toHaveTextContent('ボム'));
  });

  it('shows the actual cards on the table', async () => {
    mockExec.mockResolvedValue(
      makeState({
        lastCombo: { kind: 2, rank: 5, size: 2, cards: [card('HEART', 5), card('CLOVER', 5)] },
        lastPlayerIdx: 2,
      }),
    );
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('guandan-table-cards')).toBeInTheDocument());
    expect(screen.getByTestId('guandan-table-cards').querySelector('img[alt="♥ 5"]')).toBeInTheDocument();
    expect(screen.getByTestId('guandan-table-cards').querySelector('img[alt="♣ 5"]')).toBeInTheDocument();
  });

  it('plays the selected cards as one combination', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByTestId('hand-card-2'));
    fireEvent.click(screen.getByRole('button', { name: '出す' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndexes: [0, 2] }));
  });

  it('stacks mobile hand rows and preserves selectable and disabled card behavior', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    try {
      const designs: CardDesign[] = ['SPADE', 'HEART', 'CLOVER', 'DIAMOND'];
      const cards = Array.from({ length: 27 }, (_, i) => card(designs[Math.floor(i / 13)] ?? 'SPADE', (i % 13) + 1));
      mockExec.mockResolvedValue(
        makeState({ players: [seat(0, true, { cards, cardCount: cards.length }), ...makeState().players.slice(1)] }),
      );
      renderWithProviders(<GuandanPage />);
      await waitFor(() =>
        expect(document.querySelectorAll('[data-testid="hand-row"]').length).toBeGreaterThanOrEqual(2),
      );
      const hand = document.querySelector<HTMLElement>('[data-tutorial="guandan-hand"]');
      expect(document.querySelectorAll('[data-tutorial="guandan-hand"]')).toHaveLength(1);
      const rows = hand?.querySelectorAll<HTMLElement>('[data-testid="hand-row"]');
      expect(rows).toBeDefined();
      for (const row of Array.from(rows ?? []).slice(1)) expect(row.style.marginTop).toMatch(/^-/);

      const availableCard = screen.getByRole('button', { name: '♠ A' });
      fireEvent.click(availableCard);
      expect(availableCard).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(availableCard);
      expect(availableCard).toHaveAttribute('aria-pressed', 'false');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('does not allow mobile hand selection outside the human action phase', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    window.dispatchEvent(new Event('resize'));
    try {
      const otherTurn = makeState({ currentPlayerIdx: 1 });
      mockExec.mockResolvedValue(otherTurn);
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(document.querySelectorAll('[data-testid="hand-row"]').length).toBeGreaterThan(0));
      const unavailableCard = screen.getByRole('button', { name: '♠ 2' });
      expect(unavailableCard).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(unavailableCard);
      expect(unavailableCard).toHaveAttribute('aria-pressed', 'false');
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('keeps the play action in the fixed footer action row on the human turn', async () => {
    renderWithProviders(<GuandanPage />);
    const actions = await screen.findByTestId('game-footer-actions');
    expect(within(actions).getByRole('button', { name: '出す' })).toBeInTheDocument();
  });

  it('exposes selected hand cards as pressed in play and tribute phases', async () => {
    const { unmount } = renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toHaveAttribute('aria-pressed', 'false'));

    const playCard = screen.getByTestId('hand-card-0');
    fireEvent.click(playCard);
    expect(playCard).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(playCard);
    expect(playCard).toHaveAttribute('aria-pressed', 'false');
    unmount();

    mockExec.mockResolvedValue(
      makeState({
        phase: GuandanPhase.TRIBUTE,
        handNumber: 2,
        tributes: [{ from: 3, to: 0, card: card('SPADE', 1), returned: null }],
      }),
    );
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-1')).toHaveAttribute('aria-pressed', 'false'));

    const tributeCard = screen.getByTestId('hand-card-1');
    fireEvent.click(tributeCard);
    expect(tributeCard).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(tributeCard);
    expect(tributeCard).toHaveAttribute('aria-pressed', 'false');
  });

  // **選び直せる。**一度選んだ札を外せないと役が組めない。
  it('deselects a card that is clicked twice', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByTestId('hand-card-1'));
    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByRole('button', { name: '出す' }));

    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('play', { cardIndexes: [1] }));
  });

  it('cannot play with nothing selected', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '出す' })).toBeDisabled());
  });

  // **場が流れているときはパスできない。**リードは必ず何か出す。
  it('disables pass while the table is clear and enables it once a combination is down', async () => {
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'パス' })).toBeDisabled());

    mockExec.mockResolvedValue(makeState({ lastCombo: { kind: 2, rank: 5, size: 2 }, lastPlayerIdx: 3 }));
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'パス' })[1]).toBeEnabled());

    fireEvent.click(screen.getAllByRole('button', { name: 'パス' })[1] as HTMLElement);
    await waitFor(() => expect(mockExec).toHaveBeenCalledWith('pass'));
  });

  describe('tribute', () => {
    const tributeState = (overrides?: Partial<GuandanResponse>) =>
      makeState({
        phase: GuandanPhase.TRIBUTE,
        handNumber: 2,
        tributes: [{ from: 3, to: 0, card: card('SPADE', 1), returned: null }],
        ...overrides,
      });

    // 還貢の際は「10以下の札から1枚選んで返す」というルールを表示する
    it('shows tribute rules during tribute phase when human owes return', async () => {
      mockExec.mockResolvedValue(tributeState());
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('guandan-tribute-rules')).toBeInTheDocument());

      const playArea = screen.getByTestId('guandan-info').parentElement;
      const footerContent = screen.getByTestId('game-footer-content');
      expect(playArea).toContainElement(screen.getByTestId('guandan-tribute-rules'));
      expect(footerContent).not.toContainElement(screen.getByTestId('guandan-tribute-rules'));
      expect(footerContent).toContainElement(screen.getByTestId('hand-card-0'));
      expect(
        within(screen.getByTestId('game-footer-actions')).getByRole('button', { name: '還貢する' }),
      ).toBeInTheDocument();
    });

    it('hides tribute rules when human does not owe return', async () => {
      mockExec.mockResolvedValue(makeState({ phase: GuandanPhase.PLAY }));
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.queryByTestId('guandan-tribute-rules')).not.toBeInTheDocument());
    });

    it('returns the single selected card', async () => {
      mockExec.mockResolvedValue(tributeState());
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('guandan-tributes')).toBeInTheDocument());

      fireEvent.click(screen.getByTestId('hand-card-1'));
      fireEvent.click(screen.getByRole('button', { name: '還貢する' }));

      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('tribute', { cardIndex: 1 }));
    });

    // **返すのは 1 枚だけ。**複数選んだまま送れてはいけない。
    it('will not return two cards at once', async () => {
      mockExec.mockResolvedValue(tributeState());
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

      fireEvent.click(screen.getByTestId('hand-card-0'));
      fireEvent.click(screen.getByTestId('hand-card-1'));
      expect(screen.getByRole('button', { name: '還貢する' })).toBeDisabled();
    });

    // **赤ジョーカー 2 枚で貢は流れる。**理由が出ないと不可解に見える。
    it('explains a cancelled tribute', async () => {
      mockExec.mockResolvedValue(tributeState({ tributes: [], tributeCancelled: true }));
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('guandan-tribute-cancelled')).toHaveTextContent('抗貢'));
      expect(screen.getByTestId('guandan-tribute-cancelled')).toHaveTextContent('赤ジョーカー2枚');
    });

    // **還貢を負っていない席には操作が出ない。**
    it('offers no return when this seat owes none', async () => {
      mockExec.mockResolvedValue(
        tributeState({ tributes: [{ from: 2, to: 1, card: card('SPADE', 1), returned: null }] }),
      );
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('guandan-tributes')).toBeInTheDocument());
      expect(screen.queryByRole('button', { name: '還貢する' })).not.toBeInTheDocument();
    });
  });

  describe('hand end', () => {
    it('calls out first-and-second separately from an ordinary advance', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: GuandanPhase.HAND_END,
          teamLevels: [6, 2],
          lastResult: { order: [0, 2, 1, 3], winnerTeam: 0, advance: 4, firstSecond: true },
        }),
      );
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('guandan-hand-result')).toHaveTextContent('1着2着の独占'));
      expect(screen.getByTestId('guandan-hand-result')).toHaveTextContent('4段階昇級');
    });

    it('shows a plain advance without the first-and-second banner', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: GuandanPhase.HAND_END,
          teamLevels: [2, 3],
          lastResult: { order: [1, 0, 2, 3], winnerTeam: 1, advance: 1, firstSecond: false },
        }),
      );
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('guandan-hand-result')).toHaveTextContent('1段階昇級'));
      expect(screen.getByTestId('guandan-hand-result')).not.toHaveTextContent('独占');
    });

    it('deals the next hand', async () => {
      mockExec.mockResolvedValue(
        makeState({
          phase: GuandanPhase.HAND_END,
          lastResult: { order: [0, 2, 1, 3], winnerTeam: 0, advance: 4, firstSecond: true },
        }),
      );
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: '次の局へ' })).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: '次の局へ' }));
      await waitFor(() => expect(mockExec).toHaveBeenCalledWith('next'));
    });

    // **局の終わりに札は出せない。**
    it('offers no play controls once the hand is settled', async () => {
      mockExec.mockResolvedValue(makeState({ phase: GuandanPhase.HAND_END }));
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByRole('button', { name: '次の局へ' })).toBeInTheDocument());
      expect(screen.queryByRole('button', { name: '出す' })).not.toBeInTheDocument();
    });
  });

  // **勝敗はチームで決まる。**人間は席 0 = チーム 0。
  it('announces the result by team', async () => {
    mockExec.mockResolvedValue(makeState({ gameEndFlag: true, phase: GuandanPhase.GAME_END, winnerTeam: 0 }));
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByText('あなたのチームの勝利です！')).toBeInTheDocument());

    mockExec.mockResolvedValue(makeState({ gameEndFlag: true, phase: GuandanPhase.GAME_END, winnerTeam: 1 }));
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByText('相手チームの勝利です。')).toBeInTheDocument());
  });

  it('cannot select cards when it is not your turn', async () => {
    mockExec.mockResolvedValue(
      makeState({
        currentPlayerIdx: 1,
        players: [
          seat(0, true, { isCurrentTurn: false }),
          seat(1, false, { isCurrentTurn: true }),
          seat(2, false),
          seat(3, false),
        ],
      }),
    );
    renderWithProviders(<GuandanPage />);
    await waitFor(() => expect(screen.getByTestId('hand-card-0')).toHaveAttribute('aria-disabled', 'true'));
  });

  // **ヒント経路はページ側からも踏む。**ファクトリ単体テストだけだと
  // `hintFactories` の登録行と、ページのトグル／ツールチップが一度も
  // 実行されない（#4596 / #4600 のレビュー指摘）。
  it('turns the frontend hint on from the checkbox', async () => {
    localStorage.clear();
    mockExec.mockResolvedValue(makeState());
    renderWithProviders(<GuandanPage />);

    const toggle = await screen.findByRole('checkbox', { name: 'ヒント表示' });
    expect(screen.queryByTestId('hint-tooltip')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByTestId('hint-tooltip')).toBeInTheDocument();
  });
  // 役プレビュー (#4901)。出す前に成立しているかを見せる。
  describe('combo preview', () => {
    it('shows nothing until a card is picked', async () => {
      mockExec.mockResolvedValue(makeState());
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

      expect(screen.queryByTestId('guandan-combo-preview')).not.toBeInTheDocument();
      expect(screen.getByTestId('guandan-combo-live')).toHaveAttribute('role', 'status');
      expect(screen.getByTestId('guandan-combo-live')).toBeEmptyDOMElement();
    });

    it('names the combo the selection forms', async () => {
      mockExec.mockResolvedValue(makeState());
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

      fireEvent.click(screen.getByTestId('hand-card-0'));

      const preview = screen.getByTestId('guandan-combo-preview');
      expect(preview).toHaveAttribute('aria-hidden', 'true');
      expect(preview).toHaveTextContent('選択中: シングル（1枚）');
      expect(screen.getByTestId('guandan-combo-live')).toHaveTextContent('選択中: シングル（1枚）');
      expect(preview.querySelector('.text-ds-accent')).toHaveClass('font-medium');
      expect(screen.queryByTestId('guandan-combo-invalid')).not.toBeInTheDocument();
      expect(screen.queryByTestId('guandan-combo-result')).not.toBeInTheDocument();
    });

    it('clears the dismissal announcement when leaving tribute phase', async () => {
      const tributeState = makeState({
        phase: GuandanPhase.TRIBUTE,
        tributes: [{ from: 1, to: 0, card: card('SPADE', 2), returned: null }],
      });
      mockExec.mockReset();
      mockExec.mockResolvedValueOnce(tributeState).mockResolvedValueOnce(makeState());
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeEnabled());

      fireEvent.click(screen.getByTestId('hand-card-0'));
      fireEvent.click(screen.getByTestId('hand-card-0'));
      expect(screen.getByTestId('guandan-combo-live')).toBeEmptyDOMElement();

      fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
      fireEvent.click(screen.getByRole('button', { name: '確認' }));
      await screen.findByRole('button', { name: '出す' });
      expect(screen.getByTestId('guandan-combo-live')).toBeEmptyDOMElement();
    });

    it('announces when the selection is cleared', async () => {
      mockExec.mockResolvedValue(makeState());
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

      fireEvent.click(screen.getByTestId('hand-card-0'));
      fireEvent.click(screen.getByRole('button', { name: 'CLIモードに切り替え' }));
      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(screen.getByTestId('guandan-combo-live')).toHaveTextContent('選択中: シングル（1枚）');
      fireEvent.click(screen.getByTestId('hand-card-0'));

      expect(screen.getByTestId('guandan-combo-live')).toHaveTextContent('選択を解除しました');
    });

    it('announces the English preview in English', async () => {
      await i18n.changeLanguage('en');
      try {
        mockExec.mockResolvedValue(makeState());
        renderWithProviders(<GuandanPage />);
        await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

        fireEvent.click(screen.getByTestId('hand-card-0'));

        expect(screen.getByTestId('guandan-combo-live')).toHaveTextContent('Selected: single (1)');
      } finally {
        await i18n.changeLanguage('ja');
      }
    });

    // **役にならない組はここで分かる。**出して初めてサーバに拒否される、では遅い。
    it('warns when the selection is not a combo at all', async () => {
      mockExec.mockResolvedValue(makeState({ lastCombo: { kind: 1, rank: 5, size: 1 } }));
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

      // ♠2 と ♣K.同ランクでも階段でもない。
      fireEvent.click(screen.getByTestId('hand-card-0'));
      fireEvent.click(screen.getByTestId('hand-card-2'));

      expect(screen.getByTestId('guandan-combo-invalid')).toHaveTextContent('役になりません');
      expect(screen.getByTestId('guandan-combo-live')).toHaveTextContent('この組み合わせは役になりません');
      expect(screen.getByTestId('guandan-combo-preview')).not.toHaveTextContent('選択中');
      expect(screen.queryByTestId('guandan-combo-result')).not.toBeInTheDocument();
    });

    it('marks a bomb as beating every ordinary combo', async () => {
      const hand = [card('SPADE', 7), card('HEART', 7), card('DIAMOND', 7), card('CLOVER', 7)];
      mockExec.mockResolvedValue(
        makeState({ players: [seat(0, true, { cards: hand }), seat(1, false), seat(2, false), seat(3, false)] }),
      );
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

      for (const i of [0, 1, 2]) fireEvent.click(screen.getByTestId(`hand-card-${i}`));
      // 3 枚ではまだスリーカード。爆弾の強調は出ない。
      expect(screen.getByTestId('guandan-combo-preview')).toHaveTextContent('選択中: スリーカード（3枚）');
      expect(screen.queryByTestId('guandan-combo-bomb')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('hand-card-3'));
      expect(screen.getByTestId('guandan-combo-preview')).toHaveTextContent('選択中: ボム（4枚）');
      expect(screen.getByTestId('guandan-combo-bomb')).toHaveTextContent('通常役をすべて上回ります');
    });

    it('shows whether a valid selection beats the combo on the table', async () => {
      mockExec.mockResolvedValue(makeState({ lastCombo: { kind: 1, rank: 5, size: 1 } }));
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

      fireEvent.click(screen.getByTestId('hand-card-0'));

      expect(screen.getByTestId('guandan-combo-result')).toHaveTextContent('場の役を上回ります');
      expect(screen.getByTestId('guandan-combo-live')).toHaveTextContent('場の役を上回ります');
    });

    it('shows when a valid selection cannot beat the combo on the table', async () => {
      mockExec.mockResolvedValue(makeState({ lastCombo: { kind: 1, rank: 5, size: 1 } }));
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-1')).toBeInTheDocument());

      fireEvent.click(screen.getByTestId('hand-card-1'));

      expect(screen.getByTestId('guandan-combo-result')).toHaveTextContent('場の役を上回りません');
      expect(screen.getByTestId('guandan-combo-live')).toHaveTextContent('場の役を上回りません');
    });

    it('reads the level card in hearts as a wild', async () => {
      // レベル 5 の ♥5 はワイルド。♠7 と合わせてペアになる。
      const hand = [card('SPADE', 7), card('HEART', 5)];
      mockExec.mockResolvedValue(
        makeState({
          level: 5,
          teamLevels: [5, 5],
          players: [seat(0, true, { cards: hand }), seat(1, false), seat(2, false), seat(3, false)],
        }),
      );
      renderWithProviders(<GuandanPage />);
      await waitFor(() => expect(screen.getByTestId('hand-card-0')).toBeInTheDocument());

      fireEvent.click(screen.getByTestId('hand-card-0'));
      fireEvent.click(screen.getByTestId('hand-card-1'));

      expect(screen.getByTestId('guandan-combo-preview')).toHaveTextContent('選択中: ペア（2枚）');
    });
  });
});

describe('GuandanPage CLI hint settings', () => {
  it('toggles the hint in CLI settings and keeps it enabled after returning to GUI', async () => {
    localStorage.setItem('cli-mode-guandan', 'true');
    localStorage.removeItem('hint_enabled_guandan');
    const view = renderWithProviders(<GuandanPage />);
    try {
      const checkbox = await screen.findByRole('checkbox');
      expect(checkbox).not.toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'GUIモードに切り替え' }));
      expect(await screen.findByRole('checkbox')).toBeChecked();
    } finally {
      view.unmount();
      localStorage.removeItem('cli-mode-guandan');
      localStorage.removeItem('hint_enabled_guandan');
    }
  });
});
