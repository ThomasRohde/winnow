package calc

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"unicode"
)

type AngleMode string

const (
	Radians AngleMode = "rad"
	Degrees AngleMode = "deg"
)

type Options struct {
	AngleMode AngleMode
	Vars      map[string]float64
}

type tokenKind int

const (
	tokenEOF tokenKind = iota
	tokenNumber
	tokenIdent
	tokenOperator
	tokenLParen
	tokenRParen
	tokenComma
)

type token struct {
	kind  tokenKind
	value string
	num   float64
}

type parser struct {
	tokens []token
	pos    int
	opts   Options
}

func Eval(input string, opts Options) (float64, error) {
	p := parser{tokens: lex(normalizeInput(input)), opts: opts}
	value, err := p.parseExpression()
	if err != nil {
		return 0, err
	}
	if p.peek().kind != tokenEOF {
		return 0, fmt.Errorf("unexpected token %q", p.peek().value)
	}
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return 0, fmt.Errorf("result is undefined")
	}
	return value, nil
}

func normalizeInput(input string) string {
	replacer := strings.NewReplacer(
		"×", "*",
		"÷", "/",
		"−", "-",
		"π", "pi",
		"√", "sqrt",
	)
	return replacer.Replace(input)
}

func lex(input string) []token {
	var tokens []token
	for index := 0; index < len(input); {
		r := rune(input[index])
		if unicode.IsSpace(r) {
			index++
			continue
		}
		if unicode.IsDigit(r) || r == '.' {
			start := index
			index++
			for index < len(input) {
				r = rune(input[index])
				if !unicode.IsDigit(r) && r != '.' {
					break
				}
				index++
			}
			if index < len(input) && (input[index] == 'e' || input[index] == 'E') {
				exp := index + 1
				if exp < len(input) && (input[exp] == '+' || input[exp] == '-') {
					exp++
				}
				for exp < len(input) && unicode.IsDigit(rune(input[exp])) {
					exp++
				}
				if exp > index+1 {
					index = exp
				}
			}
			raw := input[start:index]
			number, err := strconv.ParseFloat(raw, 64)
			if err != nil {
				tokens = append(tokens, token{kind: tokenIdent, value: raw})
			} else {
				tokens = append(tokens, token{kind: tokenNumber, value: raw, num: number})
			}
			continue
		}
		if unicode.IsLetter(r) {
			start := index
			index++
			for index < len(input) {
				r = rune(input[index])
				if !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '_' {
					break
				}
				index++
			}
			tokens = append(tokens, token{kind: tokenIdent, value: strings.ToLower(input[start:index])})
			continue
		}
		switch input[index] {
		case '+', '-', '*', '/', '^', '!', '%':
			tokens = append(tokens, token{kind: tokenOperator, value: input[index : index+1]})
		case '(':
			tokens = append(tokens, token{kind: tokenLParen, value: "("})
		case ')':
			tokens = append(tokens, token{kind: tokenRParen, value: ")"})
		case ',':
			tokens = append(tokens, token{kind: tokenComma, value: ","})
		default:
			tokens = append(tokens, token{kind: tokenIdent, value: input[index : index+1]})
		}
		index++
	}
	tokens = append(tokens, token{kind: tokenEOF})
	return tokens
}

func (p *parser) parseExpression() (float64, error) {
	return p.parseAddSub()
}

func (p *parser) parseAddSub() (float64, error) {
	left, err := p.parseMulDiv()
	if err != nil {
		return 0, err
	}
	for p.matchOperator("+") || p.matchOperator("-") {
		op := p.previous().value
		right, err := p.parseMulDiv()
		if err != nil {
			return 0, err
		}
		if op == "+" {
			left += right
		} else {
			left -= right
		}
	}
	return left, nil
}

func (p *parser) parseMulDiv() (float64, error) {
	left, err := p.parsePower()
	if err != nil {
		return 0, err
	}
	for p.matchOperator("*") || p.matchOperator("/") {
		op := p.previous().value
		right, err := p.parsePower()
		if err != nil {
			return 0, err
		}
		if op == "*" {
			left *= right
		} else {
			if right == 0 {
				return 0, fmt.Errorf("division by zero")
			}
			left /= right
		}
	}
	return left, nil
}

func (p *parser) parsePower() (float64, error) {
	left, err := p.parseUnary()
	if err != nil {
		return 0, err
	}
	if p.matchOperator("^") {
		right, err := p.parsePower()
		if err != nil {
			return 0, err
		}
		return math.Pow(left, right), nil
	}
	return left, nil
}

func (p *parser) parseUnary() (float64, error) {
	if p.matchOperator("+") {
		return p.parseUnary()
	}
	if p.matchOperator("-") {
		value, err := p.parseUnary()
		return -value, err
	}
	return p.parsePostfix()
}

func (p *parser) parsePostfix() (float64, error) {
	value, err := p.parsePrimary()
	if err != nil {
		return 0, err
	}
	for p.matchOperator("!") || p.matchOperator("%") {
		op := p.previous().value
		if op == "%" {
			value /= 100
			continue
		}
		value, err = factorial(value)
		if err != nil {
			return 0, err
		}
	}
	return value, nil
}

