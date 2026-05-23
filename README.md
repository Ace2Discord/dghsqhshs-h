# DGSI Messagerie

Application web de messagerie sécurisée (connexion e-mail / mot de passe, réception et envoi de messages), avec le thème DSFR / MindefConnect de la page d’origine.

## Fonctionnalités

- **Connexion** uniquement (comptes définis par l’administrateur)
- **Boîte de réception** et **messages envoyés**
- **Composer** avec copier-coller (texte et images) et **pièces jointes** (photos, PDF, etc.)
- **Sécurité** : pas d’inscription publique, comptes dans `account.txt`, bcrypt, CSRF, rate limiting, validation des fichiers

## Comptes autorisés (`account.txt`)

Créez un fichier `account.txt` à la racine du projet :

```text
email@domaine.fr:motdepasse
autre@domaine.fr:motsecret:Nom Affiché
```

- Une ligne = un compte
- Lignes `#` = commentaires
- **Redémarrez** le serveur après modification
- Alternative : `accounts.js` (voir `accounts.js.example`) si `account.txt` est absent

Les mots de passe ne sont **jamais** stockés en clair dans la base (hash bcrypt).

## Prérequis

- Node.js 18+

## Installation

```bash
cd c:\Users\luayk\Desktop\dgsi
npm install
copy .env.example .env
```

Éditez `.env` et définissez `SESSION_SECRET` (au moins 32 caractères aléatoires).

## Lancement

```bash
npm start
```

Ouvrez [http://localhost:3000](http://localhost:3000).

## Test rapide

1. Créez un compte (`agent1@dgsi.fr`).
2. Ouvrez une fenêtre privée, créez `agent2@dgsi.fr`.
3. Connectez-vous avec le premier compte et envoyez un message à `agent2@dgsi.fr`.
4. Connectez-vous avec le second compte : le message apparaît dans la boîte de réception.

## Production

- `NODE_ENV=production`
- `SESSION_SECRET` long et unique
- HTTPS obligatoire (cookie `secure`)
- Pour un vrai envoi SMTP externe, intégrez un relais (nodemailer) en plus du stockage local actuel.

## Structure

```
public/          Interface (login, messagerie)
server/          API Express + stockage JSON
data/            Données (store.json, créé au premier lancement)
```
