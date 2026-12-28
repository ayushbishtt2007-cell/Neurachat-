import ast
import math
import operator
from typing import Any, Dict
from app.services.tools.base import BaseTool

class SafeCalculatorVisitor(ast.NodeVisitor):
    """
    Safely traverses and evaluates an arithmetic AST without using Python's unsafe eval().
    """

    ALLOWED_OPERATORS = {
        ast.Add: operator.add,
        ast.Sub: operator.sub,
        ast.Mult: operator.mul,
        ast.Div: operator.truediv,
        ast.FloorDiv: operator.floordiv,
        ast.Mod: operator.mod,
        ast.Pow: operator.pow,
        ast.USub: operator.neg,
        ast.UAdd: operator.pos,
    }

    ALLOWED_FUNCTIONS = {
        "sqrt": math.sqrt,
        "sin": math.sin,
        "cos": math.cos,
        "tan": math.tan,
        "asin": math.asin,
        "acos": math.acos,
        "atan": math.atan,
        "log": math.log,
        "log10": math.log10,
        "log2": math.log2,
        "exp": math.exp,
        "abs": abs,
        "round": round,
        "floor": math.floor,
        "ceil": math.ceil,
        "factorial": math.factorial,
        "min": min,
        "max": max,
        "sum": sum,
        "pow": pow,
    }

    ALLOWED_CONSTANTS = {
        "pi": math.pi,
        "e": math.e,
        "tau": math.tau,
        "inf": math.inf,
    }

    def __init__(self, max_nodes: int = 100):
        self.node_count = 0
        self.max_nodes = max_nodes

    def visit(self, node: ast.AST) -> Any:
        self.node_count += 1
        if self.node_count > self.max_nodes:
            raise ValueError(f"Expression too complex: exceeds maximum {self.max_nodes} operations.")
        return super().visit(node)

    def visit_Expression(self, node: ast.Expression) -> Any:
        return self.visit(node.body)

    def visit_Constant(self, node: ast.Constant) -> Any:
        if isinstance(node.value, (int, float, complex)):
            return node.value
        raise TypeError(f"Unsupported constant type: {type(node.value).__name__}")

    def visit_UnaryOp(self, node: ast.UnaryOp) -> Any:
        op_type = type(node.op)
        if op_type in self.ALLOWED_OPERATORS:
            operand = self.visit(node.operand)
            return self.ALLOWED_OPERATORS[op_type](operand)
        raise ValueError(f"Unsupported unary operator: {op_type.__name__}")

    def visit_BinOp(self, node: ast.BinOp) -> Any:
        op_type = type(node.op)
        if op_type in self.ALLOWED_OPERATORS:
            left = self.visit(node.left)
            right = self.visit(node.right)
            if op_type in (ast.Div, ast.FloorDiv, ast.Mod) and right == 0:
                raise ZeroDivisionError("Division by zero")
            if op_type == ast.Pow and (abs(right) > 1000 or abs(left) > 10000):
                raise ValueError("Exponentiation base or power too large")
            return self.ALLOWED_OPERATORS[op_type](left, right)
        raise ValueError(f"Unsupported binary operator: {op_type.__name__}")

    def visit_Name(self, node: ast.Name) -> Any:
        if node.id in self.ALLOWED_CONSTANTS:
            return self.ALLOWED_CONSTANTS[node.id]
        if node.id in self.ALLOWED_FUNCTIONS:
            return self.ALLOWED_FUNCTIONS[node.id]
        raise ValueError(f"Unknown variable or identifier: '{node.id}'")

    def visit_Call(self, node: ast.Call) -> Any:
        func = self.visit(node.func)
        if not callable(func):
            raise TypeError(f"Expression is not callable: {func}")
        args = [self.visit(arg) for arg in node.args]
        return func(*args)

    def generic_visit(self, node: ast.AST) -> Any:
        raise ValueError(f"Disallowed expression construct: {type(node).__name__}")


class CalculatorTool(BaseTool):
    """
    Mathematical computation tool with safe AST parsing and zero unsafe code execution.
    """

    def __init__(self):
        super().__init__(
            name="calculator",
            description="Safely computes mathematical, scientific, and statistical expressions (e.g. 'sqrt(144) + 2^4', 'log10(1000) * pi', 'sin(pi/2)').",
            category="computation",
            parameters_schema={
                "type": "object",
                "properties": {
                    "expression": {
                        "type": "string",
                        "description": "The mathematical expression to evaluate, e.g. '(15 * 4) + sqrt(16)'."
                    }
                },
                "required": ["expression"]
            },
            requires_approval=False,
            source="builtin"
        )

    async def execute(self, params: Dict[str, Any]) -> Dict[str, Any]:
        raw_expr = str(params.get("expression", "")).strip()
        if not raw_expr:
            return {"error": "Missing 'expression' parameter.", "status": "error"}

        # Normalize caret to power syntax
        clean_expr = raw_expr.replace("^", "**")

        try:
            tree = ast.parse(clean_expr, mode="eval")
            visitor = SafeCalculatorVisitor()
            result = visitor.visit(tree)
            
            # Format nicely
            if isinstance(result, float) and result.is_integer():
                formatted = str(int(result))
            elif isinstance(result, float):
                formatted = f"{result:.8f}".rstrip("0").rstrip(".")
            else:
                formatted = str(result)

            return {
                "status": "success",
                "expression": raw_expr,
                "result": result,
                "formatted": formatted
            }
        except ZeroDivisionError:
            return {"status": "error", "error": "Division by zero", "expression": raw_expr}
        except Exception as e:
            return {"status": "error", "error": f"Evaluation error: {str(e)}", "expression": raw_expr}
