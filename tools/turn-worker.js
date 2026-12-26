/* 自己的 TURN 憑證服務（Cloudflare Worker）：讓手機 4G／5G、公司網路也能連線。做法見 README「跨網連線」。
   需要兩個機密變數，只放在 Cloudflare 後台，不要寫進程式碼：
     TURN_KEY_ID、TURN_KEY_API_TOKEN（在 Cloudflare 的 Realtime → TURN 建立金鑰時取得）
   網頁每次開房或加入時來拿一組 6 小時後失效的帳密，金鑰本身不會外流。 */
const ALLOW = ['https://cinnaroll19.github.io']; // 只有這些網站拿得到

export default {
  async fetch(req, env) {
    const from = req.headers.get('Origin') || '';
    if (!ALLOW.includes(from)) return new Response('forbidden', { status: 403 });
    const head = { 'Access-Control-Allow-Origin': from, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
    const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + env.TURN_KEY_ID + '/credentials/generate-ice-servers', {
      method: 'POST', headers: { Authorization: 'Bearer ' + env.TURN_KEY_API_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 21600 })
    });
    return r.ok ? new Response(await r.text(), { headers: head }) : new Response('{"iceServers":[]}', { status: 502, headers: head });
  }
};
