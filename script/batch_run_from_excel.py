import subprocess
import sys
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).parent
ROOT = HERE.parent

INPUT_FILE = HERE / "commands.xlsx"
APP = [sys.executable, str(ROOT / "src" / "main.py")]

LOG_FILE = HERE / "log.txt"

work_book = load_workbook(INPUT_FILE, read_only=True)
work_sheet = work_book.active

with LOG_FILE.open("w", encoding="utf-8") as log:
	for row in work_sheet.values:
		args = []
		for value in row:
			if value is None:
				break
			args.append(str(value))

		completed_process = subprocess.run([*APP, *args], capture_output=True, text=True)

		block = "COMMAND: "
		for arg in args:
			block += arg + " "

		block += "\n\nOUTPUT:\n"
		if completed_process.returncode == 0:
			block += completed_process.stdout
		else:
			block += completed_process.stderr

		log.write(f"{block}\n============================\n\n")