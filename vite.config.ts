import {isPublicSupabaseKey,siteOrigin,validProjectUrl} from './src/lib/environment';
import {defineConfig,loadEnv} from 'vite';
import react from '@vitejs/plugin-react';
import {VitePWA} from 'vite-plugin-pwa';
import {fileURLToPath,URL} from 'node:url';
export default defineConfig(({mode})=>{
 const env=loadEnv(mode,process.cwd(),'VITE_');
 const allowed=['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY','VITE_SITE_URL'];
 for(const key of Object.keys(env))if(!allowed.includes(key))throw new Error('Unexpected client environment variable: '+key+'. Keep secrets out of VITE_ variables.');
 const key=env.VITE_SUPABASE_ANON_KEY;
 if(key&&!key.includes('YOUR_')&&!isPublicSupabaseKey(key))throw new Error('Use a Supabase publishable or anon key only. Never bundle a secret, service-role or personal key.');
 if(env.VITE_SUPABASE_URL&&!env.VITE_SUPABASE_URL.includes('YOUR_')&&!validProjectUrl(env.VITE_SUPABASE_URL))throw new Error('Use a valid Supabase project origin.');
 const origin=siteOrigin(env.VITE_SITE_URL||'http://localhost:4173');
 return {
 plugins:[{name:'irl-public-origin',transformIndexHtml:html=>html.replaceAll('__IRL_ORIGIN__',origin)},react(),VitePWA({
  registerType:'prompt',injectRegister:false,
  includeAssets:['favicon.svg','icons/icon-192.png','icons/icon-512.png','offline.html'],
  manifest:{name:'IRL Club',short_name:'IRL Club',description:'Your next favorite memory starts here.',start_url:'/',scope:'/',display:'standalone',orientation:'any',background_color:'#0b0d0c',theme_color:'#0b0d0c',icons:[{src:'/icons/icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},{src:'/icons/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any maskable'}]},
  workbox:{globPatterns:['**/*.{js,css,woff2,png,svg,html}'],maximumFileSizeToCacheInBytes:3*1024*1024,globIgnores:['**/index.html'],navigateFallback:null,runtimeCaching:[{urlPattern:({request,url})=>request.mode==='navigate'&&url.origin===self.location.origin&&!url.pathname.startsWith('/auth/'),handler:'NetworkOnly',options:{precacheFallback:{fallbackURL:'/offline.html'}}}]},
 })],
 resolve:{alias:{'@':fileURLToPath(new URL('./src',import.meta.url))}},
 server:{host:'0.0.0.0',port:4173,strictPort:true,allowedHosts:[]},
 build:{target:'es2022',sourcemap:false,rolldownOptions:{output:{codeSplitting:{groups:[
  {name:'vendor-react',test:/node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,priority:30},
  {name:'vendor-supabase',test:/node_modules[\\/]@supabase[\\/]/,priority:30},
  {name:'vendor-forms',test:/node_modules[\\/](react-hook-form|zod|@hookform)[\\/]/,priority:20},
  {name:'vendor-ui',test:/node_modules[\\/](radix-ui|@radix-ui|sonner)[\\/]/,priority:20},
 ]}}}},
};});
