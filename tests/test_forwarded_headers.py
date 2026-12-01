# -*- coding: utf-8 -*-
__author__ = "Paul Schifferer <dm@sweetrpg.com>"
"""test_forwarded_headers.py
Identity headers on a request have no effect.
"""

import analytics
import pytest

HEADERS = {
    "X-Forwarded-User": "header-user",
    "X-Forwarded-Email": "header@example.invalid",
    "X-Forwarded-Access-Token": "header-token",
}


@pytest.fixture
def analytics_calls(app, monkeypatch):
    monkeypatch.setattr(app.admin_client, "fetch_maintenance_modes", lambda scopes: [])
    calls = []
    for name in ("identify", "track"):
        monkeypatch.setattr(analytics, name, lambda *args, **kwargs: calls.append(args))
    return calls


def _session_after_request(client, headers):
    assert client.get("/", headers=headers).status_code == 200
    with client.session_transaction() as session:
        return {key: value for key, value in session.items() if not key.startswith("_")}


def test_identity_headers_do_not_change_the_session(client, analytics_calls):
    with client.session_transaction() as session:
        session["seeded"] = "kept"

    assert _session_after_request(client, HEADERS) == {"seeded": "kept"}


def test_identity_headers_do_not_cause_analytics_calls(client, analytics_calls):
    _session_after_request(client, HEADERS)
    _session_after_request(client, HEADERS)

    assert analytics_calls == []


def test_previously_stored_identity_causes_no_analytics_calls(client, analytics_calls):
    with client.session_transaction() as session:
        session["user_id"] = "stored-user"
        session["email"] = "stored@example.invalid"

    _session_after_request(client, {})

    assert analytics_calls == []
