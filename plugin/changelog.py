# Appends one change-log line (JSON, from the plugin's browser code) to log/changes.jsonl next to this file.
# Called through runPluginOperation(plugin_id: "group-manager", args: {line: "<json>"}). {check: true} only tests that it can be written to.
import json, os, sys

def main():
    data = json.loads(sys.stdin.read() or "{}")
    args = data.get("args") or {}
    line = args.get("line")
    check = args.get("check")
    if not line and not check:
        sys.exit("no line")
    if line:
        json.loads(line)  # refuse anything that isn't JSON
    folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), "log")
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "changes.jsonl"), "a", encoding="utf-8") as f:
        if line:
            f.write(line.replace("\n", " ") + "\n")
    print(json.dumps({"output": "ok"}))

main()
