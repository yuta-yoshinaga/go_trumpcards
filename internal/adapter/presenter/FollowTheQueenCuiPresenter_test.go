package presenter_test

import (
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/presenter"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/color"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain/interfaces"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/i18n"
)

func TestFollowTheQueenCuiPresenter_Output_BettingLimitDisplay(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)

	t.Run("displays Fixed limit", func(t *testing.T) {
		s, _ := makeFollowTheQueenForPresenter()
		s.SetPhase(domain.FollowTheQueenPhaseThirdStreet)
		result := p.Output(s, nil)
		assert.Contains(t, result, "Fixed")
	})
}

func TestFollowTheQueenCuiPresenter_Output_TableSize(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)

	t.Run("displays 4-max", func(t *testing.T) {
		s, _ := makeFollowTheQueenForPresenter()
		s.SetPhase(domain.FollowTheQueenPhaseThirdStreet)
		result := p.Output(s, nil)
		assert.Contains(t, result, "テーブル: 4-max")
	})
}

func TestFollowTheQueenCuiPresenter_Output_RebuyAddon(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)

	t.Run("tournament mode with rebuy enabled shows rebuy info", func(t *testing.T) {
		s, _ := makeFollowTheQueenForPresenter()
		s.SetPhase(domain.FollowTheQueenPhaseThirdStreet)
		cfg := domain.FollowTheQueenConfig{
			Ante:             5,
			BringIn:          10,
			SmallBet:         10,
			BigBet:           20,
			InitChips:        1000,
			TournamentMode:   true,
			AnteLevelHands:   5,
			AnteMultiplier:   200,
			RebuyEnabled:     true,
			RebuyChips:       1000,
			RebuyMaxCount:    3,
			RebuyPeriodHands: 20,
		}
		s.SetConfig(cfg)
		s.SetHandCount(2)

		result := p.Output(s, nil)
		assert.Contains(t, result, "リバイ: 1000チップ (最大3回, 20ハンド目まで)")
	})

	t.Run("tournament mode with addon enabled shows addon info", func(t *testing.T) {
		s, _ := makeFollowTheQueenForPresenter()
		s.SetPhase(domain.FollowTheQueenPhaseThirdStreet)
		cfg := domain.FollowTheQueenConfig{
			Ante:           5,
			BringIn:        10,
			SmallBet:       10,
			BigBet:         20,
			InitChips:      1000,
			TournamentMode: true,
			AnteLevelHands: 5,
			AnteMultiplier: 200,
			AddonEnabled:   true,
			AddonChips:     1500,
			AddonAfterHand: 20,
		}
		s.SetConfig(cfg)
		s.SetHandCount(2)

		result := p.Output(s, nil)
		assert.Contains(t, result, "アドオン: 1500チップ (20ハンド目に提供)")
	})

	t.Run("rebuy phase type 1 shows rebuy prompt", func(t *testing.T) {
		s, _ := makeFollowTheQueenForPresenter()
		cfg := domain.FollowTheQueenConfig{
			Ante:             5,
			BringIn:          10,
			SmallBet:         10,
			BigBet:           20,
			InitChips:        1000,
			TournamentMode:   true,
			AnteLevelHands:   5,
			AnteMultiplier:   200,
			RebuyEnabled:     true,
			RebuyChips:       1000,
			RebuyMaxCount:    3,
			RebuyPeriodHands: 20,
		}
		s.SetConfig(cfg)
		s.SetPhase(domain.FollowTheQueenPhaseRebuy)
		s.SetRebuyPhaseType(1)
		s.SetRebuyCounts([]int{1, 0, 0, 0})

		result := p.Output(s, nil)
		assert.Contains(t, result, "リバイしますか?")
		assert.Contains(t, result, "1000チップ")
		assert.Contains(t, result, "1/3回使用済")
	})

	t.Run("rebuy phase type 2 shows addon prompt", func(t *testing.T) {
		s, _ := makeFollowTheQueenForPresenter()
		cfg := domain.FollowTheQueenConfig{
			Ante:           5,
			BringIn:        10,
			SmallBet:       10,
			BigBet:         20,
			InitChips:      1000,
			TournamentMode: true,
			AnteLevelHands: 5,
			AnteMultiplier: 200,
			AddonEnabled:   true,
			AddonChips:     1500,
			AddonAfterHand: 20,
		}
		s.SetConfig(cfg)
		s.SetPhase(domain.FollowTheQueenPhaseRebuy)
		s.SetRebuyPhaseType(2)

		result := p.Output(s, nil)
		assert.Contains(t, result, "アドオンしますか?")
		assert.Contains(t, result, "1500チップ")
	})
}

