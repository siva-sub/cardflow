"""Download only the CC BY 4.0 graphics annotated in tests/lica.js."""
import csv
import subprocess
from pathlib import Path

base = Path(".cache/lica")
cmd = ["hf", "download", "--type", "dataset", "lica-world/lica-dataset", "--local-dir", str(base)]
subprocess.run([*cmd, "metadata.csv"], check=True)
with (base / "metadata.csv").open() as f:
    files = [r["file_name"] for r in csv.DictReader(f) if r["category"] == "Business Cards"]
assert len(files) == 28, "The LICA sample has changed; check labels before retraining."
layouts = [name.replace("images/", "layouts/").replace(".png", ".json") for name in files]
subprocess.run([*cmd, *layouts, *files], check=True)
