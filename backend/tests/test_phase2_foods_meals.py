def _register_user(client, email: str, password: str = "password123") -> dict[str, str]:
    res = client.post("/auth/register", json={"email": email, "password": password})
    assert res.status_code == 201
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_foods_seeded_and_searchable(client):
    # Empty query returns foods with sources
    all_foods = client.get("/foods?limit=200")
    assert all_foods.status_code == 200
    items = all_foods.json()
    assert len(items) >= 120
    assert all(item["source"] for item in items)

    # Indian food search (IFCT-sourced)
    roti_res = client.get("/foods?q=roti")
    assert roti_res.status_code == 200
    roti_items = roti_res.json()
    assert any("Roti" in item["name"] and "IFCT" in item["source"] for item in roti_items)

    # Food-101 underscore label search works
    curry_res = client.get("/foods?q=chicken_curry")
    assert curry_res.status_code == 200
    curry_items = curry_res.json()
    assert any(item["name"] == "Chicken Curry" for item in curry_items)


def test_manual_meal_logging_matches_hand_calculations(client):
    headers = _register_user(client, "mealuser@example.com")

    # Look up Paneer (IFCT 2017: 305 kcal, 18.9 P, 2.4 C, 24.8 F per 100g)
    food_res = client.get("/foods?q=Paneer")
    assert food_res.status_code == 200
    paneer = next(item for item in food_res.json() if item["name"].startswith("Paneer ("))

    grams = 150.0
    meal_res = client.post(
        "/meals",
        headers=headers,
        json={"food_id": paneer["id"], "grams": grams},
    )
    assert meal_res.status_code == 201
    meal = meal_res.json()

    # Hand calculation: value_per_100g * 150 / 100 = value * 1.5
    assert meal["grams"] == 150.0
    assert meal["kcal"] == round(paneer["kcal"] * 1.5, 2)
    assert meal["protein_g"] == round(paneer["protein_g"] * 1.5, 2)
    assert meal["carbs_g"] == round(paneer["carbs_g"] * 1.5, 2)
    assert meal["fat_g"] == round(paneer["fat_g"] * 1.5, 2)
    assert meal["food_name"] == paneer["name"]
    assert meal["food_source"] == paneer["source"]
    assert meal["is_estimate"] is True

    # Listed in user's meals
    list_res = client.get("/meals", headers=headers)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1
    assert list_res.json()[0]["id"] == meal["id"]


def test_meal_validation_and_user_isolation(client):
    headers_a = _register_user(client, "usera@example.com")
    headers_b = _register_user(client, "userb@example.com")

    food_id = client.get("/foods?q=Pizza").json()[0]["id"]

    # Unauthenticated fails
    assert client.get("/meals").status_code == 401
    assert client.post("/meals", json={"food_id": food_id, "grams": 100}).status_code == 401

    # Negative or zero grams rejected
    assert (
        client.post("/meals", headers=headers_a, json={"food_id": food_id, "grams": 0}).status_code
        == 422
    )
    assert (
        client.post(
            "/meals", headers=headers_a, json={"food_id": food_id, "grams": -50}
        ).status_code
        == 422
    )

    # Unknown food_id returns 404
    assert (
        client.post(
            "/meals", headers=headers_a, json={"food_id": 999999, "grams": 100}
        ).status_code
        == 404
    )

    # User A logs a meal
    meal_a = client.post(
        "/meals", headers=headers_a, json={"food_id": food_id, "grams": 200}
    ).json()

    # User B cannot see or delete User A's meal
    assert client.get("/meals", headers=headers_b).json() == []
    assert client.delete(f"/meals/{meal_a['id']}", headers=headers_b).status_code == 404

    # User A can delete their own meal
    assert client.delete(f"/meals/{meal_a['id']}", headers=headers_a).status_code == 204
    assert client.get("/meals", headers=headers_a).json() == []
