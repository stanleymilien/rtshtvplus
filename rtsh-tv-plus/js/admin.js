// ============================================================
// RTSH TV PLUS — Admin Module
// ============================================================

const Admin = (() => {

  let currentSection = 'dashboard';
  let usersListener = null;
  let messagesListener = null;
  let analyticsInterval = null;

  // ── Initialize ────────────────────────────────────────────
  async function init() {
    try {
      const { user, userData } = await Auth.requireAdmin();
      setupNavigation();
      loadDashboard();
      showSection('dashboard');
    } catch (e) {
      window.location.href = '/pages/login.html';
    }
  }

  // ── Navigation ────────────────────────────────────────────
  function setupNavigation() {
    document.querySelectorAll('.admin-nav-item').forEach(item => {
      item.addEventListener('click', () => {
        const section = item.dataset.section;
        if (section) showSection(section);
      });
    });
  }

  function showSection(sectionId) {
    currentSection = sectionId;
    document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.admin-nav-item').forEach(n => n.classList.remove('active'));

    const sectionEl = document.getElementById(`admin-${sectionId}`);
    const navEl = document.querySelector(`[data-section="${sectionId}"]`);

    if (sectionEl) sectionEl.classList.add('active');
    if (navEl) navEl.classList.add('active');

    // Load section data
    switch (sectionId) {
      case 'dashboard': loadDashboard(); break;
      case 'users': loadUsers(); break;
      case 'messages': loadMessages(); break;
      case 'news': loadNews(); break;
      case 'ads': loadAds(); break;
      case 'livestream': loadLivestreamAdmin(); break;
      case 'analytics': loadAnalytics(); break;
    }
  }

  // ── Dashboard ─────────────────────────────────────────────
  async function loadDashboard() {
    try {
      // User stats
      const usersSnap = await db.collection('users').get();
      const totalUsers = usersSnap.size;
      const vipUsers = usersSnap.docs.filter(d => d.data().isVIP).length;
      const bannedUsers = usersSnap.docs.filter(d => d.data().isBanned).length;

      // Messages today
      const todayStart = new Date();
      todayStart.setHours(0,0,0,0);
      const msgsSnap = await db.collection('messages')
        .where('timestamp', '>=', todayStart)
        .get();
      const msgsToday = msgsSnap.size;

      // Online now
      const onlineSnap = await rtdb.ref('online').once('value');
      const onlineNow = onlineSnap.val() ? Object.keys(onlineSnap.val()).length : 0;

      setStat('stat-total-users', totalUsers);
      setStat('stat-online-now', onlineNow);
      setStat('stat-vip-users', vipUsers);
      setStat('stat-messages-today', msgsToday);

    } catch (e) { console.error('loadDashboard:', e); }

    // Recent messages
    loadRecentActivity();
  }

  async function loadRecentActivity() {
    try {
      const snap = await db.collection('messages')
        .orderBy('timestamp', 'desc')
        .limit(10)
        .get();

      const container = document.getElementById('recent-activity');
      if (!container) return;

      if (snap.empty) {
        container.innerHTML = '<p class="text-muted" style="padding:16px;font-size:13px;">Aucune activité récente.</p>';
        return;
      }

      container.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Utilisateur</th><th>Message</th><th>Heure</th><th>Action</th></tr></thead>
          <tbody>
            ${snap.docs.map(doc => {
              const m = doc.data();
              const time = m.timestamp?.toDate ? formatTime(m.timestamp.toDate()) : 'N/A';
              return `<tr>
                <td><strong>${escapeHtml(m.name || 'Anonyme')}</strong></td>
                <td class="truncate" style="max-width:200px">${escapeHtml(m.text || '')}</td>
                <td style="white-space:nowrap">${time}</td>
                <td><button class="btn btn-danger btn-sm" onclick="Admin.deleteMessage('${doc.id}')">Suppr.</button></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>`;
    } catch (e) { console.error('loadRecentActivity:', e); }
  }

  function setStat(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value.toLocaleString();
  }

  // ── Users Management ──────────────────────────────────────
  function loadUsers() {
    const container = document.getElementById('users-table-body');
    if (!container) return;

    if (usersListener) usersListener();
    usersListener = db.collection('users')
      .orderBy('createdAt', 'desc')
      .limit(100)
      .onSnapshot((snap) => {
        if (snap.empty) {
          container.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:20px;color:var(--text-muted)">Aucun utilisateur.</td></tr>';
          return;
        }
        container.innerHTML = snap.docs.map(doc => {
          const u = doc.data();
          const created = u.createdAt?.toDate ? u.createdAt.toDate().toLocaleDateString('fr-FR') : 'N/A';
          const roleBadge = getRoleBadge(u.role);
          const bannedStyle = u.isBanned ? 'opacity:0.5;text-decoration:line-through' : '';
          return `<tr style="${bannedStyle}">
            <td>
              <div style="display:flex;align-items:center;gap:8px">
                <div class="avatar" style="width:28px;height:28px;font-size:12px">${(u.displayName||'U').charAt(0).toUpperCase()}</div>
                <strong>${escapeHtml(u.displayName || 'N/A')}</strong>
              </div>
            </td>
            <td>${escapeHtml(u.email || '')}</td>
            <td>${roleBadge}</td>
            <td>${u.isVIP ? '<span class="badge badge-vip">VIP</span>' : '—'}</td>
            <td>${u.isBanned ? '<span class="badge badge-admin">Banni</span>' : '—'}</td>
            <td>${created}</td>
            <td>
              <div style="display:flex;gap:4px;flex-wrap:wrap">
                <select onchange="Admin.changeRole('${doc.id}', this.value)" class="select" 
                        style="width:110px;padding:4px 8px;font-size:12px">
                  <option value="user" ${u.role==='user'?'selected':''}>User</option>
                  <option value="moderator" ${u.role==='moderator'?'selected':''}>Mod</option>
                  <option value="admin" ${u.role==='admin'?'selected':''}>Admin</option>
                </select>
                <button class="btn btn-sm ${u.isVIP ? 'btn-secondary' : 'btn-gold'}" 
                        onclick="Admin.toggleVIP('${doc.id}', ${u.isVIP})">
                  ${u.isVIP ? 'Retirer VIP' : 'VIP'}
                </button>
                <button class="btn btn-sm ${u.isBanned ? 'btn-secondary' : 'btn-danger'}"
                        onclick="Admin.toggleBan('${doc.id}', ${u.isBanned}, '${escapeHtml(u.displayName||'')}')">
                  ${u.isBanned ? 'Débannir' : 'Bannir'}
                </button>
              </div>
            </td>
          </tr>`;
        }).join('');
      });
  }

  async function changeRole(userId, role) {
    try {
      await db.collection('users').doc(userId).update({ role });
      App.showToast(`Rôle mis à jour: ${role}`, 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  async function toggleVIP(userId, isVIP) {
    try {
      await db.collection('users').doc(userId).update({ isVIP: !isVIP });
      App.showToast(isVIP ? 'VIP retiré.' : 'VIP activé!', 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  async function toggleBan(userId, isBanned, name) {
    const action = isBanned ? 'débannir' : 'bannir';
    if (!confirm(`Confirmer: ${action} ${name}?`)) return;
    try {
      await db.collection('users').doc(userId).update({ isBanned: !isBanned });
      App.showToast(`${name} ${isBanned ? 'débanni' : 'banni'}.`, 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  // ── Messages Management ───────────────────────────────────
  function loadMessages() {
    const container = document.getElementById('messages-table-body');
    if (!container) return;

    if (messagesListener) messagesListener();
    messagesListener = db.collection('messages')
      .orderBy('timestamp', 'desc')
      .limit(50)
      .onSnapshot((snap) => {
        if (snap.empty) {
          container.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:20px">Aucun message.</td></tr>';
          return;
        }
        container.innerHTML = snap.docs.map(doc => {
          const m = doc.data();
          const time = m.timestamp?.toDate ? m.timestamp.toDate().toLocaleString('fr-FR') : 'N/A';
          return `<tr>
            <td>${escapeHtml(m.name || 'Anonyme')}</td>
            <td>${getRoleBadge(m.role)}</td>
            <td style="max-width:300px">${escapeHtml(m.text || '')}</td>
            <td>${time}</td>
            <td><button class="btn btn-danger btn-sm" onclick="Admin.deleteMessage('${doc.id}')">Suppr.</button></td>
          </tr>`;
        }).join('');
      });
  }

  async function deleteMessage(msgId) {
    try {
      await db.collection('messages').doc(msgId).delete();
      App.showToast('Message supprimé.', 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  // ── News Management ───────────────────────────────────────
  async function loadNews() {
    const container = document.getElementById('news-list');
    if (!container) return;
    db.collection('news').orderBy('createdAt', 'desc').limit(30).onSnapshot((snap) => {
      if (snap.empty) { container.innerHTML = '<p style="padding:16px;color:var(--text-muted)">Aucune actualité.</p>'; return; }
      container.innerHTML = `<table class="data-table"><thead><tr><th>Titre</th><th>Date</th><th>Action</th></tr></thead><tbody>
        ${snap.docs.map(doc => {
          const n = doc.data();
          const date = n.createdAt?.toDate ? n.createdAt.toDate().toLocaleDateString('fr-FR') : 'N/A';
          return `<tr>
            <td>${escapeHtml(n.text || n.title || '')}</td>
            <td>${date}</td>
            <td><button class="btn btn-danger btn-sm" onclick="Admin.deleteNews('${doc.id}')">Suppr.</button></td>
          </tr>`;
        }).join('')}</tbody></table>`;
    });
  }

  async function addNews() {
    const input = document.getElementById('news-input');
    if (!input || !input.value.trim()) { App.showToast('Entrez un titre.', 'error'); return; }
    try {
      await db.collection('news').add({
        text: input.value.trim(),
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        author: Auth.getUser()?.email
      });
      input.value = '';
      App.showToast('Actualité ajoutée!', 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  async function deleteNews(newsId) {
    try {
      await db.collection('news').doc(newsId).delete();
      App.showToast('Actualité supprimée.', 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  // ── Ads Management ────────────────────────────────────────
  async function loadAds() {
    const container = document.getElementById('ads-list');
    if (!container) return;
    db.collection('ads').orderBy('createdAt', 'desc').onSnapshot((snap) => {
      if (snap.empty) { container.innerHTML = '<p style="padding:16px;color:var(--text-muted)">Aucune publicité.</p>'; return; }
      container.innerHTML = `<table class="data-table"><thead><tr><th>Nom</th><th>Position</th><th>Type</th><th>Actif</th><th>Action</th></tr></thead><tbody>
        ${snap.docs.map(doc => {
          const a = doc.data();
          return `<tr>
            <td>${escapeHtml(a.name || '')}</td>
            <td>${escapeHtml(a.position || '')}</td>
            <td>${escapeHtml(a.type || '')}</td>
            <td><label style="cursor:pointer">
              <input type="checkbox" ${a.active?'checked':''} 
                     onchange="Admin.toggleAd('${doc.id}', this.checked)"> Actif
            </label></td>
            <td><button class="btn btn-danger btn-sm" onclick="Admin.deleteAd('${doc.id}')">Suppr.</button></td>
          </tr>`;
        }).join('')}</tbody></table>`;
    });
  }

  async function addAd() {
    const name = document.getElementById('ad-name')?.value.trim();
    const position = document.getElementById('ad-position')?.value;
    const type = document.getElementById('ad-type')?.value;
    const text = document.getElementById('ad-text')?.value.trim();
    const imageUrl = document.getElementById('ad-image')?.value.trim();
    const linkUrl = document.getElementById('ad-link')?.value.trim();

    if (!name || !position) { App.showToast('Nom et position requis.', 'error'); return; }
    try {
      await db.collection('ads').add({
        name, position, type, text, imageUrl, linkUrl,
        active: true,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      App.showToast('Publicité ajoutée!', 'success');
      ['ad-name','ad-text','ad-image','ad-link'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  async function toggleAd(adId, active) {
    try {
      await db.collection('ads').doc(adId).update({ active });
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  async function deleteAd(adId) {
    if (!confirm('Supprimer cette publicité?')) return;
    try {
      await db.collection('ads').doc(adId).delete();
      App.showToast('Publicité supprimée.', 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  // ── Livestream Admin ──────────────────────────────────────
  async function loadLivestreamAdmin() {
    try {
      const doc = await db.collection('livestream').doc('config').get();
      if (doc.exists) {
        const data = doc.data();
        const ytInput = document.getElementById('yt-video-id');
        if (ytInput && data.channels?.[0]?.youtubeId) {
          ytInput.value = data.channels[0].youtubeId;
        }
      }
    } catch (e) {}
  }

  async function updateLivestream() {
    const ytId = document.getElementById('yt-video-id')?.value.trim();
    const status = document.getElementById('stream-status')?.value;
    const chatEnabled = document.getElementById('chat-enabled')?.checked;
    const slowMode = document.getElementById('slow-mode')?.checked;

    try {
      await db.collection('livestream').doc('config').set({
        channels: [{
          id: 'rtsh1', name: 'RTSH 1', icon: '📺',
          youtubeId: ytId, status: status || 'live',
          description: 'Canal principal RTSH'
        }],
        activeChannelId: 'rtsh1',
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      await db.collection('livestream').doc('settings').set({
        chatEnabled: chatEnabled !== false,
        slowMode: slowMode || false,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      App.showToast('Livestream mis à jour!', 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  // ── Announcements ─────────────────────────────────────────
  async function sendAnnouncement() {
    const input = document.getElementById('announcement-input');
    if (!input || !input.value.trim()) { App.showToast('Entrez un message.', 'error'); return; }
    const text = input.value.trim();
    try {
      await db.collection('announcements').add({
        text, active: true,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      await Chat.postAnnouncement(text);
      input.value = '';
      App.showToast('Annonce envoyée!', 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  // ── Analytics ─────────────────────────────────────────────
  async function loadAnalytics() {
    try {
      const usersSnap = await db.collection('users').get();
      const msgsSnap = await db.collection('messages').get();
      const donSnap = await db.collection('donations').get();

      let totalDonations = 0;
      donSnap.forEach(d => { totalDonations += d.data().amount || 0; });

      const roleCount = {};
      usersSnap.forEach(d => {
        const role = d.data().role || 'user';
        roleCount[role] = (roleCount[role] || 0) + 1;
      });

      const analyticsContainer = document.getElementById('analytics-content');
      if (analyticsContainer) {
        analyticsContainer.innerHTML = `
          <div class="stats-grid">
            <div class="stat-card">
              <div class="stat-card-value">${usersSnap.size}</div>
              <div class="stat-card-label">Utilisateurs Total</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-value">${msgsSnap.size}</div>
              <div class="stat-card-label">Messages Total</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-value">${totalDonations.toLocaleString()} HTG</div>
              <div class="stat-card-label">Donations Total</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-value">${roleCount.admin || 0}</div>
              <div class="stat-card-label">Admins</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-value">${roleCount.moderator || 0}</div>
              <div class="stat-card-label">Modérateurs</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-value">${usersSnap.docs.filter(d=>d.data().isVIP).length}</div>
              <div class="stat-card-label">VIP Membres</div>
            </div>
          </div>`;
      }
    } catch (e) { console.error('loadAnalytics:', e); }
  }

  // ── User search ────────────────────────────────────────────
  function searchUsers() {
    const query = document.getElementById('user-search')?.value.toLowerCase().trim();
    if (!query) { loadUsers(); return; }
    const rows = document.querySelectorAll('#users-table-body tr');
    rows.forEach(row => {
      const text = row.textContent.toLowerCase();
      row.style.display = text.includes(query) ? '' : 'none';
    });
  }

  // ── Chat Controls ─────────────────────────────────────────
  async function clearChat() {
    if (!confirm('Effacer tous les messages?')) return;
    try {
      const snap = await db.collection('messages').get();
      const batch = db.batch();
      snap.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
      App.showToast('Chat effacé.', 'success');
    } catch (e) { App.showToast('Erreur.', 'error'); }
  }

  // ── Helpers ───────────────────────────────────────────────
  function getRoleBadge(role) {
    if (role === 'admin') return '<span class="badge badge-admin">Admin</span>';
    if (role === 'moderator') return '<span class="badge badge-mod">Mod</span>';
    if (role === 'vip') return '<span class="badge badge-vip">VIP</span>';
    return '<span class="badge badge-user">User</span>';
  }

  function formatTime(date) {
    return date.toLocaleString('fr-FR');
  }

  function escapeHtml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  return {
    init, showSection, loadUsers, loadMessages, loadNews, loadAds,
    loadLivestreamAdmin, loadAnalytics, changeRole, toggleVIP, toggleBan,
    deleteMessage, addNews, deleteNews, addAd, toggleAd, deleteAd,
    updateLivestream, sendAnnouncement, clearChat, searchUsers
  };
})();
