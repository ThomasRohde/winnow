package calc

import (
	"math"
	"testing"
)

func TestEvalScientificExpressions(t *testing.T) {
	tests := []struct {
		expr string
		mode AngleMode
		want float64
	}{
		{"2+3*4", Radians, 14},
		{"(2+3)*4", Radians, 20},
		{"2^8", Radians, 256},
		{"sin(30)", Degrees, 0.5},
		{"cos(pi)", Radians, -1},
		{"log(1000)+ln(e)", Radians, 4},
		{"sqrt(81)+5!", Radians, 129},
		{"pow(2, 5)+max(1, 9, 3)", Radians, 41},
	}

	for _, tt := range tests {
		got, err := Eval(tt.expr, Options{AngleMode: tt.mode})
		if err != nil {
			t.Fatalf("%s returned error: %v", tt.expr, err)
		}
		if math.Abs(got-tt.want) > 1e-9 {
			t.Fatalf("%s = %v, want %v", tt.expr, got, tt.want)
		}
	}
}

func TestEvalRejectsInvalidExpressions(t *testing.T) {
	for _, expr := range []string{"1/0", "sqrt(-1)", "bad(2)", "(2+3"} {
		if _, err := Eval(expr, Options{AngleMode: Radians}); err == nil {
			t.Fatalf("%s unexpectedly succeeded", expr)
		}
	}
}

func TestSampleKeepsDiscontinuitiesInvalid(t *testing.T) {
	points := Sample("1/x", Options{AngleMode: Radians}, -1, 1, 5)
	if len(points) != 5 {
		t.Fatalf("sample count = %d", len(points))
	}
	if points[2].Valid {
		t.Fatalf("expected x=0 sample to be invalid")
	}
}
