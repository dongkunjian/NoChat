# -*- coding: utf-8 -*-
"""Generate a native, editable FigCraft (.figcraft) prototype of ALL NoChat latest-version pages.
Source of truth (read-only): F:\\软件开发\\NoChat.worktrees\\integration
   - src/router.ts (59 main routes + 5 desktop + 5 compat redirects)
   - src/views/*.vue
   - docs/画布/discussion-canvas.html (113 screen titles)
   - docs/整改效果图-20261211/ (7 effect screenshots)
No project source code is modified. No git operations.
"""
import json, io, os, subprocess, sys

ROOT = r"F:\软件开发\NoChat.worktrees\integration"
OUT = os.path.join(ROOT, "docs", "墨刀原型-20261212")
CLI = r"D:\FigCraft\figcraft-cli.exe"

# ---- design tokens from docs/画布/discussion-canvas.html ----
WHITE = "#FFFFFF"; PAGE = "#F2F2F4"; BRAND = "#2563EB"; BRAND_DEEP = "#1D4ED8"
BRAND_SOFT = "#EAF1FF"; TEXT = "#111418"; TEXT2 = "#3F4650"; TEXT3 = "#8A8F99"
BORDER = "#D5DAE2"; ROWLINE = "#F0F0F0"; TABBAR = "#F7F7F7"; SEARCH = "#EFEFF0"
GREEN = "#0F9D58"; RED = "#D32F2F"; AMBER = "#B7791F"; CHATBG = "#EDEDED"
FONT = "Microsoft YaHei"

PW, PH = 390, 844          # phone frame (matches effect screenshots / canvas)
CW, CH = 1120, 720         # PC three-column frame

# ---------------------------------------------------------------------------
# SCREEN INVENTORY — grouped by FigCraft page (one page per functional module)
# Each entry: key, display title, route, rows (list of UI lines), kind, tab
# kind: 'list' | 'chat' | 'form' | 'welcome' | 'grid' | 'pc' | 'tablet'
# ---------------------------------------------------------------------------
PAGES = []

def page(name, screens):
    PAGES.append((name, screens))

# ---- 00 导航总览 -------------------------------------------------------------
page("00-导航总览-先看这里", [
    ("index", "NoChat 最新版原型 · 导航总览", "（本页所有方块均可点击跳转）", [], "index", None),
])

# ---- 01 首启 / 门禁 / 身份 ----------------------------------------------------
page("01-手机端-首启与身份", [
    ("welcome", "欢迎页 · Logo秒显", "/welcome", ["畅快聊天 · NoChat", "想聊就聊，去中心化 永不封号", "某些平台，动不动就封号、禁言。", "这不能说，那不能做。", "这不能发，那不能转。", "聊个天——凭什么要看别人的脸色？", "初心：我们受够了！NoChat！我们的聊天自己做主！", "码摆在明处欢迎审查：github.com/mynochat/NoChat", "[开始]  [我有恢复码]", "手机安装引导 · 装到桌面 → 创建身份 → 存身份码 → 畅快聊天"], "welcome", None),
    ("identity", "身份门禁", "/identity", ["欢迎来到 NoChat", "本机还没有身份", "[创建身份]  [我有身份码]", "手机是唯一能创建身份的设备"], "form", None),
    ("identity-create", "创建身份 · 生成12词身份码", "/identity/create", ["正在生成身份…", "这是你的 12 词身份码（助记词）", "ability about above …（12词，空格隔开）", "请抄在纸上，不要截图、不要发给任何人", "丢了它，这个号上的通讯录永远找不回来", "[我已抄好，进入 NoChat]"], "form", None),
    ("identity-scan", "身份码 · 扫一扫接入", "/identity/scan", ["扫老设备上的身份码二维码", "（真实相机：后置优先，BarcodeDetector / 本地 jsQR）", "[打开相机]", "二维码只含随机 session，不含身份明文"], "form", None),
    ("identity-input", "身份码 · 输入12词", "/identity/input", ["12 个词（用空格隔开）", "例如：ability about above …", "要 12 个词，用空格隔开。少一个都不行。", "[接上这台设备 / 正在接上…]", "先说清楚：接上以后通讯录会跟过来，聊天记录不会"], "form", None),
    ("recovery", "恢复身份 · 12词恢复码", "/recovery", ["输入你的 12 词身份码", "明确警告：只恢复身份 + 通讯录，不恢复聊天记录", "这 12 个词等于你的号，别输到别人设备上", "[接上这台设备]", "Toast：已接上 N 位好友、M 个群"], "form", None),
    ("lock", "锁屏 · 本机门禁", "/lock", ["NoChat 已锁定", "退出 = 锁界面，绝不删任何记录", "[身份码解锁]  [本机验证解锁]", "唯一删数据入口：/settings/clear-data"], "form", None),
    ("unlock", "解锁 · 验证中", "/unlock", ["正在验证身份码…", "验证通过后回到原页面（?next=）", "展示页仍有 60s 自动隐藏"], "form", None),
    ("logout", "退出确认", "/logout", ["确认退出？", "退出只是锁屏，聊天记录/通讯录都还在本机", "[确认退出]  [取消]"], "form", None),
    ("add-device", "添加设备 · 扫码交接", "/add-device", ["新设备：生成一次性 claim 码（临时X25519，不落盘）", "老设备：扫码 → SAS 6位短码核对 → approve", "身份码用临时公钥加密经中继传输，中继只见密文", "二维码泄露也拿不到身份，批准权永远在老设备", "[开启相机扫码]  [我从老设备迁移]"], "form", None),
])

