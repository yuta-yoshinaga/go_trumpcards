package presenter_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/presenter"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/color"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain/interfaces"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/i18n"
)

func TestFiveCardStudCuiPresenter_Output(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FiveCardStudCuiPresenter)

	t.Run("initial state with door and hole cards", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		players[0].AddHoleCard(domain.NewCard(domain.CardDesignSpade, 10, false))
		players[0].AddDoorCard(domain.NewCard(domain.CardDesignClover, 5, false))

		result := p.Output(s, nil)
		assert.Contains(t, result, "Five Card Stud")
		assert.Contains(t, result, "ディーラー:")
		assert.Contains(t, result, "ポット:")
		assert.Contains(t, result, "あなた")
		assert.Contains(t, result, "ホールカード:")
		assert.Contains(t, result, "♠10")
		assert.Contains(t, result, "ドアカード:")
		assert.Contains(t, result, "♣5")
	})

	t.Run("ante and bring-in info displayed", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)

		result := p.Output(s, nil)
		assert.Contains(t, result, "アンテ:1")
		assert.Contains(t, result, "ブリングイン:2")
		assert.Contains(t, result, "スモールベット:5")
		assert.Contains(t, result, "ビッグベット:10")
	})

	t.Run("CPU door cards always visible", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		players[1].AddDoorCard(domain.NewCard(domain.CardDesignHeart, 7, false))

		result := p.Output(s, nil)
		assert.Contains(t, result, "ドアカード:")
		assert.Contains(t, result, "♥7")
	})

	t.Run("CPU hole cards not shown", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		players[1].AddHoleCard(domain.NewCard(domain.CardDesignSpade, 3, false))

		result := p.Output(s, nil)
		assert.Contains(t, result, "CPU 1")
		assert.NotContains(t, result, "ホールカード:")
	})

	t.Run("folded player", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		players[1].SetFolded(true)

		result := p.Output(s, nil)
		assert.Contains(t, result, "[フォールド]")
	})

	t.Run("all-in player", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		players[1].SetAllIn(true)

		result := p.Output(s, nil)
		assert.Contains(t, result, "[オールイン]")
	})

	t.Run("player with current bet", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		players[0].SetCurrentBet(50)

		result := p.Output(s, nil)
		assert.Contains(t, result, "ベット:50")
	})

	t.Run("CPU actions displayed", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		s.SetCpuActions([]domain.FiveCardStudCpuAction{
			{PlayerIdx: 1, Action: domain.FiveCardStudActionCall, Amount: 0},
			{PlayerIdx: 2, Action: domain.FiveCardStudActionRaise, Amount: 30},
		})

		result := p.Output(s, nil)
		assert.Contains(t, result, "[CPU行動]")
		assert.Contains(t, result, "Player 1: コール")
		assert.Contains(t, result, "Player 2: レイズ")
		assert.Contains(t, result, "(30)")
	})

	t.Run("no CPU actions hides section", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		s.SetCpuActions([]domain.FiveCardStudCpuAction{})

		result := p.Output(s, nil)
		assert.NotContains(t, result, "[CPU行動]")
	})

	t.Run("showdown results with human winner", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseEnd)
		s.SetRoundResults([]domain.FiveCardStudResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100},
		})

		result := p.Output(s, nil)
		assert.Contains(t, result, "[結果]")
		assert.Contains(t, result, "あなた: フラッシュ")
		assert.Contains(t, result, "100チップ獲得")
	})

	t.Run("showdown results with kickers", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseEnd)
		s.SetRoundResults([]domain.FiveCardStudResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandOnePair, HandName: "One Pair", Kickers: []int{14, 12, 10}, WonAmount: 100},
		})

		result := p.Output(s, nil)
		assert.Contains(t, result, "あなた: ワンペア (キッカー: A, Q, 10)")
	})

	t.Run("showdown results with CPU winner", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseEnd)
		s.SetRoundResults([]domain.FiveCardStudResult{
			{PlayerIdx: 1, HandRank: domain.PokerHandOnePair, HandName: "One Pair", Kickers: []int{13, 12, 11}, WonAmount: 50},
		})

		result := p.Output(s, nil)
		assert.Contains(t, result, "CPU 1: ワンペア (キッカー: K, Q, J)")
	})

	t.Run("results not shown in non-end phase", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		s.SetRoundResults([]domain.FiveCardStudResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100},
		})

		result := p.Output(s, nil)
		assert.NotContains(t, result, "[結果]")
	})

	t.Run("error message displayed", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)

		result := p.Output(s, errors.New("test error"))
		assert.Contains(t, result, "test error")
	})

	t.Run("game end message displayed", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetGameEndFlag(true)

		result := p.Output(s, nil)
		assert.Contains(t, result, "ゲーム終了")
	})

	t.Run("mucked result displayed", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseEnd)
		s.SetRoundResults([]domain.FiveCardStudResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandOnePair, HandName: "One Pair", WonAmount: 0, Mucked: true},
			{PlayerIdx: 1, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100},
		})

		result := p.Output(s, nil)
		assert.Contains(t, result, "あなた: マック")
		assert.NotContains(t, result, "あなた: ワンペア")
	})

	t.Run("results shown in showdown phase", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseShowdown)
		s.SetRoundResults([]domain.FiveCardStudResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100},
		})

		result := p.Output(s, nil)
		assert.Contains(t, result, "[結果]")
		assert.Contains(t, result, "あなた: フラッシュ")
	})

	t.Run("HUD stats shown when totalHands > 0", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		players[0].SetTotalHands(2)
		players[0].SetVPIPCount(1)

		result := p.Output(s, nil)
		assert.Contains(t, result, "VPIP:50% PFR:0% 3Bet:0% AF:-")
	})

	t.Run("HUD stats not shown when totalHands is 0", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)

		result := p.Output(s, nil)
		assert.NotContains(t, result, "VPIP:")
	})

	t.Run("tournament mode header shown when enabled", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		cfg := domain.FiveCardStudConfig{
			Ante:           5,
			BringIn:        10,
			SmallBet:       10,
			BigBet:         20,
			InitChips:      1000,
			TournamentMode: true,
			AnteLevelHands: 5,
			AnteMultiplier: 200,
		}
		s.SetConfig(cfg)
		s.SetHandCount(3)

		result := p.Output(s, nil)
		assert.Contains(t, result, "トーナメント ハンド#3 アンテ:5 ブリングイン:10 (アンテレベル1, 次のレベルアップまで3ハンド; レベルアップ:5ハンド毎)")
	})

	t.Run("tournament mode header not shown when disabled", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)

		result := p.Output(s, nil)
		assert.NotContains(t, result, "トーナメント")
	})
}

