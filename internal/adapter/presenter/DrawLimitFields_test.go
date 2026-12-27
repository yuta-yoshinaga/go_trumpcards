package presenter_test

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/presenter"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/i18n"
)

func TestDrawLimitFields(t *testing.T) {
	old := i18n.Lang()
	i18n.SetLang("en")
	t.Cleanup(func() { i18n.SetLang(old) })
	poker, pp := makePokerForPresenter()
	pp[0].SetChips(1000)
	poker.SetPhase(domain.PokerPhaseDeal)
	poker.SetCurrentTurn(0)
	badugi, bp := makeBadugiForPresenter()
	bp[0].SetChips(1000)
	badugi.SetPhase(domain.BadugiPhaseBet)
	badugi.SetCurrentTurn(0)
	deuce, dp := makeDeuceToSevenForPresenter()
	dp[0].SetChips(1000)
	deuce.SetPhase(domain.DeuceToSevenPhaseBet)
	deuce.SetCurrentTurn(0)
	indian, ip := makeIndianPokerForPresenter()
	ip[0].SetChips(1000)
	indian.SetPhase(domain.IndianPokerPhaseBetting)
	indian.SetCurrentTurn(0)
	cases := []struct {
		name  string
		set   func(domain.BettingLimitType)
		fixed func() int
		max   func() int
		web   func() string
		cui   func() string
	}{
		{"poker", func(l domain.BettingLimitType) { c := poker.GetConfig(); c.BettingLimit = l; poker.SetConfig(c) }, poker.GetFixedBetAmount, poker.GetMaxBetAmount, func() string { return new(presenter.PokerWebPresenter).Output(poker, nil) }, func() string { return new(presenter.PokerCuiPresenter).Output(poker, nil) }},
		{"badugi", func(l domain.BettingLimitType) { c := badugi.GetConfig(); c.BettingLimit = l; badugi.SetConfig(c) }, badugi.GetFixedBetAmount, badugi.GetMaxBetAmount, func() string { return new(presenter.BadugiWebPresenter).Output(badugi, nil) }, func() string { return new(presenter.BadugiCuiPresenter).Output(badugi, nil) }},
		{"deuce", func(l domain.BettingLimitType) { c := deuce.GetConfig(); c.BettingLimit = l; deuce.SetConfig(c) }, deuce.GetFixedBetAmount, deuce.GetMaxBetAmount, func() string { return new(presenter.DeuceToSevenWebPresenter).Output(deuce, nil) }, func() string { return new(presenter.DeuceToSevenCuiPresenter).Output(deuce, nil) }},
		{"indian", func(l domain.BettingLimitType) { c := indian.GetConfig(); c.BettingLimit = l; indian.SetConfig(c) }, indian.GetFixedBetAmount, indian.GetMaxBetAmount, func() string { return new(presenter.IndianPokerWebPresenter).Output(indian, nil) }, func() string { return new(presenter.IndianPokerCuiPresenter).Output(indian, nil) }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tc.set(domain.BettingLimitFixed)
			var out map[string]interface{}
			assert.NoError(t, json.Unmarshal([]byte(tc.web()), &out))
			assert.Positive(t, tc.fixed())
			assert.Equal(t, float64(tc.fixed()), out["fixedBetAmount"])
			assert.Equal(t, float64(tc.max()), out["maxBetAmount"])
			assert.Equal(t, false, out["allInAllowed"])
			assert.Contains(t, tc.cui(), fmt.Sprintf("Bet and raise size: %d (fixed)", tc.fixed()))
			if tc.name == "badugi" {
				badugi.SetPhase(domain.BadugiPhaseDeal)
				assert.Contains(t, tc.cui(), fmt.Sprintf("Bet and raise size: %d (fixed)", tc.fixed()))
				badugi.SetPhase(domain.BadugiPhaseBet)
			}
			if tc.name == "deuce" {
				deuce.SetPhase(domain.DeuceToSevenPhaseDeal)
				assert.Contains(t, tc.cui(), fmt.Sprintf("Bet and raise size: %d (fixed)", tc.fixed()))
				deuce.SetPhase(domain.DeuceToSevenPhaseBet)
			}
			if tc.name == "indian" {
				indian.SetLastBet(50)
				ip[0].SetCurrentBet(10)
				ip[1].SetCurrentBet(50)
				indianOutput := tc.cui()
				assert.Contains(t, indianOutput, "To call: 40")
				assert.Contains(t, indianOutput, "max: 10")
				assert.Contains(t, indianOutput, fmt.Sprintf("Bet and raise size: %d (fixed)", tc.fixed()))
			}
			tc.set(domain.BettingLimitNoLimit)
			assert.NoError(t, json.Unmarshal([]byte(tc.web()), &out))
			assert.Equal(t, float64(0), out["fixedBetAmount"])
			assert.Equal(t, float64(0), out["maxBetAmount"])
			assert.Equal(t, true, out["allInAllowed"])
			assert.NotContains(t, tc.cui(), "Bet and raise size:")
		})
	}
}
