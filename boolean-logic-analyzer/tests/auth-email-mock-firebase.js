const users = JSON.parse(localStorage.getItem('__mock_users')||'{}'); let cur=null, cb=null; const calls=(window.__calls=window.__calls||[]);
const persist=()=>localStorage.setItem('__mock_users',JSON.stringify(users));
const err=(c)=>{const e=new Error(c);e.code=c;return e;};
const sess=localStorage.getItem('__mock_cur'); if(sess&&users[sess]) cur=users[sess];
export const getAuth=()=>({get currentUser(){return cur;}});
export class GoogleAuthProvider{setCustomParameters(){}} export class GithubAuthProvider{}
export const onAuthStateChanged=(a,f)=>{cb=f; setTimeout(()=>f(cur),0);};
const set=(u)=>{cur=u; localStorage.setItem('__mock_cur',u?u.email:''); cb&&cb(cur);};
export const createUserWithEmailAndPassword=async(a,e,p)=>{calls.push(['create',e,p.length]); if(users[e])throw err('auth/email-already-in-use'); users[e]={uid:'u'+e,email:e,displayName:null,photoURL:null,providerData:[{providerId:'password',email:e}],_p:p}; persist(); set(users[e]); return {user:users[e]};};
export const updateProfile=async(u,d)=>{calls.push(['profile',d.displayName]); users[u.email].displayName=d.displayName; persist();};
export const signInWithEmailAndPassword=async(a,e,p)=>{calls.push(['signin',e]); const u=users[e]; if(!u) throw err('auth/invalid-credential'); if(u._p!==p) throw err('auth/invalid-credential'); set(u); return {user:u};};
export const sendPasswordResetEmail=async(a,e)=>{calls.push(['reset',e]);};
export const signInWithPopup=async()=>{calls.push(['popup']); const u={uid:'g1',email:'g@x.com',displayName:'Goo User',photoURL:'',providerData:[{providerId:'google.com'}]}; set(u); return {user:u};};
export const signOut=async()=>{calls.push(['signout']); set(null);};
