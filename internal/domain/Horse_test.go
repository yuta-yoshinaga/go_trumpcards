//go:build test

package domain

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func newHorseForTest(t *testing.T) *Horse {
	t.Helper()
	g := NewDefaultHorse()
	g.Reset()
	return g
}

func TestHorse_GetSeatHandName(t *testing.T) {
	t.Parallel()
	known := map[string]bool{"Wheel": true, "Unknown": true}
	for _, name := range PokerHandNames {
		known[name] = true
	}
	for v := 1; v <= 13; v++ {
		known[fmt.Sprintf("%d-Low", v)] = true
	}
	for _, discipline := range HorseRotation(HorseVariantHorse) {
		t.Run(HorseDisciplineName(discipline), func(t *testing.T) {
			g := NewHorse(HorseConfig{Variant: HorseVariantHorse, Seats: 4, InitialChips: 50000, HandsPerDiscipline: 1})
			g.Reset()
			g.discipline = discipline
			g.startHand()
			for steps := 0; g.GetPhase() == HorsePhaseHand; steps++ {
				require.Less(t, steps, 200, "hand did not end")
				if g.IsHumanTurn() {
					if err := g.PlayerAction(HoldemActionCall, 0, 0); err != nil {
						require.NoError(t, g.PlayerAction(HoldemActionCheck, 0, 0))
					}
				} else {
					require.FailNow(t, "no human turn while hand remains active")
				}
			}
			found := false
			for seat := range g.GetSeatCount() {
				if !g.GetSeatFolded(seat) {
					name := g.GetSeatHandName(seat)
					assert.NotEmpty(t, name)
					assert.True(t, known[name], "unexpected hand name %q", name)
					found = true
				}
			}
			require.True(t, found, "expected a non-folded seat")
			assert.Empty(t, g.GetSeatHandName(-1))
			assert.Empty(t, g.GetSeatHandName(g.GetSeatCount()))
			g.table = nil
			assert.Empty(t, g.GetSeatHandName(0))
		})
	}
	g := newHorseForTest(t)
	horseFoldOutHand(t, g)
	assert.Empty(t, g.GetSeatHandName(g.GetHumanSeat()), "folded seat must not expose a showdown hand")
}

func TestHorse_HandNamesHaveLocaleKeys(t *testing.T) {
	names := append([]string(nil), PokerHandNames...)
	names = append(names, "Unknown", "Wheel")
	for value := 1; value <= 13; value++ {
		names = append(names, fmt.Sprintf("%d-Low", value))
	}
	for _, lang := range []string{"ja", "en"} {
		data, err := os.ReadFile(filepath.Join("..", "..", "frontend", "src", "i18n", "locales", lang, "horse.json"))
		require.NoError(t, err)
		var locale struct {
			Result struct {
				Hands map[string]json.RawMessage `json:"hands"`
			} `json:"result"`
		}
		require.NoError(t, json.Unmarshal(data, &locale))
		for _, name := range names {
			assert.Contains(t, locale.Result.Hands, name, "%s locale missing hand key %q", lang, name)
		}
	}
}

// horseTotalChips は卓のチップ総量を返す。
func horseTotalChips(g *Horse) int {
	total := 0
	for i := range g.GetSeatCount() {
		total += g.GetSeatChips(i)
	}
	return total
}

// horseFoldOutHand は人間が降りてハンドを閉じる。
//
// **降りるのが唯一いつでも合法な手。** 種目ごとにベット額の刻みもレイズ上限も
// 違うので、テストから合法手を組み立てようとすると 5 種目ぶんの規則を書き直す
// ことになる。
func horseFoldOutHand(t *testing.T, g *Horse) {
	t.Helper()
	steps := 0
	for ; g.GetPhase() == HorsePhaseHand; steps++ {
		require.Less(t, steps, 50, "ハンドが終わらない")
		if !g.IsHumanTurn() {
			// CPU の手番のまま止まっているなら、種目側が進めていない。
			require.FailNow(t, "人間の手番が来ないままハンドが止まっている")
		}
		require.NoError(t, g.PlayerAction(HoldemActionFold, 0, 0))
	}
	// **1 手も打たずに抜けたら、それは「ハンドを打った」ではない。**
	// 呼び出し側は打ち終わった前提で残高やフェーズを見るので、ここが 0 のまま
	// 素通りすると「何もしていないのに合格」になり、失敗は数手あとの無関係な
	// アサーションに化ける (#5812)。
	require.Positive(t, steps, "ハンドを打つ前に既に HorsePhaseHand ではなかった")
}

