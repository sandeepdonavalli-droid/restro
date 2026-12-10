"""The inappropriate-content check (R6.5): nudity, violence, hateful symbols and similar. It looks at the rebuilt photo
(which the sandbox has proved looks the same as the upload), never at the uploaded file. The provider's credentials
come from the server's environment (AWS: its usual variables or the machine's role; Azure: RESTRO_AZURE_ENDPOINT and
RESTRO_AZURE_KEY), never from this repository."""
import base64
import json
import os
import urllib.request


class SafetyDown(RuntimeError):
    pass


# Amazon Rekognition's moderation labels (top level, and the older names) that reject a photo. Alcohol and tobacco
# don't: a bar's menu has them.
REKOGNITION_FLAGS = {'Explicit', 'Explicit Nudity', 'Non-Explicit Nudity of Intimate parts and Kissing', 'Violence',
                     'Visually Disturbing', 'Hate Symbols', 'Rude Gestures', 'Graphic Violence Or Gore', 'Sexual Activity'}


def rekognition(jpeg):
    try:
        import boto3  # only on a server that uses it
        client = boto3.client('rekognition')
        answer = client.detect_moderation_labels(Image={'Bytes': jpeg}, MinConfidence=60)
    except Exception as e:  # noqa: BLE001  (any failure: the photo waits, then fails; never passes unchecked)
        raise SafetyDown(str(e)) from e
    for label in answer.get('ModerationLabels', []):
        if label.get('Name') in REKOGNITION_FLAGS or label.get('ParentName') in REKOGNITION_FLAGS:
            return False
    return True


def azure(jpeg):
    endpoint, key = os.environ.get('RESTRO_AZURE_ENDPOINT', '').rstrip('/'), os.environ.get('RESTRO_AZURE_KEY', '')
    if not endpoint.startswith('https://') or not key:
        raise SafetyDown('Azure Content Safety is not set up')
    body = json.dumps({'image': {'content': base64.b64encode(jpeg).decode('ascii')}}).encode('utf-8')
    req = urllib.request.Request(f'{endpoint}/contentsafety/image:analyze?api-version=2023-10-01', data=body, method='POST',
                                 headers={'Content-Type': 'application/json', 'Ocp-Apim-Subscription-Key': key})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            answer = json.loads(res.read())
    except Exception as e:  # noqa: BLE001
        raise SafetyDown(str(e)) from e
    return all(c.get('severity', 0) < 2 for c in answer.get('categoriesAnalysis', []))


def test_check(jpeg):
    """The tests only (RESTRO_TEST=1): a photo whose four corners are magenta is "inappropriate"."""
    from io import BytesIO
    from PIL import Image
    im = Image.open(BytesIO(jpeg)).convert('RGB')
    w, h = im.size
    corners = [im.getpixel(p) for p in ((1, 1), (w - 2, 1), (1, h - 2), (w - 2, h - 2))]
    return not all(r > 200 and g < 60 and b > 200 for r, g, b in corners)


def check(provider, jpeg):
    """True when the photo may be used. SafetyDown when the check can't be done (fail closed)."""
    if provider == 'rekognition':
        return rekognition(jpeg)
    if provider == 'azure':
        return azure(jpeg)
    if provider == 'test':
        return test_check(jpeg)
    raise SafetyDown(f'no content check set up ({provider!r})')