func TestFiveCardStudCuiPresenter_OutputTitle(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FiveCardStudCuiPresenter)

	t.Run("Soko uses the Soko title", func(t *testing.T) {
		s := domain.NewDefaultSoko()

		result := p.Output(s, nil)
		assert.Contains(t, result, "Soko")
		assert.NotContains(t, result, "Five Card Stud")
	})

	t.Run("Five Card Stud keeps its title", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()

		result := p.Output(s, nil)
		assert.Contains(t, result, "Five Card Stud")
	})
}

func TestFiveCardStudCuiPresenter_Output_BettingLimitDisplay(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FiveCardStudCuiPresenter)

	t.Run("displays Fixed limit", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		result := p.Output(s, nil)
		assert.Contains(t, result, "Fixed")
	})
}

func TestFiveCardStudCuiPresenter_Output_TableSize(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FiveCardStudCuiPresenter)

	t.Run("displays 4-max", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		result := p.Output(s, nil)
		assert.Contains(t, result, "テーブル: 4-max")
	})
}

func TestFiveCardStudCuiPresenter_Output_RebuyAddon(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FiveCardStudCuiPresenter)

	t.Run("tournament mode with rebuy enabled shows rebuy info", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		cfg := domain.FiveCardStudConfig{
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
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		cfg := domain.FiveCardStudConfig{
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
		s, _ := makeFiveCardStudForPresenter()
		cfg := domain.FiveCardStudConfig{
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
		s.SetPhase(domain.FiveCardStudPhaseRebuy)
		s.SetRebuyPhaseType(1)
		s.SetRebuyCounts([]int{1, 0, 0, 0})

		result := p.Output(s, nil)
		assert.Contains(t, result, "リバイしますか?")
		assert.Contains(t, result, "1000チップ")
		assert.Contains(t, result, "1/3回使用済")
	})

	t.Run("rebuy phase type 2 shows addon prompt", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		cfg := domain.FiveCardStudConfig{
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
		s.SetPhase(domain.FiveCardStudPhaseRebuy)
		s.SetRebuyPhaseType(2)

		result := p.Output(s, nil)
		assert.Contains(t, result, "アドオンしますか?")
		assert.Contains(t, result, "1500チップ")
	})
}

func TestFiveCardStudCuiPresenter_Output_Muck(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FiveCardStudCuiPresenter)

	t.Run("muck prompt displayed when available", func(t *testing.T) {
		s, _ := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseShowdown)
		s.SetRoundResults([]domain.FiveCardStudResult{
			{PlayerIdx: 0, HandRank: domain.PokerHandOnePair, HandName: "One Pair", WonAmount: 0},
			{PlayerIdx: 1, HandRank: domain.PokerHandFlush, HandName: "Flush", WonAmount: 100},
		})

		result := p.Output(s, nil)
		assert.Contains(t, result, "マックしますか? (m=マック / sh=ショー)")
	})
}