// --- 種目のローテーション ---

// **並びが頭文字そのもの。** 入れ替わるとゲーム名と実際の順序が食い違う。
func TestHorse_DisciplineOrderSpellsTheName(t *testing.T) {
	t.Parallel()
	letters := ""
	for d := range HorseDiscipline(HorseDisciplineCount) {
		letters += HorseDisciplineLetter(d)
	}
	assert.Equal(t, "HORSE", letters)
}

func TestHorse_DisciplineNames(t *testing.T) {
	t.Parallel()
	for d, want := range map[HorseDiscipline]string{
		HorseHoldem:         "holdem",
		HorseOmahaHiLo:      "omahaHiLo",
		HorseRazz:           "razz",
		HorseStud:           "stud",
		HorseStudHiLo:       "studHiLo",
		HorseDiscipline(99): "unknown",
	} {
		assert.Equal(t, want, HorseDisciplineName(d))
	}
	assert.Equal(t, "?", HorseDisciplineLetter(HorseDiscipline(99)))
}

// **設定したハンド数ごとに切り替わり、E の次は H に戻る。**
func TestHorse_RotatesEveryNHands(t *testing.T) {
	t.Parallel()
	// **12 ハンド打ち切れる残高を積む。** 既定の 1000 だと CPU 同士の全賭けで
	// 席が飛び、マッチが終わって 11 ハンドに届かない ── 実測 13/300 (4.3%) で、
	// 配り依存のまま放置すると自分の PR とは無関係に落ち続ける。5000 では 0/300。
	g := NewHorse(HorseConfig{Seats: 4, InitialChips: 5000, HandsPerDiscipline: 2})
	g.Reset()

	seen := make([]HorseDiscipline, 0, 12)
	for hand := 0; hand < 12 && !g.GetGameEndFlag(); hand++ {
		seen = append(seen, g.GetDiscipline())
		horseFoldOutHand(t, g)
		if g.GetGameEndFlag() {
			break
		}
		require.NoError(t, g.NextHand())
	}

	// 2 ハンドずつ H,H,O,O,R,R,S,S,E,E,H,H
	want := []HorseDiscipline{
		HorseHoldem, HorseHoldem, HorseOmahaHiLo, HorseOmahaHiLo,
		HorseRazz, HorseRazz, HorseStud, HorseStud,
		HorseStudHiLo, HorseStudHiLo, HorseHoldem,
	}
	// **打てたぶんは必ず並びどおり。** 早く終わった配りでも、ここまでは言える。
	require.LessOrEqual(t, len(seen), len(want)+1)
	assert.Equal(t, want[:min(len(seen), len(want))], seen[:min(len(seen), len(want))],
		"種目のローテーションが H-O-R-S-E で回っていない")
	// E の次に H へ戻るところまで見るには 11 ハンド要る。
	require.GreaterOrEqual(t, len(seen), 11, "12 ハンド回らなかった")
}

// **1 ハンドごとの設定でも回る。**
func TestHorse_RotatesEveryHandWhenConfiguredSo(t *testing.T) {
	t.Parallel()
	// 既定の 1000 だと 6 ハンドでも席が飛びうる (実測 5/400)。上の 12 ハンドの
	// テストと同じ理由で、卓を打ち切れる残高で作る。
	g := NewHorse(HorseConfig{Seats: 4, InitialChips: 5000, HandsPerDiscipline: 1})
	g.Reset()

	seen := make([]HorseDiscipline, 0, 6)
	for hand := 0; hand < 6 && !g.GetGameEndFlag(); hand++ {
		seen = append(seen, g.GetDiscipline())
		horseFoldOutHand(t, g)
		if g.GetGameEndFlag() {
			break
		}
		require.NoError(t, g.NextHand())
	}
	want := []HorseDiscipline{
		HorseHoldem, HorseOmahaHiLo, HorseRazz, HorseStud, HorseStudHiLo, HorseHoldem,
	}
	// 打てたぶんは必ず並びどおり ── 早く終わっても言えることは言う。
	assert.Equal(t, want[:min(len(seen), len(want))], seen[:min(len(seen), len(want))])
	require.GreaterOrEqual(t, len(seen), 6)
}

