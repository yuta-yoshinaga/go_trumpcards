//go:build !js || !wasm || casino

package presenter

import (
	"github.com/yuta-yoshinaga/go_trumpcards/internal/adapter/controller"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain"
	"github.com/yuta-yoshinaga/go_trumpcards/internal/domain/interfaces"
)

// HorseWebPresenter は H.O.R.S.E. の Web プレゼンター。
type HorseWebPresenter struct{}

// Output はゲーム状態を JSON 出力する。
func (p *HorseWebPresenter) Output(g interfaces.HorseGame, lastErr error) string {
	resObj := p.buildBase(g)
	if lastErr != nil {
		if code, params := domain.ErrorMessageCode(lastErr); code != "" {
			resObj.MessageCode = code
			resObj.MessageParams = params
		} else {
			resObj.Message = lastErr.Error()
		}
	} else if g.GetGameEndFlag() {
		resObj.MessageCode = "horse.result.winner"
		resObj.MessageParams = map[string]string{"name": g.GetSeatName(g.WinnerSeat())}
		resObj.Message = "Game over. Winner: " + g.GetSeatName(g.WinnerSeat())
	}
	return marshalOrError(resObj)
}

// buildBase は基本フィールドを埋めた出力オブジェクトを生成する。
func (p *HorseWebPresenter) buildBase(g interfaces.HorseGame) *controller.HorseWebOutput {
	resObj := new(controller.HorseWebOutput)
	cfg := g.GetConfig()
	resObj.Seats = make([]*controller.HorseWebOutputSeat, 0, g.GetSeatCount())
	for i := 0; i < g.GetSeatCount(); i++ {
		resObj.Seats = append(resObj.Seats, &controller.HorseWebOutputSeat{
			ID:       i,
			Name:     g.GetSeatName(i),
			IsHuman:  g.GetSeatIsHuman(i),
			Chips:    g.GetSeatLiveChips(i),
			Folded:   g.GetSeatFolded(i),
			AllIn:    g.GetSeatAllIn(i),
			Cards:    cardsToOutputOrEmpty(g.GetSeatCards(i)),
			HandName: g.GetSeatHandName(i),
		})
	}
	resObj.Phase = int(g.GetPhase())
	resObj.Discipline = int(g.GetDiscipline())
	resObj.DisciplineLetter = g.GetDisciplineLetter()
	resObj.DisciplineName = domain.HorseDisciplineName(g.GetDiscipline())
	resObj.DisciplinePosition = domain.HorseRotationIndex(g.GetVariant(), g.GetDiscipline()) + 1
	resObj.DisciplineTotal = len(domain.HorseRotation(g.GetVariant()))
	resObj.HandInDiscipline = g.GetHandInDiscipline()
	resObj.HandNumber = g.GetHandNumber()
	resObj.CurrentTurn = g.GetCurrentTurn()
	resObj.HumanSeat = g.GetHumanSeat()
	resObj.IsHumanTurn = g.IsHumanTurn()
	resObj.CommunityCards = cardsToOutputOrEmpty(g.GetCommunityCards())
	resObj.Pot = g.GetPot()
	resObj.LastBet = g.GetLastBet()
	resObj.ToCall = g.GetToCall()
	resObj.MinRaise = g.GetMinRaise()
	resObj.MaxBetAmount = g.GetMaxBetAmount()
	resObj.FixedBetAmount = g.GetFixedBetAmount()
	resObj.AllInAllowed = g.IsAllInAllowed()
	forcedBets := g.GetForcedBets()
	resObj.SmallBlind = forcedBets.SmallBlind
	resObj.BigBlind = forcedBets.BigBlind
	resObj.Ante = forcedBets.Ante
	resObj.BringIn = forcedBets.BringIn
	resObj.TablePhase = g.GetTablePhase()
	// **バリアントと種目の並びはサーバーが出す。** 画面がルート名から
	// 「8 種目のはず」と決め打つと、5 種目の卓に 8 個の見出しが並ぶ。
	resObj.Variant = int(g.GetVariant())
	rotation := g.GetRotation()
	resObj.Rotation = make([]int, 0, len(rotation))
	for _, d := range rotation {
		resObj.Rotation = append(resObj.Rotation, int(d))
	}
	// **引き直しの番はベットの番と別。** これを出さないと、ドローの盤面で
	// ベットのボタンしか描けず、押せる手が 1 つも無くなる。
	resObj.IsDrawPhase = g.IsDrawPhase()
	resObj.DrawIndex = g.GetDrawIndex()
	resObj.GameEndFlag = g.GetGameEndFlag()
	resObj.WinnerSeat = -1
	if g.GetGameEndFlag() {
		resObj.WinnerSeat = g.WinnerSeat()
	}
	resObj.Config = controller.HorseWebOutputConfig{
		Seats:              cfg.Seats,
		InitialChips:       cfg.InitialChips,
		HandsPerDiscipline: cfg.HandsPerDiscipline,
	}
	return resObj
}

// HintOutput はヒント情報を JSON 出力する。
func (p *HorseWebPresenter) HintOutput(g interfaces.HorseGame) string {
	return p.Output(g, nil)
}

// ActionLogOutput は棋譜を JSON 出力する。
func (p *HorseWebPresenter) ActionLogOutput(g interfaces.HorseGame) string {
	return actionLogOutputJSON(g)
}
