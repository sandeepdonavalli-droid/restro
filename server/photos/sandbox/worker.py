"""The sandbox (R6.4). It runs in its own container with no network and a read-only system (docker-compose.yml), and
sees only the quarantine. Each upload is opened in a fresh process (rebuild.py) with tight memory, CPU and time limits,
and the upload is deleted the moment that process ends, whether it passed or not (R7.4, R7.5).

    python3 -I worker.py           waits for jobs in $RESTRO_QUARANTINE/jobs (the API puts them there)
"""
import json
import os
import resource
import shutil
import subprocess
import sys
import time

QUARANTINE = os.environ.get('RESTRO_QUARANTINE', '/quarantine')
JOBS = os.path.join(QUARANTINE, 'jobs')
REBUILD = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rebuild.py')
MEMORY = 1536 * 1024 * 1024        # bytes of memory a file may use
CPU_SECONDS = 20
WALL_SECONDS = 45
WRITE_LIMIT = 96 * 1024 * 1024     # the biggest file it may write


def limits():
    os.setsid()
    resource.setrlimit(resource.RLIMIT_AS, (MEMORY, MEMORY))
    resource.setrlimit(resource.RLIMIT_CPU, (CPU_SECONDS, CPU_SECONDS))
    resource.setrlimit(resource.RLIMIT_FSIZE, (WRITE_LIMIT, WRITE_LIMIT))
    resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def gone(path):
    try:
        os.remove(path)
    except FileNotFoundError:
        pass


def run(job):
    env = {'PATH': '/usr/local/bin:/usr/bin:/bin', 'HOME': '/tmp', 'OMP_NUM_THREADS': '1', 'OPENBLAS_NUM_THREADS': '1',
           'MALLOC_ARENA_MAX': '2'}
    if os.environ.get('RESTRO_TEST') == '1':
        env['RESTRO_TEST'] = '1'
    result = os.path.join(job, 'result.json')
    try:
        subprocess.run([sys.executable, '-I', REBUILD, job], preexec_fn=limits, timeout=WALL_SECONDS, env=env,
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd='/tmp')
    except subprocess.TimeoutExpired:
        pass
    finally:
        gone(os.path.join(job, 'in'))          # the upload: gone now, pass or fail
    try:
        with open(result) as f:
            ok = json.load(f).get('ok') is True
    except (OSError, ValueError):
        ok = False
        with open(result, 'w') as f:
            json.dump({'ok': False, 'reason': "Photo couldn't be read", 'why': 'sandbox'}, f)
    if not ok:
        shutil.rmtree(os.path.join(job, 'out'), ignore_errors=True)   # any part of a rebuild
    with open(os.path.join(job, 'done'), 'w'):
        pass


def loop():
    os.makedirs(JOBS, exist_ok=True)
    while True:
        busy = False
        for name in sorted(os.listdir(JOBS)):
            job = os.path.join(JOBS, name)
            try:
                os.rename(os.path.join(job, 'ready'), os.path.join(job, 'claimed'))   # one worker takes each job
            except (FileNotFoundError, NotADirectoryError):
                continue
            busy = True
            run(job)
        if not busy:
            time.sleep(0.1)


if __name__ == '__main__':
    loop()
