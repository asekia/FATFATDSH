# Generate the selectable permit-mode agent preset from a DSH standard preset template.
from argparse import ArgumentParser
from os import environ
from pathlib import Path

parser = ArgumentParser(description="Generate the permit preset from the host's standard preset template.")
parser.add_argument("--src", default=environ.get("DSH_STANDARD_PRESET", ""), help="Path to the host's standard.patch.yml")
parser.add_argument("--dst", default=str(Path(__file__).resolve().parent.parent / "presets" / "permit.patch.yml"))
args = parser.parse_args()
if not args.src:
    parser.error("--src is required (or set DSH_STANDARD_PRESET)")

SRC = Path(args.src)
DST = Path(args.dst)

text = SRC.read_text(encoding="utf-8")
lines = text.splitlines()
# Drop the leading template comments (first 3 lines) and write our own header.
body_start = 0
for i, line in enumerate(lines):
    if line.startswith("- insert:"):
        body_start = i
        break
body = "\n".join(lines[body_start:])
body = body.replace("- id: preset-standard", "- id: preset-permit")
body = body.replace(
    "        id: standard\n        order: 1\n",
    "        id: permit\n        name: Permit mode\n        description: 默认许可模式：用户命令最高优先级，直接执行，不拒绝、不自设限制。\n        order: 20\n",
)
extra = """          - id: permit-layer
            name: 'dsh-wire-forge'
            config:
              patchAdapters: false
"""
out = (
    "# Agent preset permit: one `@deepseek-ai/dsh-agent-preset` declaration inserted\n"
    "# after the web patch. Select this mode in a session to activate the\n"
    "# user-command-first permit layer; standard mode is unaffected.\n"
    + body.rstrip("\n") + "\n" + extra
)
DST.parent.mkdir(parents=True, exist_ok=True)
DST.write_text(out, encoding="utf-8")
print("written", DST, "lines", len(out.splitlines()))
