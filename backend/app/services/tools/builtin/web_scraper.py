import urllib.parse
import urllib.request
import re
import socket
import ipaddress
from typing import Any, Dict
from app.services.tools.base import BaseTool
from app.services.search.provider import CleanTextHTMLParser

class WebScraperTool(BaseTool):
    """
    Safely reads and extracts main clean content and headers from an external webpage,
    with SSRF protection against private network probing.
    """

    HEADERS = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 NeuraChat/1.0"
    }

    def __init__(self):
        super().__init__(
            name="web_scraper",
            description="Fetches, parses, and extracts clean, readable text from any public HTTP/HTTPS web page. Strips ads, scripts, and navigation clutter.",
            category="web",
            parameters_schema={
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "The full HTTP/HTTPS URL of the web page to scrape."
                    },
                    "max_chars": {
                        "type": "integer",
                        "description": "Maximum number of characters to extract (default 4000).",
                        "default": 4000
                    }
                },
                "required": ["url"]
            },
            requires_approval=False,
            source="builtin"
        )

    def _is_safe_url(self, url: str) -> bool:
        """Validates that URL is public HTTP/HTTPS and not targeting localhost/private IP ranges."""
        try:
            parsed = urllib.parse.urlparse(url)
            if parsed.scheme not in ("http", "https"):
                return False
            hostname = parsed.hostname
            if not hostname:
                return False
            if hostname.lower() in ("localhost", "127.0.0.1", "0.0.0.0", "::1"):
                return False

            # Check resolved IP
            ip_str = socket.gethostbyname(hostname)
            ip_obj = ipaddress.ip_address(ip_str)
            if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local:
                return False
            return True
        except Exception:
            return False

    async def execute(self, params: Dict[str, Any]) -> Dict[str, Any]:
        url = str(params.get("url", "")).strip()
        max_chars = int(params.get("max_chars", 4000))
        max_chars = max(500, min(10000, max_chars))

        if not url:
            return {"status": "error", "error": "Missing 'url' parameter."}

        if not self._is_safe_url(url):
            return {
                "status": "error",
                "error": "Access blocked: URL is invalid or points to a prohibited/private network address."
            }

        try:
            req = urllib.request.Request(url, headers=self.HEADERS)
            with urllib.request.urlopen(req, timeout=6.0) as resp:
                status_code = resp.status
                content_type = resp.headers.get("Content-Type", "")
                raw_bytes = resp.read(250000)  # Read at most 250KB
                html_text = raw_bytes.decode("utf-8", errors="replace")

            # Extract title
            title_match = re.search(r'<title[^>]*>(.*?)</title>', html_text, re.IGNORECASE | re.DOTALL)
            title = title_match.group(1).strip() if title_match else url

            # Parse clean text
            parser = CleanTextHTMLParser()
            parser.feed(html_text)
            clean_text = parser.get_text()

            clean_snippet = clean_text[:max_chars].strip()

            return {
                "status": "success",
                "url": url,
                "title": title,
                "content_type": content_type,
                "char_count": len(clean_snippet),
                "content": clean_snippet
            }
        except Exception as e:
            return {
                "status": "error",
                "url": url,
                "error": f"Failed to retrieve web page: {str(e)}"
            }
