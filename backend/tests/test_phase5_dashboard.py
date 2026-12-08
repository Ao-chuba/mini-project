from datetime import date, datetime, timedelta, timezone


def _register_user(client, email: str, password: str = "password123") -> dict[str, str]:
    res = client.post("/auth/register", json={"email": email, "password": password})
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_dashboard_day_and_week_calculations(client):
    headers = _register_user(client, "dash@example.com")

    # Incomplete profile still works, leaving expenditure/balance as None
    empty_dash = client.get("/dashboard?range=day", headers=headers)
    assert empty_dash.status_code == 200
    assert empty_dash.json()["profile_complete"] is False
    assert empty_dash.json()["totals"]["total_expenditure_kcal"] is None
    assert empty_dash.json()["is_estimate"] is True

    # Complete profile: 25yo male, 175cm, 70kg -> BMR = 1673.75, BMR*1.2 = 2008.5
    client.put(
        "/profile",
        headers=headers,
        json={
            "age": 25,
            "sex": "male",
            "height_cm": 175.0,
            "weight_kg": 70.0,
            "calorie_goal": 2200.0,
        },
    )

    today = date(2026, 12, 7)
    yesterday = today - timedelta(days=1)

    pizza = client.get("/foods?q=Pizza").json()[0]  # 266 kcal / 100g
    # Log 200g pizza today -> 532 kcal
    client.post(
        "/meals",
        headers=headers,
        json={
            "food_id": pizza["id"],
            "grams": 200.0,
            "eaten_at": datetime(2026, 12, 7, 12, 30, tzinfo=timezone.utc).isoformat(),
        },
    )
    # Log 100g pizza yesterday -> 266 kcal
    client.post(
        "/meals",
        headers=headers,
        json={
            "food_id": pizza["id"],
            "grams": 100.0,
            "eaten_at": datetime(2026, 12, 6, 19, 0, tzinfo=timezone.utc).isoformat(),
        },
    )

    # Log 30 min running today -> (8.0 - 1) * 3.5 * 70 / 200 * 30 = 257.25 kcal
    client.post(
        "/activities",
        headers=headers,
        json={
            "type": "running",
            "minutes": 30,
            "done_at": datetime(2026, 12, 7, 7, 0, tzinfo=timezone.utc).isoformat(),
        },
    )

    # Day dashboard
    day_res = client.get(
        f"/dashboard?range=day&anchor_date={today.isoformat()}", headers=headers
    )
    assert day_res.status_code == 200
    day_data = day_res.json()
    assert day_data["profile_complete"] is True
    assert day_data["bmr_kcal"] == 1673.75
    assert len(day_data["daily"]) == 1
    assert day_data["totals"]["intake_kcal"] == 532.0
    assert day_data["totals"]["activity_kcal"] == 257.25
    assert day_data["totals"]["resting_expenditure_kcal"] == 2008.5
    assert day_data["totals"]["total_expenditure_kcal"] == 2265.75
    assert day_data["totals"]["energy_balance_kcal"] == round(532.0 - 2265.75, 2)

    # Week dashboard
    week_res = client.get(
        f"/dashboard?range=week&anchor_date={today.isoformat()}", headers=headers
    )
    assert week_res.status_code == 200
    week_data = week_res.json()
    assert len(week_data["daily"]) == 7
    assert week_data["start_date"] == (today - timedelta(days=6)).isoformat()
    assert week_data["end_date"] == today.isoformat()
    assert week_data["totals"]["intake_kcal"] == 798.0  # 532 + 266
    assert week_data["totals"]["activity_kcal"] == 257.25
    assert week_data["totals"]["resting_expenditure_kcal"] == round(1673.75 * 1.2 * 7, 2)
    assert week_data["totals"]["meal_count"] == 2
    assert week_data["totals"]["activity_count"] == 1

    # Check yesterday point in daily list
    y_point = next(p for p in week_data["daily"] if p["date"] == yesterday.isoformat())
    assert y_point["intake_kcal"] == 266.0
    assert y_point["expenditure_kcal"] == 2008.5
