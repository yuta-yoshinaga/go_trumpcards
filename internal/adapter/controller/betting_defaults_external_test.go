//go:build test

package controller_test

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/controller"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/presenter"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/usecase"
)

func TestHoldemOmahaCUIFixedSurvivesReset(t *testing.T) {
	t.Run("holdem", func(t *testing.T) {
		players := []*domain.HoldemPlayer{domain.NewHoldemPlayer(true, domain.HoldemStyleTAG), domain.NewHoldemPlayer(false, domain.HoldemStyleTAG), domain.NewHoldemPlayer(false, domain.HoldemStyleTAG), domain.NewHoldemPlayer(false, domain.HoldemStyleTAG)}
		game := domain.NewHoldem(domain.NewTrumpCards(0), players, domain.DefaultHoldemConfig())
		c := controller.NewHoldemCuiController(usecase.NewHoldemInteractor(game, &presenter.HoldemCuiPresenter{}))
		c.Exec("bl 0")
		require.Equal(t, domain.BettingLimitFixed, game.GetConfig().BettingLimit)
		c.Exec("reset")
		require.Equal(t, domain.BettingLimitFixed, game.GetConfig().BettingLimit)
	})
	t.Run("omaha", func(t *testing.T) {
		players := []*domain.OmahaPlayer{domain.NewOmahaPlayer(true, domain.HoldemStyleTAG), domain.NewOmahaPlayer(false, domain.HoldemStyleTAG), domain.NewOmahaPlayer(false, domain.HoldemStyleTAG), domain.NewOmahaPlayer(false, domain.HoldemStyleTAG)}
		game := domain.NewOmaha(domain.NewTrumpCards(0), players, domain.DefaultOmahaConfig())
		c := controller.NewOmahaCuiController(usecase.NewOmahaInteractor(game, &presenter.OmahaCuiPresenter{}))
		c.Exec("bl 0")
		require.Equal(t, domain.BettingLimitFixed, game.GetConfig().BettingLimit)
		c.Exec("reset")
		require.Equal(t, domain.BettingLimitFixed, game.GetConfig().BettingLimit)
	})
}