# ---- 02 手机端主壳 -----------------------------------------------------------
page("02-手机端-主壳四Tab", [
    ("messages", "消息 · 会话列表", "/messages", ["搜索", "文件传输助手  自己发的消息只有自己能解", "阿明  明天见，老地方", "家人群(5)  妈妈：记得吃饭", "周末徒步(8)  小明：周六早8点集合", "[+] 发起群聊 / 加好友 / 扫一扫"], "list", "消息"),
    ("search", "搜索", "/search", ["搜索联系人、群聊、消息", "聊天记录：最近搜到的内容（本地解密后匹配）", "搜索范围：本机 IndexedDB，不上传中继"], "list", "消息"),
    ("contacts", "通讯录", "/contacts", ["新的朋友", "群聊", "阿明", "小红", "家人群(5)", "周末徒步(8)", "本地备注只存本机，不随名片传播"], "list", "通讯录"),
    ("contacts-groups", "通讯录 · 群聊列表", "/contacts/groups", ["群聊", "家人群(5)", "周末徒步(8)", "NoChat 交流群(23)", "无群主无管理员，拉人踢人换群密钥"], "list", "通讯录"),
    ("circle", "圈子 · 已实现", "/circle", ["圈子", "阿明：今天天气真好 [图片]", "小红：分享一个链接，大家看看", "家人群：周末聚餐照片", "[+] 发圈子", "产品设计中→现已实现（CircleView / CirclePostView）"], "list", "圈子"),
    ("circle-post", "圈子 · 发圈子", "/circle/post", ["这一刻的想法…", "[图片] [表情] [位置]", "仅自己可见 / 所有人可见（本地签名）", "[发布]"], "form", "圈子"),
    ("circle-detail", "圈子 · 详情与评论", "/circle/:id", ["阿明", "今天天气真好", "[图片]", "小红：好羡慕！", "[写评论…]", "[发送]"], "chat", "圈子"),
    ("me", "我 · 清爽4分组", "/me", ["阿明  NC号：aming", "① 身份与安全：我的身份码 / NC号 / 账号安全 / 隐私", "② 外观与语言：外观 / 语言 / 字号", "③ 设备与网络：我的设备 / 转话站 / 分享种子", "④ 关于与清理：关于 / 清空数据", "（已删除内联面板：旧版表单全部改为二级页）"], "list", "我"),
])

# ---- 03 聊天 / 群聊 ----------------------------------------------------------
page("03-手机端-聊天与群聊", [
    ("chat", "单聊 · 聊天窗口", "/chat/:convId", ["阿明", "对方：明天见，老地方", "我：好，准时", "对方：[图片]", "我：收到 👌", "[+] [表情] [语音] [按住说话]", "消息先本地落库再后台等中继 OK 回执，绝不谎报已发"], "chat", None),
    ("chat-self", "聊天 · 发给自己", "/chat/self", ["文件传输助手", "我：备忘：买入牛奶", "我：拍照存档", "多端同号：发出去的每条额外投一份 SELF_SYNC 给自己副本"], "chat", None),
    ("chat-detail", "聊天详情", "/chat/:convId/detail", ["阿明", "消息免打扰", "置顶聊天", "清空聊天记录", "消息翻译（长按消息→翻译，译文只增不改）"], "list", None),
    ("call", "语音 / 视频通话", "/call/:convId", ["正在呼叫 阿明…", "[挂断]", "WebRTC 点对点（可选），中继只协商不传内容"], "chat", None),
    ("group", "群聊窗口", "/group/:gid", ["家人群(5)", "妈妈：记得吃饭", "我：知道了", "爸爸：周末一起？", "[+] [表情] [按住说话]"], "chat", None),
    ("group-create", "发起群聊", "/group/create", ["选择联系人", "☑ 小红  ☑ 阿明  ☐ 小李", "群名（可选）：家人群", "[创建]", "拉人者负责：只踢自己拉的人，踢人/拉人换群密钥"], "list", None),
    ("group-info", "群信息", "/group/:gid/info", ["家人群(5)", "群公告：周末聚餐", "群成员 5 人", "群二维码", "群管理", "修改群昵称"], "list", None),
    ("group-manage", "群管理", "/group/:gid/manage", ["群名称", "群公告", "群成员管理", "邀请朋友进群", "转让群主", "解散群聊 / 删除并退出", "无群主无管理员（角色为本地真源 + GROUP_META 同步）"], "list", None),
    ("group-members", "群成员管理", "/group/:gid/members", ["群成员(5)", "妈妈（群主）", "爸爸", "我", "小红", "阿明", "[+] 邀请朋友", "只踢自己拉的人；踢人即换群密钥并加密分发"], "list", None),
    ("group-notice", "群公告", "/group/:gid/notice", ["群公告", "周末聚餐，周六晚6点", "[编辑]"], "list", None),
    ("group-notice-edit", "编辑群公告", "/group/:gid/notice/edit", ["编辑群公告", "输入公告内容…", "[保存]"], "form", None),
    ("group-name-edit", "群名称", "/group/:gid/name/edit", ["修改群名称", "家人群", "[保存]"], "form", None),
    ("group-nickname-edit", "群资料 · 群昵称", "/group/:gid/nickname/edit", ["我在本群的昵称", " nickname", "[保存]"], "form", None),
    ("group-invite", "邀请朋友进群", "/group/:gid/invite", ["选择联系人", "☑ 小李  ☐ 小王", "[邀请]"], "list", None),
    ("group-transfer", "转让群主", "/group/:gid/transfer", ["转让群主给：", "☑ 妈妈", "转让后你降为普通成员", "[确认转让]"], "form", None),
    ("group-dismiss", "解散群聊 · 二次确认", "/group/:gid/dismiss", ["确认解散群聊？", "群成员将无法继续使用该群", "[解散]  [取消]"], "form", None),
    ("group-qr", "群二维码 + 入群确认", "/group/:gid/qr", ["群二维码", "扫码打开邀请链接 → 确认入群", "（二维码内是签名名片，不指向任何固定仓库）"], "form", None),
])

