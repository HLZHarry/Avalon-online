'use strict';
// 零依赖服务器：静态页面 + SSE 推送 + POST 操作。房间只存在内存里。
const http = require('http'), fs = require('fs'), path = require('path'), { randomInt } = require('crypto');
const G = require('./game');
const PORT = process.env.PORT || 3000, rooms = new Map(), streams = new Map();
const files = { '/':['index.html','text/html; charset=utf-8'], '/icon.png':['icon.png','image/png'], '/manifest.json':['manifest.json','application/manifest+json'] };
for (const k in files) files[k][0] = fs.readFileSync(path.join(__dirname,'public',files[k][0]));

const send = (res, code, obj) => { res.writeHead(code, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}); res.end(JSON.stringify(obj)); };
function push(room) {
  for (const p of room.players) for (const res of streams.get(p.id) || []) res.write(`data: ${JSON.stringify(G.view(room,p))}\n\n`);
}
function schedule(room) {
  clearTimeout(room.timer);
  const end = room.phase === 'night' ? G.endNight : room.phase === 'vote' && room.game.deadline ? G.endVote : room.phase === 'quest' && room.game.deadline ? G.endQuest : null;
  if (end) room.timer = setTimeout(() => { end(room); push(room); }, Math.max(0, room.game.deadline-Date.now()));
}
const find = (code, token) => { const room = rooms.get(String(code)); return [room, room && typeof token==='string' && room.players.find(p=>p.token===token)]; };
function drop(id) { for (const res of streams.get(id) || []) res.end(); streams.delete(id); }

function api(route, m) {
  if (route === '/api/create') {
    if (rooms.size >= 500) throw Object.assign(new Error('服务器房间太多，稍后再试'),{user:true});
    let code; do code = String(randomInt(1000,10000)); while (rooms.has(code));
    const room = G.newRoom(code, Number(m.size)), p = G.addPlayer(room, m.name);
    rooms.set(code, room); return { code, token:p.token };
  }
  if (route === '/api/join') {
    const room = rooms.get(String(m.code));
    if (!room) throw Object.assign(new Error('没有这个房间，检查一下房间号'),{user:true});
    const p = G.addPlayer(room, m.name); push(room); return { code:room.code, token:p.token };
  }
  const [room, me] = find(m.code, m.token);
  if (!me) throw Object.assign(new Error('房间已关闭，或你已被移出'),{user:true,gone:true});
  const now = Date.now(); room.touched = me.seen = now;
  const host = room.players.find(p=>p.id===room.host);
  let changed = m.type !== 'ping';
  if (host && host !== me && !host.online && now-host.seen > 60000) { room.host = me.id; changed = true; } // 房主掉线超过一分钟自动转移
  const old = room.players.map(p=>p.id);
  G.act(room, me, m);
  if (m.type !== 'ping') schedule(room);
  if (changed) push(room);
  for (const id of old) if (!room.players.some(p=>p.id===id)) drop(id);
  if (!room.players.length) rooms.delete(room.code);
  return { ok:true };
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/api/stream') {
    const [room, me] = find(url.searchParams.get('code'), url.searchParams.get('token'));
    if (!me) { res.writeHead(204); return res.end(); } // 204 让浏览器停止重连
    res.writeHead(200, {'content-type':'text/event-stream','cache-control':'no-store, no-transform','x-accel-buffering':'no'});
    if (!streams.has(me.id)) streams.set(me.id, new Set());
    streams.get(me.id).add(res); me.online = streams.get(me.id).size; me.seen = Date.now(); push(room);
    const beat = setInterval(()=>res.write(': hi\n\n'), 15000);
    res.on('close', () => { clearInterval(beat); const s = streams.get(me.id); s?.delete(res); me.online = s?.size || 0; me.seen = Date.now(); push(room); });
    return;
  }
  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    let body = ''; 
    req.on('data', c => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      try { send(res, 200, api(url.pathname, JSON.parse(body) || {})); }
      catch (e) { if (!e.user) console.error(e); send(res, 400, { error:e.user ? e.message : '出错了，再试一次', gone:!!e.gone }); }
    });
    return;
  }
  const f = req.method === 'GET' && files[url.pathname];
  if (!f) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, {'content-type':f[1],'cache-control':'no-cache'}); res.end(f[0]);
}).listen(PORT, () => console.log(`阿瓦隆已启动: http://localhost:${PORT}`));

setInterval(() => { for (const [c,r] of rooms) if (Date.now()-r.touched > 6*3600e3) { clearTimeout(r.timer); r.players.forEach(p=>drop(p.id)); rooms.delete(c); } }, 600000).unref();
