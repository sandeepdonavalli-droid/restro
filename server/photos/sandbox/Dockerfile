# The sandbox (R6.4): opens and rebuilds each upload in a fresh process. docker-compose.yml gives it no network and a
# read-only system.
FROM python:3.12-slim
WORKDIR /sandbox
COPY sandbox/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY sandbox/worker.py sandbox/rebuild.py ./
USER 10001
CMD ["python3", "-I", "worker.py"]