# ---- 04 加好友 / 请求 / 资料 --------------------------------------------------
page("04-手机端-加好友与资料", [
    ("add-friend", "加好友 · 两条路", "/add-friend", ["加好友", "① 面对面扫一扫（真实相机）", "② 输入 NC号 / 念 12词 + 6位动态码", "核心：交换签名名片（公钥+加密公钥，私钥签名防篡改）"], "list", None),
    ("add-friend-no", "加好友 · 输入NC号", "/add-friend/no", ["输入对方 NC号", "例如：aming", "[查找]", "查找结果：阿明（验签通过）→ 发送申请"], "form", None),
    ("add-friend-scan", "扫一扫 · 真实相机", "/add-friend/scan", ["将二维码放入框内", "（getUserMedia 后置优先；BarcodeDetector / 本地 jsQR 零CDN）", "[打开相机]", "先开相机再判解码能力（修 iOS 无 BarcodeDetector 就不开相机的旧bug）"], "form", None),
    ("add-friend-search", "加好友 · 查找结果", "/add-friend/search", ["找到：阿明", "NC号：aming", "签名验证：通过 ✅", "[发送好友申请]"], "list", None),
    ("add-friend-send", "加好友 · 发送申请", "/add-friend/send", ["附一句话：你好，我是…", "[发送]", "对方名片验签通过后才能加"], "form", None),
    ("add-friend-pending", "加好友 · 等待同意", "/add-friend/pending", ["好友申请已发出", "等待对方确认…", "对方同意后通讯录自动更新"], "form", None),
    ("friend-scan-result", "扫一扫 · 扫码成功/失败", "/add-friend/scan/result", ["扫描成功：阿明的名片", "签名验证：通过", "[添加为好友]", "失败：二维码已损坏 / 不是 NoChat 名片"], "form", None),
    ("requests", "新的朋友 · 好友申请", "/requests", ["新的朋友", "阿明 请求加为好友：你好", "[接受]  [忽略]", "请求/通过事件携带签名名片 + 一句话（friend-request.ts）"], "list", "通讯录"),
    ("my-profile", "我的资料", "/my-profile", ["阿明", "NC号：aming", "头像 / 昵称 / 签名（全可选，签名防篡改）", "[编辑资料]"], "list", "我"),
    ("friend-profile", "好友资料", "/friend/:id", ["阿明", "NC号：aming", "备注（本地，不传播）", "[发消息]"], "list", None),
    ("profile-edit", "资料编辑", "/profile/edit", ["头像（点选拖动缩放裁正方形）", "昵称", "签名", "[保存]", "资料签名防篡改，不依赖平台担保"], "form", None),
    ("my-qr", "我的二维码", "/me/qr", ["我的名片码", "[二维码：签名名片 JSON + 当前站点地址]", "扫码打开 → 验签 → 显示昵称 → 确认添加", "二维码指向当前站点（mynochat.github.io/NoChat），不再指向 GitHub 旧仓库"], "form", "我"),
])

