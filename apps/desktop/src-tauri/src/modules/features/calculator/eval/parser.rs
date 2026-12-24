//! Recursive-descent parser for the calculator grammar.
//!
//! Precedence (low to high): `+ -`, `* /`, unary `+ -`, right-associative `^`, postfix `%`,
//! parentheses/functions/constants. Nesting is capped so hostile input cannot overflow the stack.

use std::f64::consts::{E, PI};

use super::lexer::Token;

const MAX_NESTING_DEPTH: usize = 64;

pub(super) struct Parser {
    tokens: Vec<Token>,
    pos: usize,
    depth: usize,
}

impl Parser {
    pub(super) fn new(tokens: Vec<Token>) -> Self {
        Self {
            tokens,
            pos: 0,
            depth: 0,
        }
    }

    fn peek(&self) -> &Token {
        &self.tokens[self.pos]
    }

    fn advance(&mut self) -> Token {
        let token = self.tokens[self.pos].clone();
        if !matches!(token, Token::Eof) {
            self.pos += 1;
        }
        token
    }

    fn enter(&mut self) -> Result<(), String> {
        if self.depth >= MAX_NESTING_DEPTH {
            return Err(format!(
                "expressão aninhada demais (máximo {MAX_NESTING_DEPTH} níveis)"
            ));
        }
        self.depth += 1;
        Ok(())
    }

    pub(super) fn parse(&mut self) -> Result<f64, String> {
        let value = self.expr()?;
        match self.peek() {
            Token::Eof => Ok(value),
            Token::RParen => Err("parêntese ')' sem abertura".into()),
            _ => Err("símbolo inesperado depois do fim da expressão".into()),
        }
    }

    fn expr(&mut self) -> Result<f64, String> {
        self.enter()?;
        let out = self.expr_inner();
        self.depth -= 1;
        out
    }

    fn expr_inner(&mut self) -> Result<f64, String> {
        let mut value = self.term()?;
        loop {
            match self.peek() {
                Token::Plus => {
                    self.advance();
                    value += self.term()?;
                }
                Token::Minus => {
                    self.advance();
                    value -= self.term()?;
                }
                _ => return Ok(value),
            }
        }
    }

    fn term(&mut self) -> Result<f64, String> {
        let mut value = self.unary()?;
        loop {
            match self.peek() {
                Token::Star => {
                    self.advance();
                    value *= self.unary()?;
                }
                Token::Slash => {
                    self.advance();
                    let divisor = self.unary()?;
                    if divisor == 0.0 {
                        return Err("divisão por zero".into());
                    }
                    value /= divisor;
                }
                _ => return Ok(value),
            }
        }
    }

    fn unary(&mut self) -> Result<f64, String> {
        self.enter()?;
        let out = match self.peek() {
            Token::Plus => {
                self.advance();
                self.unary()
            }
            Token::Minus => {
                self.advance();
                self.unary().map(|v| -v)
            }
            _ => self.power(),
        };
        self.depth -= 1;
        out
    }

    fn power(&mut self) -> Result<f64, String> {
        self.enter()?;
        let out = self.power_inner();
        self.depth -= 1;
        out
    }

    fn power_inner(&mut self) -> Result<f64, String> {
        let base = self.postfix()?;
        if matches!(self.peek(), Token::Caret) {
            self.advance();
            let exponent = self.unary()?;
            Ok(base.powf(exponent))
        } else {
            Ok(base)
        }
    }

    fn postfix(&mut self) -> Result<f64, String> {
        let mut value = self.primary()?;
        while matches!(self.peek(), Token::Percent) {
            self.advance();
            value /= 100.0;
        }
        Ok(value)
    }

    fn primary(&mut self) -> Result<f64, String> {
        match self.advance() {
            Token::Number(n) => Ok(n),
            Token::Ident(name) => {
                if matches!(self.peek(), Token::LParen) {
                    self.advance();
                    let args = self.arguments()?;
                    apply_function(&name, &args)
                } else {
                    match name.as_str() {
                        "pi" => Ok(PI),
                        "e" => Ok(E),
                        other => Err(format!(
                            "identificador desconhecido '{other}' (use pi ou e)"
                        )),
                    }
                }
            }
            Token::LParen => {
                let value = self.expr()?;
                if !matches!(self.peek(), Token::RParen) {
                    return Err("parêntese ')' ausente".into());
                }
                self.advance();
                Ok(value)
            }
            Token::Eof => Err("expressão incompleta".into()),
            Token::RParen => Err("parêntese ')' sem abertura".into()),
            Token::Comma => Err("vírgula fora de uma chamada de função".into()),
            _ => Err("operador sem operando".into()),
        }
    }

    fn arguments(&mut self) -> Result<Vec<f64>, String> {
        let mut args = Vec::new();
        if matches!(self.peek(), Token::RParen) {
            self.advance();
            return Ok(args);
        }
        loop {
            args.push(self.expr()?);
            match self.peek() {
                Token::Comma => {
                    self.advance();
                }
                Token::RParen => {
                    self.advance();
                    return Ok(args);
                }
                Token::Eof => return Err("parêntese ')' ausente".into()),
                _ => return Err("esperava ',' ou ')' entre argumentos".into()),
            }
        }
    }
}

fn arity_error(name: &str, expected: &str, got: usize) -> String {
    format!("função '{name}' espera {expected} argumento(s), recebeu {got}")
}

fn positive_log(x: f64, name: &str) -> Result<f64, String> {
    if x <= 0.0 {
        return Err("logaritmo exige valor positivo".into());
    }
    Ok(if name == "ln" { x.ln() } else { x.log10() })
}

fn apply_function(name: &str, args: &[f64]) -> Result<f64, String> {
    match name {
        "min" | "max" => {
            if args.len() < 2 {
                return Err(arity_error(name, "ao menos 2", args.len()));
            }
            let mut result = args[0];
            for value in &args[1..] {
                result = if name == "min" {
                    result.min(*value)
                } else {
                    result.max(*value)
                };
            }
            Ok(result)
        }
        "sqrt" | "cbrt" | "abs" | "round" | "floor" | "ceil" | "ln" | "log" | "log10" | "sin"
        | "cos" | "tan" => {
            if args.len() != 1 {
                return Err(arity_error(name, "1", args.len()));
            }
            let x = args[0];
            match name {
                "sqrt" if x < 0.0 => Err("raiz quadrada exige valor não negativo".into()),
                "sqrt" => Ok(x.sqrt()),
                "cbrt" => Ok(x.cbrt()),
                "abs" => Ok(x.abs()),
                "round" => Ok(x.round()),
                "floor" => Ok(x.floor()),
                "ceil" => Ok(x.ceil()),
                "ln" | "log" | "log10" => positive_log(x, name),
                "sin" => Ok(x.sin()),
                "cos" => Ok(x.cos()),
                "tan" => Ok(x.tan()),
                _ => unreachable!(),
            }
        }
        other => Err(format!("função desconhecida '{other}'")),
    }
}
