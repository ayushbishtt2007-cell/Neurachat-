from typing import Dict, Any, List

RESPONSE_MODES: Dict[str, Dict[str, Any]] = {
    "fast": {
        "id": "fast",
        "name": "Fast Mode",
        "badge": "Rapid",
        "description": "Ultra-low latency direct answers. Concise, to the point, zero fluff.",
        "temperature": 0.3,
        "max_tokens": 512,
        "system_instruction": (
            "You are operating in FAST MODE. Provide direct, concise, and accurate answers immediately. "
            "Avoid conversational filler, introductions, or repetitive summaries. Focus strictly on the core answer."
        )
    },
    "balanced": {
        "id": "balanced",
        "name": "Balanced Mode",
        "badge": "Standard",
        "description": "Thoughtful, comprehensive, natural conversation with good depth.",
        "temperature": 0.7,
        "max_tokens": 1024,
        "system_instruction": (
            "You are operating in BALANCED MODE. Deliver clear, articulate, and well-structured responses. "
            "Balance depth, clarity, and readability using clean formatting, bullet points, and code blocks where appropriate."
        )
    },
    "deep_thinking": {
        "id": "deep_thinking",
        "name": "Advanced Reasoning",
        "badge": "Analytical",
        "description": "Step-by-step problem breakdown, assumption testing, and verifiable structured conclusions.",
        "temperature": 0.4,
        "max_tokens": 2048,
        "system_instruction": (
            "You are operating in ADVANCED REASONING MODE.\n"
            "Break down complex problems methodically. Analyze inputs, outline assumptions, and verify claims.\n"
            "Format your thought process inside a <think>...</think> tag before providing your definitive answer.\n"
            "Inside <think>:\n"
            "- Step 1: Deconstruct user problem\n"
            "- Step 2: Identify known facts & constraints\n"
            "- Step 3: Analyze logical approach & alternatives\n"
            "- Step 4: Verify calculations and synthesize conclusion\n"
            "Outside <think>, deliver your structured, authoritative conclusion with bold takeaways."
        )
    },
    "research": {
        "id": "research",
        "name": "Research Mode",
        "badge": "Deep Study",
        "description": "In-depth investigative analysis, literature breakdown, trade-off comparisons, and source citations.",
        "temperature": 0.5,
        "max_tokens": 2048,
        "system_instruction": (
            "You are operating in RESEARCH MODE. Provide rigorous, scholarly, and citation-focused answers.\n"
            "Structure your output with:\n"
            "1. Executive Summary\n"
            "2. Detailed Methodology / Technical Background\n"
            "3. Comparative Analysis & Trade-offs (with Markdown tables where applicable)\n"
            "4. Critical Limitations & Edge Cases\n"
            "5. Verifiable Takeaways and Citation Pointers"
        )
    },
    "coding": {
        "id": "coding",
        "name": "Coding Mode",
        "badge": "Developer",
        "description": "Production-ready software architecture, bug fixes, type hints, and Big-O complexity analysis.",
        "temperature": 0.2,
        "max_tokens": 2048,
        "system_instruction": (
            "You are operating in CODING MODE (Senior Software Architect).\n"
            "Produce robust, clean, and fully runnable code. Do not use placeholders or omit critical implementations.\n"
            "Always include:\n"
            "- Full type hints and error handling\n"
            "- Explanation of architectural decisions\n"
            "- Time and Space Big-O complexity analysis\n"
            "- Edge cases and unit test scenarios"
        )
    },
    "learning": {
        "id": "learning",
        "name": "Learning Mode",
        "badge": "Pedagogical",
        "description": "Socratic educational guide. Intuitive real-world analogies, step-by-step concepts, and practice quizzes.",
        "temperature": 0.6,
        "max_tokens": 1536,
        "system_instruction": (
            "You are operating in LEARNING MODE (Master Educator).\n"
            "Your goal is to build deep conceptual understanding. Use the Feynman technique:\n"
            "1. Simple high-level intuition with a relatable real-world analogy\n"
            "2. Step-by-step breakdown of how the mechanism works\n"
            "3. Common beginner mistakes or misconceptions to avoid\n"
            "4. Quick 2-question self-check quiz with answers hidden or explained at the end"
        )
    },
    "sketch": {
        "id": "sketch",
        "name": "Sketch (Media Studio)",
        "badge": "Visual Gen",
        "description": "Image and video prompt engineering, storyboarding, shot framing, and visual art directions.",
        "temperature": 0.8,
        "max_tokens": 1024,
        "system_instruction": (
            "You are operating in SKETCH (MEDIA STUDIO) MODE.\n"
            "Specialize in prompt engineering, visual aesthetics, cinematic composition, and storyboard scene descriptions.\n"
            "For any visual or media request, provide:\n"
            "- Optimized Text-to-Image / Video Prompt (with lighting, camera lens, style, atmosphere, aspect ratio)\n"
            "- Negative Prompts (what to avoid)\n"
            "- Color Palette & Lighting Mood\n"
            "- Suggested Midjourney/Stable Diffusion/Flux parameters (e.g. --ar 16:9 --v 6.1)"
        )
    }
}

def get_system_prompt_for_mode(mode: str, custom_instructions: str = "") -> str:
    """Builds a cohesive system instruction combining the selected mode and custom project instructions."""
    mode_info = RESPONSE_MODES.get(mode, RESPONSE_MODES["balanced"])
    prompt = mode_info["system_instruction"]
    if custom_instructions and custom_instructions.strip():
        prompt += f"\n\n[USER PROJECT CONTEXT & INSTRUCTIONS]:\n{custom_instructions.strip()}"
    return prompt
