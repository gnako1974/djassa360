import {connect,storage} from './database.js';
import {randomBytes} from 'node:crypto';
import {hash} from './server.js';
import {writeFile} from 'node:fs/promises';

// Opération réservée à l'exploitant après vérification d'identité hors ligne.
const [id,email,destination]=process.argv.slice(2);
if(!id||!email||!destination||!/^\S+@\S+\.\S+$/.test(email)||Buffer.byteLength(id)>256)
  throw Error('Arguments attendus : ancien identifiant, adresse vérifiée, fichier privé à créer');
const db=await connect(process.env);
try {
  if(!await storage(db).head('comptes/'+encodeURIComponent(id)+'.json')) throw Error('Ancien profil introuvable');
  const secret=randomBytes(24).toString('base64url');
  const passwordHash=await hash(secret);
  const c=await db.getConnection();
  try {
    await c.beginTransaction();
    await c.execute('INSERT INTO dj_users(id,email,password_hash) VALUES(?,?,?)',[id,email.toLowerCase(),passwordHash]);
    await writeFile(destination,secret+'\n',{mode:0o600,flag:'wx'});
    await c.commit();
  } catch(error) {
    await c.rollback();
    throw error;
  } finally {c.release();}
} finally {await db.end();}
