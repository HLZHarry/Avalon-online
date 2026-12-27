'use strict';
// 每种人数随机打很多局，检查规则，以及任何人收到的数据里都没有泄露别人的身份。
const G = require('../game'), assert = require('assert');
const pick = a => a[Math.floor(Math.random()*a.length)];
const wins = {good:0,evil:0}, reasons = {};
for (const size of [6,7,8,9,10]) for (let t=0;t<600;t++) {
  const r = G.newRoom('1',size);
  for (let i=0;i<size;i++) G.addPlayer(r,'P'+i);
  assert.throws(()=>G.addPlayer(r,'extra'));
  const lady=t%2===1; G.act(r,r.players[0],{type:'config',lady});
  G.act(r,r.players[0],{type:'start'});
  const R = r.game.roles, vals = Object.values(R);
  assert.equal(vals.filter(x=>G.EVIL.has(x)).length, G.EVIL_N[size]);
  for (const role of ['merlin','percival','morgana','assassin']) assert.equal(vals.filter(x=>x===role).length,1);
  for (const p of r.players) {
    const k = G.view(r,p).knows.map(id=>R[id]), all = role=>vals.includes(role);
    const evil = vals.filter(x=>G.EVIL.has(x));
    const want = R[p.id]==='merlin' ? evil.filter(x=>x!=='mordred') : R[p.id]==='percival' ? ['merlin','morgana']
      : R[p.id]==='servant'||R[p.id]==='oberon' ? [] : (()=>{const e=evil.filter(x=>x!=='oberon'); e.splice(e.indexOf(R[p.id]),1); return e;})();
    assert.deepEqual([...k].sort(), want.sort());
  }
  let n=0, checks=0;
  if (lady) assert.equal(r.game.lady.holder, r.players[(r.game.leader+size-1)%size].id); else assert(!r.game.lady);
  while (r.phase!=='end') {
    assert(++n<500);
    for (const p of r.players) { const v=G.view(r,p); assert(!('roles' in v)); assert(!('votes' in v)); assert(!('cards' in v)); if (r.phase!=='assassin') assert(!v.evilIds && !v.assassin); assert(!JSON.stringify(v).includes(p.token)); }
    const g=r.game, lead=r.players[g.leader];
    if (r.phase==='night') r.players.forEach(p=>G.act(r,p,{type:'ready'}));
    else if (r.phase==='team') { while (g.team.length<G.QUESTS[size][g.quest]) { const id=pick(r.players).id; if(!g.team.includes(id)) G.act(r,lead,{type:'pick',id}); } G.act(r,lead,{type:'propose'}); }
    else if (r.phase==='vote') {
      r.players.forEach((p,i)=>{ if(i===size-1){ G.endVote(r); assert.equal(r.phase,'vote'); assert(!g.deadline); } G.act(r,p,{type:'vote',yes:Math.random()<.6}); });
      const d=g.deadline; assert(d && r.phase==='vote' && !G.view(r,r.players[0]).votes);
      const last=Math.random()<.6; G.act(r,r.players[0],{type:'vote',yes:last}); assert.equal(g.deadline,d); // 倒数中改票
      G.endVote(r); assert.equal(g.history.at(-1).votes[r.players[0].id],last); assert.notEqual(r.phase,'vote');
    }
    else if (r.phase==='quest') { const q=g.quest, team=[...g.team]; let f=0;
      for (const id of team) { const p=r.players.find(p=>p.id===id), e=G.EVIL.has(R[id]); if(!e) assert.throws(()=>G.act(r,p,{type:'card',success:false})); const s=!e||Math.random()<.4; if(!s) f++;
        G.endQuest(r); assert.equal(r.phase,'quest'); assert(!g.deadline);
        if (e) G.act(r,p,{type:'card',success:!s}); // 先出反的再改
        const d=g.deadline; G.act(r,p,{type:'card',success:s}); if (d) assert.equal(g.deadline,d); }
      assert(g.deadline && g.history.at(-1).fails===null);
      for (const p of r.players) assert.equal(G.view(r,p).myCard, g.cards[p.id]);
      G.endQuest(r); assert.notEqual(r.phase,'quest'); assert.equal(g.history.at(-1).fails,f);
      assert.equal(g.results[q], f < (size>=7&&q===3?2:1)); }
    else if (r.phase==='lady') {
      const L=g.lady, h=r.players.find(p=>p.id===L.holder); assert(g.results.length>=2 && g.results.length<=4);
      for (const id of L.past) assert.throws(()=>G.act(r,h,{type:'inspect',id}));
      const x=pick(r.players.filter(p=>!L.past.includes(p.id))); assert.throws(()=>G.act(r,x,{type:'inspect',id:h.id}));
      const before=r.players.map(p=>G.view(r,p).ladySeen.length), done=g.results.length;
      G.act(r,h,{type:'inspect',id:x.id}); checks++;
      r.players.forEach((p,i)=>{ const s=G.view(r,p).ladySeen; assert.equal(s.length,before[i]+(p===h?1:0)); if(p===h) assert.deepEqual(s.at(-1),{id:x.id,evil:G.EVIL.has(R[x.id])}); });
      assert(L.holder===x.id && r.phase==='team' && g.quest===done && checks===done-1); }
    else if (r.phase==='assassin') G.act(r,r.players.find(p=>R[p.id]==='assassin'),{type:'stab',id:pick(r.players.filter(p=>!G.EVIL.has(R[p.id]))).id});
  }
  wins[r.game.winner]++; reasons[r.game.reason]=(reasons[r.game.reason]||0)+1;
}
console.log('3000 局通过', wins, reasons);
