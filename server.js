import {createHash, timingSafeEqual} from 'node:crypto';
import {isAllowedOrigin} from './origin.js';
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {emptyState,validate} from './core.js';
const config=JSON.parse(fs.readFileSync(new URL('./config.json',import.meta.url),'utf8'));const dataDir=process.env.PLANNER_DATA_DIR||'data';fs.mkdirSync(dataDir,{recursive:true});const db=new DatabaseSync(path.join(dataDir,'planner.sqlite'));db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL)');db.prepare('INSERT OR IGNORE INTO state VALUES(1,0,?)').run(JSON.stringify(emptyState()));
const read=()=>{const r=db.prepare('SELECT * FROM state WHERE id=1').get();return {revision:r.revision,state:JSON.parse(r.body)}};
const publicAccess = process.env.PLANNER_PUBLIC_ACCESS === 'true';
const password = publicAccess ? undefined : process.env.PLANNER_PASSWORD;
if (process.env.RAILWAY_PROJECT_ID && !publicAccess && !password) throw new Error('Set PLANNER_PASSWORD before deploying on Railway');
const digest = value => createHash('sha256').update(value).digest();
const expected = password && digest('Basic ' + Buffer.from('planner:' + password).toString('base64'));

http.createServer(async(req,res)=>{
  if (req.url === '/healthz' && req.method === 'GET') {
    res.writeHead(200, {'Content-Type':'text/plain'});
    return res.end('ok');
  }
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (expected && !timingSafeEqual(expected, digest(req.headers.authorization || ''))) {
    res.writeHead(401, {'WWW-Authenticate':'Basic realm="Operator Planner", charset="UTF-8"', 'Cache-Control':'no-store'});
    return res.end('Sign in required');
  }
  if (expected) res.setHeader('Vary', 'Authorization');
  const send=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};if(req.url==='/api/state'){if(req.method==='GET')return send(200,read());if(req.method==='PUT'){try{if(!isAllowedOrigin(req.headers.origin,req.headers.host,config.allowedOrigins))return send(403,{error:'허용되지 않은 요청입니다.'});let body='';for await(const c of req){body+=c;if(body.length>2000000)return send(413,{error:'데이터가 너무 큽니다.'});}const v=JSON.parse(body);validate(v.state);const result=db.prepare('UPDATE state SET body=?, revision=revision+1 WHERE id=1 AND revision=?').run(JSON.stringify(v.state),v.revision);if(!result.changes)return send(409,{error:'다른 PC에서 변경했습니다. 최신 내용을 불러왔으니 다시 시도하세요.',...read()});return send(200,read());}catch(e){return send(400,{error:e.message});}}return send(405,{error:'지원하지 않는 요청'});}if(req.method!=='GET')return send(405,{});let pathname;try{pathname=decodeURIComponent(req.url.split('?')[0]);}catch{return send(400,{error:'잘못된 주소입니다.'});}const file=path.resolve('dist','.'+(pathname==='/'?'/index.html':pathname));if(!file.startsWith(path.resolve('dist')+path.sep))return send(403,{});fs.readFile(file,(err,data)=>{if(err)return send(404,{error:'파일을 찾을 수 없습니다.'});res.writeHead(200,{'Cache-Control':path.extname(file)==='.html'?'no-store':pathname.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache','Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream'});res.end(data);});}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Operator planner listening on port '+(process.env.PORT||3000)));
