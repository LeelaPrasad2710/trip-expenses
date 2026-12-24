import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {readOriginalSource,firebasePublicConfig,httpsOrigin} from './live-source.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const rl=createInterface({input:process.stdin,output:process.stdout});
try{
 const source=process.argv[2]||await rl.question('Original trip-expenses ZIP or old project folder: ');
 const original=await readOriginalSource(source);
 const config=firebasePublicConfig(original);
 // If user currently does not know the frontend URL, leave origin to be configured explicitly.
 const oldApi=process.env.LIVE_API_ORIGIN||original.frontend.VITE_API_URL||'https://trip-expenses.onrender.com';
 const api=httpsOrigin(oldApi,'Render API URL');
 console.log('Existing API:',api);
 const answer=(process.argv[3]!==undefined?process.argv[3]==='--render-only'?'':process.argv[3]:await rl.question('Existing frontend URL (HTTPS), or press Enter to use the Render URL for the first live test: ')).trim();
 const origin=answer?httpsOrigin(answer):api;
 const render={APP_MODE:'production',APP_ORIGIN:origin,APP_ORIGINS:origin===api?api:origin+','+api,FIREBASE_PROJECT_ID:config.VITE_FIREBASE_PROJECT_ID,...config,NODE_VERSION:'24'};
 const folder=path.join(root,'data','live-setup');await fs.mkdir(folder,{recursive:true});
 // Only the public Firebase WEB app config and origins are written; no DATABASE_URL or access token.
 const lines=o=>Object.entries(o).map(([k,v])=>k+'='+v).join('\n')+'\n';
 await fs.writeFile(path.join(folder,'render-public-settings.txt'),lines(render),{mode:0o600});
 await fs.writeFile(path.join(folder,'frontend-public-settings.txt'),lines(config),{mode:0o600});
 const vercel={framework:'vite',installCommand:'npm ci',buildCommand:'npm run build:live',outputDirectory:'dist',rewrites:[{source:'/api/:path*',destination:api+'/api/:path*'}]};
 await fs.writeFile(path.join(folder,'vercel.generated.json'),JSON.stringify(vercel,null,2)+'\n',{mode:0o600});
 console.log('Prepared data/live-setup/render-public-settings.txt and frontend-public-settings.txt.');
 console.log('DATABASE_URL was NOT copied. Keep your existing Render secret; rotate it safely before cutover.');
 console.log('Prepared data/live-setup/vercel.generated.json. If retaining Vercel, copy it to project root as vercel.json.');
 console.log('Frontend origin:',origin);
 console.log('No PostgreSQL or Firebase connection attempted; no live service changed.');
}catch(e){console.error('Setup stopped: '+e.message);process.exitCode=1;}finally{rl.close();}
