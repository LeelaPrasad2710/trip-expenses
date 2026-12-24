import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import './index.css';
class Boundary extends React.Component<{children:React.ReactNode},{failed:boolean}>{state={failed:false};static getDerivedStateFromError(){return {failed:true}};render(){return this.state.failed?<div className="login-screen"><div className="panel"><h2>Something went wrong</h2><p>Your saved data has not been erased. Try reloading.</p><button className="button primary" onClick={()=>location.reload()}>Reload</button></div></div>:this.props.children}}
createRoot(document.getElementById('root')!).render(<Boundary><App/></Boundary>);
if(import.meta.env.PROD&&'serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
