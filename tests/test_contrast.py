"""Muted text and the accent tag reach WCAG AA (4.5:1) in both themes."""
import re
from pathlib import Path

import pytest

CSS_DIR = Path(__file__).parent.parent / "src/static/css"
MAIN = (CSS_DIR / "main.css").read_text()
MIX = re.compile(r"(?<![-\w])color: color-mix\(in srgb, var\(--color-text\) (\d+)%, transparent\)")


def rgb(hex_):
    h = hex_.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def luminance(c):
    def lin(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (lin(v) for v in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(a, b):
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def blend(fg, bg, alpha):
    return tuple(round(alpha * f + (1 - alpha) * b) for f, b in zip(fg, bg))


def rule(selector):
    return MAIN.split(selector + " {", 1)[1].split("}", 1)[0]


def token(name, theme):
    block = MAIN.split({"light": ":root {", "dark": '[data-theme="dark"] {'}[theme], 1)[1].split("}", 1)[0]
    return rgb(re.search(rf"--color-{name}:\s*(#[0-9a-fA-F]{{6}})", block).group(1))


THEMES = {"light": ("#201e1d", "#f3f2f2"), "dark": ("#f0efee", "#1a1918")}


def test_muted_text_rules_reach_aa_in_both_themes():
    for selector in (".section-label", ".empty-state", ".empty-state-inline", ".pagination-link-disabled"):
        body = rule(selector)
        assert "opacity" not in body, selector
        percent = int(MIX.search(body).group(1))
        for theme, (text, bg) in THEMES.items():
            shown = blend(rgb(text), rgb(bg), percent / 100)
            assert ratio(shown, rgb(bg)) >= 4.5, (selector, theme)


def test_accent_tag_uses_the_plain_accent_in_dark_themes():
    assert '[data-theme="dark"] .tag-accent { color: var(--color-accent); }' in MAIN
    # dark accents on the tag background (12% accent over the dark page background)
    dark_block = MAIN.split('[data-theme="dark"] {', 1)[1].split("}", 1)[0]
    default_accent = rgb(re.search(r"--color-accent:\s*(#[0-9a-fA-F]{6})", dark_block).group(1))
    default_bg = blend(default_accent, rgb("#1a1918"), 0.12)
    assert ratio(default_accent, default_bg) >= 4.5, "default"
    for theme_file in ("catalog", "users", "initiative", "admin"):
        css = (CSS_DIR / theme_file / "theme.css").read_text()
        dark = css.split("[data-theme=\"dark\"] {", 1)[1]
        accent = rgb(re.search(r"--color-accent:\s*(#[0-9a-fA-F]{6})", dark).group(1))
        tag_bg = blend(accent, rgb("#1a1918"), 0.12)
        assert ratio(accent, tag_bg) >= 4.5, theme_file


def test_no_text_color_mix_in_main_css_drops_below_aa():
    # 65% of the text color is the lowest share that reaches 4.5:1 on the page background.
    for percent in re.findall(
        r"(?<![-\w])color: color-mix\(in srgb, var\(--color-text\) (\d+)%, transparent\)", MAIN
    ):
        assert int(percent) >= 65, percent


def test_muted_text_rules_listed_in_the_scan_follow_up_reach_aa():
    for selector in (".text-muted", "figcaption", ".detail-description-empty", ".landing-footer-line"):
        body = rule(selector)
        assert "opacity" not in body, selector
        percent = int(MIX.search(body).group(1))
        for theme, (text, bg) in THEMES.items():
            shown = blend(rgb(text), rgb(bg), percent / 100)
            assert ratio(shown, rgb(bg)) >= 4.5, (selector, theme)


@pytest.mark.parametrize("theme", ["light", "dark"])
@pytest.mark.parametrize("background", ["surface", "bg"])
def test_form_error_reaches_aa_on_every_theme_background(theme, background):
    assert re.search(r"(?<![-\w])color: var\(--color-danger\);", rule(".form-error"))
    assert ratio(token("danger", theme), token(background, theme)) >= 4.5
