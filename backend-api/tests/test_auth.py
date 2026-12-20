"""
Authentication tests
"""
import pytest
from fastapi import status

def test_signup(client, test_user_data):
    """Test user signup"""
    response = client.post("/api/auth/signup", json=test_user_data)
    assert response.status_code in (status.HTTP_200_OK, status.HTTP_201_CREATED)
    assert "token" in response.json()
    assert "user" in response.json()

def test_signin(client, test_user_data):
    """Test user signin"""
    # First signup
    client.post("/api/auth/signup", json=test_user_data)
    
    # Then signin
    response = client.post("/api/auth/signin", json=test_user_data)
    assert response.status_code == status.HTTP_200_OK
    assert "token" in response.json()

def test_signin_invalid_credentials(client):
    """Test signin with invalid credentials"""
    response = client.post("/api/auth/signin", json={
        "email": "invalid@example.com",
        "password": "wrongpassword"
    })
    assert response.status_code == status.HTTP_401_UNAUTHORIZED

def test_get_current_user(client, test_user_data):
    """Test getting current user"""
    # Signup and get token
    signup_response = client.post("/api/auth/signup", json=test_user_data)
    token = signup_response.json()["token"]
    
    # Get current user
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"}
    )
    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert body.get("user", body).get("email") == test_user_data["email"]

