'use strict';
// 阿瓦隆规则引擎：不涉及网络。所有秘密信息只通过 view() 按玩家过滤后发出。
const { randomInt, randomBytes } = require('crypto');
const QUESTS = { 6:[2,3,4,3,4], 7:[2,3,3,4,4], 8:[3,4,4,5,5], 9:[3,4,4,5,5], 10:[3,4,4,5,5] };
const EVIL_N = { 6:2, 7:3, 8:3, 9:3, 10:4 };
const DEFAULT_EXTRA = { 6:[], 7:['oberon'], 8:[], 9:['mordred'], 10:['mordred','oberon'] };
const EVIL = new Set(['morgana','assassin','mordred','oberon','minion']);
const NIGHT_SECS = 30, REVEAL_SECS = 3;
const TALK = [0,120,180,300];

const shuffle = a => { a = [...a]; for (let i=a.length-1;i>0;i--){ const j=randomInt(i+1); [a[i],a[j]]=[a[j],a[i]]; } return a; };
const fail = m => { const e = new Error(m); e.user = true; throw e; };
const failsNeeded = (size,q) => size>=7 && q===3 ? 2 : 1;

function rolesFor(size, extra) {
  const evil = ['morgana','assassin',...extra];
  while (evil.length < EVIL_N[size]) evil.push('minion');
  const good = ['merlin','percival'];
  while (good.length + evil.length < size) good.push('servant');
  return [...good, ...evil];
}
function newRoom(code, size) {
  if (!QUESTS[size]) fail('人数只能是 6 到 10 人');
  return { code, size, extra:DEFAULT_EXTRA[size], talk:180, lady:false, phase:'lobby', players:[], host:null, game:null, touched:Date.now() };
}
function addPlayer(room, rawName) {
  const name = String(rawName||'').trim().slice(0,8);
  if (!name) fail('先填一个名字');
  const same = room.players.find(p => p.name === name);
  if (same) {
    // 换浏览器或清了缓存：原座位离线时，用同名可以坐回去
    if (same.online) fail('这个名字已经有人用了');
    same.token = randomBytes(16).toString('hex');
    return same;
  }
  if (room.phase !== 'lobby') fail('这局已经开始了。如果你是掉线的玩家，请用原来的名字进入');
  if (room.players.length >= room.size) fail('房间已经满了');
  const p = { id:randomBytes(4).toString('hex'), token:randomBytes(16).toString('hex'), name, online:0, seen:Date.now() };
  room.players.push(p);
  if (!room.host) room.host = p.id;
  return p;
}
function startTeam(room) {
  const g = room.game;
  room.phase = 'team'; g.team = []; g.votes = {}; g.cards = {};
  g.deadline = room.talk ? Date.now() + room.talk*1000 : 0;
}
function nextLeader(room) { room.game.leader = (room.game.leader+1) % room.players.length; startTeam(room); }
function finish(room, winner, reason) { room.phase='end'; room.game.winner=winner; room.game.reason=reason; room.game.deadline=0; }
function endNight(room) { if (room.phase==='night') startTeam(room); }

function endVote(room) {
  const g = room.game, ids = room.players.map(p=>p.id);
  if (room.phase !== 'vote' || !ids.every(id=>id in g.votes)) return;
  const yes = ids.filter(id=>g.votes[id]).length, ok = yes*2 > ids.length;
  g.deadline = 0;
  g.history.push({ quest:g.quest, leader:ids[g.leader], team:g.team, votes:g.votes, ok, fails:null, won:null });
  g.last = { kind:'vote', ok, yes, no:ids.length-yes };
  if (ok) { g.rejects = 0; room.phase = 'quest'; g.cards = {}; }
  else if (++g.rejects === 5) finish(room,'evil','连续五次组队被否决');
  else nextLeader(room);
}

