//go:build test

package domain

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestHoldemOmahaBettingDefaultsAndFixedSnapshot(t *testing.T) {
	require.Equal(t, BettingLimitNoLimit, DefaultHoldemConfig().BettingLimit)
	require.Equal(t, BettingLimitNoLimit, DefaultShortDeckConfig().BettingLimit)
	require.Equal(t, BettingLimitNoLimit, DefaultPineappleConfig().BettingLimit)
	require.Equal(t, BettingLimitPotLimit, DefaultOmahaConfig().BettingLimit)
	require.Equal(t, BettingLimitPotLimit, DefaultDramahaConfig().BettingLimit)
	h := newTestHoldem()
	h.config.BettingLimit = BettingLimitFixed
	data, err := json.Marshal(h)
	require.NoError(t, err)
	var h2 Holdem
	require.NoError(t, json.Unmarshal(data, &h2))
	require.Equal(t, BettingLimitFixed, h2.GetConfig().BettingLimit)
	o := newTestOmaha()
	o.config.BettingLimit = BettingLimitFixed
	data, err = json.Marshal(o)
	require.NoError(t, err)
	var o2 Omaha
	require.NoError(t, json.Unmarshal(data, &o2))
	require.Equal(t, BettingLimitFixed, o2.GetConfig().BettingLimit)
}

func TestHorseBettingLimits(t *testing.T) {
	for _, tc := range []struct {
		discipline HorseDiscipline
		limit      BettingLimitType
	}{
		{HorseHoldem, BettingLimitFixed}, {HorseOmahaHiLo, BettingLimitFixed},
		{HorseNLHoldem, BettingLimitNoLimit}, {HorsePLOmaha, BettingLimitPotLimit},
	} {
		t.Run(HorseDisciplineName(tc.discipline), func(t *testing.T) {
			g := newHorseForTest(t)
			g.discipline = tc.discipline
			table, _, _ := g.buildTable()
			switch v := table.(type) {
			case *Holdem:
				require.Equal(t, tc.limit, v.GetConfig().BettingLimit)
			case *Omaha:
				require.Equal(t, tc.limit, v.GetConfig().BettingLimit)
			default:
				t.Fatalf("unexpected table %T", table)
			}
		})
	}
}

// bettingLimitGame はリミットを設定・保存・復元できる卓。
type bettingLimitGame interface {
	GetConfig() HoldemConfig
	SetConfig(HoldemConfig)
}

// TestBettingLimitSurvivesSnapshot は、保存したリミットが復元で既定に戻らないことを見る。
//
// Fixed はゼロ値なので、復元側が「0 なら既定」と読むと No / Pot Limit に化ける。
func TestBettingLimitSurvivesSnapshot(t *testing.T) {
	for _, tc := range []struct {
		name  string
		game  bettingLimitGame
		empty func() bettingLimitGame
	}{
		{"holdem", NewDefaultHoldem(), func() bettingLimitGame { return new(Holdem) }},
		{"shortdeck", NewDefaultShortDeck(), func() bettingLimitGame { return new(ShortDeck) }},
		{"pineapple", NewDefaultPineapple(), func() bettingLimitGame { return new(Pineapple) }},
		{"crazypineapple", NewDefaultCrazyPineapple(), func() bettingLimitGame { return new(Pineapple) }},
		{"irishpoker", NewDefaultIrishPoker(), func() bettingLimitGame { return new(Pineapple) }},
		{"omaha", NewDefaultOmaha(), func() bettingLimitGame { return new(Omaha) }},
		{"omahahilo", NewDefaultOmahaHiLo(), func() bettingLimitGame { return new(Omaha) }},
		{"bigo", NewDefaultBigO(), func() bettingLimitGame { return new(Omaha) }},
		{"bigohilo", NewDefaultBigOHiLo(), func() bettingLimitGame { return new(Omaha) }},
		{"courchevel", NewDefaultCourchevel(), func() bettingLimitGame { return new(Omaha) }},
		{"courchevelhilo", NewDefaultCourchevelHiLo(), func() bettingLimitGame { return new(Omaha) }},
		{"dramaha", NewDefaultDramaha(), func() bettingLimitGame { return new(Dramaha) }},
	} {
		for _, limit := range []BettingLimitType{BettingLimitFixed, BettingLimitPotLimit, BettingLimitNoLimit} {
			t.Run(tc.name+"/"+BettingLimitNames[limit], func(t *testing.T) {
				cfg := tc.game.GetConfig()
				cfg.BettingLimit = limit
				tc.game.SetConfig(cfg)
				data, err := json.Marshal(tc.game)
				require.NoError(t, err)
				back := tc.empty()
				require.NoError(t, json.Unmarshal(data, back))
				require.Equal(t, limit, back.GetConfig().BettingLimit)
			})
		}
	}
}