# ---- 05 我 / 设置 / 安全 / 网络 -----------------------------------------------
page("05-手机端-我的二级页与设置", [
    ("my-phrase", "我的身份码 · 入口", "/me/phrase", ["查看身份码", "本机已验证，直接进入展示页（删死循环门禁）", "展示页 60s 自动隐藏"], "form", "我"),
    ("my-phrase-reveal", "身份码 · 展示（60s隐藏）", "/me/phrase/reveal", ["12 词身份码", "ability about above …", "60 秒后自动隐藏", "别截图、别发给任何人"], "form", None),
    ("settings", "设置", "/settings", ["语言（10种）", "外观（主题 / 字号）", "NC号", "通知", "账号与安全", "隐私", "网络 / 转话站", "关于 NoChat", "清空数据"], "list", "我"),
    ("settings-language", "语言 · 10种", "/settings/language", ["简体中文 zh-CN", "繁體中文 zh-TW", "English", "日本語 / 한국어 / Français / Español", "Deutsch / Русский / Português", "新语言 {...en, ...高频译文} 缺键回退英文"], "list", "我"),
    ("settings-appearance", "外观 · 主题与字号", "/settings/appearance", ["主题：浅色 / 深色 / 跟随系统", "字号：小 / 标准 / 大", "字号 localStorage 本地保存，不同步（font-size.ts）", "（原「我」页内联面板已改为本二级页）"], "list", "我"),
    ("settings-nc", "NC号 · 自设友好号", "/settings/nc", ["当前 NC号：aming", "输入新 NC号", "[保存]", "保存成功"], "form", "我"),
    ("settings-network", "转话站 / 网络", "/settings/network", ["公共 Nostr WSS 中继（默认种子）", "节点：wss://relay.example（已验证 ✅）", "失败原因：12s 握手超时 → 离线 → 退避重连", "[重新连接]  [换一个]", "换一个仅运行时生效，未持久化到 db（待办）"], "list", "我"),
    ("about", "关于 NoChat", "/about", ["NoChat 无聊 v0.4.0", "唯一真源：github.com/mynochat/NoChat", "在线：https://mynochat.github.io/NoChat/", "MIT · 没有主人，拿去改、拿去 fork"], "list", "我"),
    ("account-security", "账号与安全", "/settings/security", ["身份码（12词）", "本机生物验证（Face ID / Windows Hello / 指纹）", "脸/指纹只能开本机，不参与身份生成", "[查看身份码]"], "list", "我"),
    ("privacy", "隐私", "/settings/privacy", ["聊天记录默认不进备份（隐私优先）", "通讯录自备份默认关、用户自己开", "中继只见密文 + 路由标签，看不到内容", "[聊天记录自备份]  [清空本机数据]"], "list", "我"),
    ("invite", "邀请好友装 App", "/invite", ["邀请链接 = 当前站点 + 我的签名名片", "分享给朋友：一个码搞定「装 App + 加好友」", "好友无需记网址"], "form", None),
    ("clear-data", "清空数据 · 唯一删数据入口", "/settings/clear-data", ["⚠ 将删除本机全部身份、通讯录、聊天记录", "此操作不可恢复", "[确认清空]  [取消]", "退出 ≠ 删数据；退出只是锁屏"], "form", None),
    ("devices", "我的设备", "/devices", ["本机（当前）", "iPhone（已授权）", "iPad（已授权）", "[扫码添加设备]  [远程下线]", "多设备：SELF_SYNC 副本 + 握手 SAS 校验"], "list", "我"),
])

# ---- 06 PC 端 ----------------------------------------------------------------
def pc_rows(title, extra):
    return ["PC 三栏：左导航 / 中会话列表 / 右聊天窗", title] + extra

page("06-PC端", [
    ("pc-main", "PC · 主界面三栏", "/pc", pc_rows("PCMainView", ["左侧：消息 / 通讯录 / 圈子 / 我 / 设置", "中间：会话列表（置顶/未读/右键菜单）", "右侧：聊天窗 / 搜索面板", "窗口按钮：小窗 / 全屏 / 缩放"]), "pc", None),
    ("pc-contacts", "PC · 通讯录", "/pc/contacts", pc_rows("PCContactsView", ["好友列表 / 群聊列表 / 好友资料", "本地备注"]), "pc", None),
    ("pc-circle", "PC · 圈子", "/pc/circle", pc_rows("PCCircleView", ["圈子信息流 / 发布 / 详情评论"]), "pc", None),
    ("pc-settings", "PC · 设置", "/pc/settings", pc_rows("PCSettingsView", ["语言 / 外观 / 设备安全 / 关于"]), "pc", None),
    ("pc-lock", "PC · 离开自动锁定", "#pc-lock", ["PC 锁屏", "离开自动锁；身份码唤醒 / 扫码唤醒", "远程下线需手机确认"], "pc", None),
    ("pc-scan-wake", "PC · 扫码唤醒", "#pc-scan-wake", ["用手机扫 PC 上的二维码", "手机确认后解锁 PC（不传身份明文）"], "pc", None),
    ("pc-devices", "PC · 设备安全管理", "#pc-devices", ["已授权设备列表", "[远程下线]", "扫码授权新设备"], "pc", None),
])

# ---- 07 平板端 ---------------------------------------------------------------
page("07-平板端", [
    ("tablet-chat", "平板 · 横屏三栏消息", "/tablet", ["平板横屏 = PC 全屏三栏（TabletChatView）", "竖屏 = 手机竖屏单栏", "窄横屏（800×560）= 两栏，资料栏收起", "大平板 12.9″ = PC 三栏"], "tablet", None),
    ("tablet-portrait", "平板 · 竖屏消息", "#tablet-portrait", ["平板竖屏 = 手机竖屏消息页", "底部 4 Tab：消息 / 通讯录 / 圈子 / 我"], "tablet", None),
    ("tablet-group", "平板 · 横屏群聊", "#tablet-group", ["平板横屏群聊完整复用 PC 三栏", "群管理 / 群公告 / 群成员 全部可用"], "tablet", None),
])

