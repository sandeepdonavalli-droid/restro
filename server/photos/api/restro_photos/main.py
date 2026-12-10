"""The app for uvicorn:  uvicorn restro_photos.main:app --host 0.0.0.0 --port 8080 --proxy-headers"""
from .app import create_app

app = create_app()
