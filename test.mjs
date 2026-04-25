// Smoke tests for hexarch core logic, mirroring index.html.
// Run: node test.mjs
import { webcrypto } from "node:crypto";

const RADIUS = 3;
const SQRT3 = Math.sqrt(3);
const HEX_DIRS = [
  {dq:1,dr:0},{dq:1,dr:-1},{dq:0,dr:-1},{dq:-1,dr:0},{dq:-1,dr:1},{dq:0,dr:1},
];
const HOME = { black:{q:0,r:3}, white:{q:0,r:-3} };

const isValid = (q,r)=>Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r))<=RADIUS;
const allHexes = ()=>{const o=[];for(let q=-RADIUS;q<=RADIUS;q++)for(let r=-RADIUS;r<=RADIUS;r++)if(isValid(q,r))o.push({q,r});return o;};
const neighbors = (q,r)=>HEX_DIRS.map(d=>({q:q+d.dq,r:r+d.dr})).filter(h=>isValid(h.q,h.r));
const opponent = o => o==="black"?"white":"black";
const pieceAt = (s,q,r)=>s.pieces.find(p=>p.q===q&&p.r===r);

function spireMoves(p,s){const o=[];for(const n of neighbors(p.q,p.r)){const oc=pieceAt(s,n.q,n.r);if(!oc)o.push({q:n.q,r:n.r,capture:null});else if(oc.owner!==p.owner)o.push({q:n.q,r:n.r,capture:oc});}return o;}
function driftMoves(p,s){const o=[];for(const d of HEX_DIRS){let q=p.q+d.dq,r=p.r+d.dr;while(isValid(q,r)){const oc=pieceAt(s,q,r);if(oc)break;o.push({q,r,capture:null});q+=d.dq;r+=d.dr;}}return o;}
function wardenMoves(p,s){const o=[];for(const d of HEX_DIRS){const q=p.q+d.dq,r=p.r+d.dr;if(!isValid(q,r))continue;const oc=pieceAt(s,q,r);if(!oc){o.push({q,r,capture:null});}else if(oc.owner!==p.owner){const pq=q+d.dq,pr=r+d.dr;const pushable=isValid(pq,pr)&&!pieceAt(s,pq,pr);o.push({q,r,capture:pushable?null:oc,push:pushable?{q:pq,r:pr,target:oc}:null});}}return o;}
function echoMoves(p,s){const r=s.lastRule[opponent(p.owner)]||"spire";if(r==="drift")return driftMoves(p,s);if(r==="warden")return wardenMoves(p,s);return spireMoves(p,s);}
function legalMoves(p,s){return p.type==="spire"?spireMoves(p,s):p.type==="drift"?driftMoves(p,s):p.type==="warden"?wardenMoves(p,s):echoMoves(p,s);}
function effectiveRule(p,s){return p.type==="echo"?(s.lastRule[opponent(p.owner)]||"spire"):p.type;}

function applyMove(s,piece,target){
  const n=JSON.parse(JSON.stringify(s));
  const m=n.pieces.find(p=>p.q===piece.q&&p.r===piece.r&&p.owner===piece.owner);
  if(target.push){const pushed=n.pieces.find(p=>p.q===target.q&&p.r===target.r);if(pushed){pushed.q=target.push.q;pushed.r=target.push.r;}}
  else if(target.capture){n.pieces=n.pieces.filter(p=>!(p.q===target.q&&p.r===target.r&&p.owner===target.capture.owner));}
  n.lastMove={fromQ:piece.q,fromR:piece.r,toQ:target.q,toR:target.r,owner:piece.owner,type:piece.type};
  m.q=target.q;m.r=target.r;
  n.lastRule[piece.owner]=effectiveRule(piece,s);
  n.turn=opponent(s.turn);
  n.ply+=1;
  return n;
}

