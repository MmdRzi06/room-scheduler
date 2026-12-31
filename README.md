# Room Scheduler

Manage room reservations over a nine-week term from a **command-line interface** or a **local web calendar**. Both interfaces share the same schedule. You can book a recurring class, check a room for conflicts, find the earliest opening, and see when the most rooms are in use.

[Quick start](#quick-start) · [Example](#example) · [CLI reference](#cli-reference) · [Web calendar](#web-calendar) · [How it works](#how-it-works)

## Quick start

Use **Python 3.14 or newer** to run both interfaces. The project uses the Python standard library and plain HTML, CSS, and JavaScript. No package installation or build step is required.

Run the commands below from the project root, where `src/` and `front/` sit side by side.

### Open the calendar

```bash
python3 front/server.py
```

The server opens your default browser and prints its local URL. It binds to `127.0.0.1` and picks an available port each time it starts. If you close the tab, reopen the URL in the terminal. Press **Ctrl+C** to stop the server.

To start the server without opening a browser, run `python3 front/server.py --no-browser`.

### Use the CLI

```bash
python3 src/main.py --help
python3 src/main.py add --help
```

Each command loads the schedule, performs one operation, and exits. The CLI runs independently of the web server.

## Example

Suppose you need an hour in the lecture hall on Monday of week 1. Start with an empty schedule and create three bookings in two rooms.

```bash
python3 src/main.py add-room "Lecture Hall"
python3 src/main.py add-room "Lab A"
python3 src/main.py add "Lecture Hall" Mathematics 1 mon 09:00-10:30
python3 src/main.py add "Lecture Hall" "Linear Algebra" 1 mon 11:30-13:00
python3 src/main.py add "Lab A" Physics 1 mon 10:00-11:00
```

Find the earliest 60-minute opening in the lecture hall.

```bash
python3 src/main.py free "Lecture Hall" 1 mon 09:00-13:00 60
```

```text
[10:30-11:30]
```

Physics can run at the same time because it uses a different room. To see which classes a proposed booking would overlap, use `check`.

```bash
python3 src/main.py check "Lecture Hall" 1 mon 10:00-12:00
```

```text
conflicts:
   ID 1 "Mathematics" week 1 monday [09:00-10:30]
   ID 2 "Linear Algebra" week 1 monday [11:30-13:00]
```

To find the busiest time across all rooms, run `python3 src/main.py peak`.

```text
2 rooms, week 1 monday at 10:00
```

## CLI reference

Prefix each command with `python3 src/main.py`. Replace angle-bracketed arguments with values and omit the brackets. Square brackets mark optional arguments. Quote names containing spaces.

| Argument | Accepted values |
| --- | --- |
| `<week>` | An integer from `1` through `9` |
| `<day>` | `sat`, `sun`, `mon`, `tue`, `wed`, `thu`, `fri` |
| `<window>` | A same-day interval in 24-hour time, such as `09:00-10:30`. The end must be later than the start. |
| `<minutes>` | A positive whole number of minutes |
| `<id>` | A reservation ID, unique across rooms |

Back-to-back reservations are allowed. A class ending at `10:30` leaves the room available for another class starting at `10:30`.

### Rooms

| Command | Action |
| --- | --- |
| `add-room <room>` | Create a room with a unique name. |
| `list-rooms` | Show every room, including empty ones. |
| `find-room <room>` | Check whether a room exists. |
| `edit-room <room> <new-name>` | Rename a room and keep its reservations. |
| `remove-room <room>` | Delete the room and all its reservations. |

### Reservations

| Command | Action |
| --- | --- |
| `add <room> <name> <week> <day> <window>` | Book one time slot. |
| `add-weekly <room> <name> <day> <window>` | Book the same day and time in all nine weeks. |
| `edit <id> [--name <name>] [--week <week>] [--day <day>] [--window <window>]` | Change at least one field while keeping the room and ID. |
| `list [--room <room>]` | List reservations by room across all weeks. |
| `find-id <id>` | Look up one reservation. |
| `find-name <name> [--room <room>]` | Find all exact, case-sensitive name matches. |
| `remove <room> <week> <day> <window>` | Delete the booking with that exact time window. |
| `remove-id <id>` | Delete one reservation by ID. |
| `remove-name <name> [--room <room>]` | Delete all exact name matches in the selected room or across all rooms. |

A weekly booking creates nine separate IDs. If any week conflicts, the CLI saves none of the new bookings. Editing one ID changes only that occurrence.

> **Deletion is immediate in the CLI.** To preview a bulk deletion, run `find-name` with the same name and room filter first. Omitting `--room` applies the operation to every room.

### Availability and occupancy

| Command | Action |
| --- | --- |
| `check <room> <week> <day> <window>` | List all overlapping reservations in chronological order. |
| `free <room> <week> <day> <window> <minutes>` | Find the earliest continuous slot of the requested length within the window. |
| `peak` | Report the highest number of simultaneously occupied rooms and when it occurred. Ties go to the latest start time. |

These queries leave the schedule unchanged. Use `add` to reserve a slot returned by `free`.

## Web calendar

Choose a week and a room in the sidebar. Switch between **Week** and **Agenda** to see the time grid or a chronological list. Search across all weeks by reservation name, room, or ID.

- **Book a room** by clicking an empty time slot or choosing **New reservation**. Select **Repeat across all 9 weeks** for a recurring class.
- **Edit or delete a reservation** by opening it in the calendar, agenda, or search results.
- **Rename a room** with the pencil beside its name.
- **Find free time** opens a booking form filled with the earliest available slot. Saving the form confirms the reservation.
- **Check conflicts** lists every booking that overlaps a proposed window.
- **Peak occupancy** reports the busiest time across the entire schedule, regardless of the current filters.
- **Delete by name** previews exact matches in one room or all rooms before confirmation. If the matches change, the calendar requires a fresh preview.

## How it works

Each room has an **AVL tree** ordered by week, day, and time. The tree rejects overlaps within the room. A conflict query skips branches outside the requested window and visits matching reservations in time order. The free-time search scans the gaps between those matches.

For **peak occupancy**, the scheduler sorts reservations by start time and tracks active end times in a **min-heap**. Before counting each new booking, it removes bookings that have already ended. Since each room can have only one active booking, the heap size equals the number of occupied rooms.

| Source | Responsibility |
| --- | --- |
| [main.py](src/main.py) and [command_parsing.py](src/command_parsing.py) | CLI entry point, argument validation, and command routing |
| [container.py](src/container.py) | Room management, reservation operations, and peak occupancy |
| [tree.py](src/tree.py), [tree_node.py](src/tree_node.py), and [interval.py](src/interval.py) | AVL operations, time comparisons, conflicts, and free slots |
| [min_heap.py](src/min_heap.py) | Minimum heap for active reservation end times |
| [file_manager.py](src/file_manager.py) and [json_serialization.py](src/json_serialization.py) | Local storage and serialization |
| [server.py](front/server.py) | Local HTTP server connecting the calendar to the Python scheduler |
| [index.html](front/index.html), [calendar.css](front/calendar.css), and [calendar.js](front/calendar.js) | Calendar layout, styling, and interactions |

## Data storage

The scheduler creates `src/database/` and its two files on first run.

- `trees.json` stores the rooms, reservations, and AVL tree structure.
- `id_counter.txt` stores the last assigned reservation ID.

Keep both files together when backing up or restoring a schedule. The CLI and calendar share these files, so avoid simultaneous writes from separate processes.