function endQuest(room) {
  const g = room.game;
  if (room.phase !== 'quest' || !g.team.every(id=>id in g.cards)) return;
  const fails = g.team.filter(id=>!g.cards[id]).length, won = fails < failsNeeded(room.size,g.quest);
  g.deadline = 0;
  Object.assign(g.history.at(-1), { fails, won });
  g.results.push(won); g.last = { kind:'quest', quest:g.quest, won, fails };
  if (g.results.filter(x=>!x).length === 3) finish(room,'evil','三次任务失败');
  else if (g.results.filter(x=>x).length === 3) room.phase = 'assassin';
  else if (g.lady && g.quest >= 1) room.phase = 'lady'; // 第 2、3、4 次任务后使用
  else { g.quest++; nextLeader(room); }
}

function act(room, me, m) {
  const g = room.game, host = room.host === me.id, ids = room.players.map(p=>p.id);
  const need = (ph, msg='现在不能这样操作') => { if (room.phase !== ph) fail(msg); };
  const hostOnly = () => { if (!host) fail('只有房主可以操作'); };
  switch (m.type) {
    case 'ping': break;
    case 'config': {
      need('lobby'); hostOnly();
      if (m.size !== undefined) {
        if (!Object.hasOwn(QUESTS, m.size)) fail('人数只能是 6 到 10 人');
        if (m.size < room.players.length) fail('房间里的人数已经超过这个数');
        room.size = Number(m.size); room.extra = DEFAULT_EXTRA[room.size];
      }
      if (m.toggle === 'mordred' || m.toggle === 'oberon') {
        const x = room.extra.includes(m.toggle) ? room.extra.filter(r=>r!==m.toggle) : [...room.extra, m.toggle];
        if (x.length > EVIL_N[room.size]-2) fail('这个人数放不下更多特殊坏人，先关掉一个');
        room.extra = x;
      }
      if (TALK.includes(m.talk)) room.talk = m.talk;
      if (typeof m.lady === 'boolean') room.lady = m.lady;
      break; }
    case 'kick': {
      need('lobby'); hostOnly();
      if (m.id === me.id) fail('不能移出自己');
      room.players = room.players.filter(p=>p.id!==m.id); break; }
    case 'leave': {
      need('lobby','游戏中不能退出房间');
      room.players = room.players.filter(p=>p!==me);
      if (host) room.host = room.players[0]?.id || null;
      break; }
    case 'start': {
      need('lobby'); hostOnly();
      if (room.players.length !== room.size) fail(`还差 ${room.size-room.players.length} 人`);
      const r = shuffle(rolesFor(room.size, room.extra));
      room.game = { roles:Object.fromEntries(ids.map((id,i)=>[id,r[i]])), ready:{}, quest:0, results:[], rejects:0,
        leader:randomInt(ids.length), team:[], votes:{}, cards:{}, history:[], last:null, target:null, deadline:Date.now()+NIGHT_SECS*1000 };
      // 湖中女神：开局在首任队长的上一位手里；past 记录拿过女神的人，不能再被查验
      if (room.lady) { const h = ids[(room.game.leader+ids.length-1)%ids.length]; room.game.lady = { holder:h, past:[h], checks:[] }; }
      room.phase = 'night'; break; }
    case 'ready': {
      need('night'); g.ready[me.id] = true;
      if (ids.every(id=>g.ready[id])) endNight(room);
      break; }
    case 'pick': {
      need('team'); if (ids[g.leader] !== me.id) fail('等队长选人');
      if (!ids.includes(m.id)) fail('没有这个玩家');
      if (g.team.includes(m.id)) g.team = g.team.filter(x=>x!==m.id);
      else if (g.team.length >= QUESTS[room.size][g.quest]) fail('人数已经选满，先取消一个');
      else g.team = [...g.team, m.id];
      break; }
    case 'propose': {
      need('team'); if (ids[g.leader] !== me.id) fail('等队长选人');
      if (g.team.length !== QUESTS[room.size][g.quest]) fail('队伍人数不对');
      room.phase = 'vote'; g.votes = {}; g.deadline = 0; break; }
    case 'vote': {
      need('vote'); g.votes[me.id] = m.yes === true;
      // 全员投完开始 3 秒倒数；期间改票不会重新计时，到点由 endVote 统一公布
      if (!g.deadline && ids.every(id=>id in g.votes)) g.deadline = Date.now() + REVEAL_SECS*1000;
      break; }
    case 'card': {
      need('quest'); if (!g.team.includes(me.id)) fail('你不在队伍里');
      if (m.success !== true && !EVIL.has(g.roles[me.id])) fail('好人只能出成功');
      g.cards[me.id] = m.success === true;
      // 与投票相同：全队选好后倒数 3 秒，期间可以改，到点由 endQuest 公布
      if (!g.deadline && g.team.every(id=>id in g.cards)) g.deadline = Date.now() + REVEAL_SECS*1000;
      break; }
    case 'inspect': {
      need('lady'); if (g.lady.holder !== me.id) fail('等湖中女神的持有者选择');
      if (!ids.includes(m.id) || g.lady.past.includes(m.id)) fail('不能查验拿过女神的人');
      g.lady.checks.push({ by:me.id, target:m.id, quest:g.quest });
      g.lady.past.push(m.id); g.lady.holder = m.id;
      g.quest++; nextLeader(room); break; }
    case 'stab': {
      need('assassin'); if (g.roles[me.id] !== 'assassin') fail('等刺客选择');
      if (!ids.includes(m.id) || EVIL.has(g.roles[m.id])) fail('请选一个好人');
      g.target = m.id;
      if (g.roles[m.id] === 'merlin') finish(room,'evil','刺客找到了梅林'); else finish(room,'good','三次任务成功，梅林没有暴露');
      break; }
    case 'reset': {
      hostOnly(); room.phase = 'lobby'; room.game = null; break; }
    default: fail('未知操作');
  }
}

