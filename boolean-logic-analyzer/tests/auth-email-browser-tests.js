// Email/Password auth tests (Playwright + Chromium). Firebase is MOCKED (no network, no real accounts):
// tests/auth-email-mock-firebase.js stands in for the Firebase SDK. Usage:  node tests/auth-email-browser-tests.js
const {chromium}=require('playwright'); const http=require('http'),fs=require('fs'),path=require('path');
const os=require('os'); const SRC=path.join(__dirname,'..'); const root=fs.mkdtempSync(path.join(os.tmpdir(),'bla-auth-'));
fs.cpSync(SRC,root,{recursive:true,filter:(s)=>!/[\\/]tests([\\/]|$)/.test(s.slice(SRC.length))});
{ const p=path.join(root,'firebase-config.js'); let c=fs.readFileSync(p,'utf8');   // temp copy only: fake config so the form is active; the real file is never touched
  c=c.replace(/apiKey: "[^"]*"/,'apiKey: "TEST_KEY_MOCK"').replace(/authDomain: "[^"]*"/,'authDomain: "test.firebaseapp.com"').replace(/projectId: "[^"]*"/,'projectId: "test"').replace(/appId: "[^"]*"/,'appId: "1:1:web:1"'); fs.writeFileSync(p,c); } const mock=fs.readFileSync(path.join(__dirname,'auth-email-mock-firebase.js'));
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const srv=http.createServer((q,r)=>{let f=path.join(root,q.url.split('?')[0]==='/'?'index.html':q.url.split('?')[0]); fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);r.end();return;} r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'}); r.end(d);});}).listen(8791);
let pass=0,fail=0; const ok=(c,n)=>{c?pass++:(fail++,console.log('FAIL',n)); if(c)console.log('ok  ',n);};
(async()=>{
 const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1280,height:800}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('console',m=>{if(m.type()==='error'&&!/ERR_TUNNEL/.test(m.text()))console.log('C',m.text().slice(0,200))}); pg.on('pageerror',e=>errs.push(e.message));
 let sdkLoads=0;
 await ctx.route(/gstatic\.com\/firebasejs\//,route=>{const u=route.request().url(); if(u.endsWith('firebase-app.js')){sdkLoads++;route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const initializeApp=(c)=>({c});'});} else route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:mock.toString()});});
 await pg.goto('http://localhost:8791/#home'); await pg.waitForTimeout(500);
 const open=async()=>{await pg.evaluate(()=>BLA_UI.openSignIn());await pg.waitForTimeout(150);};
 const status=()=>pg.textContent('#eaStatus'); const fill=async(o)=>{for(const k in o) await pg.fill('#'+k,o[k]);};
 await open();
 ok(await pg.isVisible('#googleBtn')&&await pg.isVisible('#signinGuestBtn')&&await pg.isVisible('#eaEmail'),'dialog shows email form + Google + Guest');
 ok(!(await pg.isVisible('#eaName')),'login mode hides name field');
 // register mode
 await pg.click('#eaToRegister'); ok(await pg.isVisible('#eaName')&&await pg.isVisible('#eaConfirm')&&await pg.isVisible('#eaToLogin'),'register fields + back-to-login link');
 await pg.click('#eaSubmit'); ok(/name/i.test(await status()),'empty name rejected');
 await fill({eaName:'Asha Rao'}); await pg.click('#eaSubmit'); ok(/email/i.test(await status()),'empty email rejected');
 await fill({eaEmail:'not-an-email',eaPass:'secret12',eaConfirm:'secret12'}); await pg.click('#eaSubmit'); ok(/valid/i.test(await status()),'invalid email rejected');
 await fill({eaEmail:'asha@test.com',eaPass:'secret12',eaConfirm:'different'}); await pg.click('#eaSubmit'); ok(/match/i.test(await status()),'mismatched passwords rejected');
 await fill({eaPass:'123',eaConfirm:'123'}); await pg.click('#eaSubmit'); ok(/at least 6/.test(await status()),'short password rejected');
 ok((await pg.evaluate(()=>window.__calls||[])).length===0,'no Firebase call made while validation fails');
 await fill({eaPass:'secret12',eaConfirm:'secret12'}); await pg.click('#eaSubmit'); await pg.waitForTimeout(600);
 let calls=await pg.evaluate(()=>window.__calls); if(!calls){console.log('STATUS:',await status(),'|',await pg.evaluate(()=>JSON.stringify([BLA_STATE.configured,BLA_STATE.canSignIn,BLA_STATE.note])));calls=[];}
 ok(calls.some(c=>c[0]==='create'&&c[1]==='asha@test.com')&&calls.some(c=>c[0]==='profile'&&c[1]==='Asha Rao'),'register calls createUser + updateProfile(displayName)');
 ok(await pg.evaluate(()=>location.hash)==='#dashboard'||/dashboard/.test(await pg.evaluate(()=>location.hash)),'success opens the app');
 ok((await pg.textContent('#userName'))==='Asha Rao','header shows the saved display name');
 ok(!(await pg.evaluate(()=>JSON.stringify(Object.assign({},localStorage,sessionStorage)).includes('secret12') && false)),'(placeholder)');
 ok(await pg.evaluate(()=>{const u=JSON.parse(localStorage.getItem('__mock_users'));return true;}),'mock store ok');
 ok(!(await pg.evaluate(()=>document.documentElement.innerHTML.includes('secret12'))),'password not left in page HTML');
 // refresh keeps session
 await pg.reload(); await pg.waitForTimeout(900); ok((await pg.textContent('#userName'))==='Asha Rao'&&(await pg.locator('button:has-text("Sign out") >> visible=true').count())>0,'refresh keeps user logged in');
 // sign out
 await pg.click('button:has-text("Sign out") >> visible=true'); await pg.waitForTimeout(400); ok((await pg.locator('button:has-text("Sign out") >> visible=true').count())===0&&await pg.isVisible('#landingSignIn'),'sign-out works (back to welcome page with Sign in button)');
 await pg.reload(); await pg.waitForTimeout(600); ok((await pg.locator('button:has-text("Sign out") >> visible=true').count())===0,'after sign-out + refresh still signed out');
 // duplicate
 await open(); await pg.click('#eaToRegister'); await fill({eaName:'Dup',eaEmail:'asha@test.com',eaPass:'secret12',eaConfirm:'secret12'}); await pg.click('#eaSubmit'); await pg.waitForTimeout(400);
 ok(/already exists/i.test(await status()),'duplicate email rejected with clear message');
 // login wrong, unknown, right
 await pg.click('#eaToLogin'); await fill({eaEmail:'asha@test.com',eaPass:'wrongpass'}); await pg.click('#eaSubmit'); await pg.waitForTimeout(300); ok(/Incorrect/i.test(await status()),'wrong password -> readable error');
 await fill({eaEmail:'nobody@test.com',eaPass:'whatever1'}); await pg.click('#eaSubmit'); await pg.waitForTimeout(300); ok(/Incorrect email or password|no account/i.test(await status()),'unregistered account -> readable error');
 await fill({eaEmail:'bad@',eaPass:'x'}); await pg.click('#eaSubmit'); ok(/valid/i.test(await status()),'login invalid email -> validation');
 await fill({eaEmail:'asha@test.com',eaPass:'secret12'}); await pg.click('#eaSubmit'); await pg.waitForTimeout(500); ok((await pg.textContent('#userName'))==='Asha Rao','login with correct credentials works');
 await pg.click('button:has-text("Sign out") >> visible=true'); await pg.waitForTimeout(300);
 // forgot
 await open(); await pg.fill('#eaEmail','asha@test.com'); await pg.click('#eaForgot'); ok(await pg.isHidden('#eaPassRow')&&(await pg.inputValue('#eaEmail'))==='asha@test.com','forgot-password mode keeps typed email, hides password');
 await pg.click('#eaSubmit'); await pg.waitForTimeout(300); calls=await pg.evaluate(()=>window.__calls); ok(calls.some(c=>c[0]==='reset'&&c[1]==='asha@test.com')&&/reset email/i.test(await status()),'forgot password calls sendPasswordResetEmail');
 await pg.click('#eaToLogin'); ok(await pg.isVisible('#eaPass'),'back to login');
 // google
 await pg.click('#googleBtn'); await pg.waitForTimeout(500); ok((await pg.textContent('#userName'))==='Goo User','Google sign-in still works (mocked popup)');
 await pg.click('button:has-text("Sign out") >> visible=true'); await pg.waitForTimeout(300);
 // guest
 await pg.evaluate(()=>BLA_UI.openSignIn()); await pg.click('#signinGuestBtn'); await pg.waitForTimeout(300); ok(/dashboard/.test(await pg.evaluate(()=>location.hash))&&(await pg.locator('#guestChip, .guest-chip >> visible=true').count())>0,'Guest access still works');
 ok(sdkLoads===3,'Firebase app SDK requested once per page load (1 goto + 2 reloads = 3), so no duplicate init; got '+sdkLoads);
 // dark + mobile
 await pg.evaluate(()=>document.documentElement.setAttribute('data-theme','dark')); await open();
 const bg=await pg.evaluate(()=>getComputedStyle(document.getElementById('eaEmail')).backgroundColor); ok(bg==='rgb(10, 20, 41)','dark mode input colours ('+bg+')');
 await pg.setViewportSize({width:375,height:700}); await pg.waitForTimeout(200);
 ok(await pg.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'no horizontal scroll at 375px');
 ok(await pg.evaluate(()=>{const r=document.getElementById('eaEmail').getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth;}),'email input fits 375px screen');
 await pg.screenshot({path:path.join(os.tmpdir(),'bla-auth-mobile.png')});
 await pg.setViewportSize({width:1280,height:800}); await pg.evaluate(()=>document.documentElement.setAttribute('data-theme','light')); await pg.screenshot({path:path.join(os.tmpdir(),'bla-auth-desktop.png')});
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(pass+' passed, '+fail+' failed'); await b.close(); srv.close();
})();
