"""Builds the one-file installer:  python installer/build.py   (needs Windows 11, Stockfish in the stockfish folder, and Pillow for the icon the first time)"""
import os, subprocess, sys, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); OUT = os.path.join(ROOT, "dist"); os.makedirs(OUT, exist_ok=True)
CSC = os.path.join(os.environ["WINDIR"], r"Microsoft.NET\Framework64\v4.0.30319\csc.exe"); ICON = os.path.join(HERE, "chess.ico")
APP, ZIP, SETUP = (os.path.join(OUT, n) for n in ("BrycesChessSet.exe", "game.zip", "Bryces-Chess-Set-Setup.exe"))
GAME = ["index.html", "four.html", "style.css", "rules.js", "scene.js", "figures.js", "wooden.js", "fights.js", "four.js", "fish.js"]
if not os.path.exists(ICON):
    from PIL import Image, ImageDraw, ImageFont
    im = Image.new("RGBA", (256, 256)); d = ImageDraw.Draw(im); d.rounded_rectangle((4, 4, 251, 251), 44, fill="#16321f", outline="#e2b869", width=8)
    d.text((128, 122), "\u265e", font=ImageFont.truetype("seguisym.ttf", 210), fill="#e2b869", anchor="mm"); im.save(ICON, sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
def csc(out, src, *more):
    subprocess.run([CSC, "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/codepage:65001", f"/win32icon:{ICON}", f"/win32manifest:{os.path.join(HERE, 'app.manifest')}", f"/out:{out}", *more, os.path.join(HERE, src)], check=True)
csc(APP, "App.cs", "/r:System.Web.Extensions.dll")
with zipfile.ZipFile(ZIP, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    z.write(APP, "BrycesChessSet.exe")
    for n in GAME: z.write(os.path.join(ROOT, n), "game/" + n)
    for top in ("textures", "stockfish"):              # Stockfish goes along whole, with its licence and its source, as the GPL asks
        for d, _, F in os.walk(os.path.join(ROOT, top)):
            for f in F: p = os.path.join(d, f); r = os.path.relpath(p, ROOT).replace("\\", "/"); z.write(p, "game/" + r if top == "textures" else r)
csc(SETUP, "Setup.cs", f"/resource:{ZIP},game.zip", "/r:System.IO.Compression.dll", "/r:Microsoft.CSharp.dll", "/r:System.Core.dll")
os.remove(ZIP); os.remove(APP); print(SETUP, os.path.getsize(SETUP) // 2**20, "MB")