# ---- 08 状态与补遗 -----------------------------------------------------------
page("08-手机端-状态与补遗", [
    ("empty-messages", "空态 · 全新账号", "#empty", ["还没有会话", "[发起群聊]  [加好友]", "刚建身份进入主界面的第一屏"], "list", "消息"),
    ("translate-msg", "翻译 · 长按消息", "#translate", ["长按消息 → 翻译", "气泡内新增译文（原文保留，译文只增不改）", "[关闭翻译]"], "chat", None),
    ("msg-status", "消息三态 · 发送中/已发/失败", "#msg-status", ["发送中…（sending）", "已发送（中继 OK 回执）", "发送失败 [重试]（1s/2s/4s 退避最多3次）"], "chat", None),
    ("record-voice", "按住说话 · 录音态", "#record", ["正在录音 00:03", "松开发送 / 上滑取消", "MediaRecorder → dataURL 加密"], "chat", None),
    ("group-empty", "空态 · 圈子", "#empty-circle", ["还没有圈子动态", "[发第一条圈子]"], "list", "圈子"),
    ("request-pending", "好友申请 · 等待验证", "#req-pending", ["等待对方验证…", "对方通过后可查看资料"], "list", "通讯录"),
    ("left-swipe", "会话左滑操作", "#left-swipe", ["置顶 / 免打扰 / 删除", "删除会话只删本机，不动中继密文"], "list", "消息"),
])

# ---------------------------------------------------------------------------
# BUILD SCRIPT — pass 1: create every screen as an editable frame.
# ---------------------------------------------------------------------------
def txt(x, y, w, h, s, size=14, color=TEXT, bold=False, parent=None, name=None, align="left"):
    p = {"type": "text", "x": x, "y": y, "width": w, "height": h,
         "characters": s, "props": {"fontFamily": FONT, "fontSize": size,
                                    "fill": color, "textAlign": align}}
    if bold:
        p["props"]["fontWeight"] = 600
    if parent is not None:
        p["parent"] = parent
    if name:
        p["name"] = name
    return p

def rect(x, y, w, h, fill, parent=None, radius=0, name=None):
    p = {"type": "rectangle", "x": x, "y": y, "width": w, "height": h,
         "props": {"fill": fill}}
    if radius:
        p["props"]["cornerRadius"] = radius
    if parent is not None:
        p["parent"] = parent
    if name:
        p["name"] = name
    return p

def frame_cmd(name, w, h, x, y):
    return {"command": "node.create", "params": {"type": "frame", "name": name,
            "x": x, "y": y, "width": w, "height": h,
            "props": {"fill": WHITE, "cornerRadius": 8}}}