// **ハンドの途中で種目は変わらない。**
func TestHorse_DisciplineIsStableWithinAHand(t *testing.T) {
	t.Parallel()
	g := newHorseForTest(t)
	before := g.GetDiscipline()
	require.NoError(t, g.PlayerAction(HoldemActionFold, 0, 0))
	assert.Equal(t, before, g.GetDiscipline())
}

// --- チップの持ち回し ---

// **これがこのゲームの唯一の難所。** 種目ごとにプレイヤー型が違うので、
// ハンドの開始時に正本を配り、終了時に回収する。どこかで落とすと、種目が
// 変わった瞬間に全員の残高が初期値に戻る。
//
// **スタッド系で確かめる。** Holdem/Omaha は End の時点でポットが未配分なので
// 持ち回りが安定しない (`TestHorse_HoldemFamilyPotIsUndistributedAtEnd` 参照)。
func TestHorse_ChipsCarryAcrossDisciplines(t *testing.T) {
	t.Parallel()
	g := NewHorse(HorseConfig{Seats: 4, InitialChips: HorseDefaultChips, HandsPerDiscipline: 1})
	g.Reset()
	// R まで進める。**席が飛べばそこでマッチが終わる**ので、1 手ごとに見る。
	for g.GetDiscipline() != HorseRazz {
		horseFoldOutHand(t, g)
		if g.GetGameEndFlag() {
			t.Skip("この配りでは R に届く前に席が飛んだ")
		}
		require.NoError(t, g.NextHand())
	}

	horseFoldOutHand(t, g)
	afterRazz := make([]int, g.GetSeatCount())
	for i := range afterRazz {
		afterRazz[i] = g.GetSeatChips(i)
	}
	if g.GetGameEndFlag() {
		t.Skip("この配りでは R のハンドで席が飛んだ")
	}
	require.NoError(t, g.NextHand())

	// 種目が変わった直後も、残高は初期値ではなく前ハンドの結果。
	require.Equal(t, HorseStud, g.GetDiscipline())
	for i := range afterRazz {
		assert.Equal(t, afterRazz[i], g.GetSeatChips(i),
			"席 %d の残高が種目の切り替えで戻っている", i)
	}
	// **必ず誰かは動いている。** アンティは毎ハンド取られる。
	moved := false
	for i := range g.GetSeatCount() {
		if g.GetSeatChips(i) != HorseDefaultChips {
			moved = true
			break
		}
	}
	assert.True(t, moved, "何ハンドも打ったのに全席が初期値のまま — 回収されていない")
}

// **飛んだ席は種目に座らせない。** 各エンジンの `Reset` は残高 0 の席を
// `InitChips` まで黙って積み直すので、座らせるとチップが湧く。
// **席が 1 つでも飛んだらマッチを終える。**
//
// Holdem 系の卓は 4 / 6 / 9 人のいずれかしか作れないので、欠けた人数で座らせることが
// できない (3 人を渡すと黙って 4 人に落とされ、こちらが残高を配ったプレイヤーとは
// 別の 4 人が打つ)。積み直しを避けるには飛んだ席を座らせないしかなく、席を欠いた
// 卓が作れない以上、そこで区切るのが誤魔化しの無い扱いになる。
func TestHorse_ABustEndsTheMatch(t *testing.T) {
	t.Parallel()
	var g *Horse
	for attempts := 0; attempts < 1000; attempts++ {
		candidate := NewHorse(HorseConfig{Seats: 4, InitialChips: HorseDefaultChips, HandsPerDiscipline: 1})
		candidate.Reset()
		horseFoldOutHand(t, candidate)
		if !candidate.GetGameEndFlag() {
			g = candidate
			break
		}
	}
	require.NotNil(t, g, "マッチが継続する配りが見つからなかった")
	g.SetSeatChips(2, 0)
	require.NoError(t, g.NextHand())

	assert.True(t, g.GetGameEndFlag(), "席が飛んだのにマッチが続いている")
	assert.Equal(t, HorsePhaseGameEnd, g.GetPhase())
	assert.Zero(t, g.GetSeatChips(2), "飛んだ席が積み直されている")
}

