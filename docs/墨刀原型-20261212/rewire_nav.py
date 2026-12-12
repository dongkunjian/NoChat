# -*- coding: utf-8 -*-
"""Rewire FigCraft prototype interactions onto individual buttons/tabs/rows (native editable links)."""
import json, io, os, subprocess, re
HERE = os.path.dirname(os.path.abspath(__file__))
CLI = r"D:\FigCraft\figcraft-cli.exe"
FIG = os.path.join(HERE, "NoChat-最新版全页面原型-20261212.figcraft")

# Load PAGES definition from build_prototype.py without running the build part
src = io.open(os.path.join(HERE, "build_prototype.py"), "r", encoding="utf-8").read()
head = src.split("# ---------------------------------------------------------------------------\n# BUILD SCRIPT")[0]
ns = {}
exec(head, ns)
PAGES = ns["PAGES"]

# frame order = ids 2..79, same as frame_meta order
frame_meta = []
for pname, screens in PAGES:
    for key, title, route, rows, kind, tab in screens:
        frame_meta.append((key, pname, title, route, rows, kind, tab))
key2id = {m[0]: i + 2 for i, m in enumerate(frame_meta)}
info = json.load(io.open(os.path.join(HERE, "_frame_children.json"), "r", encoding="utf-8"))

def kids(fid):
    return info.get(str(fid), {}).get("children", [])

def named(fid, name):
    return [c["id"] for c in kids(fid) if c.get("name") == name]

def rects_named(fid, name):
    return [c["id"] for c in kids(fid) if c.get("name") == name and c.get("type") == "RECTANGLE"]

steps = []
# 1) clear every frame's stacked interactions
for fid in range(2, 80):
    steps.append({"command": "proto.interaction.clear", "params": {"id": fid}})

def link(src_id, dst_key):
    if src_id is None or dst_key not in key2id:
        return
    steps.append({"command": "proto.interaction.add",
                  "params": {"id": src_id, "dest": key2id[dst_key],
                             "transition": {"type": "instant"}}})

# 2) index: 8 group buttons -> first screen of each group
group_first = [screens[0][0] for _, screens in PAGES[1:]]
idx_buttons = rects_named(2, "分组入口")
print("index buttons", idx_buttons)
for btn, dst in zip(idx_buttons, group_first):
    link(btn, dst)
# 3) each phone screen: bottom TabBar rects -> proper tab screen
tab_targets = {"消息": "messages", "通讯录": "contacts", "圈子": "circle", "我": "me"}
for m in frame_meta:
    key, pname, title, route, rows, kind, tab = m
    fid = key2id[key]
    btns = rects_named(fid, "")
    # tabbar rectangles have no name; detect by y position via name pattern in children (4 rects after '底部TabBar')
    ch = kids(fid)
    tabbar_idx = [i for i, c in enumerate(ch) if c.get("name") == "底部TabBar"]
    if tabbar_idx:
        after = ch[tabbar_idx[0] + 1: tabbar_idx[0] + 5]
        for c, tname in zip(after, ["消息", "通讯录", "圈子", "我"]):
            if c.get("type") == "RECTANGLE" and tname in tab_targets:
                link(c["id"], tab_targets[tname])
    # 4) list rows: first 6 rows -> likely targets by key
    row_rects = [c["id"] for c in ch if c.get("name") == "列表行" and c.get("type") == "RECTANGLE"]
    targets_by_key = {
        "messages": ["chat", "chat-self", "group", "search", "empty-messages", "left-swipe"],
        "contacts": ["requests", "contacts-groups", "friend-profile", "add-friend", "my-profile", "devices"],
        "me": ["my-profile", "my-phrase", "settings", "devices", "about", "settings-appearance"],
        "settings": ["settings-language", "settings-appearance", "settings-nc", "settings-network", "account-security", "privacy"],
        "circle": ["circle-post", "circle-detail", "circle-post", "circle-detail", "circle", "circle"],
        "group-manage": ["group-name-edit", "group-notice-edit", "group-members", "group-invite", "group-transfer", "group-dismiss"],
        "group-info": ["group-notice", "group-manage", "group-members", "group-qr", "group-nickname-edit", "group"],
        "add-friend": ["add-friend-no", "add-friend-scan", "add-friend-no", "add-friend-scan", "add-friend", "add-friend"],
    }
    tgts = targets_by_key.get(key, [])
    for rid, t in zip(row_rects[:6], tgts):
        link(rid, t)

# 5) named action buttons on welcome / forms -> next step
flow = {"welcome": "identity", "identity": "identity-create", "identity-create": "messages",
        "identity-scan": "identity-input", "identity-input": "recovery", "recovery": "messages",
        "lock": "unlock", "unlock": "messages", "logout": "lock", "add-device": "messages",
        "settings": "settings-language", "my-phrase": "my-phrase-reveal", "circle": "circle-post",
        "pc-main": "pc-contacts", "pc-settings": "pc-lock", "tablet-chat": "tablet-portrait"}
for key, dst in flow.items():
    fid = key2id[key]
    btns = rects_named(fid, "开始按钮") or [c["id"] for c in kids(fid) if c.get("name", "").endswith("按钮")]
    for b in btns[:1]:
        link(b, dst)

# 6) every frame keeps ONE fallback click -> index
for fid in range(2, 80):
    steps.append({"command": "proto.interaction.add",
                  "params": {"id": fid, "dest": key2id["index"], "transition": {"type": "instant"}}})

p = os.path.join(HERE, "_build_nav.json")
with io.open(p, "w", encoding="utf-8") as f:
    json.dump(steps, f, ensure_ascii=False, indent=1)
print("rewire steps:", len(steps))
pr = subprocess.run([CLI, "run", "--in", FIG, "--out", FIG, "--in-place", p],
                    capture_output=True, text=True, encoding="utf-8", errors="replace")
print("rc", pr.returncode)
for line in pr.stdout.splitlines():
    if '"ok":false' in line:
        print("FAIL", line[:300])
print(pr.stderr[-500:] if pr.returncode else "nav rewired OK")
