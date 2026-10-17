import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/browser',fullyParallel:false,workers:1,timeout:45_000,
 expect:{timeout:15_000},reporter:[['list'],['html',{open:'never'}]],
 use:{baseURL:process.env.PLAYWRIGHT_BASE_URL||'http://localhost:4173',serviceWorkers:'block',trace:'retain-on-failure',screenshot:'only-on-failure',launchOptions:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--in-process-gpu','--enable-unsafe-swiftshader','--no-zygote']}:{}},
 webServer:process.env.PLAYWRIGHT_BASE_URL?undefined:{command:'npm run build && npm run preview -- --host 127.0.0.1',url:'http://localhost:4173',reuseExistingServer:false,timeout:90_000,env:{VITE_SUPABASE_URL:'https://irl-test.supabase.co',VITE_SUPABASE_ANON_KEY:'sb_publishable_irl_ui_test_fixture_only'}},
});
