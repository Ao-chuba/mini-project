import io
from PIL import Image

from app.api import meals as meals_api


def _register_user(client, email: str, password: str = "password123") -> dict[str, str]:
    res = client.post("/auth/register", json={"email": email, "password": password})
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _make_jpeg_bytes(color=(220, 120, 60)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=color).save(buf, format="JPEG")
    return buf.getvalue()


def test_recognize_returns_top3_and_saves_nothing(client, monkeypatch):
    headers = _register_user(client, "photo@example.com")

    def fake_predict(image):
        assert image.mode == "RGB"
        return [
            ("pizza", 0.72),
            ("samosa", 0.18),
            ("garlic_bread", 0.06),
        ]

    monkeypatch.setattr(meals_api, "predict", fake_predict)
    monkeypatch.setattr(
        meals_api,
        "detect_food_item_count",
        lambda image, name: 2 if image.mode == "RGB" and name == "Pizza" else None,
    )

    res = client.post(
        "/meals/recognize",
        headers=headers,
        files={"file": ("dinner.jpg", _make_jpeg_bytes(), "image/jpeg")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["saved"] is False
    assert data["is_confident"] is True
    assert data["status"] == "ok"
    assert len(data["predictions"]) == 3
    assert data["predictions"][0]["label"] == "pizza"
    assert data["predictions"][0]["food"]["name"] == "Pizza"
    assert data["predictions"][1]["food"]["name"] == "Samosa"
    assert data["item_count"] == 2
    assert data["count_source"] == "vision"
    assert data["estimated_grams"] == 400
    assert data["estimated_kcal"] == 1064

    # Recognizing saves nothing to /meals
    assert client.get("/meals", headers=headers).json() == []


def test_recognize_low_confidence_marks_not_sure(client, monkeypatch):
    headers = _register_user(client, "lowconf@example.com")

    def fake_predict(_image):
        return [
            ("fried_rice", 0.25),
            ("chicken_curry", 0.21),
            ("omelette", 0.12),
        ]

    monkeypatch.setattr(meals_api, "predict", fake_predict)
    monkeypatch.setattr(meals_api, "predict_general", lambda _image, _foods: [])

    res = client.post(
        "/meals/recognize",
        headers=headers,
        files={"file": ("biryani.jpg", _make_jpeg_bytes(), "image/jpeg")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["is_confident"] is False
    assert data["status"] == "not sure"


def test_recognize_uses_clip_for_moderate_food101_confidence(client, monkeypatch):
    headers = _register_user(client, "apples@example.com")

    monkeypatch.setattr(
        meals_api,
        "predict",
        lambda _image: [("beignets", 0.472), ("donuts", 0.211), ("pizza", 0.053)],
    )
    monkeypatch.setattr(
        meals_api,
        "predict_general",
        lambda _image, _foods: [
            ("Apple (Raw, with Skin)", 0.602),
            ("Apple Pie", 0.2192),
            ("Sambar (Lentil Vegetable Stew)", 0.0249),
        ],
    )
    monkeypatch.setattr(
        meals_api,
        "detect_food_item_count",
        lambda _image, name: 2 if name == "Apple (Raw, with Skin)" else None,
    )

    res = client.post(
        "/meals/recognize",
        headers=headers,
        files={"file": ("apples.jpg", _make_jpeg_bytes(), "image/jpeg")},
    )

    assert res.status_code == 200
    data = res.json()
    assert data["is_confident"] is True
    assert data["model_id"] == "openai/clip-vit-base-patch32"
    assert data["predictions"][0]["food"]["name"] == "Apple (Raw, with Skin)"
    assert data["item_count"] == 2
    assert data["estimated_grams"] == 364
    assert data["estimated_kcal"] == 189.3


def test_recognize_uses_general_fallback_for_food101_unknowns(client, monkeypatch):
    headers = _register_user(client, "apple@example.com")

    monkeypatch.setattr(
        meals_api,
        "predict",
        lambda _image: [("beet_salad", 0.048), ("pizza", 0.033), ("beignets", 0.03)],
    )
    monkeypatch.setattr(
        meals_api,
        "predict_general",
        lambda _image, foods: [
            ("Apple (Raw, with Skin)", 0.9283),
            ("Apple Pie", 0.0465),
            ("Idli (Steamed Rice and Urad Dal)", 0.0036),
        ]
        if "Apple (Raw, with Skin)" in foods
        else [],
    )
    monkeypatch.setattr(meals_api, "detect_food_item_count", lambda _image, _name: None)

    res = client.post(
        "/meals/recognize",
        headers=headers,
        files={"file": ("apple.jpg", _make_jpeg_bytes(), "image/jpeg")},
    )

    assert res.status_code == 200
    data = res.json()
    assert data["is_confident"] is True
    assert data["model_id"] == "openai/clip-vit-base-patch32"
    assert data["predictions"][0]["confidence"] == 0.9283
    assert data["predictions"][0]["label"] == "Apple (Raw, with Skin)"
    assert data["predictions"][0]["food"]["name"] == "Apple (Raw, with Skin)"
    assert data["item_count"] == 1
    assert data["count_source"] == "serving_default"
    assert data["estimated_grams"] == 182
    assert data["estimated_kcal"] == 94.6


def test_recognize_validates_image_type_size_and_content(client):
    headers = _register_user(client, "val@example.com")

    # Unsupported MIME type
    bad_type = client.post(
        "/meals/recognize",
        headers=headers,
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad_type.status_code == 415

    # Corrupted image bytes
    bad_bytes = client.post(
        "/meals/recognize",
        headers=headers,
        files={"file": ("fake.jpg", b"not-an-image", "image/jpeg")},
    )
    assert bad_bytes.status_code == 400

    # Oversized image (> 5 MB)
    huge = b"a" * (5 * 1024 * 1024 + 10)
    too_big = client.post(
        "/meals/recognize",
        headers=headers,
        files={"file": ("huge.jpg", huge, "image/jpeg")},
    )
    assert too_big.status_code == 413
