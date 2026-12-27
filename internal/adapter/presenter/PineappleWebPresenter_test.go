//go:build test

package presenter_test

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/controller"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/presenter"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
)

func TestPineappleWebPresenter_Output(t *testing.T) {
	p := new(presenter.PineappleWebPresenter)

	setup := func() (*domain.Pineapple, []*domain.PineapplePlayer) {
		tc := domain.NewTrumpCards(0)
		cfg := domain.DefaultPineappleConfig()
		players := domain.NewPineapplePlayersForTable(cfg.TableSize)
		game := domain.NewPineapple(tc, players, cfg)
		return game, players
	}

	t.Run("initial state", func(t *testing.T) {
		game, _ := setup()
		game.SetPhase(domain.PineapplePhasePreFlop)

		result := p.Output(game, nil)
		var out controller.PineappleWebOutput
		err := json.Unmarshal([]byte(result), &out)
		assert.NoError(t, err)
		assert.Zero(t, out.FixedBetAmount)
		assert.True(t, out.AllInAllowed)
		assert.Equal(t, domain.PineapplePhasePreFlop, out.Phase)
		assert.False(t, out.GameEndFlag)
		assert.Equal(t, "", out.Message)
		assert.Equal(t, "", out.MessageCode)
		assert.False(t, out.IsDiscardPhase)
		assert.Empty(t, out.DiscardPreviews)
		assert.False(t, out.MuckAvailable)
	})

	// **Omaha は暫定ベストを常時出しているのに Pineapple には無かった (#5488)。**
	// 判定はサーバ (PeekBestHand) が答える。フロントに探索をもう 1 つ持たせない。
	t.Run("the live best hand is sent during betting", func(t *testing.T) {
		game, players := setup()
		game.SetPhase(domain.PineapplePhaseFlop)
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 14, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 13, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 2, false))
		game.SetCommunityCards([]*domain.Card{
			domain.NewCard(domain.CardDesignSpade, 12, false),
			domain.NewCard(domain.CardDesignSpade, 11, false),
			domain.NewCard(domain.CardDesignSpade, 10, false),
		})

		var out controller.PineappleWebOutput
		require.NoError(t, json.Unmarshal([]byte(p.Output(game, nil)), &out))
		// 表示名ではなくキーを送る (クライアントの i18n が引く)。
		// A-K-Q-J-10 の同スートでも、このリポジトリの評価器はストレートフラッシュ
		// までしか返さない (ロイヤルは別階級にしていない)。
		assert.Equal(t, "straightFlush", out.LiveBestHand)

		// **ショーダウン以降は出さない。** 確定した役が別に出るので、暫定表示が
		// 残ると 2 つの役が並ぶ。
		game.SetPhase(domain.PineapplePhaseShowdown)
		require.NoError(t, json.Unmarshal([]byte(p.Output(game, nil)), &out))
		assert.Empty(t, out.LiveBestHand)
	})

	t.Run("no live best hand before five cards exist", func(t *testing.T) {
		game, players := setup()
		game.SetPhase(domain.PineapplePhasePreFlop)
		players[0].AddCard(domain.NewCard(domain.CardDesignSpade, 14, false))
		players[0].AddCard(domain.NewCard(domain.CardDesignHeart, 9, false))

		var out controller.PineappleWebOutput
		require.NoError(t, json.Unmarshal([]byte(p.Output(game, nil)), &out))
		assert.Empty(t, out.LiveBestHand)
	})

	t.Run("error message", func(t *testing.T) {
		game, _ := setup()
		game.SetPhase(domain.PineapplePhasePreFlop)

		result := p.Output(game, errors.New("invalid action"))
		var out controller.PineappleWebOutput
		_ = json.Unmarshal([]byte(result), &out)

		assert.Equal(t, "invalid action", out.Message)
		assert.Equal(t, "", out.MessageCode)
	})

	t.Run("discard phase message", func(t *testing.T) {
		game, _ := setup()
		game.SetPhase(domain.PineapplePhaseDiscard)

		result := p.Output(game, nil)
		var out controller.PineappleWebOutput
		_ = json.Unmarshal([]byte(result), &out)

		assert.Equal(t, "Select a card to discard.", out.Message)
		assert.Equal(t, "pineapple.discard.prompt", out.MessageCode)
		assert.True(t, out.IsDiscardPhase)
		assert.Empty(t, out.DiscardPreviews)
	})

	t.Run("four-card discard phase exposes ranked pair previews", func(t *testing.T) {
		game, players := setup()
		game.SetPhase(domain.PineapplePhaseDiscard)
		for _, card := range []*domain.Card{
			domain.NewCard(domain.CardDesignSpade, 1, false),
			domain.NewCard(domain.CardDesignSpade, 13, false),
			domain.NewCard(domain.CardDesignHeart, 2, false),
			domain.NewCard(domain.CardDesignClover, 2, false),
		} {
			players[0].AddCard(card)
		}
		game.SetCommunityCards([]*domain.Card{
			domain.NewCard(domain.CardDesignSpade, 2, false),
			domain.NewCard(domain.CardDesignSpade, 3, false),
			domain.NewCard(domain.CardDesignSpade, 4, false),
		})
		var out controller.PineappleWebOutput
		require.NoError(t, json.Unmarshal([]byte(p.Output(game, nil)), &out))
		require.Len(t, out.DiscardPreviews, 6)
		assert.Equal(t, 0, out.DiscardPreviews[0].DiscardIdx0)
		assert.Equal(t, 1, out.DiscardPreviews[0].DiscardIdx1)
		assert.Len(t, out.DiscardPreviews[0].StrengthCards, 5)
		assert.NotEmpty(t, out.DiscardPreviews[0].StrengthOrder)
	})

	t.Run("muck available message", func(t *testing.T) {
		game, players := setup()
		game.SetPhase(domain.PineapplePhaseShowdown)
		// IsMuckAvailable returns true when phase==Showdown and human has WonAmount==0
		game.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, WonAmount: 0},
		})
		_ = players // players[0] is human (IsHuman=true)

		result := p.Output(game, nil)
		var out controller.PineappleWebOutput
		_ = json.Unmarshal([]byte(result), &out)

		assert.Equal(t, "Muck or show your hand.", out.Message)
		assert.Equal(t, "pineapple.muck.prompt", out.MessageCode)
		assert.True(t, out.MuckAvailable)
	})

	t.Run("game end message - human wins", func(t *testing.T) {
		game, _ := setup()
		game.SetPhase(domain.PineapplePhaseEnd)
		game.SetGameEndFlag(true)
		game.SetRoundResults([]domain.HoldemResult{
			{PlayerIdx: 0, WonAmount: 100},
		})

		result := p.Output(game, nil)
		var out controller.PineappleWebOutput
		_ = json.Unmarshal([]byte(result), &out)

		assert.Contains(t, out.Message, "You are the winner.")
		assert.Equal(t, "pineapple.result.win", out.MessageCode)
	})
}

