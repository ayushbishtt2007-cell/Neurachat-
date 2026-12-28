import abc
import json
from typing import Any, Dict, List, Optional

class BaseTool(abc.ABC):
    """
    Abstract Base Class for all NeuraChat AI tools.
    Supports both built-in native Python tools and dynamically discovered Model Context Protocol (MCP) tools.
    """

    def __init__(
        self,
        name: str,
        description: str,
        category: str = "utility",
        parameters_schema: Optional[Dict[str, Any]] = None,
        requires_approval: bool = False,
        source: str = "builtin",
        mcp_server_id: Optional[str] = None
    ):
        self.name = name
        self.description = description
        self.category = category
        self.parameters_schema = parameters_schema or {
            "type": "object",
            "properties": {},
            "required": []
        }
        self.requires_approval = requires_approval
        self.source = source
        self.mcp_server_id = mcp_server_id

    @abc.abstractmethod
    async def execute(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """
        Executes the tool with the given parameters and returns a structured dictionary result.
        """
        pass

    def to_dict(self) -> Dict[str, Any]:
        """Returns JSON-serializable dictionary representation of the tool."""
        return {
            "name": self.name,
            "description": self.description,
            "category": self.category,
            "parameters_schema": self.parameters_schema,
            "requires_approval": self.requires_approval,
            "source": self.source,
            "mcp_server_id": self.mcp_server_id
        }

    def to_openai_tool(self) -> Dict[str, Any]:
        """Converts tool to standard OpenAI / Anthropic function calling schema format."""
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.parameters_schema
            }
        }
