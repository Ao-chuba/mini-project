from functools import lru_cache
import io
import os
from typing import Any

from PIL import Image, UnidentifiedImageError

from app.config import ROOT_DIR, get_settings

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
LOW_CONFIDENCE_THRESHOLD = 0.45
FOOD101_FALLBACK_THRESHOLD = 0.65
GENERAL_FOOD_MATCH_THRESHOLD = 0.5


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


@lru_cache(maxsize=1)
def _load_general_model_bundle() -> tuple[Any, Any]:
    """Load a zero-shot image-text model for Food-101 fallback predictions."""
    os.environ.setdefault("HF_HOME", str(ROOT_DIR / ".cache" / "huggingface"))
    from transformers import CLIPModel, CLIPProcessor

    model_id = "openai/clip-vit-base-patch32"
    processor = CLIPProcessor.from_pretrained(model_id)
    model = CLIPModel.from_pretrained(model_id)
    model.eval()
    return processor, model


def predict_general(
    image: Image.Image, food_names: list[str], top_k: int = 3
) -> list[tuple[str, float]]:
    """Rank catalog foods against a low-confidence image using zero-shot CLIP."""
    import torch

    processor, model = _load_general_model_bundle()
    prompts = [f"a photo of {name.split('(', 1)[0].strip()}" for name in food_names]
    inputs = processor(text=prompts, images=image, return_tensors="pt", padding=True)
    with torch.no_grad():
        probs = torch.softmax(model(**inputs).logits_per_image, dim=-1)[0]
        k = min(top_k, len(food_names))
        top_probs, top_indices = torch.topk(probs, k=k)

    return [
        (food_names[index], round(float(probability), 4))
        for probability, index in zip(top_probs.tolist(), top_indices.tolist())
    ]


@lru_cache(maxsize=1)
def _load_item_detector() -> tuple[Any, Any, list[str]]:
    """Load a COCO detector to count separated instances of common foods."""
    from torchvision.models.detection import (
        FasterRCNN_ResNet50_FPN_V2_Weights,
        fasterrcnn_resnet50_fpn_v2,
    )

    weights = FasterRCNN_ResNet50_FPN_V2_Weights.DEFAULT
    model = fasterrcnn_resnet50_fpn_v2(weights=weights)
    model.eval()
    return weights.transforms(), model, weights.meta["categories"]


def detect_food_item_count(image: Image.Image, food_name: str) -> int | None:
    """Count clearly detected, separate instances for COCO-supported foods."""
    normalized_name = food_name.split("(", 1)[0].strip().lower()
    supported_foods = {
        "apple",
        "banana",
        "broccoli",
        "carrot",
        "hot dog",
        "orange",
        "pizza",
        "sandwich",
    }
    if normalized_name not in supported_foods:
        return None

    import torch

    transform, model, categories = _load_item_detector()
    with torch.no_grad():
        result = model([transform(image)])[0]

    count = sum(
        1
        for label, score in zip(result["labels"].tolist(), result["scores"].tolist())
        if categories[label] == normalized_name and score >= 0.25
    )
    return count or None
