"""Regression tests for the design QA pass (see docs/TEST_REPORT.md §10)."""
import base64
import hashlib
import os
import re

import pytest

from app.models import Interview
from tests.conftest import make_user, login

# SRI hashes Bootstrap publishes for 5.3.3 (the values base.html pinned while it used the CDN)
BOOTSTRAP_SRI = {
    "vendor/bootstrap/bootstrap.min.css": "sha384-QWTKZyjpPEjISv5WaRU9OFeRpok6YctnYmDr5pNlyT2bRjXh0JMhjY6hW+ALEwIH",
    "vendor/bootstrap/bootstrap.bundle.min.js": "sha384-YvpcrYf0tY3lHB60NNkmXc5s9fDVZLESaAA55NDzOxhy9GkcIdslK1eN7N6jIeHz",
}
# Resources the page LOADS (scripts, images, stylesheets/fonts). Outbound <a href> links (e.g. "Apply" on a
# sample job) are fine offline, so they are not matched.
EXTERNAL = re.compile(r"""(?:\bsrc=["']https?://|<link\b[^>]*\bhref=["']https?://)""")


def test_bundled_bootstrap_matches_official_sri_hashes(app):
    for path, expected in BOOTSTRAP_SRI.items():
        data = open(os.path.join(app.static_folder, path), "rb").read()
        assert "sha384-" + base64.b64encode(hashlib.sha384(data).digest()).decode() == expected, path


def test_all_vendor_assets_exist(app):
    for path in ["vendor/fonts/fonts.css", "vendor/bootstrap-icons/bootstrap-icons.min.css",
                 "vendor/bootstrap-icons/fonts/bootstrap-icons.woff2", "vendor/chartjs/chart.umd.js"]:
        assert os.path.getsize(os.path.join(app.static_folder, path)) > 1000, path
    css = open(os.path.join(app.static_folder, "vendor/fonts/fonts.css"), encoding="utf-8").read()
    for font_file in re.findall(r'url\("([^"]+)"\)', css):
        assert os.path.isfile(os.path.join(app.static_folder, "vendor/fonts", font_file)), font_file


def _pages(client, db, fake_ai):
    """A representative set of public and logged-in pages."""
    yield "/", client.get("/")
    yield "/auth/login", client.get("/auth/login")
    yield "/auth/register", client.get("/auth/register")
    yield "/missing", client.get("/missing-page")
    user = make_user()
    login(client, user.email)
    client.post("/interview/", data={"job_role": "Dev", "difficulty": "Easy", "total_questions": "3"})
    interview = Interview.query.one()
    for url in ["/dashboard", "/profile", "/resume/", "/interview/", f"/interview/{interview.id}/chat",
                "/career/", "/jobs/", "/builder/", "/builder/new"]:
        yield url, client.get(url)


def test_pages_work_offline_and_csp_allows_only_self(client, db, fake_ai):
    """No page may load anything from the internet: the app must work in an offline demo."""
    for url, res in _pages(client, db, fake_ai):
        html = res.get_data(as_text=True)
        assert not EXTERNAL.search(html), (url, EXTERNAL.search(html).group(0))
        csp = res.headers["Content-Security-Policy"]
        assert "http" not in csp, (url, csp)


def test_every_page_has_one_h1_a_main_landmark_and_no_skipped_heading_levels(client, db, fake_ai):
    for url, res in _pages(client, db, fake_ai):
        html = res.get_data(as_text=True)
        assert len(re.findall(r"<h1[\s>]", html)) == 1, url
        assert len(re.findall(r"<main[\s>]", html)) == 1, url
        levels = [int(n) for n in re.findall(r"<h([1-6])[\s>]", html)]
        for prev, cur in zip(levels, levels[1:]):
            assert cur <= prev + 1, (url, levels)


@pytest.mark.parametrize("token", ["--bs-form-invalid-color", "--bs-form-valid-color"])
def test_bootstrap_validation_colours_are_remapped_to_accessible_palette(app, token):
    css = open(os.path.join(app.static_folder, "css/style.css"), encoding="utf-8").read()
    value = re.search(rf"{token}:\s*(#[0-9a-fA-F]{{6}})", css).group(1)

    def lum(h):
        c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    ratio = (lum("#f9f6f0") + 0.05) / (lum(value) + 0.05)
    assert ratio >= 4.5, (token, value, ratio)


def test_error_page_go_back_works_without_javascript_urls(client):
    html = client.get("/missing-page").get_data(as_text=True)
    assert "javascript:" not in html and "data-history-back" in html
