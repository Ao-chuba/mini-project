"""Download a lightweight Nutrition5k overhead RGB-D subset on D: for Phase 6.

Dataset: google-research-datasets/Nutrition5k (CC BY 4.0)
Bucket: https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset/

Usage:
    python ml/download_nutrition5k_subset.py --train-count 500 --test-count 150
"""

from __future__ import annotations

import argparse
import csv
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import httpx

BASE_URL = "https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset"
ROOT_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT_DIR / "ml" / "data" / "nutrition5k"


def download_text(client: httpx.Client, rel_path: str, dest: Path) -> str:
    if dest.exists():
        return dest.read_text(encoding="utf-8")
    resp = client.get(f"{BASE_URL}/{rel_path}")
    resp.raise_for_status()
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(resp.content)
    return resp.text


def parse_metadata(csv_files: list[Path]) -> dict[str, dict[str, float]]:
    records: dict[str, dict[str, float]] = {}
    for path in csv_files:
        for line in path.read_text(encoding="utf-8").splitlines():
            parts = line.strip().split(",")
            if len(parts) < 6:
                continue
            dish_id = parts[0].strip()
            try:
                calories = float(parts[1])
                mass = float(parts[2])
                fat = float(parts[3])
                carb = float(parts[4])
                protein = float(parts[5])
            except ValueError:
                continue
            if calories <= 0 or mass <= 0:
                continue
            records[dish_id] = {
                "dish_id": dish_id,
                "calories": calories,
                "mass": mass,
                "protein": protein,
                "carbs": carb,
                "fat": fat,
            }
    return records


def download_dish_pair(dish_id: str, out_dir: Path) -> tuple[str, int] | None:
    dish_dir = out_dir / "imagery" / dish_id
    rgb_path = dish_dir / "rgb.png"
    depth_path = dish_dir / "depth_raw.png"
    if rgb_path.exists() and depth_path.exists():
        return dish_id, rgb_path.stat().st_size + depth_path.stat().st_size

    dish_dir.mkdir(parents=True, exist_ok=True)
    total_bytes = 0
    with httpx.Client(timeout=30.0) as client:
        for fname, dest in (("rgb.png", rgb_path), ("depth_raw.png", depth_path)):
            url = f"{BASE_URL}/imagery/realsense_overhead/{dish_id}/{fname}"
            resp = client.get(url)
            if resp.status_code != 200:
                return None
            dest.write_bytes(resp.content)
            total_bytes += len(resp.content)
    return dish_id, total_bytes


def download_split(
    split_name: str,
    candidate_ids: list[str],
    metadata: dict[str, dict[str, float]],
    target_count: int,
    out_dir: Path,
    workers: int = 8,
) -> tuple[list[dict[str, float]], int]:
    valid_ids = [d.strip() for d in candidate_ids if d.strip() in metadata][:target_count]
    kept: list[dict[str, float]] = []
    total_bytes = 0

    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(download_dish_pair, dish_id, out_dir): dish_id for dish_id in valid_ids}
        for idx, fut in enumerate(as_completed(futures), start=1):
            res = fut.result()
            if res is None:
                continue
            dish_id, nbytes = res
            total_bytes += nbytes
            kept.append(metadata[dish_id])
            if idx % 50 == 0 or idx == len(valid_ids):
                print(f"[{split_name}] {idx}/{len(valid_ids)} processed ({total_bytes / (1024*1024):.1f} MB)")

    manifest_path = out_dir / f"{split_name}_manifest.csv"
    with manifest_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(
            handle, fieldnames=["dish_id", "calories", "mass", "protein", "carbs", "fat"]
        )
        writer.writeheader()
        for row in sorted(kept, key=lambda r: r["dish_id"]):
            writer.writerow(row)
    return kept, total_bytes


def main() -> None:
    parser = argparse.ArgumentParser(description="Download Nutrition5k overhead RGB-D subset.")
    parser.add_argument("--train-count", type=int, default=500)
    parser.add_argument("--test-count", type=int, default=150)
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=30.0) as client:
        download_text(client, "metadata/dish_metadata_cafe1.csv", DATA_DIR / "dish_metadata_cafe1.csv")
        download_text(client, "metadata/dish_metadata_cafe2.csv", DATA_DIR / "dish_metadata_cafe2.csv")
        train_txt = download_text(
            client, "dish_ids/splits/depth_train_ids.txt", DATA_DIR / "depth_train_ids.txt"
        )
        test_txt = download_text(
            client, "dish_ids/splits/depth_test_ids.txt", DATA_DIR / "depth_test_ids.txt"
        )

    metadata = parse_metadata(
        [DATA_DIR / "dish_metadata_cafe1.csv", DATA_DIR / "dish_metadata_cafe2.csv"]
    )
    print(f"Loaded {len(metadata)} dishes with valid nutrition labels.")

    train_rows, train_bytes = download_split(
        "train", train_txt.splitlines(), metadata, args.train_count, DATA_DIR
    )
    test_rows, test_bytes = download_split(
        "test", test_txt.splitlines(), metadata, args.test_count, DATA_DIR
    )
    total_mb = (train_bytes + test_bytes) / (1024 * 1024)
    print(
        f"Done! Train: {len(train_rows)} dishes, Test: {len(test_rows)} dishes, "
        f"Total imagery size: {total_mb:.1f} MB"
    )


if __name__ == "__main__":
    main()