// **席番号は正本に直して返す。**
//
// 卓は常に全席ぶんなので番号は 1 対 1 だが、変換を通さずに種目側の番号を出すと、
// 将来席の並びが変わったときに黙って別の席を指す。
func TestHorse_TurnIsReportedInCanonicalSeats(t *testing.T) {
	t.Parallel()
	g := NewHorse(HorseConfig{Seats: 4, InitialChips: HorseDefaultChips, HandsPerDiscipline: 1})
	g.Reset()

	require.Equal(t, []int{0, 1, 2, 3}, g.seatMap)
	for i := range 4 {
		assert.Equal(t, i, g.toCanonicalSeat(i))
	}
	assert.Equal(t, -1, g.toCanonicalSeat(99), "範囲外が -1 で返らない")
	assert.Contains(t, []int{0, 1, 2, 3}, g.GetCurrentTurn())
}

// スタッド系だけを見ていた古い検査は
// `TestHorse_EveryDisciplineConservesChips` に統合した。**歩き回る途中で席が
// 飛ぶと NextHand がマッチを終える**ので、終局の確認を挟まないループは 6 回に
// 1 回ほど落ちていた (実測)。統合先は毎ステップで終局を見る。

func TestHorse_EveryDisciplineConservesChips(t *testing.T) {
	t.Parallel()
	// **選べる席数すべてで回す。** 種目の卓が立たないと startHand がマッチを
	// 黙って終えるので、4 席だけ見ても 6 席の根拠にはならない。
	for _, seats := range HorseSeatSizes {
		t.Run(fmt.Sprintf("%d seats", seats), func(t *testing.T) {
			t.Parallel()
			seen := map[HorseDiscipline]bool{}
			for range 30 {
				// **上限のチップで始める。** 既定の 1000 だと 6 席では誰かがすぐ飛び、
				// マッチがそこで終わるので、S と E に届かない回がほとんどになる。
				g := NewHorse(HorseConfig{Seats: seats, InitialChips: HorseMaxChips, HandsPerDiscipline: 1})
				g.Reset()
				for range HorseDisciplineCount {
					if g.GetGameEndFlag() {
						break
					}
					d := g.GetDiscipline()
					before := horseTotalChips(g)
					horseFoldOutHand(t, g)
					assert.Equal(t, before, horseTotalChips(g),
						"%s のハンドで総量が変わった", HorseDisciplineName(d))
					seen[d] = true
					if g.GetGameEndFlag() {
						break
					}
					require.NoError(t, g.NextHand())
				}
			}
			// **5 種目すべてを通ったことを確かめる。** 1 種目でも通らないと、
			// 「保存している」の根拠がその種目には無い。
			assert.Len(t, seen, HorseDisciplineCount, "通っていない種目がある")
		})
	}
}

// **席数は設定を変えて Reset したときに効く。** 席を作り直さないと、設定は 6 席と
// 言いながら 4 席のまま配られ、保存した卓も「席数が設定と違う」と復元で弾かれる。
func TestHorse_ResetFollowsTheConfiguredSeatCount(t *testing.T) {
	t.Parallel()
	g := NewDefaultHorse()
	for _, seats := range append(append([]int{}, HorseSeatSizes...), HorseSeatSizes[0]) {
		cfg := DefaultHorseConfig()
		cfg.Seats = seats
		g.SetConfig(cfg)
		g.Reset()

		require.Equal(t, seats, g.GetSeatCount())
		assert.Equal(t, seats*cfg.InitialChips, horseTotalChips(g))
		assert.Equal(t, "YOU", g.GetSeatName(0))
		assert.Equal(t, fmt.Sprintf("CPU%d", seats-1), g.GetSeatName(seats-1))
		for i := range seats {
			assert.Equal(t, i == 0, g.GetSeatIsHuman(i))
		}
	}
}

// --- 進行 ---

