from fastapi.testclient import TestClient

from app.main import MODEL_PATH, app, health, root

client = TestClient(app)


def test_health_reports_available_trained_weights():
    result = health()
    assert result["api"] is True
    assert result["ai_model"] == ("weights_available" if MODEL_PATH.is_file() else "weights_missing")
    assert result["permanent_local_storage"] is False


def test_root_describes_fastapi_automatic_inference():
    result = root()
    assert result["name"] == "AgriBot"
    assert "YOLOv8" in result["note"]
    assert "FastAPI" in result["note"]


def test_predict_rejects_unsupported_file_type_before_inference():
    response = client.post(
        "/api/predict",
        files={"file": ("notes.txt", b"not an image", "text/plain")},
    )
    assert response.status_code == 415
    assert "Unsupported image type" in response.json()["detail"]


def test_predict_rejects_corrupt_image():
    response = client.post(
        "/api/predict",
        files={"file": ("plant.png", b"not a real image", "image/png")},
    )
    assert response.status_code == 400
    assert "could not be decoded" in response.json()["detail"]


def test_robot_upload_rejects_invalid_coordinates():
    response = client.post(
        "/api/robot/images",
        data={
            "robot_id": "robot-test",
            "latitude": "120",
            "longitude": "10",
        },
        files={"file": ("plant.jpg", b"not an image", "image/jpeg")},
    )
    assert response.status_code == 422


def test_robot_upload_rejects_unsupported_type():
    response = client.post(
        "/api/robot/images",
        data={"robot_id": "robot-test"},
        files={"file": ("notes.txt", b"text", "text/plain")},
    )
    assert response.status_code == 415


def test_unknown_result_returns_404():
    response = client.get("/api/robot/images/no-such-image")
    assert response.status_code == 404
