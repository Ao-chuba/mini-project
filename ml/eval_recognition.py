"""Evaluate the pretrained Food-101 classifier (predict(image)) on real test photos.

Usage:
    python ml/eval_recognition.py [--samples 25]

Fetches real Food-101 validation samples via Hugging Face datasets-server API
(or reads local labeled folders under ml/test_photos/<label>/*.jpg if present)
and reports measured Top-1 and Top-3 accuracy.
"""

from __future__ import annotations

import argparse
import io
import json
import sys
from pathlib import Path

import httpx
from PIL import Image

ROOT_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings  # noqa: E402
from app.services.recognition import predict  # noqa: E402


def load_hf_food101_samples(num_samples: int) -> list[tuple[str, Image.Image]]:
    """Fetch evenly spaced real validation photos from ethz/food101 via HF datasets-server."""
    samples: list[tuple[str, Image.Image]] = []
    # Food-101 validation split has 25,250 rows sorted by class (250 images per class).
    # Stepping by 1000 samples 1 image from ~25 distinct food categories.
    step = max(250, 25000 // max(num_samples, 1))
    with httpx.Client(timeout=30.0) as client:
        for i in range(num_samples):
            offset = (i * step) % 25250
            url = (
                "https://datasets-server.huggingface.co/rows"
                f"?dataset=ethz%2Ffood101&config=default&split=validation&offset={offset}&length=1"
            )
            resp = client.get(url)
            resp.raise_for_status()
            payload = resp.json()
            features = payload["features"]
            label_names = features[1]["type"]["names"]
            row = payload["rows"][0]["row"]
            label_idx = int(row["label"])
            true_label = label_names[label_idx]
            img_url = row["image"]["src"]

            img_resp = client.get(img_url)
            img_resp.raise_for_status()
            img = Image.open(io.BytesIO(img_resp.content)).convert("RGB")
            samples.append((true_label, img))
    return samples


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate Food-101 top-1 and top-3 accuracy.")
    parser.add_argument("--samples", type=int, default=25, help="Number of real test photos.")
    args = parser.parse_args()

    settings = get_settings()
    samples = load_hf_food101_samples(args.samples)

    top1_hits = 0
    top3_hits = 0
    records = []

    for idx, (true_label, image) in enumerate(samples, start=1):
        preds = predict(image, top_k=3)
        pred_labels = [label for label, _ in preds]
        is_top1 = bool(pred_labels and pred_labels[0] == true_label)
        is_top3 = true_label in pred_labels
        top1_hits += int(is_top1)
        top3_hits += int(is_top3)
        records.append(
            {
                "index": idx,
                "true_label": true_label,
                "predictions": [{"label": l, "confidence": c} for l, c in preds],
                "top1": is_top1,
                "top3": is_top3,
            }
        )
        print(
            f"[{idx:02d}/{len(samples)}] true={true_label:<22} "
            f"pred={preds[0][0]:<22} ({preds[0][1]:.3f}) "
            f"top1={'Y' if is_top1 else 'N'} top3={'Y' if is_top3 else 'N'}"
        )

    total = len(samples)
    top1_acc = round(top1_hits / total * 100, 2) if total else 0.0
    top3_acc = round(top3_hits / total * 100, 2) if total else 0.0

    summary = {
        "model_id": settings.food_model_id,
        "dataset": "ethz/food101 (validation split sample)",
        "num_samples": total,
        "top1_hits": top1_hits,
        "top3_hits": top3_hits,
        "top1_accuracy_pct": top1_acc,
        "top3_accuracy_pct": top3_acc,
        "samples": records,
    }
    out_path = ROOT_DIR / "ml" / "eval_results.json"
    out_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("\nSummary:")
    print(f"  Model: {settings.food_model_id}")
    print(f"  Samples: {total}")
    print(f"  Top-1 accuracy: {top1_hits}/{total} ({top1_acc}%)")
    print(f"  Top-3 accuracy: {top3_hits}/{total} ({top3_acc}%)")
    print(f"  Saved to {out_path}")


if __name__ == "__main__":
    main()