func TestFollowTheQueenCuiPresenter_Output_Muck(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)

	t.Run("muck prompt displayed when available", func(t *testing.T) {
		s, _ := makeFollowTheQueenForPresenter()
		s.SetPhase(domain.FollowTheQueenPhaseShowdown)
		s.SetRoundResults([]domain.FollowTheQueenResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandOnePair, HandName: "One Pair", WonAmount: 0},
			{PlayerIdx: 1, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100},
		})

		result := p.Output(s, nil)
		assert.Contains(t, result, "マックしますか? (m=マック / sh=ショー)")
	})
}

func TestFollowTheQueenCuiPresenter_ActionLogOutput(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)

	t.Run("with entries", func(t *testing.T) {
		mockGame := new(interfaces.MockFollowTheQueenGame)
		entries := []*domain.ActionLogEntry{
			{TurnNumber: 1, PlayerIdx: 0, ActionType: "raise", DetailCode: "test.log.stub", DetailParams: map[string]string{"value": "1"}},
		}
		mockGame.On("GetGameEndFlag").Return(true)
		mockGame.On("GetActionLog").Return(entries)
		// 棋譜の座席名は同じ画面の他の行と同じ解決を通る (#5977)。
		mockGame.On("GetPlayer", mock.Anything).Return(domain.NewFollowTheQueenPlayer(true, domain.FollowTheQueenPlayStyle(0))).Maybe()

		result := p.ActionLogOutput(mockGame)
		assert.Contains(t, result, "棋譜")
		assert.Contains(t, result, "raise")
		mockGame.AssertExpectations(t)
	})

	t.Run("game not ended", func(t *testing.T) {
		mockGame := new(interfaces.MockFollowTheQueenGame)
		mockGame.On("GetGameEndFlag").Return(false)

		result := p.ActionLogOutput(mockGame)
		assert.Contains(t, result, "棋譜はありません")
		mockGame.AssertExpectations(t)
	})
}

// #5542: Web は 3rd street でブリングイン (強制ベットを払い最初に動く席) に
// バッジを出すのに、CUI は誰なのかを知る手段が無かった。
func TestFollowTheQueenCuiPresenter_Output_BringIn(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)

	outputWith := func(phase, bringIn int) string {
		s, players := makeFollowTheQueenForPresenter()
		s.SetPhase(phase)
		s.SetBringInPlayerIdx(bringIn)
		players[0].AddDoorCard(domain.NewCard(domain.CardDesignClover, 5, false))
		return p.Output(s, nil)
	}

	line := func(idx int) string {
		return i18n.Tf("followthequeen.bringInLine", "name", i18n.Tf("cuiPlayerCpu", "idx", strconv.Itoa(idx)))
	}

	out := outputWith(domain.FollowTheQueenPhaseThirdStreet, 2)
	assert.Contains(t, out, line(2))

	// **他ストリートでは出さない。**強制ベットは 3rd street だけの話。
	header := strings.SplitN(i18n.T("followthequeen.bringInLine"), "{{", 2)[0]
	assert.NotContains(t, outputWith(domain.FollowTheQueenPhaseFourthStreet, 2), header)
	// 未確定 (-1) のときも出さない。
	assert.NotContains(t, outputWith(domain.FollowTheQueenPhaseThirdStreet, -1), header)
}

// **いま何がワイルドかを画面に出しているか。** これがフォロー・ザ・クイーンの
// ゲームそのもので、出ていなければプレイヤーは自分の役すら数えられない。
// 「まだ出ていない」も明示させる —— 行ごと消えると「無いのか出し忘れなのか」が
// 区別できず、負のコントロールとしても効かない。
func TestFollowTheQueenCuiPresenter_Output_WildRankLine(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)

	outputWithWild := func(rank int) string {
		s, _ := makeFollowTheQueenForPresenter()
		s.SetPhase(domain.FollowTheQueenPhaseFourthStreet)
		s.SetWildRankForTest(rank)
		return p.Output(s, nil)
	}

	t.Run("names the wild rank once a queen has turned one up", func(t *testing.T) {
		out := outputWithWild(7)
		assert.Contains(t, out, i18n.Tf("followthequeen.wildLine", "rank", "7"))
		assert.NotContains(t, out, i18n.T("followthequeen.wildNone"))
	})

	t.Run("renders face ranks as letters rather than numbers", func(t *testing.T) {
		out := outputWithWild(13)
		assert.Contains(t, out, i18n.Tf("followthequeen.wildLine", "rank", "K"))
		// 「13」がそのまま出ていないこと。cuiRankName を strconv.Itoa に
		// 差し替えるとここで落ちる。
		assert.NotContains(t, out, i18n.Tf("followthequeen.wildLine", "rank", "13"))
	})

	t.Run("says none while no queen has shown", func(t *testing.T) {
		out := outputWithWild(0)
		assert.Contains(t, out, i18n.T("followthequeen.wildNone"))
	})
}

