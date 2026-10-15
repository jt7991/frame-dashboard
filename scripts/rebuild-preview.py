#!/usr/bin/env python3
"""Rebuild only the local preview, preserving its configuration and named data volume.
Run with administrator authorization (sudo or pkexec). Keeps a stopped rollback
container and a private pre-restart data backup. Never restarts the Docker daemon.
"""
import http.client
import json
import os
from pathlib import Path
import socket
import subprocess
import time

ROOT = Path(__file__).resolve().parent.parent
NAME = 'frame-dashboard-preview'
STAMP = time.strftime('%Y%m%d-%H%M%S')
IMAGE = f'frame-dashboard-preview:holidays-{STAMP}'
BACKUP_NAME = f'{NAME}-rollback-{STAMP}'


def docker(*args):
    return subprocess.check_output(['docker', *args], text=True).strip()


class DockerConnection(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.connect('/var/run/docker.sock')


def api(method, path, data):
    conn = DockerConnection('localhost')
    conn.request(method, '/v1.47' + path, json.dumps(data), {'Content-Type': 'application/json'})
    response = conn.getresponse()
    body = response.read().decode()
    conn.close()
    if response.status >= 300:
        raise RuntimeError(f'Docker {response.status}: {body}')
    return json.loads(body) if body else None


if os.geteuid() != 0:
    raise SystemExit('Run this script with sudo or pkexec to access Docker.')
old = json.loads(docker('inspect', NAME))[0]
if old['HostConfig']['AutoRemove']:
    raise SystemExit('Refusing to replace an auto-removing container without a rollback path.')
mounts = old['Mounts']
if not any(m.get('Name') == NAME and m['Destination'] == '/pb/pb_data' for m in mounts):
    raise SystemExit('Expected persistent preview data volume not found; no changes made.')
if old['HostConfig']['NetworkMode'] not in ('default', 'bridge'):
    raise SystemExit('Unexpected preview network; refusing to change its network configuration.')
print(f'Building {IMAGE}; existing preview stays up during the build.', flush=True)
subprocess.run(['docker', 'build', '-t', IMAGE, str(ROOT)], check=True)
backup = ROOT / '.local' / f'preview-backup-{STAMP}'
backup.mkdir(mode=0o700, parents=True)
(backup / 'container.json').write_text(json.dumps(old, indent=2))
os.chmod(backup / 'container.json', 0o600)
renamed = False
created = False
try:
    docker('stop', '--time', '30', NAME)
    subprocess.run(['docker', 'cp', f'{NAME}:/pb/pb_data', str(backup / 'pb_data')], check=True)
    docker('rename', NAME, BACKUP_NAME)
    renamed = True
    # Reuse the exact runtime configuration: ports, env, restart policy, limits,
    # named mounts, logging, security settings and health check remain intact.
    config = old['Config'].copy()
    config['Image'] = IMAGE
    if config.get('Hostname') == old['Id'][:12]:
        config.pop('Hostname', None)
    config['HostConfig'] = old['HostConfig']
    api('POST', '/containers/create?name=' + NAME, config)
    created = True
    docker('start', NAME)
    for _ in range(60):
        state = json.loads(docker('inspect', NAME))[0]['State']
        if not state['Running']:
            raise RuntimeError('New preview exited during startup.')
        if state.get('Health', {}).get('Status') == 'healthy':
            print(f'Preview rebuilt and healthy. Rollback container: {BACKUP_NAME}', flush=True)
            print(f'Private data backup: {backup}', flush=True)
            print(docker('ps', '--filter', 'name=^/' + NAME + '$', '--format', '{{.Names}} {{.Status}} {{.Ports}}'))
            break
        time.sleep(2)
    else:
        raise RuntimeError('New preview did not become healthy within two minutes.')
except BaseException:
    if created:
        subprocess.run(['docker', 'rm', '-f', NAME], check=False)
    if renamed:
        subprocess.run(['docker', 'rename', BACKUP_NAME, NAME], check=False)
    subprocess.run(['docker', 'start', NAME], check=False)
    raise
