package domain_test

import (
	"math/rand/v2"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
)

// The round net must equal what really happened to the player's chips, whatever
// mix of splits, doubles, surrenders, insurance and side bets the round had
// (#12274). Checking it against the chip count, rather than against a second
// copy of the payout rules, is what makes this a test and not an echo.
func TestBlackJack_RoundNetChangeMatchesChips(t *testing.T) {
	variants := map[string]func() *domain.BlackJack{
		"standard":       domain.NewDefaultBlackJack,
		"spanish21":      domain.NewSpanish21BlackJack,
		"doubleexposure": domain.NewDoubleExposureBlackJack,
	}
	for name, newGame := range variants {
		t.Run(name, func(t *testing.T) {
			rng := rand.New(rand.NewPCG(1, 2))
			seen := map[string]int{}
			for range 4000 {
				g := newGame()
				cfg := g.GetConfig()
				cfg.SurrenderRule = rng.IntN(2)
				require.NoError(t, g.SetConfig(cfg))
				g.Reset()
				before := g.GetPlayer().GetChips()
				require.NoError(t, g.PlayerBet(20, 10*rng.IntN(2), 10*rng.IntN(2), 1+rng.IntN(2)))

				for step := 0; g.GetPhase() != domain.BJPhaseEnd; step++ {
					require.Less(t, step, 200, "the round must finish")
					assert.Zero(t, g.GetRoundNetChange(), "nothing is settled before the end")
					playRandomBlackJackStep(t, g, rng, seen)
				}

				net := g.GetPlayer().GetChips() - before
				if !assert.Equal(t, net, g.GetRoundNetChange()) {
					return
				}
				switch {
				case net > 0:
					seen["win"]++
				case net < 0:
					seen["loss"]++
				default:
					seen["even"]++
				}
				if g.GetInsuranceBet() > 0 {
					if d := g.GetDealer(); d.GetCardsSize() == 2 && d.GetScore() == 21 {
						seen["insurance won"]++
					} else {
						seen["insurance lost"]++
					}
				}
			}

			want := []string{"win", "loss", "even", "split", "double", "surrender"}
			if name != "doubleexposure" {
				want = append(want, "insurance won", "insurance lost")
			}
			for _, key := range want {
				assert.Positive(t, seen[key], "the random rounds never covered %q", key)
			}
		})
	}
}

// playRandomBlackJackStep makes one random move. A move the rules refuse is not
// an error here: the hand is hit or stood instead, so every round finishes.
func playRandomBlackJackStep(t *testing.T, g *domain.BlackJack, rng *rand.Rand, seen map[string]int) {
	t.Helper()
	switch g.GetPhase() {
	case domain.BJPhaseInsurance:
		if rng.IntN(2) == 0 && g.PlayerInsurance() == nil {
			return
		}
		require.NoError(t, g.PlayerDeclineInsurance())
	case domain.BJPhaseEarlySurrender:
		if rng.IntN(2) == 0 && g.PlayerEarlySurrender() == nil {
			seen["surrender"]++
			return
		}
		require.NoError(t, g.PlayerDeclineEarlySurrender())
	default:
		switch rng.IntN(5) {
		case 0:
			if g.PlayerSplit() == nil {
				seen["split"]++
				return
			}
		case 1:
			if g.PlayerDoubleDown() == nil {
				seen["double"]++
				return
			}
		case 2:
			if g.PlayerSurrender() == nil {
				seen["surrender"]++
				return
			}
		case 3:
			if g.PlayerHit() == nil {
				return
			}
		}
		require.NoError(t, g.PlayerStand())
	}
}
