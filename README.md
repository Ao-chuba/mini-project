# Integrated AI Framework for Dietary Intake Estimation and Physical Activity Tracking (NutriTrack AI)

A healthcare mini-project web application that estimates dietary intake from food photos or manual search, tracks physical activity using Compendium MET values, and presents daily and weekly energy balance on a unified responsive dashboard.

> **Disclaimer:** **All nutrition, portion, BMR, and activity burn values are estimates only — not medical advice.** This application is for educational and personal tracking use only and does not provide medical diagnosis or prescribed diet plans.

---

## Research Basis

| Role | Reference | Used for |
| :--- | :--- | :--- |
| Base paper | Kwan et al., *"Nutrition Estimation for Dietary Management: A Transformer Approach with Depth Sensing"* (NuNet), [arXiv:2406.01938](https://arxiv.org/abs/2406.01938) | Inspiration for transformer-based dietary intake estimation (and optional Phase 6 RGB-D experiment) |
| Supporting | He et al., *"Long-Tailed Continual Learning for Visual Food Recognition"* | Background on class imbalance and adding new food categories (future work) |
| Supporting | Chotwanvirat et al. (2024), scoping review of AI image-based dietary assessment, JMIR | Background and limitations |

> **Note on NuNet accuracy:** NuNet's reported 15.65% error belongs strictly to the paper's experiments on Nutrition5k and is **not** this application's accuracy.

---

## Architecture & Tech Stack

```text
React + Vite + Tailwind + Recharts  -->  FastAPI + Pydantic  -->  Food Recognition (nateraw/food + CLIP fallback)
                                                              -->  Nutrition Lookup (foods.csv)
                                                              -->  Activity & BMR Engine (activities.csv)
                                                              -->  SQLite + SQLAlchemy
```

- **Frontend:** React 18, Vite, Tailwind CSS v4, Recharts, Lucide icons, Vitest + Testing Library
- **Backend:** Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2, SQLite, PyJWT, bcrypt, Pillow
- **ML:** PyTorch, Hugging Face Transformers (`nateraw/food`)

### Directory Structure

```text
backend/
  app/
    api/          auth.py, profile.py, foods.py, meals.py, activities.py, dashboard.py, deps.py
    models/       user.py, food.py, meal.py, activity.py
    schemas/      auth.py, profile.py, food.py, meal.py, activity.py, dashboard.py, recognition.py
    services/     auth_service.py, nutrition.py, energy.py, recognition.py
    config.py, database.py, main.py
  data/           foods.csv, activities.csv
  tests/          test_phase1_auth_profile.py .. test_phase5_dashboard.py
frontend/
  src/
    api/          client.js
    components/   DisclaimerBanner.jsx
    pages/        AuthPage.jsx, DashboardPage.jsx, MealsPage.jsx, ActivitiesPage.jsx, ProfilePage.jsx
    test/         App.test.jsx, setup.js
ml/
  eval_recognition.py, eval_results.json
  download_nutrition5k_subset.py, train_rgbd_experiment.py, phase6_results.json
```

---

## Models, Datasets, and Licenses

| Asset | Details | License / Attribution |
| :--- | :--- | :--- |
| `nateraw/food` | ViT-base (`google/vit-base-patch16-224-in21k`) fine-tuned on Food-101 (101 classes) | **Apache-2.0** |
| Food-101 (`ethz/food101`) | Benchmark food image dataset (101 classes) | Research / educational use (Bossard et al., ECCV 2014) |
| `backend/data/foods.csv` | 125 items covering all 101 Food-101 dishes plus 24 IFCT-sourced Indian dishes & staples | **USDA FoodData Central** (public domain) & **IFCT 2017 (ICMR-NIN)**; mixed/cooked dishes are explicitly marked as approximations in the `source` column |
| `backend/data/activities.csv` | 10 physical activities with MET values | **Compendium of Physical Activities** |
| `Nutrition5k` (`google-research-datasets/Nutrition5k`) | Overhead RGB + 16-bit depth imagery and dish nutrition metadata (Phase 6 subset: 799 train / 200 test dishes) | **CC BY 4.0** |
| `openai/clip-vit-base-patch32` | Zero-shot food-catalog fallback for low-confidence Food-101 photos | **MIT** |
| `torchvision` (`Faster R-CNN ResNet50 FPN v2`) | Counts visible instances of supported COCO food classes in meal photos | **BSD-3-Clause** |
| `torchvision` (`MobileNetV3-Small`) | ImageNet-1K RGB encoder used in Phase 6 experiment | **BSD-3-Clause** |

---

## Calculations

- **Nutrient scaling:** `nutrient = value_per_100g * grams / 100`
- **Photo portion estimate:** `estimated_grams = detected_or_assumed_item_count * catalog_default_serving_g`; calories and macros scale from catalog values per 100 g. Item count and grams are editable before logging.
- **BMR (Mifflin-St Jeor):**
  - Male: `10 * weight_kg + 6.25 * height_cm - 5 * age + 5`
  - Female: `10 * weight_kg + 6.25 * height_cm - 5 * age - 161`
- **Activity energy (`MET - 1` avoids double-counting resting energy):**
  - `activity_kcal = (MET - 1) * 3.5 * weight_kg / 200 * minutes`
- **Daily expenditure:**
  - `daily_expenditure = BMR * 1.2 + sum(activity_kcal)`
- **Energy balance:**
  - `energy_balance = intake_kcal - daily_expenditure`

---

## Food Recognition Evaluation (Measured)

The `predict(image) -> [(label, confidence)]` interface in `backend/app/services/recognition.py` uses `nateraw/food` for Food-101 dishes. When its top-1 score is below `0.65`, the API also checks zero-shot CLIP against the nutrition catalog, including items such as apples that Food-101 does not include. A strong catalog match can replace a misleading Food-101 label; otherwise borderline Food-101 predictions require confirmation. CLIP scores are relative matches across catalog foods, not calibrated probabilities.

Measured on **25 real validation photos** sampled across 25 distinct classes of `ethz/food101` (`validation` split) using `ml/eval_recognition.py`:

- **Model:** `nateraw/food`
- **Sample size:** 25 photos (25 classes)
- **Top-1 accuracy:** **23 / 25 (92.0%)**
- **Top-3 accuracy:** **25 / 25 (100.0%)**

Full per-image results are saved in [ml/eval_results.json](ml/eval_results.json).

---

## Optional Phase 6: RGB-D Experiment (Nutrition5k)

To explore depth-assisted nutrition regression (without integrating fake depth into ordinary 2D photo uploads), we downloaded a **564.1 MB** overhead RGB-D subset of **Nutrition5k** (`799` training dishes, `200` held-out test dishes) using [ml/download_nutrition5k_subset.py](ml/download_nutrition5k_subset.py) and trained two models for `12` epochs on CPU (`image_size=160`) via [ml/train_rgbd_experiment.py](ml/train_rgbd_experiment.py):

1. **RGB-only Baseline:** Pretrained `MobileNetV3-Small` encoder + regression head predicting `[calories, mass, protein, carbs, fat]`.
2. **Two-branch RGB + Depth Model:** Pretrained `MobileNetV3-Small` RGB branch + 3-layer CNN depth branch (16-bit `depth_raw.png` scaled in meters + 4 depth summary statistics) fused into a shared MLP head.

### Measured Test Results (200 Nutrition5k Test Dishes)

Percentage Mean Absolute Error (`%MAE = MAE / mean(ground_truth) * 100%`):

| Target | Mean GT | RGB-only MAE | RGB-only %MAE | RGB+Depth MAE | RGB+Depth %MAE |
| :--- | ---: | ---: | ---: | ---: | ---: |
| Calories (kcal) | 241.45 | 86.85 | 35.97% | 85.95 | **35.60%** |
| Mass (g) | 190.09 | 59.10 | 31.09% | 57.96 | **30.49%** |
| Protein (g) | 17.62 | 7.96 | **45.20%** | 8.59 | 48.78% |
| Carbs (g) | 19.00 | 9.02 | **47.47%** | 10.60 | 55.77% |
| Fat (g) | 11.54 | 5.75 | **49.83%** | 5.87 | 50.88% |

Full metrics are saved in [ml/phase6_results.json](ml/phase6_results.json).

**Honest observations:**
- On this lightweight CPU subset (799 train dishes, 12 epochs), adding the raw depth branch slightly reduced error on **mass** (`31.09% -> 30.49%`) and **calories** (`35.97% -> 35.60%`), which physically correlate with volume/portion height, while the small RGB-only model performed slightly better on **protein, carbs, and fat**, where visual texture/ingredient cues dominate and the extra fusion parameters slightly overfit on 799 samples.
- Ordinary user photo uploads in the web app have no depth channel; therefore, Phase 6 remains an offline experiment and the core web app continues to use `nateraw/food` + user-confirmed portion grams.

---

## Setup & Running Locally

### 1. Environment Variables

Copy `.env.example` to `.env` at the repository root and set a strong `SECRET_KEY`:

```bash
cp .env.example .env
```

### 2. Backend

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

The frontend runs on `http://localhost:5173` and proxies `/api/*` requests to `http://127.0.0.1:8000`.

### 4. Running Tests & Evaluation

```bash
# Backend tests (Phases 1-5)
backend\.venv\Scripts\python.exe -m pytest backend\tests -v

# Frontend tests & production build
cd frontend
npm test
npm run build

# Real-photo recognition evaluation (optional, downloads 25 validation photos)
backend\.venv\Scripts\python.exe ml\eval_recognition.py --samples 25

# Phase 6 RGB-D experiment (optional, downloads ~564 MB Nutrition5k overhead subset)
backend\.venv\Scripts\python.exe ml\download_nutrition5k_subset.py --train-count 800 --test-count 200
backend\.venv\Scripts\python.exe ml\train_rgbd_experiment.py --epochs 12 --batch-size 32 --image-size 160
```

---

## Deploying (Vercel Frontend + Render Backend)

- **Frontend → Vercel** (Root Directory: `frontend`, Build Command: `npm run build`, Output Directory: `dist`, SPA rewrites in [frontend/vercel.json](frontend/vercel.json)):
  - Set environment variable `VITE_API_URL` to your Render backend URL (e.g. `https://nutritrack-ai-api.onrender.com`).
- **Backend → Render** (configured in [render.yaml](render.yaml), Root Directory: `backend`):
  - **Build:** `pip install -r requirements.txt`
  - **Start:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
  - **Env vars:** `SECRET_KEY` (generated), `FOOD_MODEL_ID=nateraw/food`, `HF_HOME=/tmp/hf_cache`, `CORS_ORIGINS=https://your-vercel-app.vercel.app`
  - **Memory note:** Loading PyTorch, `nateraw/food`, the lazy CLIP fallback, and the lazy COCO object detector can exceed 1 GB RAM, which exceeds Render's 512 MB Free tier limit during `/meals/recognize` (Render Starter / 2 GB RAM or Hugging Face Spaces CPU Basic 16 GB RAM is recommended for hosted ML inference).

---

## Known Limitations

1. **One food per image** in the core version; multi-item plates should be logged separately via manual search.
2. **Portion size (grams)** is entered/edited by the user (seeded with a default serving weight); automated depth-based mass estimation is deferred to the optional Phase 6 RGB-D experiment.
3. **Activity energy** is a MET-based estimate, not a wearable or calorimeter measurement.
4. **Photo portion estimates are approximate.** The object detector counts separate visible objects for a limited set of COCO food classes; overlapping items may be counted as one, and other foods start with one catalog serving. Weight is derived from the catalog serving size rather than measured from image depth. Review and edit the item count and grams before logging.
5. **Food-101 coverage** includes few Indian dishes (mostly `samosa` and `chicken_curry`). CLIP can rank Indian dishes from the catalog, but it has not been specifically evaluated on them; confirm predictions or use manual search for `roti`, `dal`, `idli`, `dosa`, `poha`, `paneer`, `biryani`, and similar foods.