func TestHorse_Reset(t *testing.T) {
	t.Parallel()
	g := newHorseForTest(t)
	assert.Equal(t, HorsePhaseHand, g.GetPhase())
	assert.Equal(t, HorseHoldem, g.GetDiscipline(), "1 ハンド目は H から始まる")
	assert.Equal(t, "H", g.GetDisciplineLetter())
	assert.Equal(t, 1, g.GetHandNumber())
	assert.Equal(t, 1, g.GetHandInDiscipline())
	assert.Equal(t, HorseDefaultSeats, g.GetSeatCount())
	assert.Zero(t, g.GetHumanSeat())
	assert.True(t, g.GetSeatIsHuman(0))
	assert.False(t, g.GetSeatIsHuman(1))
	assert.Equal(t, "YOU", g.GetSeatName(0))
	assert.False(t, g.GetGameEndFlag())
	assert.NotEmpty(t, g.GetActionLog())
	var resetLog *ActionLogEntry
	for _, entry := range g.GetActionLog() {
		if entry.DetailCode == "horse.log.reset" {
			resetLog = entry
			break
		}
	}
	require.NotNil(t, resetLog)
	assert.Empty(t, resetLog.DetailParams)
}

func TestHorse_PhaseGuards(t *testing.T) {
	t.Parallel()
	g := NewHorse(HorseConfig{Seats: 4, InitialChips: 5000, HandsPerDiscipline: 2})
	g.Reset()
	assert.ErrorIs(t, g.NextHand(), errHorseWrongPhase, "ハンド中に次へ進めてしまう")

	horseFoldOutHand(t, g)
	require.Equal(t, HorsePhaseHandEnd, g.GetPhase())
	assert.ErrorIs(t, g.PlayerAction(HoldemActionFold, 0, 0), errHorseWrongPhase,
		"決着後に手を受け付けてしまう")

	g.gameEndFlag = true
	assert.ErrorIs(t, g.PlayerAction(HoldemActionFold, 0, 0), errHorseFinished)
	assert.ErrorIs(t, g.NextHand(), errHorseFinished)
}

// **規則の判定はオーケストレータでは行わない。** 種目が拒んだエラーがそのまま返る。
func TestHorse_PassesTheDisciplinesErrorThrough(t *testing.T) {
	t.Parallel()
	g := newHorseForTest(t)
	// 不正なアクション値は種目側が弾く。
	err := g.PlayerAction(9999, 0, 0)
	assert.Error(t, err, "種目が拒むはずの手が通っている")
	assert.NotErrorIs(t, err, errHorseWrongPhase, "オーケストレータが独自に弾いている")
}

func TestHorse_Accessors(t *testing.T) {
	t.Parallel()
	g := newHorseForTest(t)
	assert.GreaterOrEqual(t, g.GetCurrentTurn(), 0)
	assert.GreaterOrEqual(t, g.GetPot(), 0)
	assert.GreaterOrEqual(t, g.GetTablePhase(), 0)
	assert.Equal(t, HorseDefaultChips, g.GetSeatChips(0))

	// 範囲外は静かに既定値。
	assert.Zero(t, g.GetSeatChips(-1))
	assert.Zero(t, g.GetSeatChips(999))
	assert.Equal(t, "?", g.GetSeatName(999))
	assert.False(t, g.GetSeatIsHuman(999))
	g.SetSeatChips(999, 1) // 何も起きない
	g.SetSeatChips(1, 42)
	assert.Equal(t, 42, g.GetSeatChips(1))

	g.SetConfig(HorseConfig{Seats: 4, InitialChips: 500, HandsPerDiscipline: 1})
	assert.Equal(t, 500, g.GetConfig().InitialChips)
}

func TestHorse_SeatStatusesAreReadFromEveryHorseDiscipline(t *testing.T) {
	for _, discipline := range []HorseDiscipline{HorseHoldem, HorseOmahaHiLo, HorseStud, HorseTripleDraw} {
		t.Run(HorseDisciplineName(discipline), func(t *testing.T) {
			g := NewHorse(HorseConfig{Seats: 4, InitialChips: HorseDefaultChips, HandsPerDiscipline: 1})
			g.discipline = discipline
			g.startHand()
			require.NotNil(t, g.table)
			// 配られた直後に種目側の Reset が局を終える場合があるため、
			// 他席の状態ではなく、設定した席の値だけを検証する。
			g.horseStatusPlayer(1).SetFolded(true)
			assert.True(t, g.GetSeatFolded(1))
			g.horseStatusPlayer(1).SetFolded(false)
			assert.False(t, g.GetSeatFolded(1))
			g.horseStatusPlayer(2).SetAllIn(true)
			assert.True(t, g.GetSeatAllIn(2))
			g.horseStatusPlayer(2).SetAllIn(false)
			assert.False(t, g.GetSeatAllIn(2))
		})
	}
}

