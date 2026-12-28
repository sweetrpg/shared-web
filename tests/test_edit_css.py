"""catalog-web's edit pages take their file-input and layout rules from edit.css."""
from pathlib import Path

CSS = (Path(__file__).parent.parent / "src/static/css/catalog/edit.css").read_text()


def test_hidden_file_input_stays_focusable_and_its_label_shows_the_ring():
    block = CSS.split(".file-input-hidden {", 1)[1].split("}", 1)[0]
    assert "display: none" not in block
    ring = CSS.split("label:has(~ .file-input-hidden:focus-visible) {", 1)[1].split("}", 1)[0]
    assert "outline: 2px solid" in ring


def test_cover_column_keeps_the_left_on_wide_screens_with_the_form_first_in_the_dom():
    wide = CSS.split("@media (min-width: 721px) {", 1)[1]
    assert ".new-volume-page.detail-layout > .detail-cover-column" in wide
    assert ".new-volume-page.detail-layout > .new-volume-main" in wide
    assert "grid-column: 1;" in wide and "grid-column: 2;" in wide


def test_footer_lines_use_a_text_color_not_opacity_and_links_are_underlined():
    root = Path(__file__).parent.parent / "src/static/css"
    for name in ("main.css", "page.css"):
        css = (root / name).read_text()
        block = css.split(".footer-line {", 1)[1].split("}", 1)[0]
        assert "opacity" not in block
        assert "color-mix" in block
    page = (root / "page.css").read_text()
    assert "text-decoration: underline" in page.split("footer.footer a {", 1)[1].split("}", 1)[0]


def test_page_header_h1_keeps_the_h2_title_size():
    css = (Path(__file__).parent.parent / "src/static/css/main.css").read_text()
    assert ".page-header h1, .page-header h2 {" in css


def test_section_headings_keep_their_size_as_h2_or_h3():
    assert ".new-volume-page h2,\n.new-volume-page h3 {" in CSS


def test_section_heading_class_keeps_the_h3_size():
    assert ".section-heading { font-size: 25px; }" in CSS
