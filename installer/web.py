"""Gathers what a web site needs in dist/chess, and the same as dist/chess-upload.zip:  python installer/web.py"""
import glob, os, shutil
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); OUT = "dist/chess"
FILES = ["index.html", "four.html", "style.css", *(n + ".js" for n in ("rules", "fish", "scene", "figures", "wooden", "fights", "four")), *glob.glob("textures/*.jpg"), *glob.glob("engine/*")]
for f in FILES: os.makedirs(os.path.dirname(f"{OUT}/{f}"), exist_ok=True); shutil.copyfile(f, f"{OUT}/{f}")
shutil.make_archive("dist/chess-upload", "zip", "dist", "chess"); print(len(FILES), "files,", os.path.getsize("dist/chess-upload.zip") // 2**20, "MB")
