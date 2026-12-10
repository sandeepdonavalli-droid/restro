# The photo server's API: the tablet's and the phone's addresses (restro_photos/app.py). Never opens an upload.
FROM python:3.12-slim
RUN useradd --uid 10001 --user-group --no-create-home restro
WORKDIR /app
COPY api/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api/restro_photos ./restro_photos
# (new volumes take these folders' owner: the server's own user, never root)
RUN mkdir -p /data /srv/photos /quarantine && chown 10001:10001 /data /srv/photos /quarantine
USER 10001
EXPOSE 8080
CMD ["uvicorn", "restro_photos.main:app", "--host", "0.0.0.0", "--port", "8080", "--proxy-headers", "--forwarded-allow-ips", "*"]