// **ヒントがワイルドを見ているか。** ワイルドを 1 枚持っていれば実質ペア以上、
// 2 枚ならスリーカード以上が確定する。素のスタッド用の助言をそのまま出すと、
// 同じ手を「ワンペア」あるいは「降りろ」と評価してしまう。
func TestFollowTheQueenCuiPresenter_Hint_CountsWilds(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)

	// バラバラの 3 枚。ワイルド無しなら「降りろ」になる手を土台にする。
	hintFor := func(wildRank int, cards ...*domain.Card) string {
		s, players := makeFollowTheQueenForPresenter()
		s.SetPhase(domain.FollowTheQueenPhaseThirdStreet)
		s.SetCurrentTurn(0)
		s.SetWildRankForTest(wildRank)
		for i, c := range cards {
			if i == len(cards)-1 {
				players[0].AddDoorCard(c)
				continue
			}
			players[0].AddHoleCard(c)
		}
		return p.HintOutput(s)
	}

	junk := []*domain.Card{
		domain.NewCard(domain.CardDesignSpade, 3, false),
		domain.NewCard(domain.CardDesignHeart, 6, false),
		domain.NewCard(domain.CardDesignClover, 9, false),
	}

	t.Run("folds the same three cards when nothing is wild", func(t *testing.T) {
		out := hintFor(0, junk...)
		assert.Contains(t, out, i18n.T("followthequeen.hintReasonFold"))
	})

	t.Run("plays on one wild", func(t *testing.T) {
		// 9 をワイルドにするだけで、同じ 3 枚が「実質ペア以上」に変わる。
		out := hintFor(9, junk...)
		assert.Contains(t, out, i18n.T("followthequeen.hintReasonWildOne"))
		assert.Contains(t, out, i18n.T("followthequeen.hintContinue"))
	})

	t.Run("counts a queen as wild without any wild rank set", func(t *testing.T) {
		// wildRank=0 でもクイーンは常にワイルド。presenter が自前で
		// ランク判定を書き直すと、この subtest が落ちる。
		out := hintFor(0,
			domain.NewCard(domain.CardDesignSpade, 3, false),
			domain.NewCard(domain.CardDesignHeart, 6, false),
			domain.NewCard(domain.CardDesignClover, domain.FollowTheQueenQueenValue, false))
		assert.Contains(t, out, i18n.T("followthequeen.hintReasonWildOne"))
	})

	t.Run("says trips-or-better on two wilds", func(t *testing.T) {
		out := hintFor(9,
			domain.NewCard(domain.CardDesignSpade, 9, false),
			domain.NewCard(domain.CardDesignHeart, 6, false),
			domain.NewCard(domain.CardDesignClover, 9, false))
		assert.Contains(t, out, i18n.T("followthequeen.hintReasonWildTwo"))
	})

	t.Run("prefers the wild reading over the pair reading", func(t *testing.T) {
		// 9-9 は素のスタッドならワンペア。ワイルドが 9 なら実際はスリーカード
		// 以上なので、ペア分岐に先に落ちてはいけない。
		out := hintFor(9,
			domain.NewCard(domain.CardDesignSpade, 9, false),
			domain.NewCard(domain.CardDesignHeart, 9, false),
			domain.NewCard(domain.CardDesignClover, 4, false))
		assert.NotContains(t, out, i18n.T("followthequeen.hintReasonPair"))
	})
}

func TestFollowTheQueenCuiPresenter_Hint_LaterStreets(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)
	s, players := makeFollowTheQueenForPresenter()
	s.SetPhase(domain.FollowTheQueenPhaseFifthStreet)
	s.SetCurrentTurn(0)
	players[0].AddHoleCard(domain.NewCard(domain.CardDesignSpade, 3, false))
	players[0].AddHoleCard(domain.NewCard(domain.CardDesignHeart, 6, false))
	players[0].AddDoorCard(domain.NewCard(domain.CardDesignClover, 9, false))
	s.SetWildRankForTest(9)

	// ワイルドをペアより優先し、負債が無いときは存在する bet を案内する。
	out := p.HintOutput(s)
	assert.Contains(t, out, "ベット")
	assert.Contains(t, out, "ワイルドを1枚持っている（実質ペア以上）")
	assert.NotContains(t, out, "ワンペア以上")

	// 負債があれば、同じワイルドの助言でも call 相当の raise を案内する。
	s.SetLastBet(5)
	out = p.HintOutput(s)
	assert.Contains(t, out, "レイズ")
	assert.Contains(t, out, "ワイルドを1枚持っている（実質ペア以上）")
}

