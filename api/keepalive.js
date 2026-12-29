// 저장소(Upstash Redis 무료)가 잠들지 않게 하루 한 번 깨운다.
// Upstash 무료 저장소는 30일 동안 요청이 하나도 없으면 지워진다(15일, 22일째 경고 메일).
// 방학처럼 아무도 앱을 안 여는 기간에도 Vercel Cron(vercel.json)이 매일 이 주소를 불러 준다.
// 하는 일은 시간 한 줄 적기뿐이라 비용이 없다. CRON_SECRET을 설정하면 Vercel Cron만 부를 수 있다.
import { redis, HAS_DB } from "./_db.js";

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ ok: false });
  if (!HAS_DB) return res.status(503).json({ ok: false, db: "none" });
  try {
    await redis("SET", "keepalive", new Date().toISOString());
    res.json({ ok: true });
  } catch (err) {
    console.error("keepalive: db down", err?.message || "");
    res.status(503).json({ ok: false, db: "down" });
  }
}
