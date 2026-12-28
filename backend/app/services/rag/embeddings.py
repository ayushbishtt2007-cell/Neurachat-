import re
import math
import hashlib
from typing import List

class LightweightVectorEmbedding:
    """CPU-friendly, zero-RAM-overhead dense vector embedder using hashed subword projections."""

    DIMENSION = 128

    @classmethod
    def embed_text(cls, text: str) -> List[float]:
        """Generates a normalized 128-dimensional dense semantic feature vector."""
        if not text:
            return [0.0] * cls.DIMENSION

        vec = [0.0] * cls.DIMENSION
        clean_text = text.lower()
        words = re.findall(r'\b[a-zA-Z0-9_\-\.]{2,}\b', clean_text)

        # 1. Word-level features
        for idx, word in enumerate(words):
            # Positional decay for early sentence emphasis
            pos_weight = 1.0 / (1.0 + 0.05 * min(idx, 40))

            # Primary hash
            h1 = int(hashlib.md5(word.encode('utf-8')).hexdigest()[:8], 16) % cls.DIMENSION
            vec[h1] += 1.0 * pos_weight

            # Secondary hash with sign
            h2 = int(hashlib.sha1(word.encode('utf-8')).hexdigest()[:8], 16) % cls.DIMENSION
            sign = 1.0 if (h2 % 2 == 0) else -1.0
            vec[h2] += 0.5 * sign * pos_weight

        # 2. Subword character trigrams for typo resilience and morphology
        for i in range(len(clean_text) - 2):
            tri = clean_text[i:i+3]
            h_tri = int(hashlib.md5(tri.encode('utf-8')).hexdigest()[:6], 16) % cls.DIMENSION
            vec[h_tri] += 0.25

        # 3. L2 Unit Normalization (so dot product equals cosine similarity)
        norm = math.sqrt(sum(x * x for x in vec))
        if norm > 1e-9:
            return [round(x / norm, 5) for x in vec]
        return [0.0] * cls.DIMENSION

    @staticmethod
    def cosine_similarity(vec_a: List[float], vec_b: List[float]) -> float:
        """Calculates cosine similarity between two unit vectors (-1.0 to 1.0)."""
        if not vec_a or not vec_b or len(vec_a) != len(vec_b):
            return 0.0
        # For unit-normalized vectors, cosine similarity is simply the dot product
        return sum(a * b for a, b in zip(vec_a, vec_b))

embedding_service = LightweightVectorEmbedding()
