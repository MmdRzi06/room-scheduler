from tree import tree
from tree_node import Week, Day
from interval import interval
from min_heap import min_heap
import json_serialization
import file_manager

_trees: dict[str, tree] = {}

def load() -> None:
	global _trees
	_trees = json_serialization.get_trees_from_file(file_manager.TREES_FILE_PATH)
	tree.id_counter = json_serialization.get_id_counter_from_file(file_manager.TREE_ID_COUNTER_FILE_PATH)

def _save() -> None:
	json_serialization.write_trees_to_file(file_manager.TREES_FILE_PATH, _trees)
	json_serialization.write_id_counter_to_file(file_manager.TREE_ID_COUNTER_FILE_PATH, tree.id_counter)

def _check_room(room_name: str) -> None:
	if room_name not in _trees:
		raise LookupError(f"room \"{room_name}\" not found.")

def add_room(room_name: str) -> None:
	if room_name in _trees:
		raise LookupError(f"room \"{room_name}\" already exists.")
	
	_trees[room_name] = tree(room_name)

	print("room added successfully.")

	_save()

def remove_room(room_name: str) -> None:
	_check_room(room_name)

	del _trees[room_name]

	print("room removed successfully.")

	_save()

def edit_room(room_name: str, new_name: str) -> None:
	_check_room(room_name)
	
	if new_name in _trees:
		raise ValueError(f"a room with the name \"{new_name}\" already exists.")

	tree_ = _trees.pop(room_name)

	tree_.name = new_name
	_trees[new_name] = tree_

	print("room name changed successfully.")

	_save()

def find_room(room_name: str) -> None:
	if room_name in _trees:
		print(f"room \"{room_name}\" found.")
	else:
		print(f"room \"{room_name}\" not found.")

def print_rooms() -> None:
	for room_name in _trees:
		print(room_name)

def add_reservation(room_name: str, name: str, week: Week, day: Day, window: interval) -> None:
	_check_room(room_name)

	_trees[room_name].insert(name, week, day, window)

	print(f"reservation added successfully with ID {tree.id_counter}.")

	_save()

def remove_reservation(room_name: str, week: Week, day: Day, window: interval) -> None:
	_check_room(room_name)

	_trees[room_name].delete(week, day, window)

	print(f"reservation removed successfully.")

	_save()

def edit_reservation(reservation_id: int, new_name: str | None, new_week: Week | None, new_day: Day | None, new_window: interval | None) -> None:
	if new_name is None and new_week is None and new_day is None and new_window is None:
		raise ValueError("provide at least one item.")

	node = None

	for room in _trees.values():
		node = room.find_by_id(reservation_id)
		if node is not None:
			room_name = room.name
			break

	if node is None:
		raise LookupError(f"reservation with ID {reservation_id} not found.")

	_trees[room_name].delete(node.week, node.day, node.window)

	name_ = new_name if new_name is not None else node.name
	week_ = new_week if new_week is not None else node.week
	day_ = new_day if new_day is not None else node.day
	window_ = new_window if new_window is not None else node.window

	_trees[room_name].insert(name_, week_, day_, window_, id_override=node.id)

	print(f"reservation edited successfully.")

	_save()
	
def add_reservation_weekly(room_name: str, name: str, day: Day, window: interval) -> None:
	_check_room(room_name)

	for week in Week:
		_trees[room_name].insert(name, week, day, window)

	print("reservations added successfully.")

	_save()

def find_reservation_by_id(reservation_id: int) -> None:
	for room_name, room in _trees.items():
		node = room.find_by_id(reservation_id)
		if node is not None:
			print(f"reservation found (room \"{room_name}\"):\n   {node}")
			return

	raise LookupError(f"reservation with ID {reservation_id} not found.")

def remove_reservation_by_id(reservation_id: int) -> None:
	for room_name, room in _trees.items():
		node_str = room.delete_by_id(reservation_id)
		if node_str is not None:
			print(f"reservation removed successfully (room \"{room_name}\"):\n   {node_str}")
			_save()
			return

	raise LookupError(f"reservation with ID {reservation_id} not found.")

def find_reservations_by_name(reservation_name: str, room_name: str | None = None) -> None:
	if room_name is not None:
		_check_room(room_name)
		nodes = _trees[room_name].find_by_name(reservation_name)
		if nodes:
			for node in nodes:
				print(node)
		else:
			print(f"no reservations with name \"{reservation_name}\" found in room \"{room_name}\"")
	else:
		for room in _trees.values():
			print(f"room \"{room.name}\":")
			nodes = room.find_by_name(reservation_name)
			if nodes:
				for node in nodes:
					print(f"   {node}")
			else:
				print(f"   no reservations found with the name \"{reservation_name}\".")

def remove_reservations_by_name(reservation_name: str, room_name: str | None = None) -> None:
	if room_name is not None:
		_check_room(room_name)
		node_strs = _trees[room_name].delete_by_name(reservation_name)
		if node_strs:
			print("removed reservations:")
			for node_str in node_strs:
				print(f"   {node_str}")
		else:
			print(f"no reservations with name \"{reservation_name}\" found in room \"{room_name}\"")
	else:
		for room in _trees.values():
			print(f"room \"{room.name}\":")
			node_strs = room.delete_by_name(reservation_name)
			if node_strs: 
				for node_str in node_strs:
					print(f"   {node_str}")
			else:
				print(f"   no reservations found with the name \"{reservation_name}\".")

	_save()

# room_name == None -> print all reservations.
# room_name != None -> print only the reservations of the specified room.
def print_reservations(room_name: str | None = None) -> None:
	if room_name is not None:
		_check_room(room_name)
		for node in _trees[room_name].get_nodes():
			print(node)
	else:
		for room in _trees.values():
			print(f"{room.name}:")
			nodes = room.get_nodes()
			if nodes:
				for node in nodes:
					print(f"   {node}")
			else:
				print("   no reservations.")

def print_peak_occupancy() -> None:
	nodes = []

	for room in _trees.values():
		nodes += room.get_nodes()

	nodes.sort(key=lambda node: (node.week.value, node.day.value, node.window.start))

	heap = min_heap()
	max_num_rooms = 0
	best_node = None

	for node in nodes:
		week = node.week.value
		day = node.day.value

		while not heap.empty() and heap.min() <= (week, day, node.window.start):
			heap.extract_min()

		heap.insert((week, day, node.window.end))

		if len(heap) >= max_num_rooms:
			max_num_rooms = len(heap)
			best_node = node

	if best_node is None:
		print("no reservations.")
	else:
		label = "room" if max_num_rooms == 1 else "rooms"
		print(f"{max_num_rooms} {label}, week {best_node.week.value} {best_node.day.name.lower()} at {best_node.window.start:%H:%M}")

def print_conflicting_reservations(room_name: str, week: Week, day: Day, window: interval) -> None:
	_check_room(room_name)

	conflicting_nodes = _trees[room_name].get_conflicting_nodes(week, day, window)

	if not conflicting_nodes:
		print("no conflicting reservations found.")
	else:
		print("conflicts:")
		for conflicting_node in conflicting_nodes:
			print(f"   {conflicting_node}")

def print_earliest_free_window(room_name: str, week: Week, day: Day, window: interval, duration_min: int) -> None:
	_check_room(room_name)

	window = _trees[room_name].get_earliest_free_window(week, day, window, duration_min)

	if window is not None:
		print(f"[{window}]")
	else:
		print("no time window found.")