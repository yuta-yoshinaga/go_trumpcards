package controller_test

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/controller"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/presenter"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/usecase"
)

// The web page always sends its table settings with a reset, so "next game"
// goes through ResetWithConfig. It used to turn the variants back into
// standard blackjack (#12277). This uses the real interactor and domain: a
// mock only sees the config it is handed, which is how the bug went unnoticed.
func TestBlackJackWebInput_ResetWithConfigKeepsVariant(t *testing.T) {
	const body = `{"command":"r","dealerHitsSoft17":true,"cpuPlayerCount":1,"countingEnabled":false,` +
		`"doubleAfterSplit":true,"countingSystem":0,"deckPenetration":75,"surrenderRule":0}`

	tests := []struct {
		name      string
		newGame   func() *domain.BlackJack
		variant   domain.BlackJackVariantName
		deckCards int
	}{
		{"standard", domain.NewDefaultBlackJack, domain.BJVariantStandard, 52},
		{"spanish21", domain.NewSpanish21BlackJack, domain.BJVariantSpanish21, 48},
		{"doubleexposure", domain.NewDoubleExposureBlackJack, domain.BJVariantDoubleExposure, 52},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var input controller.BlackJackWebInput
			require.NoError(t, json.Unmarshal([]byte(body), &input))
			require.True(t, input.HasConfigParams())

			game := tt.newGame()
			bji := usecase.NewBlackJackInteractor(game, new(presenter.BlackJackWebPresenter))
			for range 2 {
				bji.ResetWithConfig(input.ToConfig())

				cfg := game.GetConfig()
				assert.Equal(t, tt.variant, cfg.Variant)
				assert.True(t, cfg.DealerHitsSoft17, "the other settings must still apply")
				assert.Equal(t, 1, cfg.CpuPlayerCount)
				if tt.variant == domain.BJVariantStandard {
					assert.Nil(t, game.GetVariant())
				} else {
					require.NotNil(t, game.GetVariant())
					assert.Equal(t, tt.variant, game.GetVariant().Name)
				}
			}

			// A new deck count forces the shoe to be rebuilt by the variant in force.
			require.NoError(t, game.SetDeckCount(2))
			bji.ResetWithConfig(input.ToConfig())
			assert.Equal(t, tt.deckCards*2, shoeSize(t, game))
		})
	}
}

// shoeSize counts the cards in the shoe through the persisted state, which is
// the only place outside the domain package where it is visible.
func shoeSize(t *testing.T, game *domain.BlackJack) int {
	t.Helper()
	data, err := json.Marshal(game)
	require.NoError(t, err)
	var state struct {
		TrumpCards struct {
			Count int `json:"dn"`
		} `json:"tc"`
	}
	require.NoError(t, json.Unmarshal(data, &state))
	return state.TrumpCards.Count
}