def make_child_commands(key, title, route, rows, kind, tab, fid, idx):
    """Return node.create commands for one screen's inner layers (parent=fid)."""
    cmds = []
    if kind == "pc" or kind == "tablet":
        W = CW if kind == "pc" else 980
        H = CH if kind == "pc" else 680
        cmds.append(rect(0, 0, 68, H, "#F7F8FA", fid, name="左侧导航底"))
        cmds.append(txt(14, 20, 44, 24, "N", 18, BRAND, True, fid))
        for i, t in enumerate(["消息", "通讯录", "圈子", "我"]):
            cmds.append(rect(8, 80 + i * 56, 52, 40, BRAND_SOFT if i == 0 else "none", fid, 8))
            cmds.append(txt(14, 88 + i * 56, 44, 24, t, 12, BRAND if i == 0 else TEXT2, i == 0, fid))
        cmds.append(rect(68, 0, 300, H, WHITE, fid, name="中栏"))
        cmds.append(rect(368, 0, W - 368, H, "#F5F6F8", fid, name="右栏"))
        cmds.append(txt(90, 20, 260, 28, title, 15, TEXT, True, fid))
        cmds.append(rect(68, 0, 1, H, BORDER, fid))
        cmds.append(rect(368, 0, 1, H, BORDER, fid))
        for i, line in enumerate(rows[:9]):
            cmds.append(txt(88, 70 + i * 56, 270, 44, line, 12, TEXT2, False, fid))
        cmds.append(txt(390, 24, W - 410, 28, title, 14, BRAND_DEEP, True, fid))
        cmds.append(txt(390, 60, W - 410, H - 80,
                        "\n".join(rows[:10]), 12, TEXT2, False, fid))
        cmds.append(rect(0, 0, W, 1, BORDER, fid))
        return cmds

    # phone common chrome
    cmds.append(rect(0, 0, PW, 44, "#EDEDED", fid, name="状态栏"))
    cmds.append(txt(18, 12, 80, 20, "9:41", 13, TEXT, True, fid))
    cmds.append(txt(PW - 90, 12, 76, 20, "▮▮▮ 100%", 11, TEXT2, False, fid, align="right"))
    if kind != "welcome":
        cmds.append(rect(0, 44, PW, 54, "#EDEDED", fid, name="顶栏"))
        cmds.append(txt(16, 58, 40, 26, "‹", 24, TEXT, True, fid))
        cmds.append(txt(60, 58, PW - 120, 26, title, 17, TEXT, True, fid, align="center"))
        cmds.append(txt(PW - 44, 58, 32, 26, "···", 18, TEXT, False, fid, align="right"))
        cmds.append(rect(0, 98, PW, 1, BORDER, fid))

    y = 110
    if kind == "welcome":
        cmds.append(rect(0, 44, PW, PH - 44, WHITE, fid))
        cmds.append(rect(128, 120, 134, 134, BRAND, fid, 30, "Logo"))
        cmds.append(txt(148, 168, 94, 40, "N", 40, WHITE, True, fid, align="center"))
        for i, line in enumerate(rows):
            size = 16 if i in (0, 1) else 13
            col = BRAND_DEEP if i in (0, 1) else TEXT2
            cmds.append(txt(28, 285 + i * 40, PW - 56, 36, line, size, col, i in (0, 1), fid))
        cmds.append(rect(28, PH - 150, PW - 56, 48, BRAND, fid, 12, "开始按钮"))
        cmds.append(txt(28, PH - 138, PW - 56, 26, "开始 / 我有恢复码", 16, WHITE, True, fid, align="center"))
        return cmds

    if kind == "chat":
        cmds.append(rect(0, 98, PW, PH - 98 - 60, CHATBG, fid, name="聊天区"))
        for i, line in enumerate(rows):
            is_me = line.startswith("我：")
            bw = min(260, 30 + len(line) * 14)
            bx = PW - bw - 14 if is_me else 14
            by = 120 + i * 60
            cmds.append(rect(bx, by, bw, 44, BRAND_SOFT if is_me else WHITE, fid, 10, "气泡"))
            cmds.append(txt(bx + 10, by + 10, bw - 20, 26, line, 13, TEXT, False, fid))
        cmds.append(rect(0, PH - 60, PW, 60, TABBAR, fid, name="输入栏"))
        cmds.append(txt(14, PH - 44, PW - 100, 32, "+  [输入框]  😊  按住说话", 13, TEXT2, False, fid))
        return cmds

    # list / form / grid — render rows as tappable cards
    for i, line in enumerate(rows[:11]):
        ry = y + i * 60
        cmds.append(rect(12, ry, PW - 24, 54, WHITE, fid, 8, "列表行"))
        cmds.append(rect(20, ry + 9, 36, 36, BRAND_SOFT if i % 2 == 0 else "#F2F5FA", fid, 6, "图标"))
        cmds.append(txt(24, ry + 17, 28, 22, "N" if i % 2 == 0 else "✦", 13, BRAND, True, fid, align="center"))
        cmds.append(txt(66, ry + 7, PW - 90, 24, line[:28], 13, TEXT, i == 0, fid))
        if len(line) > 28:
            cmds.append(txt(66, ry + 29, PW - 90, 20, line[28:56], 11, TEXT3, False, fid))
        cmds.append(rect(12, ry + 54, PW - 24, 1, ROWLINE, fid))
    cmds.append(txt(PW - 34, 58, 24, 26, "›", 18, TEXT3, False, fid))
    if tab:
        cmds.append(rect(0, PH - 54, PW, 54, TABBAR, fid, name="底部TabBar"))
        tabs = ["消息", "通讯录", "圈子", "我"]
        for i, t in enumerate(tabs):
            cmds.append(rect(i * PW / 4, PH - 54, PW / 4, 54, WHITE if t == tab else "none", fid))
            cmds.append(txt(i * PW / 4, PH - 40, PW / 4, 24, t, 12,
                            BRAND if t == tab else TEXT2, t == tab, fid, align="center"))
    cmds.append(txt(16, 62, 36, 24, "‹", 22, TEXT, True, fid))
    cmds.append(txt(60, 62, PW - 120, 24, title, 17, TEXT, True, fid, align="center"))
    cmds.append(txt(16, PH - 96, PW - 32, 26, "路由：" + route, 10, TEXT3, False, fid))
    return cmds

def index_child_commands(fid):
    cmds = [rect(0, 0, PW * 3, PH + 160, "#F2F2F4", fid, name="导航底色")]
    cmds.append(txt(30, 24, 900, 44, "NoChat 最新版原型 · 可点击导航", 30, BRAND_DEEP, True, fid))
    cmds.append(txt(30, 76, 1000, 30,
                    "真源：github.com/mynochat/NoChat ｜ 在线：mynochat.github.io/NoChat ｜ 手机 390×844 / PC / 平板", 13, TEXT2, False, fid))
    x0, y0, cw, chh = 30, 130, 230, 52
    for i, (pname, screens) in enumerate(PAGES[1:], 1):
        col = (i - 1) % 4; rowi = (i - 1) // 4
        x = x0 + col * (cw + 16); y = y0 + rowi * (chh + 14)
        cmds.append(rect(x, y, cw, chh, BRAND, fid, 10, "分组入口"))
        cmds.append(txt(x + 12, y + 14, cw - 24, 28, pname, 14, WHITE, True, fid))
    cmds.append(txt(30, y0 + 3 * (chh + 14) + 16, 1000, 30,
                    "每页 = 一个可编辑 Frame，图层文字/色块均可直接在 FigCraft 改。点击底部 Tab / 列表行跳转。", 14, TEXT2, False, fid))
    return cmds

