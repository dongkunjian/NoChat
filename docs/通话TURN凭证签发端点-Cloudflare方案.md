# 通话 TURN 凭证签发端点（Cloudflare Worker 方案）

> P0-2 第 4 项：代码等老板确认是否上 Cloudflare，本文件先给可直接部署的完整方案。
> 依据：`调研-通话真实化TURN方案-20261214.md` §3.3（Cloudflare 官方 Worker 示例已实时核验）。

## 架构

```
NoChat PWA ──POST /turn-creds──→ Cloudflare Worker ──HMAC(secret, ts:user)──→ 短期凭证
                                        │
                                        └─ 不存用户数据、不做信令、无状态
```

- TURN 服务器：香港/东京轻量 VPS + coturn（`use-auth-secret`，REST API 凭证模式）。
- Worker：只做 HMAC 计算，把 coturn secret 换成 `username=timestamp` + `credential=HMAC-SHA1(secret, username)`，TTL 24h。
- 与 NoChat「无后端」不冲突：Worker 无状态、不存数据、可随时替换。

## Worker 代码（约 40 行，Cloudflare 免费层即可）

```js
// worker.js — Cloudflare Worker
// 环境变量（wrangler secret put）：
//   TURN_SECRET  = coturn 的 static-auth-secret
//   TURN_REALM   = coturn realm（如 nochat）
//   ALLOW_ORIGIN = https://mynochat.github.io （或 *）

const enc = new TextEncoder();

async function hmacSha1Base64(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: cors });

    const ttl = 86400; // 24h
    const username = String(Math.floor(Date.now() / 1000) + ttl);
    const credential = await hmacSha1Base64(env.TURN_SECRET, username);
    return new Response(JSON.stringify({
      urls: ['turn:turn.yourdomain.com:3478', 'turns:turn.yourdomain.com:5349?transport=tcp'],
      username,
      credential,
      ttl
    }), {
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
    });
  }
};
```

## coturn 配置（VPS）

```ini
# /etc/turnserver.conf
listening-port=3478
tls-listening-port=5349
fingerprint
lt-cred-mech
use-auth-secret
static-auth-secret=YOUR_LONG_RANDOM_SECRET   # 与 Worker 的 TURN_SECRET 相同
realm=nochat
cert=/etc/letsencrypt/live/turn.yourdomain.com/fullchain.pem
pkey=/etc/letsencrypt/live/turn.yourdomain.com/privkey.pem
no-multicast-peers
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
```

开放 UDP/TCP 3478、TCP 5349，以及 relay 端口段（如 49152-65535/UDP）。

## PWA 侧接入（已预留）

`src/core/call-turn.ts` 已支持用户自填 TURN（L2）。若上 L3，只需在 `getIceServers()` 里加一次惰性 fetch：

```ts
// 伪代码：24h 缓存，失败静默降级为纯 STUN
const cached = memoryCache.turnCreds
if (!cached || Date.now() > cached.expiresAt) {
  const r = await fetch('https://turn-creds.yourdomain.workers.dev', { method: 'POST' })
  if (r.ok) memoryCache.turnCreds = await r.json()
}
```

凭证不需要进 Nostr 事件：两端各自向 Worker 要（短期公共凭证，无需经过信令）。

## 成本

| 项 | 费用 |
|---|---|
| Cloudflare Worker | ¥0（免费层 10 万请求/天） |
| 香港/东京 VPS（1C1G，含流量） | 约 ¥25–60/月 |
| 域名（可选，已有则 0） | 约 ¥60/年 |

## 上线前检查

- [ ] `static-auth-secret` 足够长且仅 Worker/coturn 知道
- [ ] Worker 限制来源（ALLOW_ORIGIN）或加简单限流
- [ ] 凭证 TTL 24h；长通话用 `pc.setConfiguration()` 热刷新
- [ ] 大陆实测：Worker 域名可达性（Cloudflare 免费域名 `*.workers.dev` 在大陆不稳定，建议挂自有域名）
- [ ] 监控：Worker 错误率、coturn 带宽
