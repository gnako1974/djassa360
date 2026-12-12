import express from 'express';
import {rateLimit} from 'express-rate-limit';
import {randomBytes,randomUUID,scrypt,createHash,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {connect,storage} from './database.js';
import {handle,page} from './commerce.js';

const derive = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const cookieName = '__Host-djassa';
const cookieOptions = {secure:true,httpOnly:true,sameSite:'lax',path:'/'};
const lifetime = 12*3600*1000;

export async function hash(password,salt=randomBytes(16).toString('hex')) {
  const result = await derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  return salt+':'+result.toString('hex');
}
async function send(res,response) {
  res.status(response.status);
  response.headers.forEach((value,name)=>res.set(name,value));
  res.end(Buffer.from(await response.arrayBuffer()));
}
function loginForm(create,error='') {
  const title=create?'Créer un compte':'Se connecter';
  const link=create?'/connexion':'/creer-un-compte';
  return page(title,`
    ${error?'<p role="alert">'+error+'</p>':''}
    <form method="post">
      <label>Adresse e-mail<input name="email" type="email" required maxlength="254" autocomplete="email"></label>
      <label>Mot de passe<input name="password" type="password" required minlength="12" maxlength="128"
        autocomplete="${create?'new-password':'current-password'}"></label>
      ${create?'<small>Utilisez au moins 12 caractères.</small>':''}
      <button class="cta">${create?'Continuer':'Se connecter'}</button>
    </form><p><a href="${link}">${create?'Déjà inscrit ? Se connecter':'Créer un compte'}</a></p>`,error?400:200);
}
export function application(db,config) {
  const origin=new URL(config.APP_URL).origin;
  if (!origin.startsWith('https://')) throw Error('APP_URL doit utiliser HTTPS');
  const app=express();
  app.disable('x-powered-by');
  app.set('case sensitive routing',true);
  const env={BUCKET:storage(db),KKIAPAY_MODE:config.KKIAPAY_MODE,
    KKIAPAY_PRIVATE_KEY:config.KKIAPAY_PRIVATE_KEY,KKIAPAY_SECRET_KEY:config.KKIAPAY_SECRET_KEY,
    KKIAPAY_PUBLIC_KEY:config.KKIAPAY_PUBLIC_KEY};
  app.use((req,res,next)=>{
    res.set('X-Content-Type-Options','nosniff');
    res.set('Referrer-Policy','strict-origin-when-cross-origin');
    if (!['GET','HEAD','POST'].includes(req.method)) return res.sendStatus(405);
    if(req.method==='POST' && req.get('origin')!==origin) return res.sendStatus(403);
    if(req.get('host')!==new URL(origin).host) {
      if(req.method==='POST') return res.sendStatus(403);
      return res.redirect(302,origin+req.originalUrl);
    }
    next();
  });
  app.use(express.static(new URL('./public/',import.meta.url).pathname));
  app.use(express.raw({type:()=>true,limit:'512kb'}));
  const attempts=rateLimit({windowMs:15*60000,limit:12,
    keyGenerator:req=>digest(req.loginEmail),message:'Patientez avant de réessayer.'});
  const globalLimit=rateLimit({windowMs:60000,limit:100,keyGenerator:()=>'login'});
  app.use(async(req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    const token=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(cookieName+'='))?.split('=')[1];
    if(token && /^[a-f0-9]{64}$/.test(token)){
      req.sessionDigest=digest(token);
      const [rows]=await db.execute(`SELECT u.* FROM dj_sessions s JOIN dj_users u ON u.id=s.user_id
        WHERE s.digest=? AND s.expires>?`,[req.sessionDigest,Date.now()]);
      req.user=rows[0];
    }
    next();
  });
  app.post('/deconnexion',async(req,res)=>{
    if(req.sessionDigest) await db.execute('DELETE FROM dj_sessions WHERE digest=?',[req.sessionDigest]);
    res.clearCookie(cookieName,cookieOptions).redirect(303,'/');
  });
  const authPaths=['/connexion','/creer-un-compte'];
  app.get(authPaths,(req,res)=>req.user?res.redirect(303,'/compte'):send(res,loginForm(req.path==='/creer-un-compte')));
  app.post(authPaths,globalLimit,(req,res,next)=>{
    if(req.user) return res.redirect(303,'/compte');
    if(!req.is('application/x-www-form-urlencoded')) return res.sendStatus(415);
    const form=new URLSearchParams(req.body.toString());
    req.loginEmail=(form.get('email')||'').trim().toLowerCase();
    req.loginPassword=form.get('password')||'';
    next();
  },attempts,async(req,res)=>{
    const create=req.path==='/creer-un-compte';
    const {loginEmail:email,loginPassword:password}=req;
    if(!/^[\x21-\x7e]+$/.test(email)||!/^([^@]+)@([^@]+)\.[^@]+$/.test(email)||email.length>254||password.length<12||password.length>128)
      return send(res,loginForm(create,'Vérifiez votre adresse et votre mot de passe (12 à 128 caractères).'));
    let id;
    if(create){
      id=randomUUID();
      try{
        await db.execute('INSERT INTO dj_users(id,email,password_hash) VALUES(?,?,?)',[id,email,await hash(password)]);
      }catch(error){
        if(error.code!=='ER_DUP_ENTRY') throw error;
        return send(res,loginForm(true,'Inscription impossible avec cette adresse. Essayez de vous connecter.'));
      }
    }else{
      const [rows]=await db.execute('SELECT id,password_hash FROM dj_users WHERE email=?',[email]);
      const user=rows[0];
      const candidate=await hash(password,user?.password_hash.split(':')[0]);
      if(!user||!timingSafeEqual(Buffer.from(candidate),Buffer.from(user.password_hash)))
        return send(res,loginForm(false,'Adresse ou mot de passe incorrect.'));
      id=user.id;
    }
    const token=randomBytes(32).toString('hex');
    await db.execute('DELETE FROM dj_sessions WHERE expires<=?',[Date.now()]);
    await db.execute('INSERT INTO dj_sessions(digest,user_id,expires) VALUES(?,?,?)',[digest(token),id,Date.now()+lifetime]);
    res.cookie(cookieName,token,{...cookieOptions,maxAge:lifetime});
    const back=String(req.query.retour||'');
    res.redirect(303,create?'/inscription':/^\/(caisse|catalogue|tresorerie|compte|paiement\?offre=[a-z-]+)$/.test(back)?back:'/compte');
  });
  app.use(async(req,res)=>{
    const headers=new Headers();
    for(const name of ['origin','content-type']) if(req.get(name)) headers.set(name,req.get(name));
    if(req.user){
      headers.set('dj-user-id',req.user.id.toString());
      headers.set('dj-user-email',req.user.email);
      if(req.user.is_admin) headers.set('dj-admin','1');
    }
    const request=new Request(origin+req.originalUrl,{method:req.method,headers,body:req.method==='POST'?req.body:undefined});
    await send(res,await handle(request,env));
  });
  app.use((error,req,res,next)=>{
    console.error('Erreur serveur',error.code||error.name);
    res.status(error.status===413?413:500).send('Opération impossible. Vérifiez votre saisie ou réessayez.');
  });
  return app;
}
if(import.meta.main){
  const pool=await connect(process.env);
  application(pool,process.env).listen(Number(process.env.PORT||3000),'0.0.0.0');
}