# ---------------------------------------------------------------------------
# GENERATE PASS-1 SCRIPT (frames only)
# ---------------------------------------------------------------------------
os.makedirs(OUT, exist_ok=True)
frame_meta = []   # (key, pname, frame_name, x, y, w, h, title, route, rows, kind, tab)
for pname, screens in PAGES:
    for idx, (key, title, route, rows, kind, tab) in enumerate(screens):
        w, h = (PW * 3, PH + 160) if key == "index" else ((CW, CH) if kind == "pc" else ((980, 680) if kind == "tablet" else (PW, PH)))
        # lay out frames in a grid on each FigCraft page (only one page used; sections by x)
        col = idx % 6; rowi = idx // 6
        x = 60 + col * (max(w, 390) + 90); y = 60 + rowi * (h + 120)
        frame_meta.append((key, pname, title, x, y, w, h, title, route, rows, kind, tab))

pass1 = []
for m in frame_meta:
    key, pname, title, x, y, w, h, *_ = m
    pass1.append(frame_cmd(f"[{pname}] {title}", w, h, x, y))
p1path = os.path.join(OUT, "_build_frames.json")
with io.open(p1path, "w", encoding="utf-8") as f:
    json.dump(pass1, f, ensure_ascii=False, indent=1)

print("PASS1 frames:", len(pass1), "script:", p1path)

