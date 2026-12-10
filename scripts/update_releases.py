"""Rewrite the "Latest releases" table in README.md from the pub.dev API."""
import json
import re
import urllib.request

PACKAGES = [
    "flutter_add_to_cart_button", "flutter_agent_cursors", "flutter_animated_barcode_scanner",
    "flutter_bouncing_text", "flutter_circle_chart", "flutter_collapsing_toolbar",
    "flutter_folding_card", "flutter_fractal", "flutter_horizontal_date_picker",
    "flutter_jelly_tab_bar", "flutter_rating_stars", "flutter_round_slider",
    "flutter_story_list", "romantic_shader_widget",
]
START, END = "<!-- releases:start -->", "<!-- releases:end -->"


def latest(name):
    with urllib.request.urlopen(f"https://pub.dev/api/packages/{name}", timeout=30) as r:
        d = json.load(r)
    return d["latest"]["version"], d["latest"]["published"][:10]


rows = sorted(((n, *latest(n)) for n in PACKAGES), key=lambda x: x[2], reverse=True)[:5]
table = ["| Package | Version | Published |", "| --- | --- | --- |"]
table += [f"| [{n}](https://pub.dev/packages/{n}) | {v} | {d} |" for n, v, d in rows]
block = START + "\n" + "\n".join(table) + "\n" + END

text = open("README.md", encoding="utf-8", newline="").read()
nl = "\r\n" if "\r\n" in text else "\n"
new = re.sub(re.escape(START) + r".*?" + re.escape(END), block.replace("\n", nl), text, flags=re.S)
if new != text:
    open("README.md", "w", encoding="utf-8", newline="").write(new)
