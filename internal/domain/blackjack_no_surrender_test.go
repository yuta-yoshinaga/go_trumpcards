//go:build test

package domain

import (
	"fmt"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// nsCard returns a card worth the blackjack value v (1 = ace). Tens are jacks, because the
// Spanish deck has no 10.
func nsCard(v int) *Card {
	if v == 10 {
		v = 11
	}
	return NewCard(CardDesignSpade, v, false)
}

// nsGame returns a game waiting for the player's action on the given hands.
func nsGame(newGame func() *BlackJack, player, dealer []int, hitsSoft17 bool, rule int) *BlackJack {
	bj := newGame()
	bj.ToggleHint()
	bj.config.DealerHitsSoft17 = hitsSoft17
	bj.config.SurrenderRule = rule
	hand := bj.playerHands[0]
	hand.SetBet(100)
	for _, v := range player {
		hand.AddCard(nsCard(v))
	}
	for _, v := range dealer {
		bj.dealer.AddCard(nsCard(v))
	}
	bj.phase = BJPhaseAction
	return bj
}

func nsState(values []int) handState {
	h := newHand(values[0], values[1])
	for _, v := range values[2:] {
		h = h.draw(v)
	}
	return h
}

// nsPlayerHands lists two-card and three-card hands up to 20.
func nsPlayerHands() [][]int {
	var hands [][]int
	for a := 1; a <= 10; a++ {
		for b := a; b <= 10; b++ {
			if nsState([]int{a, b}).total <= 20 {
				hands = append(hands, []int{a, b})
			}
			for c := 1; c <= 10; c++ {
				if nsState([]int{a, b, c}).total <= 20 {
					hands = append(hands, []int{a, b, c})
				}
			}
		}
	}
	return hands
}

// TestNoSurrenderSuggestion_MatchesSolver asks the game for advice on every hand and every
// dealer state. A hand that may not surrender must get the better of hit and stand wherever
// the table says surrender, and the unchanged table everywhere else.
func TestNoSurrenderSuggestion_MatchesSolver(t *testing.T) {
	standardH17 := standardRules()
	standardH17.dealerHitsSoft17 = true

	var upcards, faceUp [][]int
	for _, up := range solverUpcards {
		upcards = append(upcards, []int{up, 5})
	}
	for a := 1; a <= 10; a++ {
		for b := a; b <= 10; b++ {
			if a != 1 || b != 10 {
				faceUp = append(faceUp, []int{a, b})
			}
		}
	}

	tests := []struct {
		name       string
		newGame    func() *BlackJack
		rules      solverRules
		dealers    [][]int
		variant    BlackJackVariantName
		minChecked int // surrender cells the walk must reach, so an empty walk fails
	}{
		{"standard S17", NewDefaultBlackJack, standardRules(), upcards, BJVariantStandard, 40},
		{"standard H17", NewDefaultBlackJack, standardH17, upcards, BJVariantStandard, 60},
		{"Spanish 21", NewSpanish21BlackJack, spanish21Rules(), upcards, BJVariantSpanish21, 10},
		{"Double Exposure", NewDoubleExposureBlackJack, doubleExposureRules(), faceUp, BJVariantDoubleExposure, 500},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			checked := 0
			var wrong []string
			for _, dealer := range tt.dealers {
				dist := tt.rules.dealerDist(dealer[0])
				if tt.variant == BJVariantDoubleExposure {
					d := newHand(dealer[0], dealer[1])
					dist = tt.rules.dealerDistFromTotal(d.total, d.soft)
				}
				for _, player := range nsPlayerHands() {
					hitsSoft17 := tt.rules.dealerHitsSoft17
					// Two cards may surrender under the late rule but not without surrender.
					allowed := nsGame(tt.newGame, player, dealer, hitsSoft17, BJSurrenderLate)
					var hole *Card
					if tt.variant == BJVariantDoubleExposure {
						hole = allowed.dealer.GetCard(1)
					}
					table := GetVariantStrategyAction(allowed.playerHands[0], allowed.dealer.GetCard(0), hole, hitsSoft17, tt.variant)

					want := table
					if table == BJSuggestSurrender {
						checked++
						h := nsState(player)
						want = BJSuggestHit
						if tt.rules.evStand(h, dist) > tt.rules.evHit(h, dist, map[string]float64{}) {
							want = BJSuggestStand
						}
					}
					wantAllowed := want
					if len(player) == 2 {
						wantAllowed = table
					}
					if got := allowed.GetBasicStrategySuggestion(); got != wantAllowed {
						wrong = append(wrong, fmt.Sprintf("late %v vs %v: got %s want %s", player, dealer, actionLetter(got), actionLetter(wantAllowed)))
					}
					none := nsGame(tt.newGame, player, dealer, hitsSoft17, BJSurrenderNone)
					if got := none.GetBasicStrategySuggestion(); got != want {
						wrong = append(wrong, fmt.Sprintf("none %v vs %v: got %s want %s", player, dealer, actionLetter(got), actionLetter(want)))
					}
				}
			}
			assert.GreaterOrEqual(t, checked, tt.minChecked, "surrender cells checked")
			if len(wrong) > 0 {
				t.Errorf("%d wrong suggestion(s):\n%s", len(wrong), joinLines(wrong[:min(len(wrong), 20)]))
			}
		})
	}
}