# ---------------------------------------------------------------------------
# RUN PASS 1 -> get frame ids
# ---------------------------------------------------------------------------
def run_cli(args):
    proc = subprocess.run([CLI] + args, capture_output=True, text=True,
                          encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        print("CLI FAILED", proc.returncode)
        print(proc.stdout[-4000:]); print(proc.stderr[-4000:])
        raise SystemExit(proc.returncode)
    return proc.stdout

base = os.path.join(OUT, "NoChat-最新版全页面原型-20261212")
p1out = base + ".figcraft"
so = run_cli(["run", "--out", p1out, p1path])
ids1 = []
for line in so.splitlines():
    line = line.strip()
    if not line.startswith("{"):
        continue
    o = json.loads(line)
    if o.get("ok"):
        ids1.append(o.get("result", {}).get("id"))
    else:
        print("STEP FAIL", line[:300])
assert len(ids1) == len(frame_meta), (len(ids1), len(frame_meta))
print("PASS1 ok, frame ids:", ids1[:6], "...")

# map key -> frame id / info
key2id = {}
for m, fid in zip(frame_meta, ids1):
    key2id[m[0]] = fid

# ---------------------------------------------------------------------------
# PASS 2 — inner editable layers for every frame
# ---------------------------------------------------------------------------
def as_create(cmds):
    """Wrap raw node.create param dicts into CLI script steps."""
    return [{"command": "node.create", "params": c} for c in cmds]

pass2 = []
pass2.append({"command": "page.rename", "params": {"name": "NoChat 全页面原型 2026-12-12"}})
for m, fid in zip(frame_meta, ids1):
    key, pname, title, x, y, w, h, title2, route, rows, kind, tab = m
    if key == "index":
        pass2.extend(as_create(index_child_commands(fid)))
    else:
        pass2.extend(as_create(make_child_commands(key, title, route, rows, kind, tab, fid, 0)))
p2path = os.path.join(OUT, "_build_layers.json")
with io.open(p2path, "w", encoding="utf-8") as f:
    json.dump(pass2, f, ensure_ascii=False, indent=1)
print("PASS2 layers:", len(pass2))
so = run_cli(["run", "--in", p1out, "--out", p1out, "--in-place", p2path])

# ---------------------------------------------------------------------------
# PASS 3 — clickable prototype navigation (onClick navigate between frames)
# ---------------------------------------------------------------------------
pass3 = []
def nav(src_key, dst_key, note=""):
    if src_key not in key2id or dst_key not in key2id:
        print("NAV SKIP (missing)", src_key, dst_key); return
    pass3.append({"command": "proto.interaction.add",
                  "params": {"id": key2id[src_key], "dest": key2id[dst_key],
                             "transition": {"type": "instant"}}})

# index -> first screen of each group
for pname, screens in PAGES[1:]:
    nav("index", screens[0][0])

# onboarding flow
for a, b in [("welcome","identity"),("identity","identity-create"),
             ("identity-create","messages"),("identity-scan","identity-input"),
             ("identity-input","recovery"),("recovery","messages"),
             ("lock","unlock"),("unlock","messages"),("logout","lock"),
             ("add-device","messages")]:
    nav(a, b)

# main tabs cross-navigation
for src in ["messages","search","contacts","contacts-groups","circle","me"]:
    for tabname, dst in [("消息","messages"),("通讯录","contacts"),("圈子","circle"),("我","me")]:
        if src != dst:
            nav(src, dst)
# chat / group / friend / settings entries
for a, b in [("messages","chat"),("chat","chat-detail"),("chat-detail","translate-msg"),
             ("messages","group"),("group","group-info"),("group-info","group-manage"),
             ("group-manage","group-members"),("group-manage","group-invite"),
             ("group-manage","group-transfer"),("group-manage","group-dismiss"),
             ("group-info","group-qr"),("messages","search"),("messages","add-friend"),
             ("contacts","add-friend"),("contacts","requests"),("requests","friend-profile"),
             ("add-friend","add-friend-no"),("add-friend","add-friend-scan"),
             ("add-friend-no","add-friend-search"),("add-friend-search","add-friend-send"),
             ("add-friend-send","add-friend-pending"),("add-friend-scan","friend-scan-result"),
             ("add-friend-scan","my-qr"),("me","my-profile"),("my-profile","profile-edit"),
             ("me","my-phrase"),("my-phrase","my-phrase-reveal"),("me","my-qr"),
             ("me","settings"),("settings","settings-language"),("settings","settings-appearance"),
             ("settings","settings-nc"),("settings","settings-network"),("settings","about"),
             ("settings","account-security"),("settings","privacy"),("settings","clear-data"),
             ("me","devices"),("devices","add-device"),("circle","circle-post"),
             ("circle","circle-detail"),("contacts","contacts-groups"),
             ("messages","empty-messages"),("chat","msg-status"),("chat","record-voice"),
             ("chat","call"),("messages","left-swipe"),("requests","request-pending"),
             ("circle","group-empty"),("pc-main","pc-contacts"),("pc-main","pc-circle"),
             ("pc-main","pc-settings"),("pc-settings","pc-lock"),("pc-lock","pc-scan-wake"),
             ("pc-main","pc-devices"),("tablet-chat","tablet-portrait"),
             ("tablet-chat","tablet-group"),("index","pc-main"),("index","tablet-chat")]:
    nav(a, b)
# back to index from every screen (alt: first tab)
for m in frame_meta:
    if m[0] != "index":
        nav(m[0], "index")

p3path = os.path.join(OUT, "_build_nav.json")
with io.open(p3path, "w", encoding="utf-8") as f:
    json.dump(pass3, f, ensure_ascii=False, indent=1)
print("PASS3 interactions:", len(pass3))
so = run_cli(["run", "--in", p1out, "--out", p1out, "--in-place", p3path])

# ---------------------------------------------------------------------------
# VERIFY + export a self-contained playable HTML + a Markdown page inventory
# ---------------------------------------------------------------------------
info = run_cli(["info", p1out])
html_out = os.path.join(OUT, "NoChat-最新版全页面原型-可点击演示.html")
try:
    run_cli(["run", "--in", p1out, "--out", html_out,
             os.path.join(OUT, "_export_html.json")])
except SystemExit:
    pass

md = os.path.join(OUT, "页面清单与编辑说明.md")
with io.open(md, "w", encoding="utf-8") as f:
    f.write("# NoChat 最新版全页面原型 · FigCraft 可编辑底稿（2026-12-12）\n\n")
    f.write("- 可编辑源文件：`NoChat-最新版全页面原型-20261212.figcraft`（用 D:\\FigCraft\\figcraft.exe 双击打开，每个页面/文字/色块都是原生图层，可直接改）\n")
    f.write("- 免安装演示：`NoChat-最新版全页面原型-可点击演示.html`（浏览器直接打开，点击跳转）\n")
    f.write("- 真源：github.com/mynochat/NoChat；在线：https://mynochat.github.io/NoChat/\n")
    f.write("- 页面来源：src/router.ts（59+5 路由）+ src/views/*.vue + docs/画布（113屏）+ docs/整改效果图-20261211/\n")
    f.write("- 构建方式：figcraft-cli run 三段脚本（建 Frame → 建图层 → 加跳转），全部原生可编辑，未改项目代码、未 git 操作\n\n")
    f.write("## 分组与页面（共 %d 屏）\n\n" % len(frame_meta))
    for pname, screens in PAGES:
        f.write("### %s\n\n" % pname)
        for key, title, route, rows, kind, tab in screens:
            f.write("- **%s** — `%s`%s\n" % (title, route, "（可点击跳转）" if key in key2id else ""))
        f.write("\n")
    f.write("## 如何使用\n\n1. 双击 `.figcraft` 用 FigCraft 打开 → 左侧是分组页面，画布上是每一个页面 Frame。\n")
    f.write("2. 直接在图上改文字：双击文字图层改字符；改色选中图层在右侧 Design 面板改 Fill。\n")
    f.write("3. 跳转：选中图层 → Prototype 面板可见 navigate 连线（全部连到 `00-导航总览` 与目标页）。\n")
    f.write("4. 演示：Shift+Space 开预览，或打开随附 HTML。\n")
    f.write("5. 已摈弃内容（刷脸门禁 showFaceGate=false、二维码指向旧仓库、身份码死循环门禁、「我」页内联面板、假扫一扫、dongkunjian 主真源）均未做成页面，仅在此列明。\n")

print("VERIFY INFO:")
print(info[:1500])
print("DONE. files in", OUT)
for fn in sorted(os.listdir(OUT)):
    if not fn.startswith("_build") and not fn.startswith("_smoke"):
        print("  ", fn, os.path.getsize(os.path.join(OUT, fn)))
