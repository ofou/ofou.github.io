#!/usr/bin/env python3
# /// script
# requires-python = ">=3.14"
# dependencies = []
# ///
"""Refresh the singles on the home page's music plate.

    uv run music.py

Writes src/music.json and the covers in src/static/images/music/, which the
build turns into the track list (deck_music() in build.py). Run it after a
release; the build itself never touches the network for this.

Two public sources, neither needing an account or a key:

- Apple's iTunes Search API lists the singles with their lengths, release
  dates, cover art and 30-second previews. Its previews allow cross-origin
  playback, which lets the ridgeline listen to them. Apple's terms allow
  previews and art only to promote the tracks in its store, so the plate
  credits Apple Music beside them.
- Spotify's oEmbed endpoint confirms that each Spotify link below still
  resolves to the right track. (Spotify's Web API needs a developer app,
  and since February 2026 one in Development Mode needs Premium; it no
  longer returns previews, popularity or top tracks either, so it would
  add nothing here.)

A new single on Apple that is missing from SINGLES stops the run: add its
city and its Spotify track ID (Share, Copy song link) and run it again.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).parent
DATA = ROOT / "src" / "music.json"
COVERS = ROOT / "src" / "static" / "images" / "music"

APPLE_ARTIST = "1600939432"
SPOTIFY_ARTIST = "5e6x7QJXOGbkDEPpEOWm1w"

# Every single is named for an airport code. The city and the Spotify
# track are set by hand; everything else comes from Apple.
SINGLES = {
    "BCN": ("Barcelona", "3dBcCHO4GzIWiXlKMEDwkJ"),
    "MAD": ("Madrid", "1wvRAazVfeOs3jIxTftNAR"),
    "PNT": ("Puerto Natales", "3lIfDGVaqbP4oPTYJMDTLv"),
    "SCL": ("Santiago", "1vzUu5KOIKMVeJK6FxtNrL"),
    "VLC": ("Valencia", "6yzn4b15yvdKu8RFfNEwTE"),
    "LAX": ("Los Angeles", "7ibPabmWP6Zp07q7umKQgK"),
    "MIA": ("Miami", "4tIWbCN0b5kGYJKLF9jLzi"),
}

COVER_PX = 96  # drawn at 2rem, so this is 3x on a 16px root


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "music-fetch/1"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def lookup(entity: str) -> list[dict]:
    q = urllib.parse.urlencode(
        {"id": APPLE_ARTIST, "entity": entity, "country": "us", "limit": 200}
    )
    rows = json.loads(get(f"https://itunes.apple.com/lookup?{q}"))["results"]
    return [r for r in rows if r.get("wrapperType") != "artist"]


def strip_tracking(url: str) -> str:
    """Apple's links carry an affiliate tag (uo=); keep only the track id."""
    parts = urllib.parse.urlsplit(url)
    query = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query) if k == "i"]
    return urllib.parse.urlunsplit(parts._replace(query=urllib.parse.urlencode(query)))


def spotify_title(track_id: str) -> str:
    url = f"https://open.spotify.com/track/{track_id}"
    q = urllib.parse.urlencode({"url": url})
    return json.loads(get(f"https://open.spotify.com/oembed?{q}"))["title"]


def write_if_changed(path: Path, data: bytes) -> bool:
    if path.exists() and path.read_bytes() == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return True


def main() -> int:
    # An album's date is the original release; a track's date in the store
    # can be the day it was re-uploaded (BCN reads 2025, not 2008).
    released = {
        a["collectionId"]: a["releaseDate"][:10] for a in lookup("album")
    }
    tracks, missing = [], []
    for s in lookup("song"):
        m = re.match(r"[A-Z]{3}\b", s["trackName"])
        if not m:
            missing.append(f"{s['trackName']!r} is not named for an airport code")
            continue
        code = m.group(0)
        if code not in SINGLES:
            missing.append(f"{code}: add its city and Spotify track ID to SINGLES")
            continue
        city, spotify_id = SINGLES[code]
        title = spotify_title(spotify_id)
        if not title.startswith(code):
            missing.append(f"{code}: Spotify track {spotify_id} is {title!r}")
            continue
        art = re.sub(
            r"/\d+x\d+bb\.jpg$", f"/{COVER_PX}x{COVER_PX}bb.jpg", s["artworkUrl100"]
        )
        cover = COVERS / f"{code.lower()}.jpg"
        if write_if_changed(cover, get(art)):
            print(f"  cover  {cover.relative_to(ROOT)}")
        tracks.append(
            {
                "code": code,
                "city": city,
                "title": s["trackName"],
                "released": released.get(s["collectionId"], s["releaseDate"][:10]),
                "ms": s["trackTimeMillis"],
                "cover": f"/static/images/music/{cover.name}",
                "preview": s["previewUrl"],
                "spotify": f"https://open.spotify.com/track/{spotify_id}",
                "apple": strip_tracking(s["trackViewUrl"]),
            }
        )
    if missing:
        print("music.py: nothing written.", *missing, sep="\n  ", file=sys.stderr)
        return 1
    tracks.sort(key=lambda t: (t["released"], t["code"]))
    data = {
        "artist": "Omar Nomad",
        "spotify": f"https://open.spotify.com/artist/{SPOTIFY_ARTIST}",
        "apple": f"https://music.apple.com/us/artist/{APPLE_ARTIST}",
        "tracks": tracks,
    }
    text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    changed = write_if_changed(DATA, text.encode("utf-8"))
    print(f"{len(tracks)} singles, {DATA.relative_to(ROOT)} {'updated' if changed else 'unchanged'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
