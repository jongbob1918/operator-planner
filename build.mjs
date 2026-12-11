import {build} from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';
// Build separately so an open page can finish loading the release it requested.
const stage='work/build-stage';
await build({build:{outDir:stage,emptyOutDir:true}});
await fs.mkdir('dist',{recursive:true});
for(const entry of await fs.readdir(stage)){if(entry==='index.html')continue;await fs.cp(path.join(stage,entry),path.join('dist',entry),{recursive:true});}
// Publish the HTML only after all its assets are available; keep older hashed assets.
await fs.copyFile(path.join(stage,'index.html'),'dist/.index.next.html');
await fs.rename('dist/.index.next.html','dist/index.html');
console.log('Published HTML atomically; existing versioned assets retained.');
