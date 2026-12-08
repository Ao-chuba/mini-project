from functools import lru_cache
import io
import os
from typing import Any

from PIL import Image, UnidentifiedImageError

from app.config import ROOT_DIR, get_settings

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
LOW_CONFIDENCE_THRESHOLD = 0.45


class ImageValidationError(Exception):
    """Raised when an uploaded image fails type, size, or decoding checks."""

    def __init__(self, detail: str, status_code: int = 400):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def validate_and_load_image(
    file_bytes: bytes, content_type: str | None, max_size_mb: int
) -> Image.Image:
    """Validate MIME type, byte size, and decode image into RGB PIL Image."""
    normalized_type = (content_type or "").strip().lower()
    if normalized_type not in ALLOWED_IMAGE_TYPES:
        raise ImageValidationError(
            "Unsupported image type. Please upload a JPEG, PNG, or WebP image.",
            status_code=415,
        )

    if not file_bytes:
        raise ImageValidationError("Uploaded image file is empty.", status_code=400)

    max_bytes = max_size_mb * 1024 * 1024
    if len(file_bytes) > max_bytes:
        raise ImageValidationError(
            f"Image exceeds the maximum allowed size of {max_size_mb} MB.",
            status_code=413,
        )

    try:
        with Image.open(io.BytesIO(file_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(file_bytes)) as img:
            return img.convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ImageValidationError(
            "Could not decode image file. Please upload a valid photo.",
            status_code=400,
        ) from exc


@lru_cache(maxsize=1)
def _load_model_bundle(model_id: str) -> tuple[Any, Any]:
    """Lazily load and cache the Hugging Face image processor and classifier."""
    os.environ.setdefault("HF_HOME", str(ROOT_DIR / ".cache" / "huggingface"))
    from transformers import AutoImageProcessor, AutoModelForImageClassification

    processor = AutoImageProcessor.from_pretrained(model_id)
    model = AutoModelForImageClassification.from_pretrained(model_id)
    model.eval()
    return processor, model


def predict(image: Image.Image, top_k: int = 3) -> list[tuple[str, float]]:
    """
    Predict the top-k food classes for a PIL image.

    Single swappable interface: predict(image) -> [(label, confidence)].
    Uses pretrained Food-101 classifier configured via FOOD_MODEL_ID.
    """
    import torch

    settings = get_settings()
    processor, model = _load_model_bundle(settings.food_model_id)
    inputs = processor(images=image, return_tensors="pt")
    with torch.no_grad():
        outputs = model(**inputs)
        probs = torch.softmax(outputs.logits, dim=-1)[0]
        k = min(top_k, probs.shape[0])
        top_probs, top_indices = torch.topk(probs, k=k)

    id2label = model.config.id2label
    results: list[tuple[str, float]] = []
    for prob, idx in zip(top_probs.tolist(), top_indices.tolist()):
        label = str(id2label.get(idx, id2label.get(str(idx), f"class_{idx}")))
        results.append((label, round(float(prob), 4)))
    return results
