def test_health(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_register_login_and_profile_flow(client):
    # Register
    reg_res = client.post(
        "/auth/register",
        json={"email": "Alice@Example.com", "password": "securepassword123"},
    )
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert reg_data["email"] == "alice@example.com"
    assert reg_data["token_type"] == "bearer"
    assert reg_data["access_token"]

    # Duplicate email rejected
    dup_res = client.post(
        "/auth/register",
        json={"email": "alice@example.com", "password": "anotherpassword"},
    )
    assert dup_res.status_code == 409

    # Wrong password rejected
    bad_login = client.post(
        "/auth/login",
        json={"email": "alice@example.com", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    # Login succeeds
    login_res = client.post(
        "/auth/login",
        json={"email": "alice@example.com", "password": "securepassword123"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Unauthenticated profile fails
    unauth_res = client.get("/profile")
    assert unauth_res.status_code == 401

    # Initial profile is empty for optional demographic fields
    get_res = client.get("/profile", headers=headers)
    assert get_res.status_code == 200
    assert get_res.json()["email"] == "alice@example.com"
    assert get_res.json()["age"] is None

    # Update profile
    put_res = client.put(
        "/profile",
        headers=headers,
        json={
            "age": 24,
            "sex": "Female",
            "height_cm": 165.0,
            "weight_kg": 60.0,
            "calorie_goal": 1900.0,
        },
    )
    assert put_res.status_code == 200
    profile = put_res.json()
    assert profile["age"] == 24
    assert profile["sex"] == "female"
    assert profile["height_cm"] == 165.0
    assert profile["weight_kg"] == 60.0
    assert profile["calorie_goal"] == 1900.0

    # Verify persistence via GET
    get_res_after = client.get("/profile", headers=headers)
    assert get_res_after.status_code == 200
    assert get_res_after.json() == profile


def test_profile_validation_rejects_invalid_values(client):
    reg_res = client.post(
        "/auth/register",
        json={"email": "bob@example.com", "password": "password123"},
    )
    token = reg_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    bad_res = client.put(
        "/profile",
        headers=headers,
        json={
            "age": -5,
            "sex": "male",
            "height_cm": 175.0,
            "weight_kg": -70.0,
            "calorie_goal": 2200.0,
        },
    )
    assert bad_res.status_code == 422


def test_delete_profile(client):
    reg_res = client.post(
        "/auth/register",
        json={"email": "del@example.com", "password": "password123"},
    )
    token = reg_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    del_res = client.delete("/profile", headers=headers)
    assert del_res.status_code == 204

    get_res = client.get("/profile", headers=headers)
    assert get_res.status_code == 401