func TestFollowTheQueenCuiPresenter_Hint_LaterStreetBranches(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)
	card := func(design, value int) *domain.Card { return domain.NewCard(design, value, false) }

	setup := func(phase int, cards ...*domain.Card) (*domain.FollowTheQueen, *domain.FollowTheQueenPlayer) {
		s, players := makeFollowTheQueenForPresenter()
		s.SetPhase(phase)
		s.SetCurrentTurn(0)
		s.SetLastBet(10)
		for i, c := range cards {
			if i < 2 {
				players[0].AddHoleCard(c)
			} else {
				players[0].AddDoorCard(c)
			}
		}
		return s, players[0]
	}

	weak := []*domain.Card{card(domain.CardDesignSpade, 3), card(domain.CardDesignHeart, 6), card(domain.CardDesignClover, 8)}
	t.Run("advises on every later street", func(t *testing.T) {
		for _, phase := range []int{
			domain.FollowTheQueenPhaseFourthStreet,
			domain.FollowTheQueenPhaseFifthStreet,
			domain.FollowTheQueenPhaseSixthStreet,
			domain.FollowTheQueenPhaseSeventhStreet,
		} {
			s, _ := setup(phase, weak...)
			out := p.HintOutput(s)
			assert.Contains(t, out, "推奨: フォールド")
			assert.Contains(t, out, "続行条件を満たしません")
		}
	})

	t.Run("wild count has priority over pair and weak hand", func(t *testing.T) {
		for _, tc := range []struct {
			name   string
			rank   int
			reason string
		}{
			{"one wild", 8, "ワイルドを1枚持っている（実質ペア以上）"},
			{"two wilds", 3, "ワイルドを2枚持っている（スリーカード以上が確定）"},
		} {
			t.Run(tc.name, func(t *testing.T) {
				cards := weak
				if tc.name == "two wilds" {
					cards = []*domain.Card{card(domain.CardDesignSpade, 3), card(domain.CardDesignHeart, 6), card(domain.CardDesignClover, 3)}
				}
				s, player := setup(domain.FollowTheQueenPhaseFourthStreet, cards...)
				s.SetWildRankForTest(tc.rank)
				assert.Equal(t, domain.FollowTheQueenPhaseFourthStreet, s.GetPhase())
				assert.Equal(t, 10, s.GetLastBet())
				assert.Equal(t, 0, player.GetCurrentBet())
				wildCount := 0
				for _, c := range player.GetAllCards() {
					if s.IsWild(c) {
						wildCount++
					}
				}
				assert.Equal(t, map[string]int{"one wild": 1, "two wilds": 2}[tc.name], wildCount)
				out := p.HintOutput(s)
				assert.Contains(t, out, "推奨: レイズ")
				assert.Contains(t, out, "レイズ")
				assert.Contains(t, out, tc.reason)
			})
		}
	})

	t.Run("pair and high card continue, but weak hand folds", func(t *testing.T) {
		s, _ := setup(domain.FollowTheQueenPhaseFourthStreet,
			card(domain.CardDesignSpade, 7), card(domain.CardDesignHeart, 7), card(domain.CardDesignClover, 2))
		assert.Equal(t, 10, s.GetLastBet())
		assert.Equal(t, 0, s.GetPlayer(0).GetCurrentBet())
		out := p.HintOutput(s)
		assert.Contains(t, out, "推奨: レイズ")
		assert.Contains(t, out, "ワンペア以上")

		s, _ = setup(domain.FollowTheQueenPhaseFourthStreet,
			card(domain.CardDesignSpade, 14), card(domain.CardDesignHeart, 6), card(domain.CardDesignClover, 8))
		assert.Equal(t, 10, s.GetLastBet())
		assert.Equal(t, 0, s.GetPlayer(0).GetCurrentBet())
		out = p.HintOutput(s)
		assert.Contains(t, out, "推奨: コール")
		assert.Contains(t, out, "3枚とも高札")

		s, _ = setup(domain.FollowTheQueenPhaseFourthStreet, weak...)
		assert.Equal(t, 10, s.GetLastBet())
		assert.Equal(t, 0, s.GetPlayer(0).GetCurrentBet())
		out = p.HintOutput(s)
		assert.Contains(t, out, "推奨: フォールド")
		assert.Contains(t, out, "続行条件を満たしません")
	})

	t.Run("check and call reflect the amount owed", func(t *testing.T) {
		s, player := setup(domain.FollowTheQueenPhaseFourthStreet, weak...)
		s.SetLastBet(5)
		player.SetCurrentBet(5)
		assert.Equal(t, 0, s.GetLastBet()-player.GetCurrentBet())
		out := p.HintOutput(s)
		assert.Contains(t, out, "推奨: チェック")
		assert.Contains(t, out, "無料でチェックできる")

		s.SetLastBet(10)
		assert.Greater(t, s.GetLastBet()-player.GetCurrentBet(), 0)
		out = p.HintOutput(s)
		assert.Contains(t, out, "推奨: フォールド")
		assert.Contains(t, out, "続行条件を満たしません")

		// A qualifying high card keeps the call recommendation when money is owed.
		s, _ = setup(domain.FollowTheQueenPhaseFourthStreet,
			card(domain.CardDesignSpade, 14), card(domain.CardDesignHeart, 6), card(domain.CardDesignClover, 8))
		out = p.HintOutput(s)
		assert.Contains(t, out, "推奨: コール")
		assert.Contains(t, out, "3枚とも高札")
	})

	t.Run("does not advise after fold, all-in, empty hand, game end, or outside betting", func(t *testing.T) {
		cases := []func(*domain.FollowTheQueen, *domain.FollowTheQueenPlayer){
			func(_ *domain.FollowTheQueen, player *domain.FollowTheQueenPlayer) { player.SetFolded(true) },
			func(_ *domain.FollowTheQueen, player *domain.FollowTheQueenPlayer) { player.SetAllIn(true) },
			func(_ *domain.FollowTheQueen, player *domain.FollowTheQueenPlayer) { player.ClearCards() },
			func(s *domain.FollowTheQueen, _ *domain.FollowTheQueenPlayer) { s.SetGameEndFlag(true) },
			func(s *domain.FollowTheQueen, _ *domain.FollowTheQueenPlayer) {
				s.SetPhase(domain.FollowTheQueenPhaseEnd)
			},
		}
		for i, mutate := range cases {
			s, player := setup(domain.FollowTheQueenPhaseFourthStreet, weak...)
			mutate(s, player)
			switch i {
			case 0:
				assert.True(t, player.GetFolded())
			case 1:
				assert.True(t, player.GetAllIn())
			case 2:
				assert.Empty(t, player.GetAllCards())
			case 3:
				assert.True(t, s.GetGameEndFlag())
				s.SetPhase(domain.FollowTheQueenPhaseEnd)
			}
			if i < 3 {
				assert.Equal(t, domain.FollowTheQueenPhaseFourthStreet, s.GetPhase())
			} else {
				assert.Equal(t, domain.FollowTheQueenPhaseEnd, s.GetPhase())
			}
			assert.Contains(t, p.HintOutput(s), "現在ヒントはありません。")
		}
	})
}

