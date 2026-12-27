//go:build test

package interfaces

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCommunityCardGameMocksBettingLimits(t *testing.T) {
	t.Run("short deck", func(t *testing.T) {
		game := new(MockShortDeckGame)
		game.On("GetFixedBetAmount").Return(10).Once()
		game.On("GetMaxBetAmount").Return(40).Once()
		game.On("IsAllInAllowed").Return(true).Once()

		require.Equal(t, 10, game.GetFixedBetAmount())
		require.Equal(t, 40, game.GetMaxBetAmount())
		require.True(t, game.IsAllInAllowed())
		game.AssertExpectations(t)
	})

	t.Run("pineapple", func(t *testing.T) {
		game := new(MockPineappleGame)
		game.On("GetFixedBetAmount").Return(10).Once()
		game.On("GetMaxBetAmount").Return(40).Once()
		game.On("IsAllInAllowed").Return(true).Once()

		require.Equal(t, 10, game.GetFixedBetAmount())
		require.Equal(t, 40, game.GetMaxBetAmount())
		require.True(t, game.IsAllInAllowed())
		game.AssertExpectations(t)
	})

	t.Run("dramaha", func(t *testing.T) {
		game := new(MockDramahaGame)
		game.On("GetFixedBetAmount").Return(10).Once()
		game.On("GetMaxBetAmount").Return(40).Once()
		game.On("IsAllInAllowed").Return(true).Once()

		require.Equal(t, 10, game.GetFixedBetAmount())
		require.Equal(t, 40, game.GetMaxBetAmount())
		require.True(t, game.IsAllInAllowed())
		game.AssertExpectations(t)
	})
}
