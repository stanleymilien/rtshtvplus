// ============================================================
// RTSH TV PLUS — Main App Module
// ============================================================

const App = (() => {

  // ── Channels ──────────────────────────────────────────────
  const DEFAULT_CHANNELS = [
    {
      id: 'rtsh1', name: 'RTSH 1', icon: '📺', status: 'live',
      youtubeId: 'jfKfPfyJRdk', // Replace with actual YouTube Live ID
      description: 'Canal principal RTSH'
    },
    {
      id: 'rtsh2', name: 'RTSH 2', icon: '🎬', status: 'live',
      youtubeId: 'jfKfPfyJRdk',
      description: 'Divertissement & Culture'
    },
    {
      id: 'rtsh3', name: 'RTSH Sport', icon: '⚽', status: 'offline',
      youtubeId: '',
      description: 'Sports & Événements'
    }
  ];

  let activeChannel = DEFAULT_CHANNELS[0];
  let channels = [...DEFAULT_CHANNELS];
  let newsItems = [];
  let tickerInterval = null;
  let onlineCount = 0;

  // ── Initialize ────────────────────────────────────────────
  async function init() {
    showLoader();
    await waitForFirebase();
    Auth.init();
    await loadLivestream();
    await loadNews();
    renderChannels();
    loadPlayer(activeChannel);
    initOnlineCounter();
    loadAds();
    loadAnnouncement();
    setupDarkMode();
    setupShareBtns();
    setupSchedule();
    hideLoader();
  }

  function waitForFirebase() {
    return new Promise(resolve => {
      const check = setInterval(() => {
        if (typeof firebase !== 'undefined' && firebase.apps.length > 0) {
          clearInterval(check); resolve();
        }
      }, 100);
      setTimeout(() => { clearInterval(check); resolve(); }, 5000);
    });
  }

  // ── Loader ────────────────────────────────────────────────
  function showLoader() {
    const el = document.getElementById('loading-screen');
    if (el) el.style.display = 'flex';
  }

  function hideLoader() {
    const el = document.getElementById('loading-screen');
    if (el) {
      setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.style.display = 'none', 500);
      }, 1200);
    }
  }

  // ── Load livestream settings ──────────────────────────────
  async function loadLivestream() {
    try {
      db.collection('livestream').doc('config').onSnapshot((doc) => {
        if (doc.exists) {
          const data = doc.data();
          if (data.channels && data.channels.length > 0) {
            channels = data.channels;
            renderChannels();
          }
          if (data.activeChannelId) {
            const ch = channels.find(c => c.id === data.activeChannelId);
            if (ch) { activeChannel = ch; loadPlayer(ch); }
          }
        }
      });
    } catch (e) { console.error('loadLivestream:', e); }
  }

  // ── Load player ───────────────────────────────────────────
  function loadPlayer(channel) {
    activeChannel = channel;
    const wrapper = document.getElementById('video-wrapper');
    const offline = document.getElementById('offline-screen');
    const channelName = document.getElementById('channel-name');
    const channelShow = document.getElementById('channel-show');

    if (channelName) channelName.textContent = channel.name;
    if (channelShow) channelShow.textContent = channel.description || 'En direct';

    if (!wrapper || !offline) return;

    if (channel.status === 'offline' || !channel.youtubeId) {
      offline.style.display = 'flex';
      wrapper.querySelector('iframe')?.remove();
      wrapper.querySelector('video')?.remove();
      return;
    }
    offline.style.display = 'none';

    // Clear existing
    wrapper.querySelectorAll('iframe, video').forEach(el => el.remove());

    if (channel.youtubeId) {
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube.com/embed/${channel.youtubeId}?autoplay=1&mute=0&controls=1&rel=0`;
      iframe.allow = 'autoplay; encrypted-media; fullscreen';
      iframe.allowFullscreen = true;
      wrapper.appendChild(iframe);
    } else if (channel.rtmpUrl) {
      // HLS/RTMP via video.js or hls.js
      const video = document.createElement('video');
      video.src = channel.rtmpUrl;
      video.controls = true;
      video.autoplay = true;
      wrapper.appendChild(video);
    }

    // Update tabs
    document.querySelectorAll('.channel-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.channelId === channel.id);
    });
  }

  // ── Render channel tabs ───────────────────────────────────
  function renderChannels() {
    const container = document.getElementById('channel-tabs');
    if (!container) return;
    container.innerHTML = channels.map(ch => `
      <div class="channel-tab ${ch.id === activeChannel.id ? 'active' : ''}" 
           data-channel-id="${ch.id}" onclick="App.switchChannel('${ch.id}')">
        <span class="channel-tab-icon">${ch.icon || '📺'}</span>
        <div>
          <div class="channel-tab-name">${escapeHtml(ch.name)}</div>
          <div class="channel-tab-status">
            ${ch.status === 'live' ? '<span class="badge badge-live">LIVE</span>' : '⏸ Hors ligne'}
          </div>
        </div>
      </div>
    `).join('');
  }

  // ── Switch channel ────────────────────────────────────────
  function switchChannel(channelId) {
    const ch = channels.find(c => c.id === channelId);
    if (ch) loadPlayer(ch);
  }

  // ── Fullscreen ────────────────────────────────────────────
  function toggleFullscreen() {
    const el = document.getElementById('player-container');
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().catch(e => console.error(e));
    } else {
      document.exitFullscreen();
    }
  }

  // ── Volume ────────────────────────────────────────────────
  function setVolume(val) {
    const video = document.querySelector('#video-wrapper video');
    if (video) video.volume = val / 100;
    const volIcon = document.getElementById('vol-icon');
    if (volIcon) volIcon.textContent = val == 0 ? '🔇' : val < 50 ? '🔉' : '🔊';
  }

  // ── News Ticker ───────────────────────────────────────────
  async function loadNews() {
    try {
      db.collection('news')
        .orderBy('createdAt', 'desc')
        .limit(20)
        .onSnapshot((snapshot) => {
          newsItems = snapshot.docs.map(d => d.data().text || d.data().title);
          renderTicker();
        });
    } catch (e) {
      newsItems = ['Bienvenue sur RTSH TV PLUS — La télévision haïtienne en ligne',
                   'Regardez nos émissions en direct 24h/24',
                   'Rejoignez notre communauté VIP pour un accès exclusif'];
      renderTicker();
    }
  }

  function renderTicker() {
    const track = document.getElementById('ticker-track');
    if (!track || newsItems.length === 0) return;
    // Duplicate items for seamless loop
    const items = [...newsItems, ...newsItems];
    track.innerHTML = items.map(item =>
      `<span class="ticker-item">${escapeHtml(item)}</span>`
    ).join('');

    // Adjust animation speed based on content length
    const totalWidth = items.join('').length * 8;
    const duration = Math.max(30, totalWidth / 15);
    track.style.animationDuration = `${duration}s`;
  }

  // ── Online counter ────────────────────────────────────────
  function initOnlineCounter() {
    rtdb.ref('online').on('value', (snap) => {
      const data = snap.val();
      onlineCount = data ? Object.keys(data).length : 0;
      const el = document.getElementById('online-count-num');
      if (el) el.textContent = onlineCount.toLocaleString();
    });
  }

  // ── Load Ads ──────────────────────────────────────────────
  async function loadAds() {
    try {
      const snap = await db.collection('ads').where('active', '==', true).get();
      snap.forEach(doc => {
        const ad = doc.data();
        renderAd(ad);
      });
    } catch (e) { console.error('loadAds:', e); }
  }

  function renderAd(ad) {
    if (!ad.position) return;
    const slot = document.getElementById(`ad-${ad.position}`);
    if (!slot) return;

    if (ad.type === 'image' && ad.imageUrl) {
      slot.innerHTML = `<a href="${ad.linkUrl || '#'}" target="_blank">
        <img src="${ad.imageUrl}" alt="Publicité" style="max-width:100%;max-height:100%;object-fit:contain;">
      </a>`;
    } else if (ad.type === 'text') {
      slot.innerHTML = `<div style="padding:16px;text-align:center;">
        <a href="${ad.linkUrl || '#'}" target="_blank" style="color:var(--blue-light);font-weight:600;">
          ${escapeHtml(ad.text || 'Publicité')}
        </a>
      </div>`;
    }

    if (ad.position === 'popup' && ad.active) showPopupAd(ad);
  }

  // ── Popup Ad ──────────────────────────────────────────────
  function showPopupAd(ad) {
    const popup = document.getElementById('popup-ad');
    if (!popup) return;
    popup.style.display = 'flex';
    const content = document.getElementById('popup-ad-content');
    if (content) {
      if (ad.imageUrl) {
        content.innerHTML = `<a href="${ad.linkUrl || '#'}" target="_blank">
          <img src="${ad.imageUrl}" alt="Publicité" style="max-width:100%;">
        </a>`;
      } else {
        content.innerHTML = `<div>${escapeHtml(ad.text || 'Publicité')}</div>`;
      }
    }
    let secs = 5;
    const countdown = document.getElementById('popup-ad-countdown');
    const closeBtn = document.getElementById('popup-ad-close-btn');
    const interval = setInterval(() => {
      secs--;
      if (countdown) countdown.textContent = `Vous pouvez fermer dans ${secs}s`;
      if (secs <= 0) {
        clearInterval(interval);
        if (countdown) countdown.textContent = '';
        if (closeBtn) closeBtn.disabled = false;
      }
    }, 1000);
    if (closeBtn) closeBtn.disabled = true;
  }

  function closePopupAd() {
    const popup = document.getElementById('popup-ad');
    if (popup) popup.style.display = 'none';
  }

  // ── Announcement ──────────────────────────────────────────
  async function loadAnnouncement() {
    try {
      db.collection('announcements')
        .orderBy('createdAt', 'desc')
        .limit(1)
        .onSnapshot((snap) => {
          if (!snap.empty) {
            const ann = snap.docs[0].data();
            if (ann.active) showAnnouncement(ann.text);
          }
        });
    } catch (e) {}
  }

  function showAnnouncement(text) {
    const bar = document.getElementById('announcement-bar');
    const textEl = document.getElementById('announcement-text');
    if (bar && textEl) {
      textEl.textContent = text;
      bar.style.display = 'flex';
    }
  }

  function closeAnnouncement() {
    const bar = document.getElementById('announcement-bar');
    if (bar) bar.style.display = 'none';
  }

  // ── Schedule ──────────────────────────────────────────────
  function setupSchedule() {
    const scheduleData = [
      { time: '06:00', name: 'Matinal RTSH', duration: 120 },
      { time: '08:00', name: 'Journal du matin', duration: 30 },
      { time: '08:30', name: 'Ayiti Matin', duration: 90 },
      { time: '10:00', name: 'Talk Show', duration: 60 },
      { time: '11:00', name: 'Kultirèl', duration: 60 },
      { time: '12:00', name: 'Journal de midi', duration: 30 },
      { time: '12:30', name: 'Telenovela', duration: 60 },
      { time: '13:30', name: 'Ayiti Après-midi', duration: 90 },
      { time: '15:00', name: 'Sport Magazine', duration: 60 },
      { time: '16:00', name: 'Jeunesse', duration: 120 },
      { time: '18:00', name: 'Journal du soir', duration: 30 },
      { time: '19:00', name: 'Magazine Politique', duration: 60 },
      { time: '20:00', name: 'Prime Time RTSH', duration: 120 },
      { time: '22:00', name: 'Ciné Nuit', duration: 120 },
    ];

    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();

    const container = document.getElementById('schedule-list');
    if (!container) return;

    container.innerHTML = scheduleData.map(item => {
      const [h, m] = item.time.split(':').map(Number);
      const startMins = h * 60 + m;
      const endMins = startMins + item.duration;
      const isCurrent = nowMins >= startMins && nowMins < endMins;
      const progress = isCurrent ? Math.round(((nowMins - startMins) / item.duration) * 100) : 0;

      return `
        <div class="schedule-item ${isCurrent ? 'current' : ''}">
          <span class="schedule-time">${item.time}</span>
          <span class="schedule-name">${escapeHtml(item.name)}</span>
          ${isCurrent ? `
            <div class="schedule-bar">
              <div class="schedule-progress" style="width:${progress}%"></div>
            </div>
            <span class="badge badge-live">EN COURS</span>
          ` : ''}
        </div>`;
    }).join('');
  }

  // ── Dark Mode ─────────────────────────────────────────────
  function setupDarkMode() {
    const saved = localStorage.getItem('rtsh_theme');
    if (saved === 'light') document.body.classList.add('light-mode');
    const btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.textContent = document.body.classList.contains('light-mode') ? '🌙' : '☀️';
      btn.addEventListener('click', toggleTheme);
    }
  }

  function toggleTheme() {
    document.body.classList.toggle('light-mode');
    const isLight = document.body.classList.contains('light-mode');
    localStorage.setItem('rtsh_theme', isLight ? 'light' : 'dark');
    const btn = document.getElementById('theme-toggle');
    if (btn) btn.textContent = isLight ? '🌙' : '☀️';
  }

  // ── Share ─────────────────────────────────────────────────
  function setupShareBtns() {
    const shareUrl = encodeURIComponent(window.location.href);
    const shareText = encodeURIComponent('Regardez RTSH TV PLUS — La télévision haïtienne en ligne!');

    const fbBtn = document.getElementById('share-fb');
    const twBtn = document.getElementById('share-tw');
    const waBtn = document.getElementById('share-wa');

    if (fbBtn) fbBtn.href = `https://facebook.com/sharer/sharer.php?u=${shareUrl}`;
    if (twBtn) twBtn.href = `https://twitter.com/intent/tweet?url=${shareUrl}&text=${shareText}`;
    if (waBtn) waBtn.href = `https://wa.me/?text=${shareText}%20${shareUrl}`;
  }

  // ── Toast notifications ───────────────────────────────────
  function showToast(message, type = 'info', duration = 3500) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<span class="toast-icon">${icons[type] || icons.info}</span><span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('removing');
      setTimeout(() => toast.remove(), 300);
    }, duration);
  }

  // ── Mobile nav ────────────────────────────────────────────
  function toggleMobileNav() {
    const nav = document.getElementById('mobile-nav');
    if (nav) nav.classList.toggle('open');
  }

  // ── Logout ────────────────────────────────────────────────
  async function handleLogout() {
    await Auth.logout();
    showToast('Déconnecté avec succès.', 'success');
  }

  // ── Helpers ───────────────────────────────────────────────
  function escapeHtml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  function formatNumber(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
    return n.toString();
  }

  return {
    init, switchChannel, toggleFullscreen, setVolume, closePopupAd,
    closeAnnouncement, toggleTheme, toggleMobileNav, handleLogout,
    showToast, escapeHtml, formatNumber
  };
})();

// ── Boot ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  App.init();
  Chat.init();
});

// ── Global logout listener ─────────────────────────────────
document.addEventListener('userLoggedOut', () => {
  const authPages = ['/pages/admin.html', '/pages/profile.html'];
  if (authPages.some(p => window.location.pathname.includes(p))) {
    window.location.href = '/pages/login.html';
  }
});
