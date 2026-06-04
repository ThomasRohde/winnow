package main

import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"
	"syscall/js"

	"winnow-calculator/internal/calc"
)

type theme struct {
	Mode   string `json:"mode"`
	Accent string `json:"accent"`
	Colors struct {
		Bg      string `json:"bg"`
		Surface string `json:"surface"`
		Text    string `json:"text"`
		Subtext string `json:"subtext"`
		Border  string `json:"border"`
		Accent  string `json:"accent"`
		Danger  string `json:"danger"`
	} `json:"colors"`
}

type canvasInfo struct {
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
	DPR    float64 `json:"dpr"`
}

type initPayload struct {
	Theme  theme      `json:"theme"`
	Canvas canvasInfo `json:"canvas"`
	Locale string     `json:"locale"`
}

type pointerPayload struct {
	Event  string  `json:"event"`
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

type keyPayload struct {
	Key      string `json:"key"`
	CtrlKey  bool   `json:"ctrlKey"`
	MetaKey  bool   `json:"metaKey"`
	ShiftKey bool   `json:"shiftKey"`
}

type point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type command struct {
	Op        string  `json:"op"`
	Color     string  `json:"color,omitempty"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	Width     float64 `json:"width"`
	Height    float64 `json:"height"`
	Fill      string  `json:"fill,omitempty"`
	Stroke    string  `json:"stroke,omitempty"`
	LineWidth float64 `json:"lineWidth,omitempty"`
	Radius    float64 `json:"radius,omitempty"`
	Text      string  `json:"text,omitempty"`
	Font      string  `json:"font,omitempty"`
	Align     string  `json:"align,omitempty"`
	Baseline  string  `json:"baseline,omitempty"`
	MaxWidth  float64 `json:"maxWidth,omitempty"`
	X1        float64 `json:"x1"`
	Y1        float64 `json:"y1"`
	X2        float64 `json:"x2"`
	Y2        float64 `json:"y2"`
	Points    []point `json:"points,omitempty"`
}

type button struct {
	Label  string
	Action string
	X      float64
	Y      float64
	W      float64
	H      float64
	Tone   string
}

type app struct {
	theme      theme
	canvas     canvasInfo
	mode       string
	input      string
	result     string
	lastAnswer float64
	angleMode  calc.AngleMode
	memory     float64
	history    []string
	graphExpr  string
	graphMinX  float64
	graphMaxX  float64
	graphMinY  float64
	graphMaxY  float64
	traceX     float64
	errorText  string
}

var current *app

func main() {
	js.Global().Set("__winnowCalculatorInit", js.FuncOf(func(_ js.Value, args []js.Value) any {
		var payload initPayload
		if len(args) > 0 {
			_ = json.Unmarshal([]byte(args[0].String()), &payload)
		}
		current = newApp(payload)
		js.Global().Get("__winnowCalculatorSetTitle").Invoke("Calculator")
		current.render()
		return nil
	}))
	js.Global().Set("__winnowCalculatorPointer", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if current == nil || len(args) == 0 {
			return nil
		}
		var event pointerPayload
		if json.Unmarshal([]byte(args[0].String()), &event) == nil {
			current.handlePointer(event)
		}
		return nil
	}))
	js.Global().Set("__winnowCalculatorKey", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if current == nil || len(args) == 0 {
			return nil
		}
		var event keyPayload
		if json.Unmarshal([]byte(args[0].String()), &event) == nil {
			current.handleKey(event)
		}
		return nil
	}))
	select {}
}

func newApp(payload initPayload) *app {
	if payload.Canvas.Width <= 0 {
		payload.Canvas.Width = 520
	}
	if payload.Canvas.Height <= 0 {
		payload.Canvas.Height = 680
	}
	if payload.Theme.Colors.Bg == "" {
		payload.Theme.Colors.Bg = "#f8fafc"
		payload.Theme.Colors.Surface = "#ffffff"
		payload.Theme.Colors.Text = "#0f172a"
		payload.Theme.Colors.Subtext = "#475569"
		payload.Theme.Colors.Border = "#cbd5e1"
		payload.Theme.Colors.Accent = "#2563eb"
		payload.Theme.Colors.Danger = "#dc2626"
	}
	a := &app{
		theme:     payload.Theme,
		canvas:    payload.Canvas,
		mode:      "calc",
		input:     "",
		result:    "0",
		angleMode: calc.Degrees,
		graphExpr: "sin(x)",
	}
	a.applyGraphViewportIfPreset()
	return a
}

func (a *app) handlePointer(event pointerPayload) {
	if event.Event != "pointerdown" {
		return
	}
	x := event.X * (a.canvas.Width / event.Width)
	y := event.Y * (a.canvas.Height / event.Height)
	layout := calc.GraphLayoutForCanvas(a.canvas.Width, a.canvas.Height)
	if a.mode == "graph" && y >= layout.GraphTop && y <= layout.GraphTop+layout.GraphHeight && x >= layout.GraphLeft && x <= layout.GraphLeft+layout.GraphWidth {
		a.traceX = a.graphMinX + (x-layout.GraphLeft)/layout.GraphWidth*(a.graphMaxX-a.graphMinX)
		a.render()
		return
	}
	for _, candidate := range a.layoutButtons() {
		if x >= candidate.X && x <= candidate.X+candidate.W && y >= candidate.Y && y <= candidate.Y+candidate.H {
			a.apply(candidate.Action)
			a.render()
			return
		}
	}
}

func (a *app) handleKey(event keyPayload) {
	key := event.Key
	if len(key) == 1 && strings.Contains("0123456789+-*/^().,x", key) {
		a.appendInput(key)
	} else {
		switch key {
		case "Enter", "=":
			a.apply("equals")
		case "Backspace":
			a.apply("back")
		case "Escape":
			a.apply("clear")
		case "g", "G":
			a.apply("graph")
		case "r", "R":
			a.apply("angle")
		}
	}
	a.render()
}

func (a *app) apply(action string) {
	a.errorText = ""
	switch action {
	case "clear":
		a.input = ""
		a.result = "0"
	case "back":
		if len(a.input) > 0 {
			a.input = a.input[:len(a.input)-1]
		}
	case "equals":
		a.evaluateInput()
	case "negate":
		a.toggleSign()
	case "angle":
		if a.angleMode == calc.Degrees {
			a.angleMode = calc.Radians
		} else {
			a.angleMode = calc.Degrees
		}
		if a.mode == "graph" {
			a.applyGraphViewportIfPreset()
		}
	case "mode-calc":
		a.mode = "calc"
	case "graph":
		a.mode = "graph"
		if strings.TrimSpace(a.input) != "" {
			a.graphExpr = a.input
		}
		a.applyGraphViewportIfPreset()
	case "graph-sin":
		a.graphExpr = "sin(x)"
		a.input = a.graphExpr
		a.applyGraphViewportIfPreset()
	case "graph-cos":
		a.graphExpr = "cos(x)"
		a.input = a.graphExpr
		a.applyGraphViewportIfPreset()
	case "graph-tan":
		a.graphExpr = "tan(x)"
		a.input = a.graphExpr
		a.applyGraphViewportIfPreset()
	case "graph-square":
		a.graphExpr = "x^2"
		a.input = a.graphExpr
		a.applyGraphViewportIfPreset()
	case "zoom-in":
		a.zoom(0.55)
	case "zoom-out":
		a.zoom(1.8)
	case "mem-clear":
		a.memory = 0
	case "mem-recall":
		a.appendInput(formatNumber(a.memory))
	case "mem-plus":
		a.memory += a.currentValue()
	case "mem-minus":
		a.memory -= a.currentValue()
	case "ans":
		a.appendInput("ans")
	default:
		a.appendInput(action)
	}
}

func (a *app) appendInput(text string) {
	if text == "pi" && a.input == "" {
		a.input = "pi"
		return
	}
	a.input += text
}

func (a *app) toggleSign() {
	expr := strings.TrimSpace(a.input)
	if expr == "" {
		value := -a.currentValue()
		a.result = formatNumber(value)
		a.lastAnswer = value
		return
	}
	if strings.HasPrefix(expr, "-(") && strings.HasSuffix(expr, ")") {
		a.input = strings.TrimSuffix(strings.TrimPrefix(expr, "-("), ")")
		return
	}
	if isPlainNumber(expr) {
		if strings.HasPrefix(expr, "-") {
			a.input = strings.TrimPrefix(expr, "-")
		} else {
			a.input = "-" + expr
		}
		return
	}
	a.input = "-(" + expr + ")"
}

func (a *app) evaluateInput() {
	expr := strings.TrimSpace(a.input)
	if expr == "" {
		expr = a.result
	}
	value, err := calc.Eval(expr, calc.Options{AngleMode: a.angleMode, Vars: map[string]float64{"ans": a.lastAnswer}})
	if err != nil {
		a.errorText = err.Error()
		return
	}
	a.lastAnswer = value
	a.result = formatNumber(value)
	a.history = append([]string{fmt.Sprintf("%s = %s", expr, a.result)}, a.history...)
	if len(a.history) > 4 {
		a.history = a.history[:4]
	}
}

func (a *app) currentValue() float64 {
	value, err := strconv.ParseFloat(a.result, 64)
	if err == nil {
		return value
	}
	return a.lastAnswer
}

func (a *app) zoom(factor float64) {
	cx := (a.graphMinX + a.graphMaxX) / 2
	cy := (a.graphMinY + a.graphMaxY) / 2
	wx := (a.graphMaxX - a.graphMinX) * factor / 2
	wy := (a.graphMaxY - a.graphMinY) * factor / 2
	a.graphMinX, a.graphMaxX = cx-wx, cx+wx
	a.graphMinY, a.graphMaxY = cy-wy, cy+wy
}

func (a *app) applyGraphViewportIfPreset() {
	viewport, ok := calc.GraphViewportForExpression(a.graphExpr, a.angleMode)
	if !ok {
		return
	}
	a.graphMinX = viewport.MinX
	a.graphMaxX = viewport.MaxX
	a.graphMinY = viewport.MinY
	a.graphMaxY = viewport.MaxY
	a.traceX = (viewport.MinX + viewport.MaxX) / 2
}

func (a *app) layoutButtons() []button {
	if a.mode == "graph" {
		return a.graphButtons()
	}
	return a.calcButtons()
}

func (a *app) calcButtons() []button {
	labels := [][]button{
		{{"DEG/RAD", "angle", 0, 0, 0, 0, "mode"}, {"MC", "mem-clear", 0, 0, 0, 0, "action"}, {"MR", "mem-recall", 0, 0, 0, 0, "action"}, {"M+", "mem-plus", 0, 0, 0, 0, "action"}, {"M-", "mem-minus", 0, 0, 0, 0, "action"}, {"Graph", "graph", 0, 0, 0, 0, "mode"}},
		{{"sin", "sin(", 0, 0, 0, 0, "func"}, {"cos", "cos(", 0, 0, 0, 0, "func"}, {"tan", "tan(", 0, 0, 0, 0, "func"}, {"ln", "ln(", 0, 0, 0, 0, "func"}, {"log", "log(", 0, 0, 0, 0, "func"}, {"sqrt", "sqrt(", 0, 0, 0, 0, "func"}},
		{{"asin", "asin(", 0, 0, 0, 0, "func"}, {"acos", "acos(", 0, 0, 0, 0, "func"}, {"atan", "atan(", 0, 0, 0, 0, "func"}, {"^", "^", 0, 0, 0, 0, "op"}, {"(", "(", 0, 0, 0, 0, "op"}, {")", ")", 0, 0, 0, 0, "op"}},
		{{"7", "7", 0, 0, 0, 0, "digit"}, {"8", "8", 0, 0, 0, 0, "digit"}, {"9", "9", 0, 0, 0, 0, "digit"}, {"/", "/", 0, 0, 0, 0, "op"}, {"C", "clear", 0, 0, 0, 0, "danger"}, {"Back", "back", 0, 0, 0, 0, "action"}},
		{{"4", "4", 0, 0, 0, 0, "digit"}, {"5", "5", 0, 0, 0, 0, "digit"}, {"6", "6", 0, 0, 0, 0, "digit"}, {"*", "*", 0, 0, 0, 0, "op"}, {"pi", "pi", 0, 0, 0, 0, "const"}, {"e", "e", 0, 0, 0, 0, "const"}},
		{{"1", "1", 0, 0, 0, 0, "digit"}, {"2", "2", 0, 0, 0, 0, "digit"}, {"3", "3", 0, 0, 0, 0, "digit"}, {"-", "-", 0, 0, 0, 0, "op"}, {"%", "%", 0, 0, 0, 0, "op"}, {"!", "!", 0, 0, 0, 0, "op"}},
		{{"0", "0", 0, 0, 0, 0, "digit"}, {".", ".", 0, 0, 0, 0, "digit"}, {"Ans", "ans", 0, 0, 0, 0, "const"}, {"+", "+", 0, 0, 0, 0, "op"}, {"+/-", "negate", 0, 0, 0, 0, "action"}, {"=", "equals", 0, 0, 0, 0, "equals"}},
	}
	return layoutGrid(labels, 16, 214, a.canvas.Width-32, a.canvas.Height-230)
}

func (a *app) graphButtons() []button {
	labels := [][]button{
		{{"Calc", "mode-calc", 0, 0, 0, 0, "mode"}, {"sin(x)", "graph-sin", 0, 0, 0, 0, "func"}, {"cos(x)", "graph-cos", 0, 0, 0, 0, "func"}, {"tan(x)", "graph-tan", 0, 0, 0, 0, "func"}, {"x^2", "graph-square", 0, 0, 0, 0, "func"}, {"Zoom+", "zoom-in", 0, 0, 0, 0, "action"}, {"Zoom-", "zoom-out", 0, 0, 0, 0, "action"}},
		{{"DEG/RAD", "angle", 0, 0, 0, 0, "mode"}, {"C", "clear", 0, 0, 0, 0, "danger"}, {"Back", "back", 0, 0, 0, 0, "action"}, {"(", "(", 0, 0, 0, 0, "op"}, {")", ")", 0, 0, 0, 0, "op"}, {"=", "equals", 0, 0, 0, 0, "equals"}},
	}
	return layoutGrid(labels, 16, a.canvas.Height-118, a.canvas.Width-32, 104)
}

func layoutGrid(rows [][]button, left, top, width, height float64) []button {
	var out []button
	gap := 8.0
	rowHeight := (height - gap*float64(len(rows)-1)) / float64(len(rows))
	for rowIndex, row := range rows {
		cellWidth := (width - gap*float64(len(row)-1)) / float64(len(row))
		for colIndex, item := range row {
			item.X = left + float64(colIndex)*(cellWidth+gap)
			item.Y = top + float64(rowIndex)*(rowHeight+gap)
			item.W = cellWidth
			item.H = rowHeight
			out = append(out, item)
		}
	}
	return out
}

func (a *app) render() {
	commands := []command{
		{Op: "clear", Color: a.theme.Colors.Bg},
		{Op: "rect", X: 0, Y: 0, Width: a.canvas.Width, Height: a.canvas.Height, Fill: a.theme.Colors.Bg},
	}
	if a.mode == "graph" {
		commands = append(commands, a.renderGraph()...)
	} else {
		commands = append(commands, a.renderCalculator()...)
	}
	for _, b := range a.layoutButtons() {
		commands = append(commands, a.renderButton(b)...)
	}
	a.send(commands)
}

func (a *app) renderCalculator() []command {
	mode := strings.ToUpper(string(a.angleMode))
	expr := a.input
	if expr == "" {
		expr = "0"
	}
	commands := []command{
		{Op: "text", Text: "Scientific", X: 20, Y: 22, Color: a.theme.Colors.Subtext, Font: "700 12px Arial, Helvetica, sans-serif", Baseline: "top"},
		{Op: "text", Text: mode, X: a.canvas.Width - 20, Y: 22, Color: a.theme.Colors.Accent, Font: "700 12px Arial, Helvetica, sans-serif", Align: "right", Baseline: "top"},
		{Op: "rect", X: 16, Y: 44, Width: a.canvas.Width - 32, Height: 132, Fill: a.theme.Colors.Surface, Stroke: a.theme.Colors.Border, Radius: 12},
		{Op: "text", Text: expr, X: a.canvas.Width - 32, Y: 76, Color: a.theme.Colors.Subtext, Font: "600 18px Arial, Helvetica, sans-serif", Align: "right", Baseline: "middle", MaxWidth: a.canvas.Width - 56},
		{Op: "text", Text: a.result, X: a.canvas.Width - 32, Y: 124, Color: a.theme.Colors.Text, Font: "800 38px Arial, Helvetica, sans-serif", Align: "right", Baseline: "middle", MaxWidth: a.canvas.Width - 56},
	}
	if a.errorText != "" {
		commands = append(commands, command{Op: "text", Text: a.errorText, X: 28, Y: 158, Color: a.theme.Colors.Danger, Font: "600 12px Arial, Helvetica, sans-serif", Baseline: "middle", MaxWidth: a.canvas.Width - 56})
	}
	y := 190.0
	for _, entry := range a.history {
		commands = append(commands, command{Op: "text", Text: entry, X: 22, Y: y, Color: a.theme.Colors.Subtext, Font: "500 11px Arial, Helvetica, sans-serif", Baseline: "middle", MaxWidth: a.canvas.Width - 44})
		y += 15
	}
	return commands
}

func (a *app) renderGraph() []command {
	layout := calc.GraphLayoutForCanvas(a.canvas.Width, a.canvas.Height)
	commands := []command{
		{Op: "text", Text: "Graph", X: 20, Y: 22, Color: a.theme.Colors.Subtext, Font: "700 12px Arial, Helvetica, sans-serif", Baseline: "top"},
		{Op: "text", Text: strings.ToUpper(string(a.angleMode)), X: a.canvas.Width - 20, Y: 22, Color: a.theme.Colors.Accent, Font: "700 12px Arial, Helvetica, sans-serif", Align: "right", Baseline: "top"},
		{Op: "rect", X: 16, Y: 44, Width: a.canvas.Width - 32, Height: 62, Fill: a.theme.Colors.Surface, Stroke: a.theme.Colors.Border, Radius: 10},
		{Op: "text", Text: "y = " + a.graphExpr, X: 28, Y: 75, Color: a.theme.Colors.Text, Font: "700 22px Arial, Helvetica, sans-serif", Baseline: "middle", MaxWidth: a.canvas.Width - 56},
		{Op: "rect", X: layout.GraphLeft, Y: layout.GraphTop, Width: layout.GraphWidth, Height: layout.GraphHeight, Fill: a.theme.Colors.Surface, Stroke: a.theme.Colors.Border, Radius: 10},
	}
	commands = append(commands, a.graphGrid(layout)...)
	commands = append(commands, a.graphTickLabels(layout)...)
	commands = append(commands, a.graphPolyline(layout.GraphLeft, layout.GraphTop, layout.GraphWidth, layout.GraphHeight)...)
	traceValue, err := calc.Eval(a.graphExpr, calc.Options{AngleMode: a.angleMode, Vars: map[string]float64{"x": a.traceX, "ans": a.lastAnswer}})
	traceText := fmt.Sprintf("x=%s", formatNumber(a.traceX))
	if err == nil && !math.IsNaN(traceValue) && !math.IsInf(traceValue, 0) {
		traceText += "  y=" + formatNumber(traceValue)
		traceScreenX := a.screenX(a.traceX, layout)
		commands = append(commands, command{Op: "line", X1: traceScreenX, Y1: layout.GraphTop, X2: traceScreenX, Y2: layout.GraphTop + layout.GraphHeight, Stroke: a.theme.Colors.Accent, LineWidth: 1})
	}
	commands = append(commands, command{Op: "text", Text: traceText, X: 22, Y: layout.TraceY, Color: a.theme.Colors.Subtext, Font: "600 12px Arial, Helvetica, sans-serif", Baseline: "middle", MaxWidth: a.canvas.Width - 44})
	if a.errorText != "" {
		commands = append(commands, command{Op: "text", Text: a.errorText, X: 22, Y: layout.ErrorY, Color: a.theme.Colors.Danger, Font: "600 12px Arial, Helvetica, sans-serif", Baseline: "middle", MaxWidth: a.canvas.Width - 44})
	}
	return commands
}

func (a *app) graphGrid(layout calc.GraphLayout) []command {
	var commands []command
	for i := 1; i < 10; i++ {
		x := layout.GraphLeft + layout.GraphWidth*float64(i)/10
		y := layout.GraphTop + layout.GraphHeight*float64(i)/10
		commands = append(commands, command{Op: "line", X1: x, Y1: layout.GraphTop, X2: x, Y2: layout.GraphTop + layout.GraphHeight, Stroke: "rgba(100,116,139,0.22)", LineWidth: 1})
		commands = append(commands, command{Op: "line", X1: layout.GraphLeft, Y1: y, X2: layout.GraphLeft + layout.GraphWidth, Y2: y, Stroke: "rgba(100,116,139,0.22)", LineWidth: 1})
	}
	if a.graphMinY < 0 && a.graphMaxY > 0 {
		y0 := a.screenY(0, layout)
		commands = append(commands, command{Op: "line", X1: layout.GraphLeft, Y1: y0, X2: layout.GraphLeft + layout.GraphWidth, Y2: y0, Stroke: a.theme.Colors.Border, LineWidth: 1.5})
	}
	if a.graphMinX < 0 && a.graphMaxX > 0 {
		x0 := a.screenX(0, layout)
		commands = append(commands, command{Op: "line", X1: x0, Y1: layout.GraphTop, X2: x0, Y2: layout.GraphTop + layout.GraphHeight, Stroke: a.theme.Colors.Border, LineWidth: 1.5})
	}
	return commands
}

func (a *app) graphTickLabels(layout calc.GraphLayout) []command {
	xTicks, yTicks := calc.GraphTicksForExpression(a.graphExpr, a.angleMode)
	commands := make([]command, 0, len(xTicks)+len(yTicks))
	for _, tick := range xTicks {
		if tick.Value < a.graphMinX || tick.Value > a.graphMaxX {
			continue
		}
		commands = append(commands, command{Op: "text", Text: tick.Label, X: a.screenX(tick.Value, layout), Y: layout.GraphTop + layout.GraphHeight - 14, Color: a.theme.Colors.Subtext, Font: "600 10px Arial, Helvetica, sans-serif", Align: "center", Baseline: "middle", MaxWidth: 42})
	}
	for _, tick := range yTicks {
		if tick.Value < a.graphMinY || tick.Value > a.graphMaxY {
			continue
		}
		commands = append(commands, command{Op: "text", Text: tick.Label, X: layout.GraphLeft + 8, Y: a.screenY(tick.Value, layout), Color: a.theme.Colors.Subtext, Font: "600 10px Arial, Helvetica, sans-serif", Align: "left", Baseline: "middle", MaxWidth: 36})
	}
	return commands
}

func (a *app) screenX(value float64, layout calc.GraphLayout) float64 {
	return layout.GraphLeft + (value-a.graphMinX)/(a.graphMaxX-a.graphMinX)*layout.GraphWidth
}

func (a *app) screenY(value float64, layout calc.GraphLayout) float64 {
	return layout.GraphTop + (a.graphMaxY-value)/(a.graphMaxY-a.graphMinY)*layout.GraphHeight
}

func (a *app) graphPolyline(left, top, width, height float64) []command {
	samples := calc.Sample(a.graphExpr, calc.Options{AngleMode: a.angleMode, Vars: map[string]float64{"ans": a.lastAnswer}}, a.graphMinX, a.graphMaxX, 420)
	var commands []command
	var segment []point
	flush := func() {
		if len(segment) >= 2 {
			commands = append(commands, command{Op: "polyline", Points: append([]point(nil), segment...), Stroke: a.theme.Colors.Accent, LineWidth: 2.2})
		}
		segment = nil
	}
	for _, sample := range samples {
		if !sample.Valid || sample.Y < a.graphMinY || sample.Y > a.graphMaxY {
			flush()
			continue
		}
		x := left + (sample.X-a.graphMinX)/(a.graphMaxX-a.graphMinX)*width
		y := top + (a.graphMaxY-sample.Y)/(a.graphMaxY-a.graphMinY)*height
		if y < top || y > top+height {
			flush()
			continue
		}
		segment = append(segment, point{X: x, Y: y})
	}
	flush()
	return commands
}

func (a *app) renderButton(b button) []command {
	fill := a.theme.Colors.Surface
	text := a.theme.Colors.Text
	switch b.Tone {
	case "equals", "mode":
		fill = a.theme.Colors.Accent
		text = "#ffffff"
	case "op", "func", "const":
		fill = "rgba(37,99,235,0.12)"
	case "action":
		fill = "rgba(100,116,139,0.16)"
	case "danger":
		fill = "rgba(220,38,38,0.14)"
		text = a.theme.Colors.Danger
	}
	return []command{
		{Op: "rect", X: b.X, Y: b.Y, Width: b.W, Height: b.H, Fill: fill, Stroke: a.theme.Colors.Border, Radius: 9},
		{Op: "text", Text: b.Label, X: b.X + b.W/2, Y: b.Y + b.H/2, Color: text, Font: "700 14px Arial, Helvetica, sans-serif", Align: "center", Baseline: "middle", MaxWidth: b.W - 8},
	}
}

func (a *app) send(commands []command) {
	bytes, err := json.Marshal(commands)
	if err != nil {
		return
	}
	render := js.Global().Get("__winnowCalculatorRender")
	if render.Type() == js.TypeFunction {
		render.Invoke(string(bytes))
	}
}

func formatNumber(value float64) string {
	if math.Abs(value) >= 1e10 || (math.Abs(value) > 0 && math.Abs(value) < 1e-6) {
		return strconv.FormatFloat(value, 'e', 8, 64)
	}
	out := strconv.FormatFloat(value, 'f', 10, 64)
	out = strings.TrimRight(out, "0")
	out = strings.TrimRight(out, ".")
	if out == "-0" || out == "" {
		return "0"
	}
	return out
}

func isPlainNumber(value string) bool {
	if value == "" {
		return false
	}
	_, err := strconv.ParseFloat(value, 64)
	return err == nil
}
