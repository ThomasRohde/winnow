package calc

import (
	"math"
	"strings"
)

type GraphViewport struct {
	MinX float64
	MaxX float64
	MinY float64
	MaxY float64
}

type GraphTick struct {
	Value float64
	Label string
}

type GraphLayout struct {
	GraphLeft   float64
	GraphTop    float64
	GraphWidth  float64
	GraphHeight float64
	TraceY      float64
	ErrorY      float64
	ButtonTop   float64
}

type SamplePoint struct {
	X     float64
	Y     float64
	Valid bool
}

func Sample(expression string, opts Options, minX float64, maxX float64, count int) []SamplePoint {
	if count < 2 {
		count = 2
	}
	if maxX <= minX {
		maxX = minX + 1
	}
	points := make([]SamplePoint, 0, count)
	for index := 0; index < count; index++ {
		x := minX + (maxX-minX)*float64(index)/float64(count-1)
		vars := map[string]float64{"x": x}
		for key, value := range opts.Vars {
			vars[key] = value
		}
		value, err := Eval(expression, Options{AngleMode: opts.AngleMode, Vars: vars})
		valid := err == nil && !math.IsNaN(value) && !math.IsInf(value, 0) && math.Abs(value) < 1e8
		points = append(points, SamplePoint{X: x, Y: value, Valid: valid})
	}
	return points
}

func GraphViewportForExpression(expression string, mode AngleMode) (GraphViewport, bool) {
	switch graphPreset(expression) {
	case "sin", "cos":
		if mode == Radians {
			return GraphViewport{MinX: -2 * math.Pi, MaxX: 2 * math.Pi, MinY: -1.25, MaxY: 1.25}, true
		}
		return GraphViewport{MinX: -360, MaxX: 360, MinY: -1.25, MaxY: 1.25}, true
	case "tan":
		if mode == Radians {
			return GraphViewport{MinX: -math.Pi, MaxX: math.Pi, MinY: -5, MaxY: 5}, true
		}
		return GraphViewport{MinX: -180, MaxX: 180, MinY: -5, MaxY: 5}, true
	case "square":
		return GraphViewport{MinX: -5, MaxX: 5, MinY: -2, MaxY: 30}, true
	default:
		return GraphViewport{}, false
	}
}

func GraphTicksForExpression(expression string, mode AngleMode) (xTicks []GraphTick, yTicks []GraphTick) {
	switch graphPreset(expression) {
	case "sin", "cos":
		yTicks = []GraphTick{{Value: -1, Label: "-1"}, {Value: 0, Label: "0"}, {Value: 1, Label: "1"}}
		if mode == Radians {
			return []GraphTick{
				{Value: -2 * math.Pi, Label: "-2π"},
				{Value: -math.Pi, Label: "-π"},
				{Value: 0, Label: "0"},
				{Value: math.Pi, Label: "π"},
				{Value: 2 * math.Pi, Label: "2π"},
			}, yTicks
		}
		return []GraphTick{
			{Value: -360, Label: "-360"},
			{Value: -180, Label: "-180"},
			{Value: 0, Label: "0"},
			{Value: 180, Label: "180"},
			{Value: 360, Label: "360"},
		}, yTicks
	case "tan":
		yTicks = []GraphTick{{Value: -5, Label: "-5"}, {Value: 0, Label: "0"}, {Value: 5, Label: "5"}}
		if mode == Radians {
			return []GraphTick{
				{Value: -math.Pi, Label: "-π"},
				{Value: -math.Pi / 2, Label: "-π/2"},
				{Value: 0, Label: "0"},
				{Value: math.Pi / 2, Label: "π/2"},
				{Value: math.Pi, Label: "π"},
			}, yTicks
		}
		return []GraphTick{
			{Value: -180, Label: "-180"},
			{Value: -90, Label: "-90"},
			{Value: 0, Label: "0"},
			{Value: 90, Label: "90"},
			{Value: 180, Label: "180"},
		}, yTicks
	case "square":
		return []GraphTick{
				{Value: -5, Label: "-5"},
				{Value: 0, Label: "0"},
				{Value: 5, Label: "5"},
			},
			[]GraphTick{
				{Value: 0, Label: "0"},
				{Value: 10, Label: "10"},
				{Value: 20, Label: "20"},
			}
	default:
		return nil, nil
	}
}

func GraphLayoutForCanvas(width float64, height float64) GraphLayout {
	if width <= 0 {
		width = 520
	}
	if height <= 0 {
		height = 680
	}
	buttonTop := height - 118
	footerTop := buttonTop - 80
	graphTop := 124.0
	graphHeight := footerTop - graphTop - 12
	if graphHeight < 220 {
		graphHeight = 220
	}
	return GraphLayout{
		GraphLeft:   16,
		GraphTop:    graphTop,
		GraphWidth:  width - 32,
		GraphHeight: graphHeight,
		TraceY:      graphTop + graphHeight + 28,
		ErrorY:      graphTop + graphHeight + 50,
		ButtonTop:   buttonTop,
	}
}

func graphPreset(expression string) string {
	normalized := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(normalizeInput(expression)), " ", ""))
	switch normalized {
	case "sin(x)":
		return "sin"
	case "cos(x)":
		return "cos"
	case "tan(x)":
		return "tan"
	case "x^2":
		return "square"
	default:
		return ""
	}
}