func TestHorse_SeatStatusesAreFalseWithoutTableOrForUnseatedSeat(t *testing.T) {
	g := NewHorse(HorseConfig{Seats: 4, InitialChips: HorseDefaultChips})
	g.seatMap = []int{0, 1, 2, 3}

	assert.False(t, g.GetSeatFolded(0))
	assert.False(t, g.GetSeatAllIn(0))

	g.SetDisciplineForTest(HorseHoldem)
	assert.False(t, g.GetSeatFolded(-1))
	assert.False(t, g.GetSeatAllIn(99))
}

func TestHorse_WinnerSeat(t *testing.T) {
	t.Parallel()
	g := newHorseForTest(t)
	g.SetSeatChips(2, 99999)
	assert.Equal(t, 2, g.WinnerSeat())

	for i := range g.GetSeatCount() {
		g.SetSeatChips(i, 100)
	}
	assert.Zero(t, g.WinnerSeat(), "同点なら若い席")
}

// **1 人を残して全員が飛んだら終わる。**
func TestHorse_EndsWhenOnlyOneSeatHasChips(t *testing.T) {
	t.Parallel()
	g := newHorseForTest(t)
	horseFoldOutHand(t, g)
	for i := 1; i < g.GetSeatCount(); i++ {
		g.SetSeatChips(i, 0)
	}
	require.NoError(t, g.NextHand())
	assert.True(t, g.GetGameEndFlag())
	assert.Equal(t, HorsePhaseGameEnd, g.GetPhase())
	assert.Zero(t, g.WinnerSeat())
}

func TestHorse_ConfigValidate(t *testing.T) {
	t.Parallel()
	assert.NoError(t, DefaultHorseConfig().Validate())
	assert.ErrorIs(t, HorseConfig{Seats: 1, InitialChips: 1000, HandsPerDiscipline: 2}.Validate(), errHorseSeatsRange)
	assert.ErrorIs(t, HorseConfig{Seats: 7, InitialChips: 1000, HandsPerDiscipline: 2}.Validate(), errHorseSeatsRange)
	assert.ErrorIs(t, HorseConfig{Seats: 6, InitialChips: 1, HandsPerDiscipline: 2}.Validate(), errHorseChipsRange)
	assert.ErrorIs(t, HorseConfig{Seats: 6, InitialChips: 1000, HandsPerDiscipline: 0}.Validate(), errHorseHandsRange)
	assert.ErrorIs(t, HorseConfig{Seats: 6, InitialChips: 1000, HandsPerDiscipline: 99}.Validate(), errHorseHandsRange)
}

