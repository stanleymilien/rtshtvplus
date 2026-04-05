# 📺 RTSH TV PLUS — Guide de déploiement

## Fichiers du projet
```
rtsh-tv-plus/
├── index.html              ← Page principale (live TV)
├── firebase-config.js      ← ⚠️ À CONFIGURER EN PREMIER
├── _redirects              ← URLs propres Netlify
├── netlify.toml            ← Config déploiement Netlify
├── css/
│   └── style.css
├── js/
│   ├── app.js              ← App principale
│   ├── auth.js             ← Authentification
│   ├── chat.js             ← Chat temps réel
│   └── admin.js            ← Dashboard admin
└── pages/
    ├── login.html
    ├── register.html
    ├── vip.html
    ├── admin.html
    ├── profile.html
    └── donate.html
```

---

## ⚙️ ÉTAPE 1 — Configurer Firebase

1. Allez sur https://console.firebase.google.com
2. Créez un nouveau projet (ex: "rtsh-tv-plus")
3. Activez **Authentication** → Email/Password + Google
4. Créez une base **Firestore** (mode production)
5. Créez une base **Realtime Database**
6. Dans Paramètres projet → Applications Web → copiez la config

Ouvrez `firebase-config.js` et remplacez les valeurs :
```js
const firebaseConfig = {
  apiKey:            "VOTRE_API_KEY",
  authDomain:        "votre-projet.firebaseapp.com",
  projectId:         "votre-projet",
  storageBucket:     "votre-projet.appspot.com",
  messagingSenderId: "VOTRE_SENDER_ID",
  appId:             "VOTRE_APP_ID",
  databaseURL:       "https://votre-projet-default-rtdb.firebaseio.com"
};
```

---

## 🔒 ÉTAPE 2 — Règles Firestore

Dans Firebase Console → Firestore → Règles, collez :

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      allow read: if request.auth != null;
      allow write: if request.auth.uid == uid;
    }
    match /messages/{id} {
      allow read: if request.auth != null;
      allow create: if request.auth != null && request.resource.data.uid == request.auth.uid;
      allow delete: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role in ['admin','moderator'];
    }
    match /vip_messages/{id} {
      allow read: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.isVip == true;
      allow create: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.isVip == true;
    }
    match /news/{id} {
      allow read: if true;
      allow write: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }
    match /ads/{id} {
      allow read: if true;
      allow write: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }
    match /livestream/{id} {
      allow read: if true;
      allow write: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }
    match /donations/{id} {
      allow read: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
      allow create: if true;
    }
    match /announcements/{id} {
      allow read: if true;
      allow write: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }
  }
}
```

---

## 🔒 ÉTAPE 3 — Règles Realtime Database

Dans Firebase Console → Realtime DB → Règles :

```json
{
  "rules": {
    "online": {
      ".read": true,
      "$uid": {
        ".write": "$uid === auth.uid"
      }
    },
    "typing": {
      ".read": "auth != null",
      "$uid": {
        ".write": "$uid === auth.uid"
      }
    }
  }
}
```

---

## 👑 ÉTAPE 4 — Créer le premier admin

1. Allez sur votre site → Créer un compte avec l'email `admin@rtshtv.com`
   (ou modifiez `ADMIN_EMAILS` dans `js/auth.js`)
2. Le compte reçoit automatiquement le rôle admin

---

## 🚀 ÉTAPE 5 — Déployer sur Netlify

**Option A — Glisser-déposer :**
1. Allez sur https://netlify.com
2. Drag-and-drop le dossier `rtsh-tv-plus/` sur le dashboard
3. Votre site est en ligne !

**Option B — GitHub :**
1. Pushez le dossier sur GitHub
2. Netlify → "Import from Git" → sélectionnez le repo
3. Build command : *(vide)*
4. Publish directory : `.`

---

## 📡 ÉTAPE 6 — Configurer le stream

1. Connectez-vous en tant qu'admin
2. Allez dans Admin → Livestream
3. Entrez l'ID YouTube Live (ex: `dQw4w9WgXcQ`)
4. Activez "Statut Live"

---

## 💰 À PERSONALISER

Dans les fichiers suivants, remplacez les numéros placeholder :
- `pages/donate.html` → numéros MonCash, NatCash, email PayPal, adresses crypto
- `pages/vip.html`    → mêmes numéros de paiement
- `js/auth.js`        → `ADMIN_EMAILS` (ligne ~10)

---

## 📞 Collections Firestore créées automatiquement

| Collection    | Description                           |
|---------------|---------------------------------------|
| `users`       | Profils utilisateurs + rôles          |
| `messages`    | Messages chat public                  |
| `vip_messages`| Messages chat VIP                     |
| `news`        | Titres du ticker                      |
| `ads`         | Publicités                            |
| `livestream`  | Config du live (config + settings)    |
| `donations`   | Historique des dons                   |
| `announcements`| Annonces admin                       |
