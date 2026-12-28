import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react-swc';
export default defineConfig({plugins:[react()],server:{host:'127.0.0.1',port:5173,strictPort:true,proxy:{'/api':'http://127.0.0.1:4000'}},build:{sourcemap:false,rolldownOptions:{input:{main:fileURLToPath(new URL('./index.html',import.meta.url)),pay:fileURLToPath(new URL('./pay.html',import.meta.url))}}}});
