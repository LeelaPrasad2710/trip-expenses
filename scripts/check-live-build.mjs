import {loadEnv} from 'vite';
import {firebaseKeys} from './live-source.mjs';
const env={...loadEnv('production',process.cwd(),'VITE_'),...process.env};
const missing=firebaseKeys.filter(k=>!env[k]?.trim());
if(missing.length){console.error('Live build stopped. Set required Firebase web variables: '+missing.join(', '));process.exit(1);}
if(process.env.FIREBASE_PROJECT_ID&&process.env.FIREBASE_PROJECT_ID!==env.VITE_FIREBASE_PROJECT_ID){console.error('Live build stopped: frontend and backend Firebase project IDs differ.');process.exit(1);}
console.log('Live Firebase web configuration present. Building without demo mode.');
