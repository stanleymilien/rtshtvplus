// ============================================================
// RTSH TV PLUS — Chat Module
// ============================================================

const Chat = (() => {
  let unsubscribe = null;
  let activeTab = 'public';
  let slowModeTimer = null;
  let canSend = true;
  let typingTimer = null;
  let notificationSound = null;
  let autoScrollEnabled = true;
  const SPAM_INTERVAL = 1500;
  const SLOW_MODE_DELAY = 10000;
  let slowModeEnabled = false;
  let chatEnabled = true;

  // Sound
  function initSound() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    notificationSound = () => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.2);
    };
  }

  // ── Initialize ────────────────────────────────────────────
  function init() {
    initSound();
    loadMessages();
    setupInput();
    setupTypingListener();
    loadChatSettings();

    document.getElementById('chat-tab-public')?.addEventListener('click', () => switchTab('public'));
    document.getElementById('chat-tab-vip')?.addEventListener('click', () => switchTab('vip'));

    document.getElementById('chat-messages')?.addEventListener('scroll', function () {
      const el = this;
      autoScrollEnabled = (el.scrollHeight - el.scrollTop - el.clientHeight) < 80;
    });
  }

  // ── Load chat settings from Firestore ────────────────────
  async function loadChatSettings() {
    try {
      db.collection('livestream').doc('settings').onSnapshot((doc) => {
        if (doc.exists) {
          const data = doc.data();
          slowModeEnabled = data.slowMode || false;
          chatEnabled = data.chatEnabled !== false;
          const indicator = document.getElementById('slow-mode-indicator');
          if (indicator) indicator.style.display = slowModeEnabled ? 'block' : 'none';
          const inputEl = document.getElementById('chat-input');
          const sendBtn = document.getElementById('send-btn');
          if (!chatEnabled) {
            if (inputEl) inputEl.disabled = true;
            if (sendBtn) sendBtn.disabled = true;
            showSystemMsg('💬 Le chat est temporairement désactivé.');
          } else {
            if (inputEl) inputEl.disabled = false;
            if (sendBtn) sendBtn.disabled = false;
          }
        }
      });
    } catch (e) { console.error('loadChatSettings:', e); }
  }

  // ── Switch tab ────────────────────────────────────────────
  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.chat-tab').forEach(t => t.classList.remove('active'));
    const tabEl = document.getElementById(`chat-tab-${tab}`);
    if (tabEl) tabEl.classList.add('active');

    if (tab === 'vip' && !Auth.isVIP()) {
      showVIPLock();
      return;
    }
    hideVIPLock();
    if (unsubscribe) unsubscribe();
    loadMessages();
  }

  function showVIPLock() {
    const messagesEl = document.getElementById('chat-messages');
    const footerEl = document.getElementById('chat-footer');
    if (messagesEl) messagesEl.innerHTML = `
      <div class="chat-locked">
        <div class="chat-locked-icon">👑</div>
        <p>Le chat VIP est réservé aux membres premium.</p>
        <a href="/pages/vip.html" class="btn btn-gold btn-sm">Devenir VIP</a>
      </div>`;
    if (footerEl) footerEl.style.display = 'none';
  }

  function hideVIPLock() {
    const messagesEl = document.getElementById('chat-messages');
    if (messagesEl) messagesEl.innerHTML = '';
    const footerEl = document.getElementById('chat-footer');
    if (footerEl) footerEl.style.display = '';
  }

  // ── Load messages ─────────────────────────────────────────
  function loadMessages() {
    const messagesEl = document.getElementById('chat-messages');
    if (!messagesEl) return;

    const collection = activeTab === 'vip' ? 'vip_messages' : 'messages';
    const query = db.collection(collection)
      .orderBy('timestamp', 'asc')
      .limitToLast(80);

    unsubscribe = query.onSnapshot((snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const msg = { id: change.doc.id, ...change.doc.data() };
          renderMessage(msg, messagesEl);
          if (notificationSound && autoScrollEnabled && !document.hasFocus()) {
            notificationSound();
          }
        }
        if (change.type === 'removed') {
          const el = document.getElementById(`msg-${change.doc.id}`);
          if (el) el.remove();
        }
      });
      if (autoScrollEnabled) scrollToBottom(messagesEl);
    }, (error) => {
      console.error('Chat listener error:', error);
    });
  }

  // ── Render a message ──────────────────────────────────────
  function renderMessage(msg, container) {
    if (!msg.text || msg.text.trim() === '') return;
    const existing = document.getElementById(`msg-${msg.id}`);
    if (existing) return;

    const isAdmin = Auth.isAdmin();
    const isMod = Auth.isModerator();
    const isOwn = Auth.getUser()?.uid === msg.uid;

    const roleClass = msg.role === 'admin' ? 'admin-name' :
                      msg.role === 'moderator' ? 'mod-name' :
                      msg.role === 'vip' ? 'vip-name' : '';

    const roleBadge = msg.role === 'admin' ? '<span class="badge badge-admin">Admin</span>' :
                      msg.role === 'moderator' ? '<span class="badge badge-mod">Mod</span>' :
                      msg.role === 'vip' ? '<span class="badge badge-vip">VIP</span>' : '';

    const time = msg.timestamp?.toDate
      ? formatTime(msg.timestamp.toDate())
      : formatTime(new Date());

    const avatarBg = getUserColor(msg.uid || msg.name);
    const initial = (msg.name || 'U').charAt(0).toUpperCase();

    const deleteBtn = (isAdmin || isMod || isOwn)
      ? `<button class="msg-action-btn" onclick="Chat.deleteMessage('${msg.id}')">🗑️ Supprimer</button>` : '';
    const banBtn = isAdmin && !isOwn
      ? `<button class="msg-action-btn" onclick="Chat.banUser('${msg.uid}','${msg.name}')">🚫 Bannir</button>` : '';

    const text = escapeHtml(msg.text).replace(/(\p{Emoji_Presentation}|\p{Extended_Pictographic})/gu,
      '<span class="emoji">$1</span>');

    const el = document.createElement('div');
    el.className = 'chat-message';
    el.id = `msg-${msg.id}`;
    el.innerHTML = `
      <div class="avatar" style="background:${avatarBg}">${msg.photoURL
        ? `<img src="${msg.photoURL}" alt="">` : initial}</div>
      <div class="msg-body">
        <div class="msg-meta">
          <span class="msg-name ${roleClass}">${escapeHtml(msg.name || 'Anonyme')}</span>
          ${roleBadge}
          <span class="msg-time">${time}</span>
        </div>
        <div class="msg-text">${text}</div>
        <div class="msg-actions">${deleteBtn}${banBtn}</div>
      </div>`;

    if (msg.isSystem) {
      el.className = '';
      el.innerHTML = `<div class="system-message">${text}</div>`;
    }

    container.appendChild(el);
  }

  // ── Setup input ───────────────────────────────────────────
  function setupInput() {
    const input = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');
    const emojiBtns = document.querySelectorAll('.emoji-btn');

    if (!input || !sendBtn) return;

    sendBtn.addEventListener('click', sendMessage);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
    input.addEventListener('input', handleTyping);
    emojiBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        input.value += btn.textContent;
        input.focus();
      });
    });
  }

  // ── Send message ──────────────────────────────────────────
  async function sendMessage() {
    const user = Auth.getUser();
    if (!user) {
      App.showToast('Connectez-vous pour chatter.', 'error');
      return;
    }
    if (!chatEnabled) {
      App.showToast('Le chat est désactivé.', 'error');
      return;
    }

    const userData = Auth.getUserData();
    if (userData?.isBanned) {
      App.showToast('Vous êtes banni du chat.', 'error');
      return;
    }

    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;
    if (text.length > 500) {
      App.showToast('Message trop long (max 500 caractères).', 'error');
      return;
    }

    if (!canSend) {
      const delayMsg = slowModeEnabled ? 'Mode lent actif — attendez un moment.' : 'Pas si vite!';
      App.showToast(delayMsg, 'info');
      return;
    }

    canSend = false;
    input.value = '';
    clearTyping();

    const collection = activeTab === 'vip' ? 'vip_messages' : 'messages';
    try {
      await db.collection(collection).add({
        text,
        uid: user.uid,
        name: userData?.displayName || user.displayName || 'User',
        photoURL: userData?.photoURL || user.photoURL || null,
        role: userData?.role || 'user',
        timestamp: firebase.firestore.FieldValue.serverTimestamp()
      });

      // Increment message count
      db.collection('users').doc(user.uid).update({
        messageCount: firebase.firestore.FieldValue.increment(1)
      }).catch(() => {});

    } catch (e) {
      console.error('sendMessage error:', e);
      App.showToast('Erreur envoi message.', 'error');
    }

    const delay = slowModeEnabled ? SLOW_MODE_DELAY : SPAM_INTERVAL;
    setTimeout(() => { canSend = true; }, delay);
  }

  // ── Delete message ────────────────────────────────────────
  async function deleteMessage(msgId) {
    if (!Auth.isModerator()) return;
    const collection = activeTab === 'vip' ? 'vip_messages' : 'messages';
    try {
      await db.collection(collection).doc(msgId).delete();
    } catch (e) { App.showToast('Erreur suppression.', 'error'); }
  }

  // ── Ban user ──────────────────────────────────────────────
  async function banUser(uid, name) {
    if (!Auth.isAdmin()) return;
    if (!confirm(`Bannir ${name}?`)) return;
    try {
      await db.collection('users').doc(uid).update({ isBanned: true });
      App.showToast(`${name} banni.`, 'success');
    } catch (e) { App.showToast('Erreur bannissement.', 'error'); }
  }

  // ── Typing indicator ──────────────────────────────────────
  function handleTyping() {
    const user = Auth.getUser();
    if (!user) return;
    clearTimeout(typingTimer);
    const ref = rtdb.ref(`typing/${user.uid}`);
    ref.set({ name: Auth.getUserData()?.displayName || 'User' });
    typingTimer = setTimeout(() => clearTyping(), 3000);
  }

  function clearTyping() {
    const user = Auth.getUser();
    if (!user) return;
    rtdb.ref(`typing/${user.uid}`).remove();
  }

  function setupTypingListener() {
    rtdb.ref('typing').on('value', (snap) => {
      const typingEl = document.getElementById('typing-indicator');
      if (!typingEl) return;
      const data = snap.val();
      if (!data) { typingEl.textContent = ''; return; }
      const myUid = Auth.getUser()?.uid;
      const typers = Object.entries(data)
        .filter(([uid]) => uid !== myUid)
        .map(([, val]) => val.name);
      if (typers.length === 0) { typingEl.textContent = ''; return; }
      if (typers.length === 1) typingEl.textContent = `${typers[0]} écrit...`;
      else if (typers.length === 2) typingEl.textContent = `${typers[0]} et ${typers[1]} écrivent...`;
      else typingEl.textContent = 'Plusieurs personnes écrivent...';
    });
  }

  // ── System message ────────────────────────────────────────
  function showSystemMsg(text) {
    const container = document.getElementById('chat-messages');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'system-message';
    el.textContent = text;
    container.appendChild(el);
    scrollToBottom(container);
  }

  // ── Post announcement to chat ─────────────────────────────
  async function postAnnouncement(text) {
    try {
      await db.collection('messages').add({
        text: `📢 ${text}`,
        uid: 'system',
        name: 'RTSH TV PLUS',
        role: 'admin',
        isSystem: true,
        timestamp: firebase.firestore.FieldValue.serverTimestamp()
      });
    } catch (e) { console.error('postAnnouncement:', e); }
  }

  // ── Helpers ───────────────────────────────────────────────
  function scrollToBottom(el) {
    el.scrollTop = el.scrollHeight;
  }

  function formatTime(date) {
    return date.toLocaleTimeString('fr-HT', { hour: '2-digit', minute: '2-digit' });
  }

  function getUserColor(str) {
    if (!str) return '#1553CC';
    const colors = ['#E8212C','#1553CC','#22C55E','#F59E0B','#8B5CF6','#EC4899','#06B6D4','#F97316'];
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
    return colors[Math.abs(hash) % colors.length];
  }

  function escapeHtml(text) {
    return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
               .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  return { init, switchTab, deleteMessage, banUser, postAnnouncement };
})();
