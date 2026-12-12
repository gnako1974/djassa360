import {readFile} from 'node:fs/promises';
import {connect,storage} from './database.js';

// Entrée privée produite à partir d'un export autorisé des objets de la version 20.
export async function importSnapshot(db,records,apply=false) {
  if(!Array.isArray(records)||!records.length) throw Error('Export vide ou invalide');
  const connection=await db.getConnection();
  try {
    await connection.beginTransaction();
    const bucket=storage(connection);
    const seen=new Set();
    for(const {key,value} of records){
      if(typeof key!=='string'||! /^(comptes|produits|paniers|tresorerie|juridique|abonnements)\/.+/.test(key)
        ||Buffer.byteLength(key)>1536||value===null||typeof value!=='object'||seen.has(key))
        throw Error('Clé inconnue, doublon ou document invalide');
      seen.add(key);
      const old=await bucket.get(key);
      if(old){
        if(JSON.stringify(await old.json())!==JSON.stringify(value)) throw Error('Conflit avec un document existant');
        continue;
      }
      if(!await bucket.put(key,JSON.stringify(value),{onlyIf:{etagDoesNotMatch:'*'}}))
        throw Error('Écriture concurrente, import annulé');
    }
    if(apply) await connection.commit();
    else await connection.rollback();
    return seen.size;
  } catch(error) {
    await connection.rollback();
    throw error;
  } finally {connection.release();}
}
if(import.meta.main){
  const records=JSON.parse(await readFile(process.argv[2],'utf8'));
  const db=await connect(process.env);
  try {
    const apply=process.argv[3]==='--apply';
    console.log(apply?'Import validé':'Simulation annulée après vérification',await importSnapshot(db,records,apply));
  } finally {await db.end();}
}
