# -*- coding: utf-8 -*-
__author__ = "Paul Schifferer <dm@sweetrpg.com>"
"""test_request_output.py
Request data stays out of stdout, stderr and logs.
"""

import logging

import pytest

SENTINELS = {
    "cookie": "sentinel-cookie-value",
    "auth_cookie": "sentinel-userinfo-value",
    "access_token": "sentinel-access-token",
    "email": "sentinel@example.invalid",
    "user_id": "sentinel-user-id",
    "authorization": "sentinel-authorization",
    "arg": "sentinel-query-arg",
    "session": "sentinel-session-value",
}


@pytest.mark.parametrize("name", SENTINELS)
def test_request_values_are_not_written_out(app, client, capsys, caplog, monkeypatch, name):
    monkeypatch.setattr(app.admin_client, "fetch_maintenance_modes", lambda scopes: [])
    monkeypatch.setattr(app.logger, "disabled", False)
    caplog.set_level(logging.DEBUG)
    client.set_cookie("other", SENTINELS["cookie"])
    client.set_cookie("sweetrpg-auth", SENTINELS["auth_cookie"])
    with client.session_transaction() as session:
        session["seeded"] = SENTINELS["session"]

    response = client.get(
        "/",
        query_string={"q": SENTINELS["arg"]},
        headers={
            "Authorization": SENTINELS["authorization"],
            "X-Forwarded-Access-Token": SENTINELS["access_token"],
            "X-Forwarded-Email": SENTINELS["email"],
            "X-Forwarded-User": SENTINELS["user_id"],
        },
    )

    captured = capsys.readouterr()
    assert response.status_code == 200
    assert SENTINELS[name] not in captured.out + captured.err + caplog.text
