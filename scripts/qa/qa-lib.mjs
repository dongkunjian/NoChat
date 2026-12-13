// NoChat QA 公共工具（ego-browser 专用，非 Playwright）
// 只做四件事：打开站点、清空站点数据、读取页面事实、按文本点击。
export const SITE = "https://mynochat.github.io/NoChat/";
/** 可覆盖的站点（本地预览用）：qa-local.mjs 里改成 http://127.0.0.1:5199/ */
export const cfg = { site: SITE };
export const OUT = "C:/Users/dongk/ego/nochat-qa-20261213";

export const UA = {
  pc: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  tablet: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  phone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
};

export async function setDevice(page, kind) {
  const cfg = kind === "pc"
    ? { ua: UA.pc, platform: "Win32", w: 1440, h: 900, mobile: false }
    : kind === "tablet"
      ? { ua: UA.tablet, platform: "iPad", w: 834, h: 1112, mobile: true }
      : { ua: UA.phone, platform: "iPhone", w: 390, h: 844, mobile: true };
  await page.cdp("Emulation.setUserAgentOverride", { userAgent: cfg.ua, platform: cfg.platform });
  await page.cdp("Emulation.setDeviceMetricsOverride", {
    width: cfg.w, height: cfg.h, deviceScaleFactor: 1, mobile: cfg.mobile,
  });
  return cfg;
}

export async function clearSite(page) {
  const origin = new URL(cfg.site).origin;
  await page.cdp("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
}

/** 预授权通知/剪贴板等权限，避免脚本被浏览器权限弹窗打断（弹窗会把控制权交还用户）。 */
export async function grantPerms(page) {
  try {
    await page.cdp("Browser.grantPermissions", {
      origin: new URL(cfg.site).origin,
      permissions: ["notifications", "clipboardReadWrite", "clipboardSanitizedWrite"],
    });
    return true;
  } catch (e) {
    return false;
  }
}

/** 打开站点并等待首屏稳定（不截图，避免导航未完成时卡住）。 */
export async function open(page, tag, waitMs = 3000) {
  await grantPerms(page);
  await page.goto(cfg.site + "?v=" + tag + Date.now(), { timeout: 60000 });
  await page.waitForLoadState("load").catch(() => {});
  await page.waitForTimeout(waitMs);
}

/** 页面事实快照：URL / 标题 / 可见文案 / 关键控件 / 主题 / 能力。 */
export async function facts(page) {
  return page.evaluate(() => {
    const txt = document.body.innerText || "";
    const norm = txt.replace(/\s+/g, " ").trim();
    const buttons = [...document.querySelectorAll("button, [role=button], a")]
      .map((b) => (b.getAttribute("aria-label") || b.innerText || "").trim())
      .filter(Boolean);
    return {
      hash: location.hash,
      title: document.title,
      text: norm.slice(0, 800),
      textLen: norm.length,
      buttons: [...new Set(buttons)].slice(0, 40),
      theme: document.documentElement.dataset.theme || "",
      lang: document.documentElement.lang || "",
      secure: isSecureContext,
      hasSubtle: !!crypto.subtle,
      hasBigInt: typeof BigInt !== "undefined",
      hasRTCPeer: typeof RTCPeerConnection !== "undefined",
      hasMediaDevices: !!navigator.mediaDevices?.getUserMedia,
      hasNotification: typeof Notification !== "undefined",
      hasBarcode: typeof self.BarcodeDetector === "function",
    };
  });
}

/** 按可见文本点击（兼容按钮 / role=button / 链接 / 纯图标按钮的 title）。返回是否点中。 */
export async function clickText(page, text, exact = false) {
  return page.evaluate(({ t, exact }) => {
    const els = [...document.querySelectorAll("button, [role=button], a, li, div[tabindex]")];
    const pick = (e) => (
      e.getAttribute("aria-label") || e.getAttribute("title") || e.innerText || ""
    ).replace(/\s+/g, " ").trim();
    const el = exact ? els.find((e) => pick(e) === t) : els.find((e) => pick(e).includes(t));
    if (!el) return false;
    el.click();
    return true;
  }, { t: text, exact });
}

/** 勾选第一个复选框。 */
export async function checkFirst(page) {
  return page.evaluate(() => {
    const cb = document.querySelector('input[type="checkbox"]');
    if (!cb) return false;
    if (!cb.checked) cb.click();
    return true;
  });
}

/**
 * 确保本机有身份：手机 UA 建号（只在 /identity 时创建），返回 { created, hash }。
 * 已有身份时直接返回 false，不重复建号。
 */
export async function ensureIdentity(page) {
  await setDevice(page, "phone");
  await open(page, "identity-check", 2600);
  let f = await facts(page);
  if (f.hash.startsWith("#/messages")) return { created: false, hash: f.hash };
  if (!f.hash.startsWith("#/identity")) return { created: false, hash: f.hash };
  await clickText(page, "创建身份");
  await page.waitForTimeout(2200);
  await checkFirst(page);
  await page.waitForTimeout(400);
  await clickText(page, "收好了，开始用");
  await page.waitForTimeout(2800);
  f = await facts(page);
  return { created: true, hash: f.hash };
}

/** 截图（可选证据）：浏览器截图能力异常时不中断用例，只记录原因。 */
export async function shot(page, name) {
  const path = OUT + "/" + name + ".png";
  try {
    await page.screenshot({ path });
    return { path, ok: true };
  } catch (e) {
    return { path, ok: false, error: String(e).slice(0, 160) };
  }
}

/** 断言汇总：返回 { pass, fail, rows }。 */
export function checker() {
  const rows = [];
  return {
    rows,
    ok(name, cond, detail = "") {
      rows.push({ name, pass: !!cond, detail });
      return !!cond;
    },
    summary() {
      const fail = rows.filter((r) => !r.pass);
      return { pass: rows.length - fail.length, fail: fail.length, rows };
    },
  };
}
