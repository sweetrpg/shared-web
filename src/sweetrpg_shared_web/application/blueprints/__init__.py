# -*- coding: utf-8 -*-
__author__ = "Paul Schifferer <dm@sweetrpg.com>"
"""
"""

from functools import wraps
from urllib.parse import urlencode
from flask import redirect, session, render_template, request
from sweetrpg_shared_web.application import constants
import jinja2
from flask import Blueprint, request, render_template, session, jsonify, current_app
from werkzeug.exceptions import HTTPException
import json
import os
from sweetrpg_shared_web.application import constants
from sweetrpg_web_core import constants as core_constants


blueprint = Blueprint("web", __name__)


def _is_health_request() -> bool:
    return bool(request.endpoint) and "health" in request.endpoint


@blueprint.before_request
def _check_maintenance():
    # Health checks must never be gated by maintenance mode, or readiness/liveness probes
    # would start failing during a maintenance window.
    if _is_health_request():
        return None

    admin_client = getattr(current_app, "admin_client", None)
    if admin_client is None:
        return None

    modes = admin_client.fetch_maintenance_modes(["platform", "service:shared"])
    if not modes:
        return None

    mode = modes[0]
    # Redirect (not render in-place): maintenance is a deliberate state, not a 503 error.
    # The target is a fixed first-party shared-web URL built here - never user input -
    # and the record's content rides along as query parameters so the shared page
    # renders without re-querying admin-api. `/maintenance` itself lives on the app-level
    # maintenance blueprint, outside this blueprint, so it can't redirect to itself.
    params = {k: v for k, v in {
        "service": "shared-web",
        "label": mode.label,
        "description": mode.description,
        "starts_at": mode.starts_at,
        "ends_at": mode.ends_at,
    }.items() if v}
    return redirect(f"{current_app.config['SHARED_URL']}/maintenance?{urlencode(params)}", 302)


@blueprint.before_request
def _populate():
    if _is_health_request():
        return None

    userinfo = None
    if constants.PROFILE_KEY in session:
        userinfo = session[constants.PROFILE_KEY]
    elif constants.SWEETRPG_AUTH_KEY in request.cookies:
        userinfo = request.cookies[constants.SWEETRPG_AUTH_KEY]
        session[constants.PROFILE_KEY] = userinfo


def render_page(page:str, context:dict={}):
    """Call `render_template` for the specified page, and merge the
    provided context into an initialized, common context.

    :param str page:
    :param dict context:
    :returns:
    """
    show_cookie_message = True
    if request.cookies.get("cookies-accepted"):
        show_cookie_message = False
    context.update({
       "showCookieMessage": show_cookie_message,
    })

    userinfo = session.get(core_constants.PROFILE_KEY)
    if userinfo:
        context.update({
            "user_info": userinfo,
            "segment_write_key": os.environ.get(constants.SEGMENT_WRITE_KEY, "")
        })

    return render_template(page, **context)


@blueprint.errorhandler(Exception)
def error_handler(ex):
    current_app.logger.exception(f"Exception caught: {ex}")
    response = jsonify(message=str(ex))
    response.status_code = ex.code if isinstance(ex, HTTPException) else 500
    return response


@blueprint.route("/")
def main_page():
    context = {
        'user_info': session.get(constants.SWEETRPG_AUTH_KEY)
    }
    return render_page("index.html", context)


from sweetrpg_web_core.blueprints import health
