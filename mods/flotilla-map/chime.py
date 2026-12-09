"""Builds the 8-bit alert sounds in sounds/ (needs lame on PATH):
- delivered.mp3: a rising square-wave arpeggio, like an old console's item-get jingle.
- red-alert.mp3: two rising square-wave sweeps, a small klaxon.
Run: python3 chime.py"""
import math, os, struct, subprocess, wave

RATE = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
VOLUME = 0.05


def square(phase):
    return 1.0 if (phase % 1.0) < 0.5 else -1.0


def notes(spec):
    """(frequency Hz, length s) pairs, each with a click-free envelope."""
    out = []
    for freq, length in spec:
        count = int(RATE * length)
        for i in range(count):
            envelope = min(1.0, i / 120) * (1 - i / count) ** 0.6
            out.append(square(i * freq / RATE) * envelope)
    return out


def sweeps(low, high, length, gap, repeats):
    """Pitch glides from low to high, repeated with silence between."""
    out = []
    count = int(RATE * length)
    for _ in range(repeats):
        phase = 0.0
        for i in range(count):
            freq = low + (high - low) * (i / count)
            phase += freq / RATE
            envelope = min(1.0, i / 120) * min(1.0, (count - i) / 600)
            out.append(square(phase) * envelope)
        out.extend([0.0] * int(RATE * gap))
    return out


def write(name, samples):
    wav_path = os.path.join(HERE, "sounds", f"{name}.wav")
    with wave.open(wav_path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(s * VOLUME * 32767)) for s in samples))
    subprocess.run(["lame", "--quiet", "-b", "128", wav_path, os.path.join(HERE, "sounds", f"{name}.mp3")], check=True)
    os.remove(wav_path)
    print(f"wrote sounds/{name}.mp3")


# C6, E6, G6, then a held C7.
write("delivered", notes([(1046.5, 0.07), (1318.5, 0.07), (1568.0, 0.07), (2093.0, 0.28)]))
write("red-alert", sweeps(330, 660, 0.32, 0.08, 2))