// 某个玩家在夜里能知道的信息
function knowledge(room, id) {
  const R = room.game.roles, role = R[id], others = room.players.map(p=>p.id).filter(x=>x!==id);
  if (role === 'merlin') return others.filter(x=>EVIL.has(R[x]) && R[x] !== 'mordred');
  if (role === 'percival') return others.filter(x=>R[x]==='merlin' || R[x]==='morgana');
  if (EVIL.has(role) && role !== 'oberon') return others.filter(x=>EVIL.has(R[x]) && R[x] !== 'oberon');
  return [];
}
function view(room, me) {
  const g = room.game, v = { code:room.code, size:room.size, extra:room.extra, maxExtra:EVIL_N[room.size]-2, talk:room.talk, lady:room.lady, phase:room.phase,
    roleList:rolesFor(room.size,room.extra), quests:QUESTS[room.size], twoFails:room.size>=7, host:room.host, me:me.id, now:Date.now(),
    players:room.players.map(p=>({ id:p.id, name:p.name, online:p.online>0 })) };
  if (!g) return v;
  const ids = room.players.map(p=>p.id);
  Object.assign(v, { role:g.roles[me.id], evil:EVIL.has(g.roles[me.id]), knows:knowledge(room,me.id), quest:g.quest, results:g.results, rejects:g.rejects,
    leader:ids[g.leader], team:g.team, history:g.history, last:g.last, deadline:g.deadline,
    done: room.phase==='night' ? Object.keys(g.ready) : room.phase==='vote' ? Object.keys(g.votes) : room.phase==='quest' ? Object.keys(g.cards) : [],
    myVote: room.phase==='vote' ? g.votes[me.id] : undefined, myCard: room.phase==='quest' ? g.cards[me.id] : undefined });
  if (g.lady) {
    v.ladyHolder = g.lady.holder; v.ladyPast = g.lady.past; v.ladyLog = g.lady.checks; // 谁查了谁是公开的
    v.ladySeen = g.lady.checks.filter(c=>c.by===me.id).map(c=>({ id:c.target, evil:EVIL.has(g.roles[c.target]) })); // 结果只给查验者
  }
  if (room.phase === 'assassin') { v.evilIds = ids.filter(id=>EVIL.has(g.roles[id])); v.assassin = ids.find(id=>g.roles[id]==='assassin'); }
  if (room.phase === 'end') Object.assign(v, { roles:g.roles, winner:g.winner, reason:g.reason, target:g.target });
  return v;
}
module.exports = { newRoom, addPlayer, act, view, endNight, endVote, endQuest, rolesFor, EVIL, QUESTS, EVIL_N, NIGHT_SECS };
