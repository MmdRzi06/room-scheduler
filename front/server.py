"""Local room calendar. Run python front/server.py with Python 3.12+."""
import __future__
from contextlib import redirect_stdout
import hashlib
import importlib.util
from io import StringIO
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import threading
import webbrowser

FRONT = Path(__file__).resolve().parent
SRC = (FRONT / "../src").resolve()
if not (SRC / "container.py").is_file():
    sys.exit(f"Expected the scheduler modules in {SRC}")
sys.path.insert(0, str(SRC))


def load_with_deferred_annotations(name):
    """Allow the original self-referencing annotations on Python 3.12 and 3.13."""
    path = SRC / (name + ".py")
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    code = compile(path.read_bytes(), str(path), "exec", flags=__future__.annotations.compiler_flag)
    exec(code, module.__dict__)


if sys.version_info < (3, 14):
    for name in ("interval", "tree_node"):
        load_with_deferred_annotations(name)

import container
import file_manager
from interval import interval
from tree_node import Day, Week
from tree import tree

lock = threading.Lock()
assets = {"/": ("index.html", "text/html"), "/calendar.js": ("calendar.js", "text/javascript"),
          "/calendar.css": ("calendar.css", "text/css")}


def window_fields(window):
    return {"start": window.start.strftime("%H:%M"), "end": window.end.strftime("%H:%M")}


def event(room, node):
    return {"id": node.id, "room": room, "name": node.name, "week": node.week.value,
            "day": node.day.value, **window_fields(node.window)}


def schedule():
    rooms = container._trees
    return {"rooms": list(rooms), "events": [
        event(room, n) for room, t in rooms.items() for n in t.get_nodes()
    ]}


def parse_window(data):
    times = []
    for field in ("start", "end"):
        value = data[field]
        if not isinstance(value, str) or len(value) != 5 or value[2] != ":":
            raise ValueError("Use HH:MM for both times.")
        times.append((int(value[:2]), int(value[3:])))
    start, end = times
    if start >= end:
        raise ValueError("End time must be after start time.")
    return interval(*start, *end)


def name_action(data):
    # Missing scope must never default to deleting matches in all rooms.
    scope, name = data["room"], data["name"]
    if not isinstance(name, str) or not name:
        raise ValueError("Choose a reservation name.")
    rooms = container._trees
    if scope is not None:
        container._check_room(scope)
        rooms = {scope: rooms[scope]}
    matches = [event(room, node) for room, t in rooms.items() for node in t.find_by_name(name)]
    matches.sort(key=lambda e: (e["week"], e["day"], e["start"], e["id"]))
    # Recompute on confirmation so changed bookings need a fresh preview.
    revision = hashlib.sha256(json.dumps(matches).encode()).hexdigest()
    if data["action"] == "preview-name":
        return {"matches": matches, "revision": revision}
    if not matches or data.get("revision") != revision:
        raise ValueError("The matching reservations changed. Preview them again before deleting.")
    container.remove_reservations_by_name(name, scope)
    return schedule()


def time_action(data, room):
    action = data["action"]
    container._check_room(room)
    current = container._trees[room]
    day = Day(data["day"])
    week = Week(data["week"])
    window = parse_window(data)
    if action == "free":
        duration = data["duration"]
        if type(duration) is not int or duration < 1:
            raise ValueError("Duration must be a positive number of minutes.")
        slot = current.get_earliest_free_window(week, day, window, duration)
        return {"slot": window_fields(slot) if slot else None}

    editing = action == "edit"
    booking_id = int(data["id"]) if editing else None
    if editing and current.find_by_id(booking_id) is None:
        raise LookupError("This reservation is no longer in this room. Reload the calendar.")
    repeat = action == "reserve" and data.get("repeat") is True
    weeks = Week if repeat else (week,)
    conflicts = [
        event(room, n) for w in weeks
        for n in current.get_conflicting_nodes(w, day, window) if n.id != booking_id
    ]
    if action == "check":
        return {"conflicts": conflicts}
    if conflicts:
        raise BookingConflict(conflicts)
    if not isinstance(data["name"], str) or not data["name"].strip():
        raise ValueError("Enter a reservation name.")
    title = data["name"].strip()
    if editing:
        container.edit_reservation(booking_id, title, week, day, window)
    elif repeat:
        container.add_reservation_weekly(room, title, day, window)
    else:
        container.add_reservation(room, title, week, day, window)
    return schedule()


