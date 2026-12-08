"""Phase 6 (optional): Two-branch RGB + Depth vs RGB-only regression on Nutrition5k.

Dataset: google-research-datasets/Nutrition5k (CC BY 4.0)
Backbone: torchvision MobileNetV3-Small (BSD-3-Clause, ImageNet-1K pretrained)

Reports absolute MAE and percentage MAE (%MAE = MAE / mean(ground_truth) * 100)
for calories, mass, protein, carbs, and fat on the held-out Nutrition5k test split.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import random
import time
from pathlib import Path

import numpy as np
from PIL import Image
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import DataLoader, Dataset
from torchvision import models

ROOT_DIR = Path(__file__).resolve().parents[1]
os.environ.setdefault("TORCH_HOME", str(ROOT_DIR / ".cache" / "torch"))

DATA_DIR = ROOT_DIR / "ml" / "data" / "nutrition5k"
CHECKPOINT_DIR = ROOT_DIR / "ml" / "checkpoints"
RESULTS_PATH = ROOT_DIR / "ml" / "phase6_results.json"

TARGETS = ["calories", "mass", "protein", "carbs", "fat"]
IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)


def set_seed(seed: int = 42) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)


class Nutrition5kRGBDDataset(Dataset):
    """Loads overhead RGB, 16-bit raw depth map (10,000 units = 1 m), and 5 targets."""

    def __init__(self, manifest_path: Path, imagery_dir: Path, image_size: int = 160):
        self.imagery_dir = imagery_dir
        self.image_size = image_size
        self.rows: list[dict] = []
        with manifest_path.open("r", encoding="utf-8", newline="") as handle:
            reader = csv.DictReader(handle)
            for row in reader:
                dish_dir = imagery_dir / row["dish_id"]
                if (dish_dir / "rgb.png").exists() and (dish_dir / "depth_raw.png").exists():
                    self.rows.append(row)

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, idx: int):
        row = self.rows[idx]
        dish_dir = self.imagery_dir / row["dish_id"]

        with Image.open(dish_dir / "rgb.png") as rgb_img:
            rgb_resized = rgb_img.convert("RGB").resize(
                (self.image_size, self.image_size), Image.Resampling.BILINEAR
            )
            rgb_arr = np.asarray(rgb_resized, dtype=np.float32).transpose(2, 0, 1) / 255.0
            rgb_arr = (rgb_arr - IMAGENET_MEAN) / IMAGENET_STD

        with Image.open(dish_dir / "depth_raw.png") as depth_img:
            raw_depth = np.asarray(depth_img, dtype=np.float32)
            depth_m = raw_depth / 10000.0
            valid = depth_m[(depth_m > 0.05) & (depth_m < 1.5)]
            if valid.size > 0:
                valid_frac = float(valid.size) / float(depth_m.size)
                mean_d = float(valid.mean())
                std_d = float(valid.std())
                span_d = float(np.percentile(valid, 95) - np.percentile(valid, 5))
            else:
                valid_frac, mean_d, std_d, span_d = 0.0, 0.0, 0.0, 0.0

            depth_norm = np.clip(depth_m, 0.0, 1.5) / 1.5
            depth_pil = Image.fromarray((depth_norm * 255.0).astype(np.uint8), mode="L")
            depth_resized = depth_pil.resize(
                (self.image_size, self.image_size), Image.Resampling.BILINEAR
            )
            depth_arr = np.asarray(depth_resized, dtype=np.float32)[None, :, :] / 255.0

        depth_stats = np.array([valid_frac, mean_d, std_d, span_d], dtype=np.float32)
        targets = np.array([float(row[t]) for t in TARGETS], dtype=np.float32)

        return (
            torch.from_numpy(rgb_arr),
            torch.from_numpy(depth_arr),
            torch.from_numpy(depth_stats),
            torch.from_numpy(targets),
        )


class RGBOnlyRegressor(nn.Module):
    """RGB-only baseline using pretrained MobileNetV3-Small encoder."""

    def __init__(self, num_targets: int = 5):
        super().__init__()
        backbone = models.mobilenet_v3_small(
            weights=models.MobileNet_V3_Small_Weights.DEFAULT
        )
        self.features = backbone.features
        self.pool = backbone.avgpool
        self.head = nn.Sequential(
            nn.Flatten(),
            nn.Linear(576, 128),
            nn.Hardswish(),
            nn.Dropout(0.2),
            nn.Linear(128, num_targets),
        )

    def forward(self, rgb: torch.Tensor, _depth: torch.Tensor, _stats: torch.Tensor) -> torch.Tensor:
        x = self.pool(self.features(rgb))
        return F.softplus(self.head(x))


class DepthBranch(nn.Module):
    """Lightweight CNN branch encoding 1-channel overhead depth maps."""

    def __init__(self, out_dim: int = 64):
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(1, 16, kernel_size=3, stride=2, padding=1),
            nn.BatchNorm2d(16),
            nn.ReLU(inplace=True),
            nn.Conv2d(16, 32, kernel_size=3, stride=2, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(inplace=True),
            nn.Conv2d(32, out_dim, kernel_size=3, stride=2, padding=1),
            nn.BatchNorm2d(out_dim),
            nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d(1),
            nn.Flatten(),
        )

    def forward(self, depth: torch.Tensor) -> torch.Tensor:
        return self.net(depth)


class RGBDTwoBranchRegressor(nn.Module):
    """Two-branch RGB + Depth fusion model."""

    def __init__(self, num_targets: int = 5):
        super().__init__()
        backbone = models.mobilenet_v3_small(
            weights=models.MobileNet_V3_Small_Weights.DEFAULT
        )
        self.rgb_features = backbone.features
        self.rgb_pool = backbone.avgpool
        self.depth_branch = DepthBranch(out_dim=64)
        self.fusion_head = nn.Sequential(
            nn.Linear(576 + 64 + 4, 128),
            nn.Hardswish(),
            nn.Dropout(0.2),
            nn.Linear(128, num_targets),
        )

    def forward(self, rgb: torch.Tensor, depth: torch.Tensor, stats: torch.Tensor) -> torch.Tensor:
        rgb_emb = torch.flatten(self.rgb_pool(self.rgb_features(rgb)), 1)
        depth_emb = self.depth_branch(depth)
        fused = torch.cat([rgb_emb, depth_emb, stats], dim=1)
        return F.softplus(self.fusion_head(fused))


def evaluate_model(
    model: nn.Module, loader: DataLoader, device: torch.device
) -> dict[str, dict[str, float]]:
    model.eval()
    preds_all: list[np.ndarray] = []
    targets_all: list[np.ndarray] = []
    with torch.no_grad():
        for rgb, depth, stats, targets in loader:
            out = model(rgb.to(device), depth.to(device), stats.to(device)).cpu().numpy()
            preds_all.append(out)
            targets_all.append(targets.numpy())

    preds = np.concatenate(preds_all, axis=0)
    truth = np.concatenate(targets_all, axis=0)

    metrics: dict[str, dict[str, float]] = {}
    for idx, name in enumerate(TARGETS):
        mae = float(np.mean(np.abs(preds[:, idx] - truth[:, idx])))
        mean_gt = float(np.mean(truth[:, idx]))
        pct_mae = (mae / mean_gt * 100.0) if mean_gt > 0 else 0.0
        metrics[name] = {
            "mae": round(mae, 2),
            "mean_gt": round(mean_gt, 2),
            "pct_mae": round(pct_mae, 2),
        }
    return metrics


def train_and_evaluate(
    name: str,
    model: nn.Module,
    train_loader: DataLoader,
    test_loader: DataLoader,
    target_scale: torch.Tensor,
    epochs: int,
    lr: float,
    device: torch.device,
) -> dict:
    model = model.to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs)
    criterion = nn.SmoothL1Loss()

    start = time.time()
    for epoch in range(1, epochs + 1):
        model.train()
        running_loss = 0.0
        for rgb, depth, stats, targets in train_loader:
            rgb = rgb.to(device)
            depth = depth.to(device)
            stats = stats.to(device)
            targets = targets.to(device)

            optimizer.zero_grad()
            preds = model(rgb, depth, stats)
            loss = criterion(preds / target_scale, targets / target_scale)
            loss.backward()
            optimizer.step()
            running_loss += loss.item() * targets.size(0)
        scheduler.step()
        avg_loss = running_loss / len(train_loader.dataset)
        if epoch == 1 or epoch % 3 == 0 or epoch == epochs:
            print(f"[{name}] epoch {epoch:02d}/{epochs} loss={avg_loss:.4f}")

    elapsed = round(time.time() - start, 1)
    metrics = evaluate_model(model, test_loader, device)

    CHECKPOINT_DIR.mkdir(parents=True, exist_ok=True)
    ckpt_path = CHECKPOINT_DIR / f"{name}.pt"
    torch.save(model.state_dict(), ckpt_path)

    return {
        "model": name,
        "train_seconds": elapsed,
        "checkpoint": str(ckpt_path.relative_to(ROOT_DIR)).replace("\\", "/"),
        "metrics": metrics,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Phase 6 RGB vs RGB+D comparison.")
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--image-size", type=int, default=160)
    args = parser.parse_args()

    set_seed(42)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Using device: {device}")

    train_ds = Nutrition5kRGBDDataset(
        DATA_DIR / "train_manifest.csv", DATA_DIR / "imagery", image_size=args.image_size
    )
    test_ds = Nutrition5kRGBDDataset(
        DATA_DIR / "test_manifest.csv", DATA_DIR / "imagery", image_size=args.image_size
    )
    if len(train_ds) == 0 or len(test_ds) == 0:
        raise RuntimeError("Nutrition5k manifests are empty. Run download_nutrition5k_subset.py first.")

    # Compute target mean on train split for balanced multi-task regression loss
    train_targets = np.array([[float(r[t]) for t in TARGETS] for r in train_ds.rows], dtype=np.float32)
    target_scale = torch.from_numpy(np.maximum(train_targets.mean(axis=0), 1.0)).to(device)

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, num_workers=0)
    test_loader = DataLoader(test_ds, batch_size=args.batch_size, shuffle=False, num_workers=0)

    print(f"Train dishes: {len(train_ds)}, Test dishes: {len(test_ds)}")

    set_seed(42)
    rgb_res = train_and_evaluate(
        "rgb_only_baseline",
        RGBOnlyRegressor(),
        train_loader,
        test_loader,
        target_scale,
        epochs=args.epochs,
        lr=args.lr,
        device=device,
    )

    set_seed(42)
    rgbd_res = train_and_evaluate(
        "rgbd_two_branch",
        RGBDTwoBranchRegressor(),
        train_loader,
        test_loader,
        target_scale,
        epochs=args.epochs,
        lr=args.lr,
        device=device,
    )

    summary = {
        "dataset": "google-research-datasets/Nutrition5k (overhead RGB-D subset, CC BY 4.0)",
        "backbone": "torchvision MobileNetV3-Small (BSD-3-Clause)",
        "device": str(device),
        "train_samples": len(train_ds),
        "test_samples": len(test_ds),
        "epochs": args.epochs,
        "image_size": args.image_size,
        "rgb_only_baseline": rgb_res,
        "rgbd_two_branch": rgbd_res,
    }
    RESULTS_PATH.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("\n=== Phase 6 Test Results (%MAE) ===")
    print(f"{'Target':<10} | {'RGB-only %MAE':>14} | {'RGB+Depth %MAE':>15}")
    print("-" * 46)
    for t in TARGETS:
        r_pct = rgb_res["metrics"][t]["pct_mae"]
        d_pct = rgbd_res["metrics"][t]["pct_mae"]
        print(f"{t:<10} | {r_pct:>13.2f}% | {d_pct:>14.2f}%")
    print(f"\nSaved full results to {RESULTS_PATH}")


if __name__ == "__main__":
    main()