func TestFiveCardStudCuiPresenter_ActionLogOutput(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FiveCardStudCuiPresenter)

	t.Run("with entries", func(t *testing.T) {
		mockGame := new(interfaces.MockFiveCardStudGame)
		entries := []*domain.ActionLogEntry{
			{TurnNumber: 1, PlayerIdx: 0, ActionType: "raise", DetailCode: "test.log.stub", DetailParams: map[string]string{"value": "1"}},
		}
		mockGame.On("GetGameEndFlag").Return(true)
		mockGame.On("GetActionLog").Return(entries)
		// 棋譜の座席名は同じ画面の他の行と同じ解決を通る (#5977)。
		mockGame.On("GetPlayer", mock.Anything).Return(domain.NewFiveCardStudPlayer(true, domain.FiveCardStudPlayStyle(0))).Maybe()

		result := p.ActionLogOutput(mockGame)
		assert.Contains(t, result, "棋譜")
		assert.Contains(t, result, "raise")
		mockGame.AssertExpectations(t)
	})

	t.Run("game not ended", func(t *testing.T) {
		mockGame := new(interfaces.MockFiveCardStudGame)
		mockGame.On("GetGameEndFlag").Return(false)

		result := p.ActionLogOutput(mockGame)
		assert.Contains(t, result, "棋譜はありません")
		mockGame.AssertExpectations(t)
	})
}

// **Soko の役順位は標準ポーカーと違う** (#5737)。チュートリアルを閉じたあとも
// 読めるよう、対局中は常に出す。Five Card Stud 側には出さない。
func TestFiveCardStudCuiPresenter_SokoHandRanking(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FiveCardStudCuiPresenter)

	cfg := domain.DefaultFiveCardStudConfig()
	cfg.TableSize = 4
	soko := domain.NewSoko(domain.NewTrumpCards(0), domain.NewFiveCardStudPlayersForTable(cfg.TableSize), cfg)
	soko.SetPhase(domain.FiveCardStudPhaseSecondStreet)

	out := p.Output(soko, nil)
	assert.Contains(t, out, "役の強さ")
	// **4 枚役の挿入位置まで読めること。**名前が並んでいるだけでは足りない。
	assert.Contains(t, out, "ツーペア > 【4枚フラッシュ】 > 【4枚ストレート】 > ワンペア")
	assert.Contains(t, out, "ロイヤルフラッシュ >")
	assert.Contains(t, out, "> ハイカード")
	assert.NotContains(t, out, "{{")

	// 通常の Five Card Stud には出ない。
	stud, _ := makeFiveCardStudForPresenter()
	stud.SetPhase(domain.FiveCardStudPhaseSecondStreet)
	assert.NotContains(t, p.Output(stud, nil), "役の強さ")
}

// #5674: ドアカードはストリートごとに 1 枚ずつ増える。Web は末尾の 1 枚
// (今のストリートで公開されたもの) にリングを付けているのに、CUI は全部を平らに
// 並べるだけで、**前回の出力と見比べないと何が増えたのか分からなかった。**
func TestFiveCardStudCuiPresenter_MarksTheNewestDoorCard(t *testing.T) {
	origNoColor := color.NoColor()
	color.SetNoColor(true)
	defer color.SetNoColor(origNoColor)
	p := new(presenter.FiveCardStudCuiPresenter)

	t.Run("marks only the last door card", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseThirdStreet)
		players[0].AddDoorCard(domain.NewCard(domain.CardDesignClover, 5, false))
		players[0].AddDoorCard(domain.NewCard(domain.CardDesignSpade, 9, false))

		out := p.Output(s, nil)

		assert.Contains(t, out, "♠9"+presenter.CuiNewestMark)
		assert.NotContains(t, out, "♣5"+presenter.CuiNewestMark)
	})

	t.Run("marks the single card on the first door street", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseSecondStreet)
		players[0].AddDoorCard(domain.NewCard(domain.CardDesignClover, 5, false))

		assert.Contains(t, p.Output(s, nil), "♣5"+presenter.CuiNewestMark)
	})

	// ホールカードの表示には影響しない (受け入れ条件3)。
	t.Run("leaves the hole cards alone", func(t *testing.T) {
		s, players := makeFiveCardStudForPresenter()
		s.SetPhase(domain.FiveCardStudPhaseThirdStreet)
		players[0].AddHoleCard(domain.NewCard(domain.CardDesignSpade, 10, false))
		players[0].AddDoorCard(domain.NewCard(domain.CardDesignClover, 5, false))

		out := p.Output(s, nil)

		// テンプレートそのものではなく、描画後の前置きで見る。
		holePrefix, _, ok := strings.Cut(i18n.Tf("fivecardstud.holeCards", "cards", "\x00"), "\x00")
		require.True(t, ok)
		assert.Contains(t, out, holePrefix)
		assert.NotContains(t, out, "♠10"+presenter.CuiNewestMark)
	})
}

func TestFiveCardStudCuiPresenter_FixedAmount(t *testing.T) {
	game, players := makeFiveCardStudForPresenter()
	game.SetPhase(domain.FiveCardStudPhaseSecondStreet)
	game.SetCurrentTurn(0)
	players[0].SetChips(1000)
	out := new(presenter.FiveCardStudCuiPresenter).Output(game, nil)
	assert.Contains(t, out, "ベット・レイズの額: 5（固定）")
}
