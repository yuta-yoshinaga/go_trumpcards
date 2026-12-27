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
