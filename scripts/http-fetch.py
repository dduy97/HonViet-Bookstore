"""Portable urllib transport used when the host's Node HTTP client is refused."""
import sys
import urllib.request
request = urllib.request.Request(sys.argv[1], headers={
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'text/html,image/avif,image/webp,*/*',
    'Accept-Language': 'vi,en;q=0.9',
})
with urllib.request.urlopen(request, timeout=30) as response:
    sys.stdout.buffer.write(response.read())
