package calc

import (
	"math"
	"testing"
)

func TestGraphViewportForTrigExpressionUsesDegreeScale(t *testing.T) {
	viewport, ok := GraphViewportForExpression("cos(x)", Degrees)
	if !ok {
		t.Fatalf("expected cos(x) viewport")
	}
	assertClose(t, viewport.MinX, -360)
	assertClose(t, viewport.MaxX, 360)
	assertClose(t, viewport.MinY, -1.25)
	assertClose(t, viewport.MaxY, 1.25)
}

func TestGraphViewportForTrigExpressionUsesRadianScale(t *testing.T) {
	viewport, ok := GraphViewportForExpression("cos(x)", Radians)
	if !ok {
		t.Fatalf("expected cos(x) viewport")
	}
	assertClose(t, viewport.MinX, -2*math.Pi)
	assertClose(t, viewport.MaxX, 2*math.Pi)
	assertClose(t, viewport.MinY, -1.25)
	assertClose(t, viewport.MaxY, 1.25)
}

func TestGraphViewportForTanUsesDiscontinuityFriendlyScale(t *testing.T) {
	degrees, ok := GraphViewportForExpression("tan(x)", Degrees)
	if !ok {
		t.Fatalf("expected tan(x) degree viewport")
	}
	assertClose(t, degrees.MinX, -180)
	assertClose(t, degrees.MaxX, 180)
	assertClose(t, degrees.MinY, -5)
	assertClose(t, degrees.MaxY, 5)

	radians, ok := GraphViewportForExpression("tan(x)", Radians)
	if !ok {
		t.Fatalf("expected tan(x) radian viewport")
	}
	assertClose(t, radians.MinX, -math.Pi)
	assertClose(t, radians.MaxX, math.Pi)
	assertClose(t, radians.MinY, -5)
	assertClose(t, radians.MaxY, 5)
}

func TestGraphViewportForSquareUsesPolynomialScale(t *testing.T) {
	viewport, ok := GraphViewportForExpression("x^2", Degrees)
	if !ok {
		t.Fatalf("expected x^2 viewport")
	}
	assertClose(t, viewport.MinX, -5)
	assertClose(t, viewport.MaxX, 5)
	assertClose(t, viewport.MinY, -2)
	assertClose(t, viewport.MaxY, 30)
}

func TestGraphLayoutKeepsTraceTextAboveButtons(t *testing.T) {
	layout := GraphLayoutForCanvas(520, 680)
	if layout.TraceY >= layout.ButtonTop {
		t.Fatalf("trace label y=%v should be above button top y=%v", layout.TraceY, layout.ButtonTop)
	}
	if layout.ErrorY >= layout.ButtonTop {
		t.Fatalf("error label y=%v should be above button top y=%v", layout.ErrorY, layout.ButtonTop)
	}
	if layout.GraphTop+layout.GraphHeight >= layout.TraceY {
		t.Fatalf("graph bottom should leave a footer before trace text")
	}
	if layout.ButtonTop-layout.TraceY < 48 {
		t.Fatalf("trace label should have a comfortable gap above buttons, got %v", layout.ButtonTop-layout.TraceY)
	}
}

func assertClose(t *testing.T, got float64, want float64) {
	t.Helper()
	if math.Abs(got-want) > 1e-9 {
		t.Fatalf("got %v, want %v", got, want)
	}
}