func TestHorse_GetMaxBetAmount(t *testing.T) {
	t.Parallel()

	// 1. table == nil のときは 0
	g := &Horse{}
	assert.Equal(t, 0, g.GetMaxBetAmount())

	// 2. 固定リミット (*Holdem) のときは固定額
	players := NewPlayersForTable(4)
	hCfg := DefaultHoldemConfig()
	hCfg.BettingLimit = BettingLimitFixed
	holdem := NewHoldem(NewTrumpCards(0), players, hCfg)
	gHoldem := &Horse{table: holdem}
	assert.Equal(t, holdem.GetFixedBetAmount(), gHoldem.GetMaxBetAmount())
	assert.Equal(t, holdem.IsAllInAllowed(), gHoldem.IsAllInAllowed())
	assert.Equal(t, holdem.GetFixedBetAmount(), gHoldem.GetFixedBetAmount())

	// 3. ノーリミット (*Holdem) のときは 0
	hCfgNL := DefaultHoldemConfig()
	hCfgNL.BettingLimit = BettingLimitNoLimit
	holdemNL := NewHoldem(NewTrumpCards(0), players, hCfgNL)
	gHoldemNL := &Horse{table: holdemNL}
	assert.Equal(t, 0, gHoldemNL.GetMaxBetAmount())

	// 4. ポットリミット (*Omaha) のときは pot + lastBet
	oPlayers := NewOmahaPlayersForTable(4)
	oCfg := DefaultOmahaConfig()
	oCfg.BettingLimit = BettingLimitPotLimit
	omaha := NewOmaha(NewTrumpCards(0), oPlayers, oCfg)
	omaha.pot = 100
	omaha.lastBet = 20
	gOmaha := &Horse{table: omaha}
	assert.Equal(t, 120, gOmaha.GetMaxBetAmount())

	// 負のコントロール: pot/lastBet を変えると maxBet も変わる
	omaha.pot = 200
	omaha.lastBet = 50
	assert.Equal(t, 250, gOmaha.GetMaxBetAmount())

	// 5. 固定リミット (*Omaha) のときは固定額
	oCfgFixed := DefaultOmahaConfig()
	oCfgFixed.BettingLimit = BettingLimitFixed
	omahaFixed := NewOmaha(NewTrumpCards(0), oPlayers, oCfgFixed)
	omahaFixed.pot = 100
	omahaFixed.lastBet = 20
	gOmahaFixed := &Horse{table: omahaFixed}
	assert.Equal(t, omahaFixed.GetFixedBetAmount(), gOmahaFixed.GetMaxBetAmount())
	assert.Equal(t, omahaFixed.GetFixedBetAmount(), gOmahaFixed.GetFixedBetAmount())
	assert.Equal(t, omahaFixed.IsAllInAllowed(), gOmahaFixed.IsAllInAllowed())
	assert.Zero(t, g.GetFixedBetAmount())
	assert.True(t, g.IsAllInAllowed())
}

func TestHorse_GetForcedBets(t *testing.T) {
	t.Parallel()
	assert.Equal(t, HorseForcedBets{}, (&Horse{}).GetForcedBets())

	holdemConfig := DefaultHoldemConfig()
	holdem := NewHoldem(NewTrumpCards(0), NewPlayersForTable(4), holdemConfig)
	assert.Equal(t, HorseForcedBets{SmallBlind: holdemConfig.SmallBlind, BigBlind: holdemConfig.BigBlind}, (&Horse{table: holdem}).GetForcedBets())

	omahaConfig := DefaultOmahaConfig()
	omaha := NewOmaha(NewTrumpCards(0), NewOmahaPlayersForTable(4), omahaConfig)
	assert.Equal(t, HorseForcedBets{SmallBlind: omahaConfig.SmallBlind, BigBlind: omahaConfig.BigBlind}, (&Horse{table: omaha}).GetForcedBets())

	studConfig := DefaultSevenCardStudConfig()
	stud := NewSevenCardStud(NewTrumpCards(0), NewSevenCardStudPlayersForTable(4), studConfig)
	assert.Equal(t, HorseForcedBets{Ante: studConfig.Ante, BringIn: studConfig.BringIn}, (&Horse{table: stud}).GetForcedBets())

	drawConfig := DefaultDeuceToSevenConfig()
	draw := NewDeuceToSeven(NewTrumpCards(0), newHorseDeuceToSevenPlayers(4), drawConfig)
	assert.Equal(t, HorseForcedBets{Ante: drawConfig.Ante}, (&Horse{table: draw}).GetForcedBets())
}

