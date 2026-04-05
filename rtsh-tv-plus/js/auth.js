// ============================================================
// RTSH TV PLUS — Authentication Module
// ============================================================

const Auth = (() => {
  let currentUser = null;
  let currentUserData = null;
  const ADMIN_EMAILS = ['admin@rtshtv.com'];

  // ── Initialize ────────────────────────────────────────────
  function init() {
    auth.onAuthStateChanged(async (user) => {
      if (user) {
        currentUser = user;
        currentUserData = await getUserData(user.uid);
        if (!currentUserData) {
          currentUserData = await createUserDocument(user);
        }
        onUserLoggedIn(user, currentUserData);
      } else {
        currentUser = null;
        currentUserData = null;
        onUserLoggedOut();
      }
    });
  }

  // ── Get current user ──────────────────────────────────────
  function getUser() { return currentUser; }
  function getUserData_() { return currentUserData; }
  function isLoggedIn() { return currentUser !== null; }

  function isAdmin() {
    return currentUserData?.role === 'admin' ||
           ADMIN_EMAILS.includes(currentUser?.email);
  }
  function isModerator() {
    return currentUserData?.role === 'moderator' || isAdmin();
  }
  function isVIP() {
    return currentUserData?.isVIP === true || isAdmin();
  }

  // ── Fetch user document ───────────────────────────────────
  async function getUserData(uid) {
    try {
      const doc = await db.collection('users').doc(uid).get();
      return doc.exists ? doc.data() : null;
    } catch (e) { console.error('getUserData:', e); return null; }
  }

  // ── Create user document ──────────────────────────────────
  async function createUserDocument(user, extraData = {}) {
    const role = ADMIN_EMAILS.includes(user.email) ? 'admin' : 'user';
    const data = {
      uid: user.uid,
      email: user.email,
      displayName: extraData.displayName || user.displayName || generateUsername(),
      photoURL: user.photoURL || null,
      role,
      isVIP: false,
      isBanned: false,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      lastSeen: firebase.firestore.FieldValue.serverTimestamp(),
      messageCount: 0,
      ...extraData
    };
    try {
      await db.collection('users').doc(user.uid).set(data);
      return data;
    } catch (e) { console.error('createUserDocument:', e); return data; }
  }

  // ── Register ──────────────────────────────────────────────
  async function register(email, password, displayName) {
    try {
      const cred = await auth.createUserWithEmailAndPassword(email, password);
      await cred.user.updateProfile({ displayName });
      await createUserDocument(cred.user, { displayName });
      return { success: true };
    } catch (e) {
      return { success: false, error: formatAuthError(e.code) };
    }
  }

  // ── Login ─────────────────────────────────────────────────
  async function login(email, password) {
    try {
      await auth.signInWithEmailAndPassword(email, password);
      return { success: true };
    } catch (e) {
      return { success: false, error: formatAuthError(e.code) };
    }
  }

  // ── Google Login ──────────────────────────────────────────
  async function loginWithGoogle() {
    try {
      const provider = new firebase.auth.GoogleAuthProvider();
      const cred = await auth.signInWithPopup(provider);
      const existing = await getUserData(cred.user.uid);
      if (!existing) await createUserDocument(cred.user);
      return { success: true };
    } catch (e) {
      return { success: false, error: formatAuthError(e.code) };
    }
  }

  // ── Logout ────────────────────────────────────────────────
  async function logout() {
    if (currentUser) {
      try {
        await rtdb.ref(`online/${currentUser.uid}`).remove();
      } catch (e) {}
    }
    await auth.signOut();
  }

  // ── Reset password ────────────────────────────────────────
  async function resetPassword(email) {
    try {
      await auth.sendPasswordResetEmail(email);
      return { success: true };
    } catch (e) {
      return { success: false, error: formatAuthError(e.code) };
    }
  }

  // ── Update profile ────────────────────────────────────────
  async function updateProfile(data) {
    if (!currentUser) return { success: false, error: 'Not logged in' };
    try {
      if (data.displayName) await currentUser.updateProfile({ displayName: data.displayName });
      await db.collection('users').doc(currentUser.uid).update({
        ...data,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      currentUserData = { ...currentUserData, ...data };
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  // ── Callbacks ─────────────────────────────────────────────
  function onUserLoggedIn(user, userData) {
    // Update online presence
    const presenceRef = rtdb.ref(`online/${user.uid}`);
    presenceRef.set({
      name: userData?.displayName || user.displayName || 'User',
      uid: user.uid,
      timestamp: firebase.database.ServerValue.TIMESTAMP
    });
    presenceRef.onDisconnect().remove();

    // Update last seen
    db.collection('users').doc(user.uid).update({
      lastSeen: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(() => {});

    // Update UI
    updateAuthUI(user, userData);

    // Dispatch event
    document.dispatchEvent(new CustomEvent('userLoggedIn', { detail: { user, userData } }));
  }

  function onUserLoggedOut() {
    updateAuthUI(null, null);
    document.dispatchEvent(new CustomEvent('userLoggedOut'));
  }

  // ── Update auth UI elements ───────────────────────────────
  function updateAuthUI(user, userData) {
    const loggedIn = !!user;

    document.querySelectorAll('[data-auth="logged-in"]').forEach(el => {
      el.style.display = loggedIn ? '' : 'none';
    });
    document.querySelectorAll('[data-auth="logged-out"]').forEach(el => {
      el.style.display = loggedIn ? 'none' : '';
    });
    document.querySelectorAll('[data-auth="admin"]').forEach(el => {
      el.style.display = (loggedIn && isAdmin()) ? '' : 'none';
    });
    document.querySelectorAll('[data-auth="vip"]').forEach(el => {
      el.style.display = (loggedIn && isVIP()) ? '' : 'none';
    });

    // Header user info
    const userNameEl = document.getElementById('header-username');
    const userAvatarEl = document.getElementById('header-avatar');
    if (userNameEl) userNameEl.textContent = userData?.displayName || user?.displayName || 'User';
    if (userAvatarEl) {
      if (user?.photoURL) {
        userAvatarEl.innerHTML = `<img src="${user.photoURL}" alt="avatar">`;
      } else {
        const name = userData?.displayName || user?.displayName || 'U';
        userAvatarEl.textContent = name.charAt(0).toUpperCase();
      }
    }
  }

  // ── Protect page (redirect if not logged in) ──────────────
  function requireAuth(redirectTo = '/pages/login.html') {
    return new Promise((resolve) => {
      const unsubscribe = auth.onAuthStateChanged((user) => {
        unsubscribe();
        if (!user) {
          window.location.href = redirectTo;
        } else { resolve(user); }
      });
    });
  }

  // ── Protect admin page ────────────────────────────────────
  function requireAdmin(redirectTo = '/index.html') {
    return new Promise((resolve) => {
      const unsubscribe = auth.onAuthStateChanged(async (user) => {
        unsubscribe();
        if (!user) { window.location.href = '/pages/login.html'; return; }
        const data = await getUserData(user.uid);
        const adminCheck = data?.role === 'admin' || ADMIN_EMAILS.includes(user.email);
        if (!adminCheck) { window.location.href = redirectTo; return; }
        resolve({ user, userData: data });
      });
    });
  }

  // ── Helpers ───────────────────────────────────────────────
  function generateUsername() {
    const adjectives = ['Cool', 'Swift', 'Bold', 'Bright', 'Sharp'];
    const nouns = ['Tiger', 'Eagle', 'Storm', 'River', 'Flame'];
    const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
    const noun = nouns[Math.floor(Math.random() * nouns.length)];
    const num = Math.floor(Math.random() * 999);
    return `${adj}${noun}${num}`;
  }

  function formatAuthError(code) {
    const errors = {
      'auth/user-not-found': 'Aucun compte avec cet email.',
      'auth/wrong-password': 'Mot de passe incorrect.',
      'auth/email-already-in-use': 'Cet email est déjà utilisé.',
      'auth/weak-password': 'Mot de passe trop court (min 6 caractères).',
      'auth/invalid-email': 'Email invalide.',
      'auth/user-disabled': 'Ce compte a été suspendu.',
      'auth/too-many-requests': 'Trop de tentatives. Réessayez plus tard.',
      'auth/popup-closed-by-user': 'Connexion annulée.',
      'auth/network-request-failed': 'Erreur réseau. Vérifiez votre connexion.'
    };
    return errors[code] || 'Une erreur est survenue. Réessayez.';
  }

  return {
    init, getUser, getUserData: getUserData_, isLoggedIn, isAdmin, isModerator, isVIP,
    register, login, loginWithGoogle, logout, resetPassword, updateProfile,
    requireAuth, requireAdmin, getUserData, generateUsername
  };
})();
