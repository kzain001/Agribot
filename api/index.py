import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
os.environ.setdefault("MODEL_URL", "https://huggingface.co/Zainkhan005/agribot-model/resolve/main/best.onnx")
# Serverless filesystem is read-only except /tmp: point model download there.
import app.main as main
from pathlib import Path
main.MODEL_DIR = Path("/tmp/agribot-models")
main.ONNX_PATH = main.MODEL_DIR / "best.onnx"
app = main.app