// **人間が一度も打たないまま終わるハンドがある。**
//
// アンティで残りを出し切ると種目側は `SetAllIn(true)` と `actedFlags[i] = true`
// を立てる。その席には手番が回らないので、`Reset` の中の `runCpuActions` が
// ショーダウンまで打ち切ってしまう。`startHand` はそこに無条件で
// `HorsePhaseHand` をかぶせるため、`IsHumanTurn` も `IsDrawPhase` も立たない
// **打てる手が 1 つも無い盤面**が残る。
//
// 回収は `PlayerAction` / `PlayerExchange` の後ろにしか無かったので、人間が
// 一度も打たないこのハンドでは一度も走らない (#6910)。CI の実測は
// `種目=studHiLo 卓のフェーズ=7 手番=3` ── フェーズ 7 は
// `SevenCardStudPhaseEnd`、つまり卓はとっくに終わっていた。
//
// **この前提は配りに依る。** 1 チップの席がオールインでも手番が回る配りが
// あるので、条件を満たす盤が出るまで配り直し、出た盤だけを見る。前提が
// 一度も立たなかった場合は「測っていない」ので落とす。
func TestHorse_HandIsSettledWhenNoHumanActionWasNeeded(t *testing.T) {
	t.Parallel()
	stuckShaped := 0
	for range 200 {
		g := NewHorse(HorseConfig{Variant: HorseVariantEightGame, Seats: 4, InitialChips: HorseDefaultChips, HandsPerDiscipline: 1})
		g.Reset()
		g.discipline = HorseStudHiLo
		// アンティ (1) でちょうど出し切る席にする。
		g.seats[0].chips = 1
		before := horseTotalChips(g)

		g.startHand()

		if g.IsHumanTurn() || g.IsDrawPhase() {
			continue // 手番が回った配り。この試験の対象ではない。
		}
		stuckShaped++
		// 決着後の行き先は 2 つある。1 チップの席が飛べば残り 3 席で
		// `HorseMinSeats` (4) を割るのでマッチ自体が終わる。**どちらでもよく、
		// 「打てないまま進行中を名乗っていない」ことだけが要件**。
		assert.NotEqual(t, HorsePhaseHand, g.GetPhase(),
			"打てる手が 1 つも無いまま HorsePhaseHand が残っている (卓のフェーズ=%d)",
			g.GetTablePhase())
		assert.Equal(t, before, horseTotalChips(g), "回収でチップの総量が変わった")
	}
	require.Positive(t, stuckShaped, "人間に手番の回らない配りが 200 回で 1 度も出ていない")
}

// **回収は 1 回だけ。** `startHand` からも呼ぶようにしたので、同じハンドに
// 対して 2 回走りうる形になった。
//
// **チップの総量では測れない。** `collectChipsFrom` は種目側の残高を代入する
// ので、2 回走っても値は変わらない (門を外して確かめた: 総量の assert だけ
// では落ちない)。決着の記録の方を見る ── 門が無いと `handEnd` が 2 行積まれる。
func TestHorse_SettleIsIdempotent(t *testing.T) {
	t.Parallel()
	g := NewHorse(HorseConfig{Variant: HorseVariantEightGame, Seats: 4, InitialChips: HorseDefaultChips, HandsPerDiscipline: 1})
	g.Reset()
	// 普通に 1 ハンド打ち切る。配りに依らずここで決着まで行く。
	for range 200 {
		if g.GetPhase() != HorsePhaseHand {
			break
		}
		switch {
		case g.IsDrawPhase():
			require.NoError(t, g.PlayerExchange([]int{0, 1, 2}))
		case g.IsHumanTurn():
			if err := g.PlayerAction(HoldemActionCall, 0, 0); err != nil {
				require.NoError(t, g.PlayerAction(HoldemActionCheck, 0, 0))
			}
		default:
			require.FailNow(t, "打てる手が 1 つも無いまま盤面が止まっている")
		}
	}
	require.NotEqual(t, HorsePhaseHand, g.GetPhase(), "1 ハンドが決着していない")
	settled := horseTotalChips(g)
	handEnds := func() int {
		n := 0
		for _, e := range g.GetActionLog() {
			if e.ActionType == "handEnd" {
				n++
			}
		}
		return n
	}
	before := handEnds()

	g.settleIfHandOver()

	assert.Equal(t, before, handEnds(), "同じハンドの決着が 2 度記録された")
	assert.Equal(t, settled, horseTotalChips(g), "2 度目の回収でチップが増えた")
}

func TestHorseSeatSizesCompatible(t *testing.T) {
	for _, seats := range HorseSeatSizes {
		assert.True(t, IsValidHoldemTableSize(seats))
		assert.True(t, IsValidSevenCardStudTableSize(seats))
	}
	cfg := DefaultHorseConfig()
	cfg.Seats = 9
	assert.Error(t, cfg.Validate())
}
