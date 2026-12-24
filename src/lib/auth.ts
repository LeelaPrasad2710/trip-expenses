import {tokenProvider,type User} from './api';
export const cloud=Boolean(import.meta.env.VITE_FIREBASE_PROJECT_ID);
let firebase:Promise<{auth:import('firebase/auth').Auth;mod:typeof import('firebase/auth')}>|undefined;
async function init(){
 if(!firebase)firebase=Promise.all([import('firebase/app'),import('firebase/auth')]).then(([app,mod])=>{const instance=app.initializeApp({apiKey:import.meta.env.VITE_FIREBASE_API_KEY,authDomain:import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,projectId:import.meta.env.VITE_FIREBASE_PROJECT_ID,appId:import.meta.env.VITE_FIREBASE_APP_ID});const auth=mod.getAuth(instance);tokenProvider(async()=>auth.currentUser?.getIdToken()||null);return {auth,mod}});return firebase;
}
export async function watch(cb:(u:User|null)=>void){const {auth,mod}=await init();return mod.onAuthStateChanged(auth,u=>cb(u?{uid:u.uid,name:u.displayName||u.email||'Traveller',demo:false}:null))}
export async function signIn(){const {auth,mod}=await init();await mod.signInWithPopup(auth,new mod.GoogleAuthProvider())}
export async function signOut(){const {auth,mod}=await init();await mod.signOut(auth)}