// TestSpanish21Suggestion_StandsOn18AndAboveAgainstAce covers the row that hard 17 and every
// higher total used to share.
func TestSpanish21Suggestion_StandsOn18AndAboveAgainstAce(t *testing.T) {
	for _, player := range [][]int{{10, 8}, {10, 9}, {9, 5, 4}, {9, 8, 2}, {8, 7, 5}, {9, 7, 5}} {
		bj := nsGame(NewSpanish21BlackJack, player, []int{1, 5}, false, BJSurrenderLate)
		assert.Equal(t, BJSuggestStand, bj.GetBasicStrategySuggestion(), "%v", player)
	}
	bj := nsGame(NewSpanish21BlackJack, []int{10, 7}, []int{1, 5}, false, BJSurrenderLate)
	assert.Equal(t, BJSuggestSurrender, bj.GetBasicStrategySuggestion(), "two-card 17 still surrenders")
}

// TestCpuPlaySeat_WhenSurrenderIsNotAllowed uses a dealer that hits soft 17 and shows an ace,
// where the table surrenders 15, 16 and 17.
func TestCpuPlaySeat_WhenSurrenderIsNotAllowed(t *testing.T) {
	tests := []struct {
		name            string
		player          []int
		rule            int
		wantCards       int
		wantSurrendered bool
	}{
		{"three-card 17 stands", []int{5, 5, 7}, BJSurrenderLate, 3, false},
		{"two-card 17 stands without surrender", []int{10, 7}, BJSurrenderNone, 2, false},
		{"three-card 16 hits", []int{5, 5, 6}, BJSurrenderLate, 4, false},
		{"three-card 15 hits", []int{5, 4, 6}, BJSurrenderLate, 4, false},
		{"two-card 16 hits without surrender", []int{10, 6}, BJSurrenderNone, 3, false},
		{"two-card 17 surrenders", []int{10, 7}, BJSurrenderLate, 2, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			bj := NewDefaultBlackJack()
			bj.config.DealerHitsSoft17 = true
			bj.config.SurrenderRule = tt.rule
			nsSetDeck(bj, 10, 10) // one hit busts 15 and above, so a hit adds exactly one card
			cpu := NewBlackJackCpuSeat()
			cpu.GetPlayer().SetChips(1000)
			hand := cpu.GetHands()[0]
			hand.SetBet(100)
			for _, v := range tt.player {
				hand.AddCard(nsCard(v))
			}

			bj.cpuPlaySeat(cpu, nsCard(1))

			assert.Equal(t, tt.wantCards, hand.GetCardsSize())
			assert.Equal(t, tt.wantSurrendered, hand.IsSurrendered())
			assert.True(t, hand.IsFinished())
		})
	}
}

