import pytest

from app.services.energy import (
    calculate_activity_kcal,
    calculate_bmr,
    calculate_daily_expenditure,
    calculate_energy_balance,
)


def _register_user(client, email: str, password: str = "password123") -> dict[str, str]:
    res = client.post("/auth/register", json={"email": email, "password": password})
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_bmr_and_energy_formulas_match_hand_calculations():
    # Male: 10*70 + 6.25*175 - 5*25 + 5 = 700 + 1093.75 - 125 + 5 = 1673.75
    bmr_male = calculate_bmr(weight_kg=70.0, height_cm=175.0, age=25, sex="male")
    assert bmr_male == 1673.75

    # Female: 10*60 + 6.25*165 - 5*24 - 161 = 600 + 1031.25 - 120 - 161 = 1350.25
    bmr_female = calculate_bmr(weight_kg=60.0, height_cm=165.0, age=24, sex="female")
    assert bmr_female == 1350.25

    # Activity kcal: (8.0 - 1) * 3.5 * 70 / 200 * 30 = 7 * 3.5 * 70 / 200 * 30 = 257.25
    run_kcal = calculate_activity_kcal(met=8.0, weight_kg=70.0, minutes=30.0)
    assert run_kcal == 257.25

    # MET == 1.0 (resting) yields 0 net extra kcal
    assert calculate_activity_kcal(met=1.0, weight_kg=70.0, minutes=60.0) == 0.0

    # Daily expenditure: 1673.75 * 1.2 + (257.25 + 73.5) = 2008.5 + 330.75 = 2339.25
    expenditure = calculate_daily_expenditure(bmr_male, [run_kcal, 73.5])
    assert expenditure == 2339.25

    # Energy balance: 2100 - 2339.25 = -239.25
    assert calculate_energy_balance(2100.0, expenditure) == -239.25

    with pytest.raises(ValueError):
        calculate_activity_kcal(met=0.8, weight_kg=70.0, minutes=30.0)
    with pytest.raises(ValueError):
        calculate_activity_kcal(met=3.5, weight_kg=70.0, minutes=-10.0)
    with pytest.raises(ValueError):
        calculate_bmr(weight_kg=70.0, height_cm=175.0, age=25, sex="other")


def test_activity_endpoints_and_user_isolation(client):
    types_res = client.get("/activities/types")
    assert types_res.status_code == 200
    types_data = types_res.json()
    assert any(item["type"] == "walking" and item["met"] == 3.5 for item in types_data)
    assert any(item["type"] == "running" and item["met"] == 8.0 for item in types_data)

    headers_a = _register_user(client, "runner@example.com")
    headers_b = _register_user(client, "other@example.com")

    # Cannot log activity before profile weight is set
    no_weight = client.post(
        "/activities", headers=headers_a, json={"type": "walking", "minutes": 30}
    )
    assert no_weight.status_code == 400

    # Set profile for user A
    client.put(
        "/profile",
        headers=headers_a,
        json={
            "age": 25,
            "sex": "male",
            "height_cm": 175.0,
            "weight_kg": 70.0,
            "calorie_goal": 2200.0,
        },
    )

    # Negative/zero minutes rejected
    assert (
        client.post(
            "/activities", headers=headers_a, json={"type": "walking", "minutes": 0}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/activities", headers=headers_a, json={"type": "walking", "minutes": -15}
        ).status_code
        == 422
    )

    # Log running for 30 min at 70 kg -> (8.0 - 1) * 3.5 * 70 / 200 * 30 = 257.25
    post_res = client.post(
        "/activities", headers=headers_a, json={"type": "running", "minutes": 30}
    )
    assert post_res.status_code == 201
    act = post_res.json()
    assert act["type"] == "running"
    assert act["met"] == 8.0
    assert act["kcal"] == 257.25
    assert act["is_estimate"] is True

    # User isolation
    assert client.get("/activities", headers=headers_b).json() == []
    assert client.delete(f"/activities/{act['id']}", headers=headers_b).status_code == 404

    # User A can list and delete
    assert len(client.get("/activities", headers=headers_a).json()) == 1
    assert client.delete(f"/activities/{act['id']}", headers=headers_a).status_code == 204
    assert client.get("/activities", headers=headers_a).json() == []
