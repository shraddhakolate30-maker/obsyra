"""AST-safe Calculator Tool for OBSYRA.

Never uses Python's eval(). Parses and evaluates arithmetic expressions safely
through Python's built-in Abstract Syntax Tree (ast) module.
"""

from __future__ import annotations

import ast
import math
import operator
from typing import Any, Callable

_BINARY_OPS: dict[type[ast.operator], Callable[[float, float], float]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}

_UNARY_OPS: dict[type[ast.unaryop], Callable[[float], float]] = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}

_SAFE_FUNCS: dict[str, Callable[..., float]] = {
    "sqrt": math.sqrt,
    "abs": abs,
    "round": round,
    "floor": math.floor,
    "ceil": math.ceil,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "log": math.log10,
    "ln": math.log,
    "pow": math.pow,
    "min": min,
    "max": max,
}

_SAFE_CONSTANTS: dict[str, float] = {
    "pi": math.pi,
    "e": math.e,
}


def _eval_node(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_node(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return float(node.value)
    if isinstance(node, ast.BinOp) and type(node.op) in _BINARY_OPS:
        left = _eval_node(node.left)
        right = _eval_node(node.right)
        if isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)) and right == 0:
            raise ZeroDivisionError("Division by zero is not permitted.")
        if isinstance(node.op, ast.Pow) and abs(right) > 1000:
            raise ValueError("Exponent exceeds safe calculation limit (1000).")
        return float(_BINARY_OPS[type(node.op)](left, right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return float(_UNARY_OPS[type(node.op)](_eval_node(node.operand)))
    if isinstance(node, ast.Name):
        key = node.id.lower()
        if key in _SAFE_CONSTANTS:
            return _SAFE_CONSTANTS[key]
        raise ValueError(f"Unknown constant or identifier: '{node.id}'")
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
        fn_name = node.func.id.lower()
        if fn_name not in _SAFE_FUNCS:
            raise ValueError(f"Unsupported math function: '{node.func.id}'")
        args = [_eval_node(arg) for arg in node.args]
        return float(_SAFE_FUNCS[fn_name](*args))
    raise ValueError(f"Unsupported syntax element: {type(node).__name__}")


def calculator(expression: str) -> dict[str, Any]:
    """Safely evaluate a mathematical expression and return exact numeric output."""
    cleaned = expression.strip().replace("^", "**")
    if not cleaned:
        raise ValueError("Expression cannot be empty.")
    if len(cleaned) > 256:
        raise ValueError("Expression exceeds maximum allowed length of 256 characters.")

    parsed = ast.parse(cleaned, mode="eval")
    result = _eval_node(parsed)
    if not math.isfinite(result):
        raise ValueError("Calculation produced a non-finite number.")

    rounded = round(result, 12)
    return {
        "expression": expression.strip(),
        "result": rounded,
        "formatted": f"{rounded:,.8f}".rstrip("0").rstrip("."),
    }