func TestPineappleWebPresenter_FixedBetFields(t *testing.T) {
	cfg := domain.DefaultPineappleConfig()
	cfg.BettingLimit = domain.BettingLimitFixed
	players := []*domain.PineapplePlayer{domain.NewPineapplePlayer(true, domain.HoldemStyleTAG), domain.NewPineapplePlayer(false, domain.HoldemStyleTAG)}
	game := domain.NewPineapple(domain.NewTrumpCards(0), players, cfg)
	players[0].SetChips(1000)
	game.SetCurrentTurn(0)
	var out map[string]interface{}
	assert.NoError(t, json.Unmarshal([]byte(new(presenter.PineappleWebPresenter).Output(game, nil)), &out))
	assert.Greater(t, game.GetFixedBetAmount(), 0)
	assert.Equal(t, float64(game.GetFixedBetAmount()), out["fixedBetAmount"])
	assert.Equal(t, false, out["allInAllowed"])
	cfg.BettingLimit = domain.BettingLimitNoLimit
	game.SetConfig(cfg)
	assert.NoError(t, json.Unmarshal([]byte(new(presenter.PineappleWebPresenter).Output(game, nil)), &out))
	assert.Equal(t, float64(0), out["fixedBetAmount"])
	assert.Equal(t, true, out["allInAllowed"])
}
