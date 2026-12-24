import {spawn} from 'node:child_process';
const npm=process.platform==='win32'?'npm.cmd':'npm';
const children=[spawn(process.execPath,['backend/server.js'],{stdio:'inherit'}),spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1'],{stdio:'inherit'})];
let closing=false;function close(code=0){if(closing)return;closing=true;for(const child of children)child.kill();setTimeout(()=>process.exit(code),100)}
for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>close());for(const child of children){child.on('exit',code=>close(code||0));child.on('error',()=>close(1))}
