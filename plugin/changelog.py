# Appends one change-log line (JSON, from the plugin's browser code) to log/changes.jsonl next to this file.
# Called through runPluginOperation(plugin_id: "group-manager", args: {line: "<json>"}).
import json, os, sys

def main():
    data = json.loads(sys.stdin.read() or "{}")
    line = (data.get("args") or {}).get("line")
    if not line:
        print(json.dumps({"error": "no line"}))
        return
    json.loads(line)  # refuse anything that isn't JSON
    folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), "log")
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "changes.jsonl"), "a", encoding="utf-8") as f:
        f.write(line.replace("\n", " ") + "\n")
    print(json.dumps({"output": "ok"}))

main()