func TestFollowTheQueenCuiPresenter_Hint_ThirdStreetAndBringInRemain(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FollowTheQueenCuiPresenter)
	s, players := makeFollowTheQueenForPresenter()
	s.SetPhase(domain.FollowTheQueenPhaseThirdStreet)
	s.SetCurrentTurn(0)
	players[0].AddHoleCard(domain.NewCard(domain.CardDesignSpade, 7, false))
	players[0].AddHoleCard(domain.NewCard(domain.CardDesignHeart, 7, false))
	players[0].AddDoorCard(domain.NewCard(domain.CardDesignClover, 2, false))
	assert.Contains(t, p.HintOutput(s), "続行")

	s.SetBringInPlayerIdx(0)
	out := p.Output(s, nil)
	assert.Contains(t, out, "ブリングイン: あなた")
}

func TestFollowTheQueenCuiPresenter_FixedAmount(t *testing.T) {
	game, players := makeFollowTheQueenForPresenter()
	game.SetPhase(domain.FollowTheQueenPhaseThirdStreet)
	game.SetCurrentTurn(0)
	players[0].SetChips(1000)
	out := new(presenter.FollowTheQueenCuiPresenter).Output(game, nil)
	assert.Contains(t, out, "ベット・レイズの額: 5（固定）")
}
