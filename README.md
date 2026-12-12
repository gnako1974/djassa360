# DJASSA 360 • édition indépendante issue de la version 20

## Installation de préproduction

1. Créez une base MySQL ou MariaDB vide, dédiée à DJASSA 360, et un utilisateur limité à cette base. Le serveur crée les tables dj_users, dj_sessions et dj_records au démarrage. Les documents JSON gardent les clés métier de la version 20.
2. Dans Hostinger, ajoutez une application Node.js sur une adresse temporaire avec HTTPS. Importez le ZIP ou connectez un dépôt GitHub privé contenant les fichiers à la racine. Utilisez Node.js 24 à jour, Express, installation par npm ci, entrée server.js, démarrage npm start. Le port est fourni par l’hébergeur. Aucun build frontal à lancer.
3. Définissez les variables dans le panneau sécurisé. APP_URL doit être l’origine HTTPS exacte de préproduction. Ajoutez DB_HOST, DB_NAME, DB_USER, DB_PASSWORD et éventuellement DB_PORT (3306). Pour une connexion distante, activez DB_TLS=true et vérifiez le certificat. Réservez le domaine public à la bascule finale.
4. Pour les paiements, utilisez KKIAPAY_MODE=sandbox et les trois variables KKIAPAY_PUBLIC_KEY, KKIAPAY_PRIVATE_KEY et KKIAPAY_SECRET_KEY du compte de test. Vérifiez le parcours, la transaction et les références. Renouvelez les clés confidentielles précédemment partagées avant de configurer le mode live. Conservez les secrets hors du dépôt.
5. Le compte créé par e-mail ouvre ensuite le formulaire du commerce. Pour désigner le responsable juridique, contrôlez son identité et son identifiant en base puis exécutez une fois dans phpMyAdmin la requête ci-dessous avec les deux valeurs vérifiées.

```sql
UPDATE dj_users SET is_admin=1 WHERE id='IDENTIFIANT_VERIFIE' AND email='EMAIL_VERIFIE';
```

## Reprise des données

Conservez une sauvegarde privée de la source et de la base cible avant toute opération. Le ZIP contient le code. L’export des objets R2 doit être obtenu auprès de la plateforme source. Gardez les fichiers privés hors de ce répertoire et hors de Git. Les ventes de démonstration sont locales à chaque navigateur.

Préparez un tableau JSON de documents au format suivant en gardant les clés exactes et les valeurs JSON décodées.

```json
[{"key":"comptes/ancien-id.json","value":{"shop":"Exemple","first":"Test"}}]
```

Depuis un poste autorisé, avec les variables de la base cible, lancez d’abord la simulation sur une base de préproduction. Contrôlez les quantités, les montants, les abonnements, les accords et les versions juridiques. L’import est transactionnel, rejouable et s’arrête sur conflit. Pour un export important, vérifiez les limites de mémoire et de transaction avant import.

```sh
node migration.js /chemin/prive/export.json
node migration.js /chemin/prive/export.json --apply
node relier.js ancien-id adresse-verifiee@example.org /chemin/prive/acces-individuel
```

La commande relier.js exige l’identifiant d’origine avant encodage URL et une adresse contrôlée individuellement. Les profils de la version 20 n’incluent pas forcément l’adresse. Vérifiez la correspondance avec le titulaire avant de créer son accès, avant ouverture des inscriptions publiques. Remettez le mot de passe généré au titulaire via un canal sécurisé puis supprimez la copie privée. Une adresse déjà prise provoque un arrêt. Prévoyez une procédure de récupération de mot de passe et de vérification d’adresse avant ouverture publique. Faites valider les mentions de confidentialité et de connexion après reprise des anciennes versions.

## Tests et bascule

Exécutez npm test uniquement sur une base jetable dont DB_NAME finit par _test, avec le port local 39117 libre. Les tests insèrent des données fictives. Vérifiez sur téléphone le scanner et les tickets, puis le paiement en environnement de test. Le panier connecté de la version 20 gère le scan et les quantités. La validation détaillée de vente avec décrément du stock dans la démo doit encore être portée au compte réel. La trésorerie connectée accepte les encaissements manuels.

Activez et vérifiez les sauvegardes de la base chez l’hébergeur, puis testez une restauration. Pour automatiser les publications, connectez le dépôt privé à l’application Node.js dans hPanel et activez le déploiement automatique de la branche validée. Vérifiez la première mise à jour en préproduction.

Après rapprochement des données, planifiez une courte suspension des écritures de la source, reprenez le dernier export sur une cible propre et validez les totaux. Associez www.djassa360.com à cette application, réglez APP_URL=https://www.djassa360.com puis activez HTTPS et la redirection du domaine nu vers www. Utilisez les destinations communiquées par Hostinger pour cette application. Conservez les enregistrements de messagerie. Gardez l’ancien site disponible pour un retour arrière et réconciliez toute écriture intervenue depuis la bascule.
