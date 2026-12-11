import {test} from 'node:test';import assert from 'node:assert/strict';import {isAllowedOrigin} from './origin.js';import fs from 'node:fs';
const allowedOrigins=['https://planner.example.com'];
test('preview origin works through a reverse proxy',()=>assert(isAllowedOrigin(allowedOrigins[0],'127.0.0.1:3000',allowedOrigins)));
test('unlisted origins still blocked',()=>{for(const origin of ['https://attacker.example','null',allowedOrigins[0]+'.attacker.example'])assert.equal(isAllowedOrigin(origin,'127.0.0.1:3000',allowedOrigins),false);});
test('direct local requests still accepted',()=>assert(isAllowedOrigin('http://127.0.0.1:3000','127.0.0.1:3000',allowedOrigins)));