class BookingConflict(ValueError):
    def __init__(self, conflicts):
        self.conflicts = conflicts
        super().__init__("Booking conflict. Choose another time.")


def remove_booking(room, booking_id):
    current = container._trees[room]
    try:
        removed = current.delete_by_id(booking_id)
    except AttributeError as ex:
        # Original tree.py calls a nested helper as a class method on deep deletes.
        # Rebuild just this room with the same IDs if that specific call fails.
        if ex.name != "_get_remove_min_node" or ex.obj is not tree:
            raise
        replacement = tree(room)
        last_id = tree.id_counter
        try:
            for n in current.get_nodes():
                if n.id != booking_id:
                    tree.id_counter = n.id - 1
                    replacement.insert(n.name, n.week, n.day, n.window)
        finally:
            tree.id_counter = last_id
        container._trees[room] = replacement
    else:
        if removed is None:
            raise LookupError("This reservation no longer exists.")
    container._save()


def dispatch(data):
    action = data["action"]
    if action == "peak":
        # The existing heap-based CLI function prints its result. Capture it
        # under the schedule lock without changing the CLI or parsing its text.
        with redirect_stdout(StringIO()) as output:
            container.print_peak_occupancy()
        return {"summary": output.getvalue().strip()}
    if action in ("preview-name", "remove-name"):
        return name_action(data)
    room = data["room"]
    if not isinstance(room, str) or not room.strip():
        raise ValueError("Enter a room name.")
    if action in ("free", "check", "reserve", "edit"):
        return time_action(data, room)
    if action == "add-room":
        container.add_room(room.strip())
    elif action == "edit-room":
        new_name = data["new_name"]
        if not isinstance(new_name, str) or not new_name.strip():
            raise ValueError("Enter a room name.")
        container.edit_room(room, new_name.strip())
    elif action == "remove-room":
        container.remove_room(room)
    elif action == "remove":
        remove_booking(room, int(data["id"]))
    else:
        raise ValueError("Unknown action.")
    return schedule()


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, mime="application/json", status=200):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def valid_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def do_GET(self):
        if not self.valid_host():
            return self.send_error(403)
        if self.path in assets:
            name, mime = assets[self.path]
            return self.reply((FRONT / name).read_bytes(), mime)
        if self.path == "/api":
            return self.handle_schedule()
        self.send_error(404)

    def do_POST(self):
        if (not self.valid_host() or self.path != "/api" or
                self.headers.get("Origin") != "http://" + self.headers["Host"] or
                self.headers.get_content_type() != "application/json"):
            return self.send_error(403)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 65536:
                raise ValueError
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            return self.reply({"error": "Invalid request."}, status=400)
        self.handle_schedule(data)

    def handle_schedule(self, change=None):
        try:
            with lock:
                # Match the CLI lifecycle, including after a rejected weekly insertion.
                container.load()
                result = schedule() if change is None else dispatch(change)
        except BookingConflict as error:
            return self.reply({"error": str(error), "conflicts": error.conflicts}, status=409)
        except (ValueError, LookupError, TypeError) as error:
            return self.reply({"error": str(error)}, status=409)
        except OSError:
            return self.reply({"error": "Could not access the schedule files."}, status=500)
        self.reply(result)


if __name__ == "__main__":
    file_manager.initialize()
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"SCHEDULER  {url}  (Ctrl+C to stop)", flush=True)
        if "--no-browser" not in sys.argv:
            threading.Timer(0.3, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