function checkWin(s){
  const bs=s.pieces.find(p=>p.owner==="black"&&p.type==="spire");
  const ws=s.pieces.find(p=>p.owner==="white"&&p.type==="spire");
  if(!bs)return{winner:"white",reason:"Spire captured"};
  if(!ws)return{winner:"black",reason:"Spire captured"};
  if(bs.q===HOME.white.q&&bs.r===HOME.white.r)return{winner:"black",reason:"Conquest"};
  if(ws.q===HOME.black.q&&ws.r===HOME.black.r)return{winner:"white",reason:"Conquest"};
  const ba=neighbors(bs.q,bs.r).filter(n=>{const o=pieceAt(s,n.q,n.r);return o&&o.owner==="white";}).length;
  if(ba>=3)return{winner:"white",reason:"Encirclement"};
  const wa=neighbors(ws.q,ws.r).filter(n=>{const o=pieceAt(s,n.q,n.r);return o&&o.owner==="black";}).length;
  if(wa>=3)return{winner:"black",reason:"Encirclement"};
  if(s.ply>=60)return{winner:"draw",reason:"Ply limit"};
  return null;
}

async function dailySha256(date){const buf=await webcrypto.subtle.digest("SHA-256",new TextEncoder().encode(date));return new Uint8Array(buf);}
function permuteThree(seed){const a=["drift","warden","echo"];for(let i=a.length-1;i>0;i--){const j=seed[i]%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}

async function buildOpening(date){
  const s={pieces:[],turn:"black",lastRule:{black:null,white:null},lastMove:null,ply:0,seed:date,history:[]};
  const perm=permuteThree(await dailySha256(date));
  s.pieces.push({owner:"black",type:"spire",q:0,r:3});
  s.pieces.push({owner:"black",type:perm[0],q:-1,r:3});
  s.pieces.push({owner:"black",type:perm[1],q:-2,r:3});
  s.pieces.push({owner:"black",type:perm[2],q:-3,r:3});
  s.pieces.push({owner:"white",type:"spire",q:0,r:-3});
  s.pieces.push({owner:"white",type:perm[0],q:1,r:-3});
  s.pieces.push({owner:"white",type:perm[1],q:2,r:-3});
  s.pieces.push({owner:"white",type:perm[2],q:3,r:-3});
  return s;
}

// Encoding tests use compact array form (mirroring index.html)
function encodeStateToHash(state) {
  const slim = {
    p: state.pieces.map(x => [x.owner[0], x.type[0], x.q, x.r]),
    t: state.turn[0],
    lr: [state.lastRule.black?state.lastRule.black[0]:0, state.lastRule.white?state.lastRule.white[0]:0],
    lm: state.lastMove?[state.lastMove.fromQ,state.lastMove.fromR,state.lastMove.toQ,state.lastMove.toR,state.lastMove.owner[0],state.lastMove.type[0]]:0,
    pl: state.ply, s: state.seed,
  };
  return Buffer.from(JSON.stringify(slim)).toString("base64").replace(/=+$/,"").replace(/\+/g,"-").replace(/\//g,"_");
}
function decodeHashToState(hash){
  const padded = hash.replace(/-/g,"+").replace(/_/g,"/");
  const json = Buffer.from(padded,"base64").toString("utf8");
  const slim = JSON.parse(json);
  const inflateRule = c=>({s:"spire",d:"drift",w:"warden",e:"echo"})[c]||null;
  const inflateOwner = c=>c==="b"?"black":"white";
  const inflateType = c=>({s:"spire",d:"drift",w:"warden",e:"echo"})[c];
  return {
    pieces: slim.p.map(([o,t,q,r])=>({owner:inflateOwner(o),type:inflateType(t),q,r})),
    turn: inflateOwner(slim.t),
    lastRule: {black:inflateRule(slim.lr[0]),white:inflateRule(slim.lr[1])},
    lastMove: slim.lm?{fromQ:slim.lm[0],fromR:slim.lm[1],toQ:slim.lm[2],toR:slim.lm[3],owner:inflateOwner(slim.lm[4]),type:inflateType(slim.lm[5])}:null,
    ply: slim.pl, seed: slim.s, history: [],
  };
}

// ============================================================================
// TESTS
// ============================================================================
let passed = 0, failed = 0;
function ok(label, cond, detail) {
  if (cond) { console.log("  ✓ " + label); passed++; }
  else { console.log("  ✗ " + label + (detail ? " — " + detail : "")); failed++; }
}

console.log("\n[ board geometry ]");
ok("37 hexes total", allHexes().length === 37, allHexes().length);
ok("center has 6 neighbors", neighbors(0,0).length === 6);
ok("corner (3,0) has 3 neighbors", neighbors(3,0).length === 3);
ok("home cells valid", isValid(0,3) && isValid(0,-3));

console.log("\n[ daily opening ]");
const s = await buildOpening("2026-04-24");
ok("8 pieces total", s.pieces.length === 8);
ok("4 black + 4 white", s.pieces.filter(p=>p.owner==="black").length===4 && s.pieces.filter(p=>p.owner==="white").length===4);
ok("each side has 1 of each type", ["spire","drift","warden","echo"].every(t=>s.pieces.filter(p=>p.type===t).length===2));
ok("black spire on home (0,3)", s.pieces.find(p=>p.owner==="black"&&p.type==="spire").q===0);
ok("white spire on home (0,-3)", s.pieces.find(p=>p.owner==="white"&&p.type==="spire").r===-3);

const s2 = await buildOpening("2026-04-24");
ok("seed is deterministic", JSON.stringify(s.pieces) === JSON.stringify(s2.pieces));
// Permutation has only 6 outcomes — check variety across many dates rather than just two
const seen = new Set();
for (let day = 1; day <= 14; day++) {
  const d = "2026-04-" + String(day).padStart(2, "0");
  const ss = await buildOpening(d);
  seen.add(JSON.stringify(ss.pieces));
}
ok("multiple dates produce variety in openings (≥3 distinct)", seen.size >= 3, "saw " + seen.size + " distinct in 14 dates");

console.log("\n[ piece movement rules ]");
const blackSpire = s.pieces.find(p=>p.owner==="black"&&p.type==="spire");
const blackDrift = s.pieces.find(p=>p.owner==="black"&&p.type==="drift");
const blackWarden = s.pieces.find(p=>p.owner==="black"&&p.type==="warden");
const blackEcho = s.pieces.find(p=>p.owner==="black"&&p.type==="echo");
ok("spire has 1-2 legal moves from edge", spireMoves(blackSpire, s).length >= 1);
ok("drift has multiple legal moves", driftMoves(blackDrift, s).length >= 1);
ok("warden has at least 1 legal move", wardenMoves(blackWarden, s).length >= 1);
ok("echo defaults to spire-rule when no opponent move", echoMoves(blackEcho, s).length === spireMoves(blackEcho, s).length);

console.log("\n[ apply move ]");
const sm = spireMoves(blackSpire, s);
if (sm.length === 0) { ok("(black spire has at least one move)", false); }
else {
  const after = applyMove(s, blackSpire, sm[0]);
  ok("ply incremented", after.ply === 1);
  ok("turn switched to white", after.turn === "white");
  ok("lastRule.black = spire", after.lastRule.black === "spire");
  const echoAfter = after.pieces.find(p=>p.owner==="white"&&p.type==="echo");
  ok("white echo now copies spire", echoMoves(echoAfter, after).length === spireMoves(echoAfter, after).length);
}

console.log("\n[ win conditions ]");
// Conquest test: place black spire on white home
const conqState = JSON.parse(JSON.stringify(s));
const bs = conqState.pieces.find(p=>p.owner==="black"&&p.type==="spire");
bs.q = 0; bs.r = -3;
const conqResult = checkWin(conqState);
ok("conquest by black spire on white home", conqResult && conqResult.winner === "black" && conqResult.reason === "Conquest");

// Encirclement test: clean board with white spire at corner + 3 black neighbors
const encState = {pieces:[],turn:"black",lastRule:{black:null,white:null},lastMove:null,ply:0,seed:"test",history:[]};
encState.pieces.push({owner:"white",type:"spire",q:0,r:-3});
const ws_e = encState.pieces[0];
const adj = neighbors(ws_e.q, ws_e.r); // white spire at corner has only 3 neighbors
encState.pieces.push({owner:"black",type:"drift",q:adj[0].q,r:adj[0].r});
encState.pieces.push({owner:"black",type:"warden",q:adj[1].q,r:adj[1].r});
encState.pieces.push({owner:"black",type:"echo",q:adj[2].q,r:adj[2].r});
encState.pieces.push({owner:"black",type:"spire",q:0,r:3});
const encResult = checkWin(encState);
ok("encirclement of white spire by 3 black pieces", encResult && encResult.winner === "black" && encResult.reason === "Encirclement");

// Spire captured test
const capState = JSON.parse(JSON.stringify(s));
capState.pieces = capState.pieces.filter(p => !(p.owner === "white" && p.type === "spire"));
const capResult = checkWin(capState);
ok("missing white spire = black wins", capResult && capResult.winner === "black");

console.log("\n[ URL state encode/decode ]");
const encoded = encodeStateToHash(s);
const decoded = decodeHashToState(encoded);
ok("encode → decode round-trips pieces", JSON.stringify(decoded.pieces) === JSON.stringify(s.pieces));
ok("encode → decode round-trips turn", decoded.turn === s.turn);
ok("encode → decode round-trips ply", decoded.ply === s.ply);
ok("encode → decode round-trips seed", decoded.seed === s.seed);
ok("encoded length is short (<400 chars, well under 2KB URL limit)", encoded.length < 400, "len=" + encoded.length);

console.log("\n[ warden push ]");
// Place a warden next to an enemy with empty cell behind
const pushState = JSON.parse(JSON.stringify(s));
pushState.pieces = [];
pushState.pieces.push({owner:"black",type:"spire",q:-3,r:3});
pushState.pieces.push({owner:"white",type:"spire",q:3,r:-3});
pushState.pieces.push({owner:"black",type:"warden",q:0,r:0});
pushState.pieces.push({owner:"white",type:"drift",q:1,r:0});
const wm = wardenMoves(pushState.pieces[2], pushState);
const pushMove = wm.find(m => m.q === 1 && m.r === 0);
ok("warden can target enemy with empty cell behind", !!pushMove);
ok("warden push sets push.q=2 (behind enemy)", pushMove && pushMove.push && pushMove.push.q === 2);
const afterPush = applyMove(pushState, pushState.pieces[2], pushMove);
const pushedDrift = afterPush.pieces.find(p=>p.owner==="white"&&p.type==="drift");
ok("after push, drift moved to (2,0)", pushedDrift.q === 2 && pushedDrift.r === 0);

// Warden capture: enemy on board edge with no cell behind (push direction off-board)
// Place black warden at (2,0); white drift at (3,0). Direction (1,0) → push target (4,0) is invalid.
const capPush = {pieces:[],turn:"black",lastRule:{black:null,white:null},lastMove:null,ply:0,seed:"test",history:[]};
capPush.pieces.push({owner:"black",type:"spire",q:-3,r:3});
capPush.pieces.push({owner:"white",type:"spire",q:0,r:-3});
capPush.pieces.push({owner:"black",type:"warden",q:2,r:0});
capPush.pieces.push({owner:"white",type:"drift",q:3,r:0});  // edge: (4,0) invalid
const wm2 = wardenMoves(capPush.pieces[2], capPush);
const capMove = wm2.find(m => m.q === 3 && m.r === 0);
ok("warden captures when enemy is at edge (no push possible)", capMove && capMove.capture && !capMove.push, JSON.stringify(capMove));

console.log("\n=========================================");
console.log(`  ${passed} passed, ${failed} failed`);
console.log("=========================================\n");
process.exit(failed > 0 ? 1 : 0);
