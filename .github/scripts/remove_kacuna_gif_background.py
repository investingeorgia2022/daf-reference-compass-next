from pathlib import Path
from PIL import Image, ImageSequence
from rembg import new_session, remove

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "public"
TASKS = [
    # User-confirmed: this GIF shows the genie emerging from the bottle.
    ("1798654058831.gif", "kacuna-opening-transparent.gif"),
    # User-confirmed: this GIF shows the genie returning/disappearing into the bottle.
    ("1798654074744.gif", "kacuna-closing-transparent.gif"),
]

def to_transparent_palette(rgba: Image.Image) -> Image.Image:
    rgba = rgba.convert("RGBA")
    alpha = rgba.getchannel("A")
    # GIF supports binary transparency only. Keep antialiased subject pixels
    # and remove pixels with negligible foreground opacity.
    mask = alpha.point(lambda value: 255 if value >= 112 else 0)
    rgb = rgba.convert("RGB")
    indexed = rgb.quantize(colors=255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    indexed.putpalette(indexed.getpalette()[:768] + [0] * max(0, 768 - len(indexed.getpalette())))
    transparent_index = 255
    indexed.paste(transparent_index, mask=mask.point(lambda value: 255 - value))
    palette = indexed.getpalette()
    if len(palette) < 768:
        palette += [0] * (768 - len(palette))
    indexed.putpalette(palette[:768])
    return indexed

def process(source: Path, destination: Path, session) -> None:
    original = Image.open(source)
    frames = []
    durations = []
    for frame in ImageSequence.Iterator(original):
        rgba = frame.convert("RGBA")
        cleaned = remove(
            rgba,
            session=session,
            alpha_matting=True,
            alpha_matting_foreground_threshold=240,
            alpha_matting_background_threshold=10,
            alpha_matting_erode_size=8,
        ).convert("RGBA")
        frames.append(to_transparent_palette(cleaned))
        durations.append(frame.info.get("duration", original.info.get("duration", 100)))

    if not frames:
        raise RuntimeError(f"No frames found in {source}")
    frames[0].save(
        destination,
        save_all=True,
        append_images=frames[1:],
        duration=durations,
        loop=0,
        transparency=255,
        disposal=2,
        optimize=False,
    )
    check = Image.open(destination)
    if check.n_frames != len(frames):
        raise RuntimeError(f"Frame count changed for {destination}: {check.n_frames} != {len(frames)}")
    if check.info.get("transparency") is None:
        raise RuntimeError(f"Transparent palette missing in {destination}")
    print(f"{source.name}: {len(frames)} frames -> {destination.name} ({destination.stat().st_size} bytes)")

def main():
    session = new_session("u2net")
    for source_name, output_name in TASKS:
        process(ASSETS / source_name, session=session, destination=ASSETS / output_name)

if __name__ == "__main__":
    main()