// nsSetDeck leaves exactly these cards to draw, in order.
func nsSetDeck(bj *BlackJack, values ...int) {
	tc := NewTrumpCards(0)
	tc.deck = nil
	for _, v := range values {
		tc.deck = append(tc.deck, nsCard(v))
	}
	tc.deckCnt = len(tc.deck)
	bj.trumpCards = tc
}

// TestSplitRollback_RunningCount splits with one card left. The five that is drawn and put
// back counts +1, so undoing a count that was never added leaves -1.
func TestSplitRollback_RunningCount(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		t.Run(fmt.Sprintf("player, counting %t", enabled), func(t *testing.T) {
			bj := nsGame(NewDefaultBlackJack, []int{8, 8}, []int{10, 7}, false, BJSurrenderLate)
			bj.config.CountingEnabled = enabled
			bj.player.SetChips(1000)
			bj.runningCount = 3
			nsSetDeck(bj, 5)

			require.ErrorIs(t, bj.PlayerSplit(), ErrDeckExhausted)
			assert.Equal(t, 0, bj.trumpCards.GetRemainingCount())
			assert.Equal(t, 3, bj.runningCount)
		})
		t.Run(fmt.Sprintf("CPU, counting %t", enabled), func(t *testing.T) {
			bj := NewDefaultBlackJack()
			bj.config.CountingEnabled = enabled
			bj.runningCount = 3
			nsSetDeck(bj, 5)
			cpu := NewBlackJackCpuSeat()
			cpu.GetPlayer().SetChips(1000)
			hand := cpu.GetHands()[0]
			hand.SetBet(100)
			hand.AddCard(nsCard(8))
			hand.AddCard(nsCard(8))

			bj.cpuSplit(cpu, hand, 0)

			assert.Len(t, cpu.GetHands(), 1)
			assert.Equal(t, 0, bj.trumpCards.GetRemainingCount())
			assert.Equal(t, 3, bj.runningCount)
		})
	}
}

// TestSplitRollback_FromSplitMarker splits a hand with no card or one card left. The hand that is
// put back must keep the marker it had, which decides whether it may double down.
func TestSplitRollback_FromSplitMarker(t *testing.T) {
	for _, deck := range [][]int{{}, {5}} {
		for _, fromSplit := range []bool{true, false} {
			name := fmt.Sprintf("%d cards left, from split %t", len(deck), fromSplit)
			t.Run("player, "+name, func(t *testing.T) {
				bj := nsGame(NewDefaultBlackJack, []int{8, 8}, []int{10, 7}, false, BJSurrenderLate)
				bj.config.DoubleAfterSplit = false
				bj.player.SetChips(1000)
				bj.playerHands[0].SetFromSplit(fromSplit)
				nsSetDeck(bj, deck...)

				require.ErrorIs(t, bj.PlayerSplit(), ErrDeckExhausted)
				assert.Equal(t, fromSplit, bj.playerHands[0].IsFromSplit())
				nsSetDeck(bj, 2)
				assert.Equal(t, fromSplit, bj.PlayerDoubleDown() != nil, "double down refused")
			})
			t.Run("CPU, "+name, func(t *testing.T) {
				bj := NewDefaultBlackJack()
				nsSetDeck(bj, deck...)
				cpu := NewBlackJackCpuSeat()
				cpu.GetPlayer().SetChips(1000)
				hand := cpu.GetHands()[0]
				hand.SetBet(100)
				hand.AddCard(nsCard(8))
				hand.AddCard(nsCard(8))
				hand.SetFromSplit(fromSplit)

				bj.cpuSplit(cpu, hand, 0)

				assert.Len(t, cpu.GetHands(), 1)
				assert.Equal(t, fromSplit, hand.IsFromSplit())
			})
		}
	}
}
