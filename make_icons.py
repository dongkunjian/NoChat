# 生成两个分工图标：
# 1) nc-round-v5.png  —— 带圆角，给 PC 桌面/欢迎页/工具栏/favicon/通知/manifest 的 any
# 2) nc-maskable-v5.png —— 铺满方形，只给手机 maskable（防白边），直接复制原图（它已是纯蓝方底铺满）
from PIL import Image, ImageDraw
import os

src = r"F:\软件开发\NoChat\IMG_1104.PNG"   # 老板修好的原图：纯蓝方底 512，NC 气泡居中
im = Image.open(src).convert("RGBA")
S = im.width

# --- 圆角版：在蓝色底上画圆角矩形裁剪，四角透明 ---
radius = int(S * 0.20)  # iOS -style 圆角
mask = Image.new("L", (S, S), 0)
d = ImageDraw.Draw(mask)
d.rounded_rectangle((0, 0, S-1, S-1), radius=radius, fill=255)
rounded = Image.new("RGBA", (S, S), (0, 0, 0, 0))
rounded.paste(im, (0, 0), mask)
out_round = r"F:\软件开发\NoChat\public\nc-round-v5.png"
rounded.save(out_round, "PNG", optimize=True)
print("saved round:", out_round, os.path.getsize(out_round))

# --- maskable 版：原图本身就是纯蓝方底铺满，直接规范化另存 ---
out_mask = r"F:\软件开发\NoChat\public\nc-maskable-v5.png"
im.convert("RGB").save(out_mask, "PNG", optimize=True)
print("saved maskable:", out_mask, os.path.getsize(out_mask))