func (p *parser) parsePrimary() (float64, error) {
	if p.match(tokenNumber) {
		return p.previous().num, nil
	}
	if p.match(tokenIdent) {
		name := p.previous().value
		if p.match(tokenLParen) {
			args, err := p.parseArgs()
			if err != nil {
				return 0, err
			}
			return p.applyFunction(name, args)
		}
		return p.resolveIdent(name)
	}
	if p.match(tokenLParen) {
		value, err := p.parseExpression()
		if err != nil {
			return 0, err
		}
		if !p.match(tokenRParen) {
			return 0, fmt.Errorf("missing closing parenthesis")
		}
		return value, nil
	}
	return 0, fmt.Errorf("expected expression")
}

func (p *parser) parseArgs() ([]float64, error) {
	var args []float64
	if p.match(tokenRParen) {
		return args, nil
	}
	for {
		value, err := p.parseExpression()
		if err != nil {
			return nil, err
		}
		args = append(args, value)
		if p.match(tokenRParen) {
			return args, nil
		}
		if !p.match(tokenComma) {
			return nil, fmt.Errorf("missing comma or closing parenthesis")
		}
	}
}

func (p *parser) resolveIdent(name string) (float64, error) {
	switch name {
	case "pi":
		return math.Pi, nil
	case "e":
		return math.E, nil
	case "tau":
		return math.Pi * 2, nil
	case "ans":
		if p.opts.Vars != nil {
			return p.opts.Vars["ans"], nil
		}
		return 0, nil
	default:
		if p.opts.Vars != nil {
			if value, ok := p.opts.Vars[name]; ok {
				return value, nil
			}
		}
		return 0, fmt.Errorf("unknown identifier %q", name)
	}
}

func (p *parser) applyFunction(name string, args []float64) (float64, error) {
	if len(args) == 0 {
		return 0, fmt.Errorf("%s requires an argument", name)
	}
	unary := func(fn func(float64) float64) (float64, error) {
		if len(args) != 1 {
			return 0, fmt.Errorf("%s requires one argument", name)
		}
		return fn(args[0]), nil
	}
	switch name {
	case "sin":
		return unary(func(value float64) float64 { return math.Sin(p.toRadians(value)) })
	case "cos":
		return unary(func(value float64) float64 { return math.Cos(p.toRadians(value)) })
	case "tan":
		return unary(func(value float64) float64 { return math.Tan(p.toRadians(value)) })
	case "asin":
		return unary(func(value float64) float64 { return p.fromRadians(math.Asin(value)) })
	case "acos":
		return unary(func(value float64) float64 { return p.fromRadians(math.Acos(value)) })
	case "atan":
		return unary(func(value float64) float64 { return p.fromRadians(math.Atan(value)) })
	case "sinh":
		return unary(math.Sinh)
	case "cosh":
		return unary(math.Cosh)
	case "tanh":
		return unary(math.Tanh)
	case "ln":
		return unary(math.Log)
	case "log":
		return unary(math.Log10)
	case "sqrt":
		return unary(math.Sqrt)
	case "cbrt":
		return unary(math.Cbrt)
	case "abs":
		return unary(math.Abs)
	case "exp":
		return unary(math.Exp)
	case "floor":
		return unary(math.Floor)
	case "ceil":
		return unary(math.Ceil)
	case "round":
		return unary(math.Round)
	case "pow":
		if len(args) != 2 {
			return 0, fmt.Errorf("pow requires two arguments")
		}
		return math.Pow(args[0], args[1]), nil
	case "min":
		return fold(args, math.Min), nil
	case "max":
		return fold(args, math.Max), nil
	default:
		return 0, fmt.Errorf("unknown function %q", name)
	}
}

func (p *parser) toRadians(value float64) float64 {
	if p.opts.AngleMode == Degrees {
		return value * math.Pi / 180
	}
	return value
}

func (p *parser) fromRadians(value float64) float64 {
	if p.opts.AngleMode == Degrees {
		return value * 180 / math.Pi
	}
	return value
}

func (p *parser) match(kind tokenKind) bool {
	if p.peek().kind != kind {
		return false
	}
	p.pos++
	return true
}

func (p *parser) matchOperator(value string) bool {
	if p.peek().kind != tokenOperator || p.peek().value != value {
		return false
	}
	p.pos++
	return true
}

func (p *parser) peek() token {
	if p.pos >= len(p.tokens) {
		return token{kind: tokenEOF}
	}
	return p.tokens[p.pos]
}

func (p *parser) previous() token {
	return p.tokens[p.pos-1]
}

func factorial(value float64) (float64, error) {
	if value < 0 || math.Trunc(value) != value || value > 170 {
		return 0, fmt.Errorf("factorial expects an integer from 0 to 170")
	}
	result := 1.0
	for i := 2; i <= int(value); i++ {
		result *= float64(i)
	}
	return result, nil
}

func fold(args []float64, fn func(float64, float64) float64) float64 {
	value := args[0]
	for _, next := range args[1:] {
		value = fn(value, next)
	}
	return value
}
