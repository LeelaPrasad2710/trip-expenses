import 'dotenv/config';
import {start} from '../backend/server.js';
import {httpsOrigin} from './live-source.mjs';
const needed=['APP_MODE','APP_ORIGIN','DATABASE_URL','FIREBASE_PROJECT_ID'];
if(needed.some(k=>!process.env[k])||process.env.APP_MODE!=='production'){
 console.error('Live start refused: configure APP_MODE=production, APP_ORIGIN, DATABASE_URL, FIREBASE_PROJECT_ID.');process.exit(1);
}
try{
 process.env.APP_ORIGIN=httpsOrigin(process.env.APP_ORIGIN);
 process.env.APP_ORIGINS=(process.env.APP_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean).map(s=>httpsOrigin(s)).join(',');
 const app=await start({demo:false,host:'0.0.0.0'});
 console.log('Live TripLedger service listening on port '+app.port);
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>app.close().then(()=>process.exit(0)));
}catch{console.error('Live start failed. Verify host, Firebase and database settings (secret values are not printed).');process.exit(1)}
