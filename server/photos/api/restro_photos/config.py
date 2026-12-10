"""Settings, from the environment only. No password, key or token is ever written in this repository (owner, standing
rule): the content check's credentials, the alert address and the addresses come from the server's environment."""
import os


class SettingsError(RuntimeError):
    pass


class Settings:
    def __init__(self, env=None):
        env = os.environ if env is None else env
        self.test = env.get('RESTRO_TEST') == '1'          # the tests only: fake scanner and content check allowed
        self.data = env.get('RESTRO_DATA', '/data')                     # the database
        self.quarantine = env.get('RESTRO_QUARANTINE', '/quarantine')   # uploads waiting for their checks (R5)
        self.photos = env.get('RESTRO_PHOTOS', '/srv/photos')           # rebuilt photos only, served by the image address
        self.app_base = env.get('RESTRO_APP_BASE', '').rstrip('/')       # https://api.‹domain›: the phone page's address
        self.image_base = env.get('RESTRO_IMAGE_BASE', '').rstrip('/')   # https://img.‹domain›: a separate address (R8.1)
        self.origins = [o.strip() for o in env.get('RESTRO_ALLOWED_ORIGINS', '').split(',') if o.strip()]  # the tablet app's
        self.safety = env.get('RESTRO_CONTENT_SAFETY', '')               # rekognition | azure (test: the tests only)
        self.clamd_host = env.get('RESTRO_CLAMD_HOST', 'clamav')
        self.clamd_port = int(env.get('RESTRO_CLAMD_PORT', '3310'))
        self.scanner = env.get('RESTRO_SCANNER', 'clamd')                # clamd (test: the tests only)
        self.alert_webhook = env.get('RESTRO_ALERT_WEBHOOK', '')         # where alerts go (R9.2), a URL; optional
        self.sandbox_wait = float(env.get('RESTRO_SANDBOX_WAIT', '60'))  # seconds to wait for the sandbox's answer
        self.internal_key = env.get('RESTRO_INTERNAL_KEY', '')            # the cloud's key to register devices (never a tablet's)
        self.check()

    def check(self):
        """Refuse to start without what the rules need (fail closed)."""
        if self.test:
            return
        if not self.app_base.startswith('https://') or not self.image_base.startswith('https://'):
            raise SettingsError('RESTRO_APP_BASE and RESTRO_IMAGE_BASE must be https:// addresses (R3.4, R8.1)')
        if self.app_base == self.image_base:
            raise SettingsError('the image address must be separate from the app address (R8.1)')
        if self.safety not in ('rekognition', 'azure'):
            raise SettingsError('RESTRO_CONTENT_SAFETY must be rekognition or azure (R6.5)')
        if self.scanner != 'clamd':
            raise SettingsError('RESTRO_SCANNER must be clamd (R6.3)')
        if len(self.internal_key) < 32:
            raise SettingsError('RESTRO_INTERNAL_KEY must be set: 32 or more random characters, the same as the cloud\'s')
