//go:build !js || !wasm

package games_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/yuta-yoshinaga/go_trumpcards/internal/infrastructure/games"
)

func TestBettingDefaultsHTTP(t *testing.T) {
	expected := map[string]float64{"holdem": 2, "shortdeck": 2, "pineapple": 2, "crazypineapple": 2, "irishpoker": 2, "omaha": 1, "omahahilo": 1, "bigo": 1, "bigohilo": 1, "courchevel": 1, "courchevelhilo": 1, "dramaha": 1}
	for _, g := range games.All() {
		want, ok := expected[g.Name]
		if !ok {
			continue
		}
		delete(expected, g.Name)
		t.Run(g.Name, func(t *testing.T) {
			for _, tc := range []struct {
				payload string
				want    float64
			}{{`{"command":"reset","sessionId":"test-default"}`, want}, {`{"command":"reset","sessionId":"test-fixed","bettingLimit":0}`, 0}} {
				req := httptest.NewRequest(http.MethodPost, "/"+g.Name+"/exec", strings.NewReader(tc.payload))
				rec := httptest.NewRecorder()
				g.NewWebController().Exec(rec, req)
				var body map[string]any
				if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
					t.Fatal(err)
				}
				if rec.Code != http.StatusOK || body["bettingLimit"] != tc.want {
					t.Errorf("payload %s: status %d body %s", tc.payload, rec.Code, rec.Body.String())
				}
			}
		})
	}
	if len(expected) != 0 {
		t.Fatalf("games not registered: %v", expected)
	}
}
