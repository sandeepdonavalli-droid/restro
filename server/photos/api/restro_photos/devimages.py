"""On a computer only (development and the tests): the rebuilt photos at their own address, with the headers Caddy
gives them on a server (Caddyfile, R8). Never used on a server.   uvicorn restro_photos.devimages:app --port 8802"""
import os
import re

from starlette.applications import Starlette
from starlette.responses import FileResponse, Response
from starlette.routing import Route

NAME = re.compile(r'^[0-9a-f]{32}-(1600|800|400|sq800|sq400|banner)\.(webp|jpg)$')
FOLDER = os.environ.get('RESTRO_PHOTOS', '/srv/photos')


async def photo(request):
    name = request.path_params['name']
    path = os.path.join(FOLDER, name)
    if not NAME.match(name) or not os.path.isfile(path):
        return Response('Not found', status_code=404, media_type='text/plain')
    return FileResponse(path, media_type='image/webp' if name.endswith('.webp') else 'image/jpeg', headers={
        'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin',
        # (Theros Update Pack 16: a page may draw the photo, the logo on the customer's e-receipt; nothing is sent back)
        'Access-Control-Allow-Origin': '*'})

app = Starlette(routes=[Route('/{name}', photo)])
