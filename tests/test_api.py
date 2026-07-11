from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert "medium" in response.json()["levels"]


def test_ai_move():
    response = client.post("/api/ai-move", json={
        "fen": "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
        "difficulty": "beginner",
    })
    assert response.status_code == 200
    assert response.json()["move"]
