/**
 * PayWork — Work More, Earn More
 * Firebase SDK Integration & Role-Based Access Control (RBAC)
 */

// =========================================================
// 1. FIREBASE CONFIGURATION
// =========================================================
const firebaseConfig = {
  apiKey: "AIzaSyBA12cJm71GPg1_tCNh1VIxxuX2Rpwj8sM",
  authDomain: "paywork-3dff2.firebaseapp.com",
  projectId: "paywork-3dff2",
  storageBucket: "paywork-3dff2.firebasestorage.app",
  messagingSenderId: "723749980016",
  appId: "1:723749980016:web:b46e07cddb04178f38f1b5"
};

// Initialize Firebase
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

const auth = firebase.auth();
const db = firebase.firestore();

// Wipe all previous / stale caches to ensure ONLY fresh, live data is ever used
try {
  localStorage.removeItem('paywork_user_cache');
  sessionStorage.removeItem('paywork_posts_cache');
} catch (e) {}

// =========================================================
// 2. ADMIN ROLES CONFIGURATION
// =========================================================
const ADMIN_ROSTER = {
  SUPER_ADMINS: [
    {
      email: "islamanuyar81@gmail.com",
      uid: "8n2cRcsE1PhrSMtyxAC8IHg7yhY2",
      role: "super_admin",
      title: "Super Admin (সুপার এডমিন)",
      badgeText: "👑 সুপার এডমিন"
    },
    {
      email: "vyrqonix.info@gmail.com",
      uid: "sG9SvknKSWc8KJRX4Aez9GraFHJ3",
      role: "super_admin",
      title: "Super Admin (সুপার এডমিন)",
      badgeText: "👑 সুপার এডমিন"
    }
  ],
  SUPER_ADMIN: {
    email: "islamanuyar81@gmail.com",
    uid: "8n2cRcsE1PhrSMtyxAC8IHg7yhY2",
    role: "super_admin",
    title: "Super Admin (সুপার এডমিন)",
    badgeText: "👑 সুপার এডমিন"
  },
  MANAGER_ADMINS: [
    {
      email: "anuyari85@gmail.com",
      uid: "kDqOyNBoCITGIyMpAqpd0Tqh7Uc2",
      role: "manager_admin",
      title: "Manager Admin (ম্যানেজার এডমিন)",
      badgeText: "🛡️ ম্যানেজার এডমিন"
    },
    {
      email: "muradexplore2012@gmail.com",
      uid: "3Zuj1dYzQaS9TENwuqE7DUhQxY53",
      role: "manager_admin",
      title: "Manager Admin (ম্যানেজার এডমিন)",
      badgeText: "🛡️ ম্যানেজার এডমিন"
    }
  ],
  MANAGER_ADMIN: {
    email: "anuyari85@gmail.com",
    uid: "kDqOyNBoCITGIyMpAqpd0Tqh7Uc2",
    role: "manager_admin",
    title: "Manager Admin (ম্যানেজার এডমিন)",
    badgeText: "🛡️ ম্যানেজার এডমিন"
  }
};

function determineRole(uid, email) {
  const cleanEmail = (email || '').toLowerCase().trim();
  const cleanUid = (uid || '').trim();

  // Check all super admins
  const isSuper = ADMIN_ROSTER.SUPER_ADMINS.some(admin => 
    (cleanUid && admin.uid && cleanUid === admin.uid) || 
    (cleanEmail && admin.email && cleanEmail === admin.email.toLowerCase())
  );
  if (isSuper) {
    return "super_admin";
  }

  // Check all manager admins
  const isManager = ADMIN_ROSTER.MANAGER_ADMINS.some(admin => 
    (cleanUid && admin.uid && cleanUid === admin.uid) || 
    (cleanEmail && admin.email && cleanEmail === admin.email.toLowerCase())
  );
  if (isManager) {
    return "manager_admin";
  }
  return "member";
}

// =========================================================
// 3. APPLICATION STATE & HELPERS
// =========================================================
const $ = (id) => document.getElementById(id);

let authMode = 'login';
let isRegistering = false; // Flag to prevent onAuthStateChanged race condition during registration
let currentUserData = null; // Profile data from Firestore
let currentFirebaseUser = null; // Firebase Auth user object
let livePostsUnsubscribe = null;
let allUsersCache = [];
let allPostsCache = [];
let openedFollowMap = {}; // Tracks in-session opened posts for follow verification

// Get followed posts for current logged in user (LocalStorage + Firestore sync)
function getUserFollowedPosts() {
  if (!currentFirebaseUser) return [];
  try {
    const raw = localStorage.getItem('paywork_followed_' + currentFirebaseUser.uid);
    const localList = raw ? JSON.parse(raw) : [];
    const serverList = (currentUserData && Array.isArray(currentUserData.followedPosts)) ? currentUserData.followedPosts : [];
    return Array.from(new Set([...localList, ...serverList]));
  } catch (e) {
    return [];
  }
}

// Get today's follow count for current user
function getTodayFollowsCount() {
  if (!currentFirebaseUser) return 0;
  const todayKey = getDhakaDayKey();
  try {
    const raw = localStorage.getItem(`paywork_today_follows_${currentFirebaseUser.uid}_${todayKey}`);
    const localCount = raw ? parseInt(raw, 10) : 0;
    const serverCount = (currentUserData && currentUserData.lastFollowDay === todayKey) ? (currentUserData.todayFollowsCount || 0) : 0;
    return Math.max(localCount, serverCount);
  } catch (e) {
    return 0;
  }
}

// Record a completed follow for current user
function recordUserFollow(postId) {
  if (!currentFirebaseUser) return;
  const todayKey = getDhakaDayKey();
  
  // 1. Update followed posts list
  const list = getUserFollowedPosts();
  if (!list.includes(postId)) list.push(postId);
  try {
    localStorage.setItem('paywork_followed_' + currentFirebaseUser.uid, JSON.stringify(list));
  } catch (e) {}

  // 2. Increment today's follow count
  const newCount = getTodayFollowsCount() + 1;
  try {
    localStorage.setItem(`paywork_today_follows_${currentFirebaseUser.uid}_${todayKey}`, newCount.toString());
  } catch (e) {}

  if (currentUserData) {
    currentUserData.followedPosts = list;
    currentUserData.todayFollowsCount = newCount;
    currentUserData.lastFollowDay = todayKey;
  }

  // 3. Sync to Firestore in background
  db.collection('users').doc(currentFirebaseUser.uid).update({
    followedPosts: firebase.firestore.FieldValue.arrayUnion(postId),
    todayFollowsCount: newCount,
    lastFollowDay: todayKey
  }).catch(console.warn);
}

// Background Sync for Referral Earnings (Guarantees Referrer gets their ৳5 per registered user)
async function syncUserReferrals() {
  if (!currentFirebaseUser || !currentUserData || !currentUserData.referralCode) return;
  try {
    const myCode = currentUserData.referralCode.trim().toUpperCase();
    const snap = await db.collection('users').where('referredByCode', '==', myCode).get();
    
    const referredUsers = [];
    snap.forEach(doc => {
      const d = doc.data();
      if (doc.id !== currentFirebaseUser.uid) {
        referredUsers.push({
          uid: doc.id,
          name: d.name || 'Member',
          username: d.username || '',
          date: d.createdAt ? (d.createdAt.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString()) : new Date().toISOString()
        });
      }
    });

    const bonusPerRef = currentPlatformSettings.referralBonus !== undefined ? currentPlatformSettings.referralBonus : 5;
    const earnedRefBalance = referredUsers.length * bonusPerRef;
    
    const currentStoredRefBal = currentUserData.referralBalance || 0;
    const currentStoredTotalBal = currentUserData.balance !== undefined ? currentUserData.balance : currentStoredRefBal;

    let needsUpdate = false;
    const updates = {};

    if (earnedRefBalance > currentStoredRefBal) {
      const diff = earnedRefBalance - currentStoredRefBal;
      const newTotalBal = currentStoredTotalBal + diff;
      currentUserData.referralBalance = earnedRefBalance;
      currentUserData.balance = newTotalBal;
      updates.referralBalance = earnedRefBalance;
      updates.balance = newTotalBal;
      needsUpdate = true;
    }

    if (!currentUserData.referrals || currentUserData.referrals.length !== referredUsers.length) {
      currentUserData.referrals = referredUsers;
      updates.referrals = referredUsers;
      needsUpdate = true;
    }

    if (needsUpdate) {
      await db.collection('users').doc(currentFirebaseUser.uid).update(updates).catch(console.warn);
      renderStats();
    }
  } catch (err) {
    console.warn('Referrals sync warning:', err);
  }
}

// Compact Luxury Pill Toast (Non-overlapping & Ultra-clean)
function showToast(message, type = 'info') {
  const container = $('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  let iconSvg = '';
  if (type === 'success') {
    iconSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`;
  } else if (type === 'error') {
    iconSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  } else {
    iconSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;
  }

  toast.innerHTML = `
    <div class="toast-icon-wrap toast-icon-${type}">
      ${iconSvg}
    </div>
    <span class="toast-msg">${escapeHtml(message)}</span>
    <button class="toast-close-btn" type="button" aria-label="Close">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
    </button>
  `;

  const closeBtn = toast.querySelector('.toast-close-btn');
  const dismiss = () => {
    toast.classList.add('toast-hiding');
    setTimeout(() => toast.remove(), 220);
  };

  closeBtn.addEventListener('click', dismiss);
  container.appendChild(toast);

  let timer = setTimeout(dismiss, 3500);

  toast.addEventListener('mouseenter', () => clearTimeout(timer));
  toast.addEventListener('mouseleave', () => {
    timer = setTimeout(dismiss, 1600);
  });
}

// Bengali Numeral Converter
function bn(n) {
  return String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[+d]);
}

// Escape HTML
function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

// Format Date
function formatDate(isoOrTs) {
  if (!isoOrTs) return '—';
  try {
    let d;
    if (isoOrTs.toDate) {
      d = isoOrTs.toDate();
    } else {
      d = new Date(isoOrTs);
    }
    return d.toLocaleDateString('bn-BD', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch (e) {
    return String(isoOrTs);
  }
}

// Dhaka Today String: YYYY-MM-DD
function getDhakaDayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

// Generate Referral Code: PW + 6 characters
function makeReferralCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return 'PW' + suffix;
}

// Set Loading Spinner for Auth Button
function setAuthLoading(loading) {
  const btn = $('authSubmit');
  const txt = $('authSubmitText');
  const spinner = $('authSpinner');

  if (btn) btn.disabled = loading;
  if (spinner) spinner.classList.toggle('hidden', !loading);

  if (txt) {
    if (loading) {
      txt.textContent = authMode === 'reg' ? 'অ্যাকাউন্ট তৈরি হচ্ছে...' : 'লগইন হচ্ছে...';
    } else {
      txt.textContent = authMode === 'reg' ? 'রেজিস্ট্রেশন সম্পন্ন করুন' : 'লগইন করুন';
    }
  }
}

// Captcha
function newCaptcha() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  const captchaElem = $('captchaCode');
  if (captchaElem) captchaElem.textContent = code;
  const inputElem = $('captchaInput');
  if (inputElem) inputElem.value = '';
}

const EYE_OPEN_SVG = `<svg class="eye-svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF_SVG = `<svg class="eye-svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`;

// Toggle Password Visibility
function togglePw() {
  const p = $('password');
  const btn = $('eyeBtn') || $('eyeIcon');
  if (!p) return;
  if (p.type === 'password') {
    p.type = 'text';
    if (btn) btn.innerHTML = EYE_OFF_SVG;
  } else {
    p.type = 'password';
    if (btn) btn.innerHTML = EYE_OPEN_SVG;
  }
}

// Switch between Register & Login
function showAuth(mode) {
  authMode = mode;
  document.body.classList.remove('app-logged-in');
  if ($('mobileBottomNav')) $('mobileBottomNav').classList.add('hidden');
  const p = $('password');
  if (p) p.type = 'password';
  const eyeBtn = $('eyeBtn') || $('eyeIcon');
  if (eyeBtn) eyeBtn.innerHTML = EYE_OPEN_SVG;

  $('loginTab').classList.toggle('active', mode === 'login');
  $('regTab').classList.toggle('active', mode === 'reg');
  $('loginFields').classList.toggle('hidden', mode === 'reg');
  $('regFields').classList.toggle('hidden', mode === 'login');
  $('captchaFields').classList.toggle('hidden', mode === 'login');
  $('forgotPwRow').classList.toggle('hidden', mode === 'reg');

  // Google Sign-in: ONLY shown in Login mode, completely hidden in Registration mode
  const googleBtn = $('googleSignInBtn');
  const authDivider = $('authDivider') || document.querySelector('.auth-divider');
  if (googleBtn) {
    googleBtn.classList.toggle('hidden', mode === 'reg');
  }
  if (authDivider) {
    authDivider.classList.toggle('hidden', mode === 'reg');
  }

  const dividerText = $('dividerText');
  if (dividerText) {
    dividerText.textContent = 'অথবা';
  }

  const googleBtnText = $('googleBtnText');
  if (googleBtnText) {
    googleBtnText.textContent = 'Continue with Google';
  }

  $('authTitle').textContent = mode === 'login' ? 'অ্যাকাউন্টে প্রবেশ করুন' : 'নতুন অ্যাকাউন্ট খুলুন';
  $('authSub').textContent = mode === 'login' ? 'ইমেইল ও পাসওয়ার্ড দিয়ে প্রবেশ করুন' : 'তথ্য পূরণ করে সদস্য হিসেবে যোগ দিন';
  $('authSubmitText').textContent = mode === 'login' ? 'লগইন করুন' : 'রেজিস্ট্রেশন সম্পন্ন করুন';
  $('authError').textContent = '';

  if (mode === 'reg') {
    newCaptcha();
  }
}

// Continue with Google Sign-in
async function signInWithGoogle() {
  const errorElem = $('authError');
  errorElem.textContent = '';
  const googleBtn = $('googleSignInBtn');
  const googleText = $('googleBtnText');

  if (googleBtn) googleBtn.disabled = true;
  if (googleText) googleText.textContent = 'Google-এ সংযোগ হচ্ছে...';

  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.addScope('profile');
    provider.addScope('email');

    const result = await auth.signInWithPopup(provider);
    const fbUser = result.user;

    // Check if user already exists in Firestore
    const docRef = db.collection('users').doc(fbUser.uid);
    const docSnap = await docRef.get();

    const calculatedRole = determineRole(fbUser.uid, fbUser.email);

    if (!docSnap.exists) {
      // First time registration with Google
      let enteredRef = ($('refCode') ? $('refCode').value.trim().toUpperCase() : '') ||
                       (localStorage.getItem('paywork_ref') || '') ||
                       (new URLSearchParams(window.location.search).get('ref') || '').toUpperCase();
      let referrerDoc = null;

      if (enteredRef) {
        try {
          const refSnap = await db.collection('users').where('referralCode', '==', enteredRef).limit(1).get();
          if (!refSnap.empty) {
            referrerDoc = refSnap.docs[0];
          }
        } catch (e) {
          console.warn('Google ref lookup warning:', e);
        }
      }

      const userRefCode = makeReferralCode();
      const baseHandle = (fbUser.email.split('@')[0] || 'user').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20);

      const newProfile = {
        uid: fbUser.uid,
        name: fbUser.displayName || 'Google Member',
        email: fbUser.email,
        username: baseHandle,
        usernameLower: baseHandle.toLowerCase(),
        phone: fbUser.phoneNumber || '',
        photoURL: fbUser.photoURL || '',
        role: calculatedRole,
        referralCode: userRefCode,
        referredByCode: enteredRef || null,
        referredBy: referrerDoc ? referrerDoc.id : null,
        balance: 0,
        referralBalance: 0,
        taskBalance: 0,
        followedPosts: [],
        referrals: [],
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      };

      await docRef.set(newProfile);
      currentUserData = newProfile;
      try { localStorage.removeItem('paywork_ref'); } catch (e) {}

      // Reward referrer
      if (referrerDoc) {
        try {
          const refData = referrerDoc.data();
          const bonusRate = currentPlatformSettings.referralBonus || 5;
          const updatedBalance = (refData.referralBalance || 0) + bonusRate;
          const updatedTotal = (refData.balance !== undefined ? refData.balance : (refData.referralBalance || 0)) + bonusRate;
          const updatedRefs = refData.referrals || [];
          updatedRefs.push({
            uid: fbUser.uid,
            name: newProfile.name,
            username: newProfile.username,
            date: new Date().toISOString()
          });

          await db.collection('users').doc(referrerDoc.id).update({
            balance: updatedTotal,
            referralBalance: updatedBalance,
            referrals: updatedRefs
          });
        } catch (refErr) {
          console.warn('Referral update warning (will be synced automatically):', refErr);
        }
      }

      showToast('Google দিয়ে সফলভাবে অ্যাকাউন্ট তৈরি হয়েছে!', 'success');
    } else {
      if (fbUser.photoURL) {
        currentUserData = docSnap.data();
        currentUserData.photoURL = fbUser.photoURL;
        await docRef.update({ photoURL: fbUser.photoURL }).catch(console.error);
      }
      showToast('Google দিয়ে লগইন সফল হয়েছে!', 'success');
    }

  } catch (err) {
    console.error('Google Sign-in Error:', err);
    if (err.code === 'auth/popup-closed-by-user') {
      errorElem.textContent = 'Google লগইন উইন্ডো বন্ধ করা হয়েছে। আবার চেষ্টা করুন।';
    } else if (err.code === 'auth/unauthorized-domain') {
      errorElem.textContent = 'Firebase Console-এ এই ডোমেইনটি (localhost) অথোরাইজড ডোমেইনে যুক্ত থাকতে হবে।';
    } else {
      errorElem.textContent = err.message || 'Google লগইনে সমস্যা হয়েছে।';
    }
  } finally {
    if (googleBtn) googleBtn.disabled = false;
    if (googleText) {
      googleText.textContent = authMode === 'login' ? 'Continue with Google' : 'Google দিয়ে অ্যাকাউন্ট খুলুন';
    }
  }
}

// Auto fill referral code from URL query string (?ref=PW123456)
function applyReferralFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('ref');
    if (code) {
      const cleanCode = code.trim().toUpperCase();
      try { localStorage.setItem('paywork_ref', cleanCode); } catch (e) {}
      const refInput = $('refCode');
      if (refInput) {
        refInput.value = cleanCode;
      }
      showAuth('reg');
      showToast(`রেফারেল কোড ${cleanCode} স্বয়ংক্রিয়ভাবে যুক্ত হয়েছে!`, 'info');
    } else {
      const savedRef = localStorage.getItem('paywork_ref');
      if (savedRef && $('refCode') && !$('refCode').value) {
        $('refCode').value = savedRef;
      }
    }
  } catch (e) {
    console.error('URL parse error:', e);
  }
}

// =========================================================
// 4. FIREBASE AUTHENTICATION (REGISTER & LOGIN)
// =========================================================
async function submitAuth() {
  const errorElem = $('authError');
  errorElem.textContent = '';
  const pw = $('password').value.trim();

  if (authMode === 'reg') {
    const name = $('name').value.trim();
    const email = $('regEmail').value.trim();
    const handle = $('handle').value.trim().replace(/^@/, '');
    const phone = $('phone').value.trim();
    const captchaVal = $('captchaInput').value.trim().toUpperCase();
    const targetCaptcha = $('captchaCode').textContent.trim();

    if (!name || !email || !handle || !phone || !pw || !captchaVal) {
      errorElem.textContent = 'সব তথ্য পূরণ করুন।';
      return;
    }

    if (pw.length < 8) {
      errorElem.textContent = 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।';
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errorElem.textContent = 'সঠিক ইমেইল ঠিকানা প্রদান করুন।';
      return;
    }

    if (!/^[A-Za-z0-9._]{2,24}$/.test(handle)) {
      errorElem.textContent = 'সঠিক TikTok Username লিখুন (২-২৪ অক্ষর, বর্ণ, সংখ্যা বা . _)।';
      return;
    }

    if (!/^01[3-9]\d{8}$/.test(phone)) {
      errorElem.textContent = 'সঠিক বাংলাদেশি ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX)।';
      return;
    }

    if (captchaVal !== targetCaptcha) {
      errorElem.textContent = 'ক্যাপচা কোড মেলেনি। নতুন কোড চেষ্টা করুন।';
      newCaptcha();
      return;
    }

    setAuthLoading(true);
    isRegistering = true;

    try {
      // 1. Create user in Firebase Auth FIRST (establishes request.auth in Firebase)
      const userCredential = await auth.createUserWithEmailAndPassword(email, pw);
      const fbUser = userCredential.user;
      currentFirebaseUser = fbUser;

      await fbUser.updateProfile({ displayName: name }).catch(() => {});

      // 2. Now authenticated, check if this TikTok Username is already taken by another account
      let isDuplicateUsername = false;
      try {
        const handleSnap = await db.collection('users')
          .where('usernameLower', '==', handle.toLowerCase())
          .get();

        if (!handleSnap.empty) {
          const duplicate = handleSnap.docs.some(d => d.id !== fbUser.uid);
          if (duplicate) {
            isDuplicateUsername = true;
          }
        }
      } catch (checkErr) {
        console.warn('Username uniqueness check warning:', checkErr);
      }

      if (isDuplicateUsername) {
        // Rollback created Auth account so user can fix their TikTok username
        await fbUser.delete().catch(() => {});
        await auth.signOut().catch(() => {});
        currentFirebaseUser = null;
        isRegistering = false;
        errorElem.textContent = 'এই TikTok Username-এ ইতোমধ্যে একটি অ্যাকাউন্ট খোলা আছে। অনুগ্রহ করে অন্য Username ব্যবহার করুন।';
        setAuthLoading(false);
        newCaptcha();
        return;
      }

      // 3. Check referral code if entered
      const enteredRef = ($('refCode') ? $('refCode').value.trim().toUpperCase() : '') || (localStorage.getItem('paywork_ref') || '');
      let referrerDoc = null;
      if (enteredRef) {
        try {
          const refSnap = await db.collection('users').where('referralCode', '==', enteredRef).limit(1).get();
          if (!refSnap.empty) {
            referrerDoc = refSnap.docs[0];
          }
        } catch (refErr) {
          console.warn('Referral check warning:', refErr);
        }
      }

      // 4. Determine initial role & create user profile in Firestore
      const role = determineRole(fbUser.uid, email);
      const userRefCode = makeReferralCode();

      const userProfile = {
        uid: fbUser.uid,
        name: name,
        email: email,
        username: handle,
        usernameLower: handle.toLowerCase(),
        phone: phone,
        photoURL: '',
        role: role,
        referralCode: userRefCode,
        referredByCode: enteredRef || null,
        referredBy: referrerDoc ? referrerDoc.id : null,
        balance: 0,
        referralBalance: 0,
        taskBalance: 0,
        followedPosts: [],
        referrals: [],
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      };

      await db.collection('users').doc(fbUser.uid).set(userProfile);
      currentUserData = userProfile;
      try { localStorage.removeItem('paywork_ref'); } catch (e) {}

      // 5. Reward referrer if applicable
      if (referrerDoc) {
        try {
          const refData = referrerDoc.data();
          const bonusRate = currentPlatformSettings.referralBonus || 5;
          const updatedBalance = (refData.referralBalance || 0) + bonusRate;
          const updatedTotal = (refData.balance !== undefined ? refData.balance : (refData.referralBalance || 0)) + bonusRate;
          const updatedRefs = refData.referrals || [];
          updatedRefs.push({
            uid: fbUser.uid,
            name: name,
            username: handle,
            date: new Date().toISOString()
          });

          await db.collection('users').doc(referrerDoc.id).update({
            balance: updatedTotal,
            referralBalance: updatedBalance,
            referrals: updatedRefs
          });
        } catch (refUpdateErr) {
          console.warn('Referral balance update warning (will sync on login):', refUpdateErr);
        }
      }

      // 6. Preload fresh posts and enter app cleanly
      try {
        const postsSnap = await db.collection('posts')
          .orderBy('createdAt', 'desc')
          .limit(100)
          .get();
        allPostsCache = [];
        postsSnap.forEach(doc => {
          allPostsCache.push({ id: doc.id, ...doc.data() });
        });
      } catch (postErr) {
        console.warn('Initial posts fetch warning:', postErr);
      }

      isRegistering = false;
      showToast('রেজিস্ট্রেশন সফল হয়েছে! PayWork-এ স্বাগতম।', 'success');
      enterApp();

    } catch (err) {
      isRegistering = false;
      console.error('Registration Error:', err);
      if (err.code === 'auth/email-already-in-use') {
        errorElem.textContent = 'এই ইমেইল ঠিকানায় ইতোমধ্যে একটি অ্যাকাউন্ট রয়েছে। লগইন করার চেষ্টা করুন।';
      } else if (err.code === 'auth/weak-password') {
        errorElem.textContent = 'পাসওয়ার্ডটি অত্যন্ত দুর্বল। আরও শক্তিশালী পাসওয়ার্ড দিন।';
      } else if (err.code === 'auth/invalid-email') {
        errorElem.textContent = 'ইমেইল ঠিকানাটি সঠিক নয়।';
      } else if (err.code === 'permission-denied') {
        errorElem.textContent = 'ডাটাবেস পারমিশন সমস্যা। Firebase Console-এ রুলস চেক করুন।';
      } else {
        errorElem.textContent = err.message || 'রেজিস্ট্রেশনে সমস্যা হয়েছে। আবার চেষ্টা করুন।';
      }
      newCaptcha();
    } finally {
      setAuthLoading(false);
    }

  } else {
    // LOGIN
    const email = $('loginEmail').value.trim();
    if (!email || !pw) {
      errorElem.textContent = 'ইমেইল ও পাসওয়ার্ড প্রদান করুন।';
      return;
    }

    setAuthLoading(true);

    try {
      await auth.signInWithEmailAndPassword(email, pw);
      showToast('লগইন সফল হয়েছে!', 'success');
    } catch (err) {
      console.error('Login Error:', err);
      if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        errorElem.textContent = 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।';
      } else if (err.code === 'auth/too-many-requests') {
        errorElem.textContent = 'অতিরিক্ত ব্যর্থ চেষ্টার কারণে অ্যাকাউন্ট সাময়িকভাবে বন্ধ। কিছুক্ষণ পর চেষ্টা করুন।';
      } else {
        errorElem.textContent = err.message || 'লগইনে সমস্যা হয়েছে।';
      }
    } finally {
      setAuthLoading(false);
    }
  }
}

// Forgot Password
async function handleForgotPassword() {
  const email = $('loginEmail').value.trim();
  if (!email) {
    showToast('অনুগ্রহ করে আপনার ইমেইল ঠিকানাটি ঘরে লিখুন।', 'error');
    $('loginEmail').focus();
    return;
  }

  try {
    await auth.sendPasswordResetEmail(email);
    showToast(`পাসওয়ার্ড রিসেট লিংক ${email} ঠিকানায় পাঠানো হয়েছে। আপনার ইমেইল চেক করুন।`, 'success');
  } catch (err) {
    showToast(err.message || 'পাসওয়ার্ড রিসেট ইমেইল পাঠানো যায়নি।', 'error');
  }
}

// Logout
async function logout() {
  try {
    if (livePostsUnsubscribe) {
      livePostsUnsubscribe();
      livePostsUnsubscribe = null;
    }
    await auth.signOut();
    currentUserData = null;
    currentFirebaseUser = null;
    try {
      localStorage.removeItem('paywork_user_cache');
      sessionStorage.removeItem('paywork_posts_cache');
    } catch (e) {}
    try {
      sessionStorage.removeItem('paywork_current_page');
      history.replaceState(null, '', window.location.pathname);
    } catch (e) {}
    $('appSection').classList.add('hidden');
    if ($('appSplashLoader')) $('appSplashLoader').classList.add('hidden');
    $('authSection').classList.remove('hidden');
    $('headerLogoutBtn').classList.add('hidden');
    document.body.classList.remove('app-logged-in');
    document.body.classList.remove('admin-mode');
    if ($('mobileBottomNav')) $('mobileBottomNav').classList.add('hidden');
    if ($('adminMobileBottomNav')) $('adminMobileBottomNav').classList.add('hidden');
    if ($('userChipText')) {
      $('userChipText').textContent = 'সদস্য অ্যাকাউন্ট';
    } else if ($('userChip')) {
      $('userChip').textContent = 'সদস্য অ্যাকাউন্ট';
    }
    if ($('userChipAvatar')) $('userChipAvatar').classList.add('hidden');
    if ($('navAccountImg')) $('navAccountImg').classList.add('hidden');
    if ($('navAccountDefaultIcon')) $('navAccountDefaultIcon').classList.remove('hidden');
    if ($('navAccountIcon')) $('navAccountIcon').classList.remove('has-avatar');
    if ($('accountProfileImg')) $('accountProfileImg').classList.add('hidden');
    if ($('accountInitial')) $('accountInitial').classList.remove('hidden');
    if ($('mobileNavAvatarImg')) $('mobileNavAvatarImg').classList.add('hidden');
    if ($('mobileNavAvatarInitial')) $('mobileNavAvatarInitial').classList.remove('hidden');
    if ($('mobileAdminTopBtn')) $('mobileAdminTopBtn').classList.add('hidden');
    if ($('accountAdminBtn')) $('accountAdminBtn').classList.add('hidden');
    if ($('drawerAdminBtn')) $('drawerAdminBtn').classList.add('hidden');
    if ($('drawerAvatarImg')) $('drawerAvatarImg').classList.add('hidden');
    if ($('drawerAvatarInitial')) {
      $('drawerAvatarInitial').classList.remove('hidden');
      $('drawerAvatarInitial').textContent = 'P';
    }
    if ($('drawerUserName')) $('drawerUserName').textContent = 'সদস্য';
    if ($('drawerRoleText')) $('drawerRoleText').textContent = 'সক্রিয় সদস্য';
    if ($('drawerBalancePill')) $('drawerBalancePill').textContent = '৳০';
    closeMobileDrawer();
    showAuth('login');
    showToast('সফলভাবে লগআউট হয়েছে।', 'info');
  } catch (err) {
    console.error('Logout error:', err);
  }
}

// =========================================================
// 5. AUTH STATE LISTENER (SESSION & ROLE HANDLING)
// =========================================================
auth.onAuthStateChanged(async (fbUser) => {
  if (isRegistering) {
    // submitAuth() is currently handling user creation, profile setup, and app entry
    return;
  }
  if (fbUser) {
    currentFirebaseUser = fbUser;
    try {
      // 1. Fetch FRESH user profile directly from Firestore server (no old cache)
      const docRef = db.collection('users').doc(fbUser.uid);
      const docSnap = await docRef.get();

      const calculatedRole = determineRole(fbUser.uid, fbUser.email);

      if (docSnap.exists) {
        currentUserData = docSnap.data();
        // Sync Google photoURL if user has one from Google auth
        const photo = fbUser.photoURL || '';
        if (photo && (!currentUserData.photoURL || currentUserData.photoURL !== photo)) {
          currentUserData.photoURL = photo;
          await docRef.update({ photoURL: photo }).catch(console.error);
        }
        // Keep role sync if user is an admin
        if (currentUserData.role !== calculatedRole && calculatedRole !== 'member') {
          currentUserData.role = calculatedRole;
          await docRef.update({ role: calculatedRole });
        }
      } else {
        // Auto create profile doc for admin or existing auth user
        currentUserData = {
          uid: fbUser.uid,
          name: fbUser.displayName || fbUser.email.split('@')[0],
          email: fbUser.email,
          username: fbUser.email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20),
          phone: fbUser.phoneNumber || '01XXXXXXXXX',
          photoURL: fbUser.photoURL || '',
          role: calculatedRole,
          referralCode: makeReferralCode(),
          referralBalance: 0,
          referrals: [],
          referredBy: null,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        await docRef.set(currentUserData);
      }

      // 2. Fetch fresh posts directly from Firestore before showing dashboard
      try {
        const postsSnap = await db.collection('posts')
          .orderBy('createdAt', 'desc')
          .limit(100)
          .get();
        allPostsCache = [];
        postsSnap.forEach(doc => {
          allPostsCache.push({ id: doc.id, ...doc.data() });
        });
      } catch (postErr) {
        console.warn('Initial posts fetch warning:', postErr);
      }

      // 3. Preload current profile photo in memory so it displays immediately without initial "M"
      const currentPhoto = getUserProfilePhoto();
      if (currentPhoto) {
        await new Promise((resolve) => {
          const img = new Image();
          img.referrerPolicy = 'no-referrer';
          img.onload = resolve;
          img.onerror = resolve;
          img.src = currentPhoto;
          setTimeout(resolve, 800);
        });
      }

      enterApp();

    } catch (err) {
      console.error('Error fetching live data from Firestore:', err);
      showToast('ডাটাবেস লোড করতে সমস্যা হয়েছে: ' + err.message, 'error');
      if ($('appSplashLoader')) $('appSplashLoader').classList.add('hidden');
    }
  } else {
    currentFirebaseUser = null;
    currentUserData = null;
    allPostsCache = [];
    allUsersCache = [];
    openedFollowMap = {};
    if (typeof allWithdrawalsCache !== 'undefined') allWithdrawalsCache = [];
    if (typeof allDepositsCache !== 'undefined') allDepositsCache = [];
    if (typeof allAdminPostsCache !== 'undefined') allAdminPostsCache = [];
    if (typeof marketListingsCache !== 'undefined') marketListingsCache = [];
    if (typeof marketOrdersCache !== 'undefined') marketOrdersCache = [];
    if (typeof adminMarketOrdersCache !== 'undefined') adminMarketOrdersCache = [];
    if (livePostsUnsubscribe) {
      livePostsUnsubscribe();
      livePostsUnsubscribe = null;
    }
    if ($('appSplashLoader')) $('appSplashLoader').classList.add('hidden');
    $('authSection').classList.remove('hidden');
    $('appSection').classList.add('hidden');
    $('headerLogoutBtn').classList.add('hidden');
    document.body.classList.remove('app-logged-in');
    document.body.classList.remove('admin-mode');
    if ($('mobileBottomNav')) $('mobileBottomNav').classList.add('hidden');
    if ($('adminMobileBottomNav')) $('adminMobileBottomNav').classList.add('hidden');
  }
});

// Enter main application dashboard
function enterApp() {
  $('authSection').classList.add('hidden');
  $('appSection').classList.remove('hidden');
  $('headerLogoutBtn').classList.remove('hidden');
  document.body.classList.add('app-logged-in');
  if ($('mobileBottomNav')) $('mobileBottomNav').classList.remove('hidden');

  const displayName = currentUserData.name || currentFirebaseUser.displayName || 'সদস্য';
  if ($('userChipText')) {
    $('userChipText').textContent = displayName;
  } else if ($('userChip')) {
    $('userChip').textContent = displayName;
  }
  $('welcomeHeroName').textContent = `স্বাগতম, ${displayName}!`;

  updateUserAvatarUI();

  // Role Badge configuration
  const role = currentUserData.role || 'member';
  const roleBadge = $('roleBadge');
  const heroBadge = $('heroRoleBadge');
  const adminNavBtn = $('adminNavBtn');
  const adminRoleBadge = $('adminRoleBadge');
  const adminNavIcon = $('adminNavIcon');
  const adminNavTitle = $('adminNavTitle');
  const mobAdminBtn = $('mobileAdminTopBtn');
  const mobAdminIcon = $('mobileAdminTopIcon');
  const mobAdminText = $('mobileAdminTopText');
  const accountAdminBtn = $('accountAdminBtn');

  // Drawer elements
  const drawerName = $('drawerUserName');
  const drawerRole = $('drawerRoleText');
  const drawerAdminBtn = $('drawerAdminBtn');
  const drawerAdminIcon = $('drawerAdminIcon');
  const drawerAdminTitle = $('drawerAdminTitle');

  if (drawerName) drawerName.textContent = currentUserData.name || 'সদস্য';

  const crownSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>`;
  const shieldSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`;
  const crownSvgBtn = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>`;
  const shieldSvgBtn = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`;
  const checkCircleSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;

  if (role === 'super_admin') {
    if (roleBadge) roleBadge.innerHTML = `${crownSvg}<span>সুপার এডমিন</span>`;
    if (heroBadge) heroBadge.innerHTML = `${crownSvg}<span>Super Admin Control</span>`;
    if (adminNavBtn) adminNavBtn.classList.remove('hidden');
    if (adminRoleBadge) adminRoleBadge.innerHTML = `${crownSvg}<span>Super Admin Active</span>`;
    if (adminNavIcon) adminNavIcon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>`;
    if (adminNavTitle) adminNavTitle.textContent = 'এডমিন প্যানেল';
    if (mobAdminBtn) mobAdminBtn.classList.remove('hidden');
    if (mobAdminIcon) mobAdminIcon.innerHTML = crownSvg;
    if (mobAdminText) mobAdminText.textContent = 'এডমিন';
    if (accountAdminBtn) {
      accountAdminBtn.classList.remove('hidden');
      accountAdminBtn.innerHTML = `${crownSvgBtn}<span>সুপার এডমিন প্যানেল</span>`;
    }
    if (drawerRole) drawerRole.innerHTML = `${crownSvg}<span>সুপার এডমিন</span>`;
    if (drawerAdminBtn) {
      drawerAdminBtn.classList.remove('hidden');
      if (drawerAdminIcon) drawerAdminIcon.innerHTML = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>`;
      if (drawerAdminTitle) drawerAdminTitle.textContent = 'সুপার এডমিন প্যানেল';
    }
    if ($('adminSettingsTabBtn')) $('adminSettingsTabBtn').classList.remove('hidden');
    if ($('drawerAdminSettingsBtn')) $('drawerAdminSettingsBtn').classList.remove('hidden');
    if ($('mobileAdminSettingsBtn')) $('mobileAdminSettingsBtn').classList.remove('hidden');
    if ($('mobileAdminDepositsBtn')) $('mobileAdminDepositsBtn').classList.add('hidden');
    if ($('adminConsoleRoleLabel')) $('adminConsoleRoleLabel').innerHTML = `${crownSvg}<span>সুপার এডমিন কনসোল</span>`;
  } else if (role === 'manager_admin') {
    if (roleBadge) roleBadge.innerHTML = `${shieldSvg}<span>ম্যানেজার এডমিন</span>`;
    if (heroBadge) heroBadge.innerHTML = `${shieldSvg}<span>Manager Control</span>`;
    if (adminNavBtn) adminNavBtn.classList.remove('hidden');
    if (adminRoleBadge) adminRoleBadge.innerHTML = `${shieldSvg}<span>Manager Active</span>`;
    if (adminNavIcon) adminNavIcon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`;
    if (adminNavTitle) adminNavTitle.textContent = 'ম্যানেজার প্যানেল';
    if (mobAdminBtn) mobAdminBtn.classList.remove('hidden');
    if (mobAdminIcon) mobAdminIcon.innerHTML = shieldSvg;
    if (mobAdminText) mobAdminText.textContent = 'ম্যানেজার';
    if (accountAdminBtn) {
      accountAdminBtn.classList.remove('hidden');
      accountAdminBtn.innerHTML = `${shieldSvgBtn}<span>ম্যানেজার প্যানেল</span>`;
    }
    if (drawerRole) drawerRole.innerHTML = `${shieldSvg}<span>ম্যানেজার এডমিন</span>`;
    if (drawerAdminBtn) {
      drawerAdminBtn.classList.remove('hidden');
      if (drawerAdminIcon) drawerAdminIcon.innerHTML = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`;
      if (drawerAdminTitle) drawerAdminTitle.textContent = 'ম্যানেজার প্যানেল';
    }
    if ($('adminSettingsTabBtn')) $('adminSettingsTabBtn').classList.remove('hidden');
    if ($('drawerAdminSettingsBtn')) $('drawerAdminSettingsBtn').classList.remove('hidden');
    if ($('mobileAdminSettingsBtn')) $('mobileAdminSettingsBtn').classList.add('hidden');
    if ($('mobileAdminDepositsBtn')) $('mobileAdminDepositsBtn').classList.remove('hidden');
    if ($('adminConsoleRoleLabel')) $('adminConsoleRoleLabel').innerHTML = `${shieldSvg}<span>ম্যানেজার কনসোল</span>`;
    if ($('adminSubSettings') && !$('adminSubSettings').classList.contains('hidden')) {
      switchAdminSubTab('overview', false);
    }
  } else {
    if (roleBadge) roleBadge.textContent = 'সক্রিয় সদস্য';
    if (heroBadge) heroBadge.innerHTML = `${checkCircleSvg}<span>PayWork Official Member</span>`;
    if (adminNavBtn) adminNavBtn.classList.add('hidden');
    if (mobAdminBtn) mobAdminBtn.classList.add('hidden');
    if (accountAdminBtn) accountAdminBtn.classList.add('hidden');
    if (drawerRole) drawerRole.textContent = 'সক্রিয় সদস্য';
    if (drawerAdminBtn) drawerAdminBtn.classList.add('hidden');
    if ($('adminSettingsTabBtn')) $('adminSettingsTabBtn').classList.add('hidden');
    if ($('drawerAdminSettingsBtn')) $('drawerAdminSettingsBtn').classList.add('hidden');
    if ($('mobileAdminSettingsBtn')) $('mobileAdminSettingsBtn').classList.add('hidden');
    if ($('mobileAdminDepositsBtn')) $('mobileAdminDepositsBtn').classList.add('hidden');
  }

  listenToLivePosts();
  syncUserReferrals();

  // Restore the exact page the user was on before refresh
  let savedPage = 'home';
  try {
    const hash = (location.hash || '').replace('#', '').trim();
    const stored = sessionStorage.getItem('paywork_current_page');
    const validPages = ['home', 'profiles', 'upload', 'followers', 'account', 'others', 'marketplace', 'help', 'admin'];
    if (hash && validPages.includes(hash)) {
      savedPage = hash;
    } else if (stored && validPages.includes(stored)) {
      savedPage = stored;
    }
  } catch (e) {}

  page(savedPage, null, false);
  render();

  // Smoothly reveal dashboard now that CURRENT data is completely rendered
  if ($('appSplashLoader')) {
    $('appSplashLoader').classList.add('hidden');
  }
}

// Handle clicking on brand logo/title
function handleBrandClick() {
  if (document.body.classList.contains('admin-mode')) {
    switchAdminSubTab('overview');
  } else {
    page('home');
  }
}

// =========================================================
// 6. NAVIGATION & TABS
// =========================================================
function page(pageId, navButton, pushState = true) {
  const pages = ['home', 'profiles', 'upload', 'followers', 'account', 'others', 'marketplace', 'help', 'admin'];
  if (!pages.includes(pageId)) pageId = 'home';

  // Prevent non-admins from entering admin console
  const userRole = currentUserData ? currentUserData.role : 'member';
  if (pageId === 'admin' && userRole !== 'super_admin' && userRole !== 'manager_admin') {
    pageId = 'home';
  }

  const isAdminMode = pageId === 'admin';
  document.body.classList.toggle('admin-mode', isAdminMode);

  // Switch Sidebar, Drawer & Mobile Bottom Nav cleanly between Public Website & Dedicated Admin Console
  if ($('publicSidebarMenu')) $('publicSidebarMenu').classList.toggle('hidden', isAdminMode);
  if ($('adminSidebarMenu')) $('adminSidebarMenu').classList.toggle('hidden', !isAdminMode);
  if ($('publicDrawerSection')) $('publicDrawerSection').classList.toggle('hidden', isAdminMode);
  if ($('adminDrawerSection')) $('adminDrawerSection').classList.toggle('hidden', !isAdminMode);
  if ($('mobileBottomNav')) $('mobileBottomNav').classList.toggle('hidden', isAdminMode);
  if ($('adminMobileBottomNav')) $('adminMobileBottomNav').classList.toggle('hidden', !isAdminMode);
  if ($('exitAdminTopBtn')) $('exitAdminTopBtn').classList.toggle('hidden', !isAdminMode);
  if ($('topbarBalancePill')) $('topbarBalancePill').classList.toggle('hidden', isAdminMode);
  if ($('mobileAdminTopChip')) $('mobileAdminTopChip').classList.toggle('hidden', !isAdminMode);
  if ($('mobileAdminTopBtn')) {
    const isAdminUser = userRole === 'super_admin' || userRole === 'manager_admin';
    $('mobileAdminTopBtn').classList.toggle('hidden', isAdminMode || !isAdminUser);
  }

  // Update brand tagline dynamically between Public & Admin Console
  const tagline = (typeof currentPlatformSettings !== 'undefined' && currentPlatformSettings.siteTagline) ? currentPlatformSettings.siteTagline : 'WORK MORE, EARN MORE';
  if ($('sidebarBrandTagline')) $('sidebarBrandTagline').textContent = isAdminMode ? 'ADMIN CONSOLE' : tagline;
  if ($('drawerBrandTagline')) $('drawerBrandTagline').textContent = isAdminMode ? 'ADMIN CONSOLE' : tagline;

  try {
    sessionStorage.setItem('paywork_current_page', pageId);
    if (pushState) {
      if (location.hash !== '#' + pageId) {
        history.pushState({ page: pageId }, '', '#' + pageId);
      }
    }
  } catch (e) {}

  // Sync desktop sidebar nav, mobile bottom nav, and mobile side drawer (public only)
  document.querySelectorAll('#publicSidebarMenu .nav-link, #mobileBottomNav .mobile-nav-item, #publicDrawerSection .drawer-nav-item').forEach(btn => {
    const isTarget = btn.getAttribute('data-page') === pageId;
    btn.classList.toggle('active', isTarget);
  });

  if (window.innerWidth <= 860) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  pages.forEach(p => {
    const el = $(p + 'Page');
    if (el) el.classList.toggle('hidden', p !== pageId);
  });

  const titles = {
    home: { title: 'ড্যাশবোর্ড', sub: 'আপনার দৈনন্দিন কাজের বিবরণ ও কার্যক্রম' },
    profiles: { title: 'TikTok প্রোফাইল তালিকা', sub: 'সদস্যদের প্রোফাইল ভিজিট ও ফলো সম্পন্ন করুন' },
    upload: { title: 'Username Upload', sub: 'প্রতিদিন ১০টি পর্যন্ত ইউজারনেম জমা দিন' },
    followers: { title: 'ফলোয়ার ও আর্নিং গাইডলাইন', sub: 'সহজে প্রোফাইল গ্রোথ ও আয়ের পরামর্শ' },
    account: { title: 'My Account', sub: 'আপনার প্রোফাইল তথ্য ও অ্যাকাউন্ট স্ট্যাটাস' },
    others: { title: 'রেফার ও ইনকাম', sub: 'বন্ধু রেফার করুন এবং প্রতি রেফারে ৫ টাকা বোনাস পান' },
    marketplace: { title: 'TikTok আইডি কেনাবেচা', sub: 'অ্যাডমিন এসক্রো সুরক্ষার মাধ্যমে নিরাপদে আইডি কিনুন বা বিক্রি করুন' },
    help: { title: 'হেল্প লাইন ও সাপোর্ট', sub: 'যেকোনো প্রয়োজনে আমাদের সাথে সরাসরি যোগাযোগ করুন' },
    admin: { title: 'সুপার এডমিন প্যানেল', sub: 'সদস্য, উইথড্র, পোস্ট এবং ওয়েবসাইট নিয়ন্ত্রণ কেন্দ্র' }
  };

  if (titles[pageId]) {
    $('pageTitle').textContent = titles[pageId].title;
    $('pageSubtitle').textContent = titles[pageId].sub;
  }

  if (pageId === 'marketplace') {
    refreshMarketplaceData(false);
    const sellPhoneEl = $('sellPhone');
    if (sellPhoneEl && !sellPhoneEl.value && currentUserData && currentUserData.phone && currentUserData.phone !== '01XXXXXXXXX') {
      sellPhoneEl.value = currentUserData.phone;
    }
  }

  if (pageId === 'admin') {
    const savedAdminTab = sessionStorage.getItem('paywork_admin_subtab') || 'overview';
    switchAdminSubTab(savedAdminTab, false);
    refreshAllAdminData();
  }

  render();
}

// Global Go Back function for Topbar Back Button
function goBack() {
  const drawer = $('mobileDrawer');
  if (drawer && drawer.classList.contains('open')) {
    closeMobileDrawer();
    return;
  }
  const withdrawModal = $('withdrawModal');
  if (withdrawModal && !withdrawModal.classList.contains('hidden')) {
    closeWithdrawModal();
    return;
  }
  const depositModal = $('depositModal');
  if (depositModal && !depositModal.classList.contains('hidden')) {
    closeDepositModal();
    return;
  }
  const buyIdModal = $('buyIdModal');
  if (buyIdModal && !buyIdModal.classList.contains('hidden')) {
    closeBuyIdModal();
    return;
  }
  const balanceModal = $('balanceModal');
  if (balanceModal && !balanceModal.classList.contains('hidden')) {
    closeBalanceModal();
    return;
  }
  page('home');
}

// Browser & Mobile Hardware Back Button Listener (Prevents accidentally exiting the app)
window.addEventListener('popstate', (e) => {
  const drawer = $('mobileDrawer');
  if (drawer && drawer.classList.contains('open')) {
    closeMobileDrawer();
    return;
  }
  const withdrawModal = $('withdrawModal');
  if (withdrawModal && !withdrawModal.classList.contains('hidden')) {
    closeWithdrawModal();
    return;
  }
  const depositModal = $('depositModal');
  if (depositModal && !depositModal.classList.contains('hidden')) {
    closeDepositModal();
    return;
  }
  const buyIdModal = $('buyIdModal');
  if (buyIdModal && !buyIdModal.classList.contains('hidden')) {
    closeBuyIdModal();
    return;
  }
  const balanceModal = $('balanceModal');
  if (balanceModal && !balanceModal.classList.contains('hidden')) {
    closeBalanceModal();
    return;
  }
  if (e.state && e.state.page) {
    page(e.state.page, null, false);
  } else if (location.hash && location.hash !== '#home') {
    const target = location.hash.replace(/^#/, '');
    page(target, null, false);
  } else {
    page('home', null, false);
  }
});

// =========================================================
// 6.1 MOBILE SIDE DRAWER CONTROLS
// =========================================================
function openMobileDrawer() {
  const drawer = $('mobileDrawer');
  const backdrop = $('mobileDrawerBackdrop');
  if (drawer) {
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
  }
  if (backdrop) {
    backdrop.classList.add('open');
  }
  document.body.style.overflow = 'hidden';
}

function closeMobileDrawer() {
  const drawer = $('mobileDrawer');
  const backdrop = $('mobileDrawerBackdrop');
  if (drawer) {
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
  }
  if (backdrop) {
    backdrop.classList.remove('open');
  }
  document.body.style.overflow = '';
}

function toggleMobileDrawer() {
  const drawer = $('mobileDrawer');
  if (drawer && drawer.classList.contains('open')) {
    closeMobileDrawer();
  } else {
    openMobileDrawer();
  }
}

function drawerNavigate(pageId) {
  closeMobileDrawer();
  page(pageId);
}

// Close drawer if user presses ESC key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeMobileDrawer();
  }
});

// =========================================================
// 7. POSTS & TIKTOK HANDLE MANAGEMENT (FIRESTORE)
// =========================================================
function listenToLivePosts() {
  if (livePostsUnsubscribe) {
    livePostsUnsubscribe();
  }

  const listEl = $('profileList');

  livePostsUnsubscribe = db.collection('posts')
    .orderBy('createdAt', 'desc')
    .limit(300)
    .onSnapshot((snapshot) => {
      allPostsCache = [];
      snapshot.forEach(doc => {
        allPostsCache.push({ id: doc.id, ...doc.data() });
      });
      try {
        sessionStorage.setItem('paywork_posts_cache', JSON.stringify(allPostsCache));
      } catch (e) {}
      renderProfiles();
      renderStats();
    }, (error) => {
      console.error('Error listening to posts:', error);
      if (listEl) {
        listEl.innerHTML = '<p class="empty-text">পোস্ট লোড করতে সমস্যা হয়েছে। Firebase Rules চেক করুন।</p>';
      }
    });
}

function fetchLivePosts() {
  showToast('পোস্ট তালিকা রিফ্রেশ করা হচ্ছে...', 'info');
  listenToLivePosts();
}

// Submit a new TikTok handle
async function addHandle() {
  const input = $('newHandle');
  const msg = $('uploadMsg');
  const submitBtn = $('uploadSubmitBtn');
  const h = input.value.trim().replace(/^@/, '');

  if (!h) {
    msg.textContent = '⚠️ অনুগ্রহ করে একটি সঠিক ইউজারনেম লিখুন।';
    msg.style.color = 'var(--danger)';
    return;
  }

  if (!/^[A-Za-z0-9._]{2,24}$/.test(h)) {
    msg.textContent = '⚠️ সঠিক TikTok username লিখুন (যেমন: @user123)';
    msg.style.color = 'var(--danger)';
    return;
  }

  const today = getDhakaDayKey();
  const mineToday = allPostsCache.filter(p => p.ownerUid === currentFirebaseUser.uid && p.day === today);
  const todayFollows = getTodayFollowsCount();
  const allowedUploads = 1 + Math.floor(todayFollows / 100);

  if (mineToday.length >= 10) {
    msg.textContent = '❌ আজকের সর্বোচ্চ ১০টি ইউজারনেম আপলোড সীমা সম্পন্ন হয়েছে। আগামীকাল আবার চেষ্টা করুন।';
    msg.style.color = 'var(--danger)';
    showToast('আজকের ১০টি সীমা সম্পন্ন হয়েছে।', 'error');
    return;
  }

  // Daily Rule: 1 free ID, then 100 follows required per additional ID
  if (mineToday.length >= allowedUploads) {
    const needed = (mineToday.length * 100) - todayFollows;
    msg.textContent = `🔒 পরবর্তী আইডি জমা দিতে আরও ${bn(needed)}টি ফলো সম্পন্ন করতে হবে! (বর্তমানে সম্পন্ন: ${bn(todayFollows % 100)}/১০০টি)`;
    msg.style.color = 'var(--danger)';
    showToast(`পরবর্তী আইডি জমা দিতে আরও ${needed}টি ফলো কাজ সম্পন্ন করুন!`, 'warning');
    return;
  }

  const alreadySubmittedToday = allPostsCache.some(p => p.day === today && p.handle.toLowerCase() === h.toLowerCase());
  if (alreadySubmittedToday) {
    msg.textContent = '⚠️ এই ইউজারনেমটি আজকে ইতোমধ্যে জমা দেওয়া হয়েছে।';
    msg.style.color = 'var(--warning)';
    return;
  }

  if (submitBtn) submitBtn.disabled = true;

  try {
    await db.collection('posts').add({
      handle: h,
      ownerUid: currentFirebaseUser.uid,
      ownerName: currentUserData.name || currentFirebaseUser.displayName || 'Anonymous',
      day: today,
      reviewed: false,
      completed: false,
      followCount: 0,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    input.value = '';
    msg.textContent = '✅ ইউজারনেম সফলভাবে জমা হয়েছে!';
    msg.style.color = 'var(--success)';
    showToast('ইউজারনেম সফলভাবে জমা হয়েছে!', 'success');

  } catch (err) {
    console.error('Error adding handle:', err);
    msg.textContent = '❌ জমা দিতে সমস্যা হয়েছে: ' + err.message;
    msg.style.color = 'var(--danger)';
    showToast('পোস্ট জমা দিতে ব্যর্থ হয়েছে', 'error');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

// Follow TikTok Profile (Opens TikTok & updates button only for this specific card)
function followProfile(postId, handle) {
  const url = `https://www.tiktok.com/@${encodeURIComponent(handle)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  openedFollowMap[postId] = true;
  renderProfiles();
  showToast(`@${handle} এর TikTok প্রোফাইল খোলা হয়েছে। ফলো করার পর Done বাটনে চাপুন।`, 'info');
}

// Mark Profile Follow as Done (Per-user follow recording)
async function markReviewed(postId) {
  delete openedFollowMap[postId];
  recordUserFollow(postId);
  renderProfiles();
  renderStats();
  showToast('কাজটি সফলভাবে সম্পন্ন হয়েছে! ✅ (+১ ফলো যোগ হয়েছে)', 'success');

  // Background update total follow count on post
  try {
    await db.collection('posts').doc(postId).update({
      followCount: firebase.firestore.FieldValue.increment(1),
      lastFollowedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  } catch (err) {
    console.warn('Post followCount update warning:', err);
  }
}

let currentProfilesFilter = 'today';

function getPostDhakaDayKey(p) {
  if (p && p.day) return p.day;
  if (p && p.createdAt) {
    try {
      const dateObj = p.createdAt.toDate ? p.createdAt.toDate() : new Date(p.createdAt.seconds ? p.createdAt.seconds * 1000 : p.createdAt);
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(dateObj);
    } catch (e) {}
  }
  return '';
}

function setProfilesFilter(mode) {
  currentProfilesFilter = mode === 'history' ? 'history' : 'today';
  const todayBtn = $('profilesTabToday');
  const historyBtn = $('profilesTabHistory');
  const hintEl = $('profilesFilterHint');

  if (todayBtn) todayBtn.classList.toggle('active', currentProfilesFilter === 'today');
  if (historyBtn) historyBtn.classList.toggle('active', currentProfilesFilter === 'history');
  if (hintEl) {
    hintEl.textContent = currentProfilesFilter === 'today'
      ? 'আজকের ২৪ ঘণ্টার তালিকা (রাত ১২টায় রিসেট)'
      : 'আজকের ও পূর্বের সব জমাকৃত প্রোফাইল হিস্টোরি';
  }

  renderProfiles();
}

// Render Profiles List (Today 24h vs All History tabs)
function renderProfiles() {
  const listEl = $('profileList');
  if (!listEl) return;

  const today = getDhakaDayKey();
  const todayPosts = allPostsCache.filter(p => getPostDhakaDayKey(p) === today);
  const historyPosts = allPostsCache;

  if ($('profilesTodayCount')) $('profilesTodayCount').textContent = bn(todayPosts.length);
  if ($('profilesHistoryCount')) $('profilesHistoryCount').textContent = bn(historyPosts.length);

  const todayBtn = $('profilesTabToday');
  const historyBtn = $('profilesTabHistory');
  if (todayBtn) todayBtn.classList.toggle('active', currentProfilesFilter === 'today');
  if (historyBtn) historyBtn.classList.toggle('active', currentProfilesFilter === 'history');

  const displayList = currentProfilesFilter === 'history' ? historyPosts : todayPosts;

  if (!allPostsCache.length) {
    listEl.innerHTML = '<div class="profiles-empty-state"><p class="profiles-empty-title">এখনো কোনো প্রোফাইল জমা পড়েনি</p><span class="profiles-empty-sub">"Username জমা" থেকে প্রথম প্রোফাইলটি জমা দিন।</span></div>';
    return;
  }

  if (!displayList.length && currentProfilesFilter === 'today') {
    listEl.innerHTML = `
      <div class="profiles-empty-state">
        <p class="profiles-empty-title">আজকের ২৪ ঘণ্টায় এখনো কোনো ইউজারনেম জমা পড়েনি</p>
        <span class="profiles-empty-sub">পূর্বের সব জমা দেওয়া ইউজারনেম দেখতে "সকল হিস্টোরি" ট্যাবে যান অথবা নতুন ইউজারনেম জমা দিন।</span>
        <div class="profiles-empty-actions">
          <button type="button" class="btn-secondary" onclick="setProfilesFilter('history')">সকল হিস্টোরি দেখুন (${bn(historyPosts.length)})</button>
          <button type="button" class="btn-primary" onclick="page('upload')">ইউজারনেম জমা দিন</button>
        </div>
      </div>
    `;
    return;
  }

  const myFollowed = getUserFollowedPosts();

  listEl.innerHTML = displayList.map((p) => {
    const isFollowedByMe = myFollowed.includes(p.id);
    const isOpened = openedFollowMap[p.id];
    const isGloballyFinished = p.reviewed === true || p.completed === true;
    const postDay = getPostDhakaDayKey(p);
    const dayBadgeHtml = postDay === today
      ? '<span class="profile-day-pill is-today">আজকে</span>'
      : '';

    const checkSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    const followSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>`;
    const tiktokSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .57.04.84.11V11.3a6.37 6.37 0 0 0-.84-.06A6.34 6.34 0 0 0 3 17.58a6.34 6.34 0 0 0 10.82 4.47 6.27 6.27 0 0 0 1.87-4.47V8.6a8.27 8.27 0 0 0 4.9 1.58V6.73a4.83 4.83 0 0 1-1-.04z"/></svg>`;

    let actionBtn = '';
    if (isFollowedByMe) {
      actionBtn = `<span class="done-badge">${checkSvg}<span>Done</span></span>`;
    } else if (isGloballyFinished) {
      actionBtn = `<span class="done-badge done-badge-finished">${checkSvg}<span>সম্পন্ন</span></span>`;
    } else if (isOpened) {
      actionBtn = `<button type="button" class="btn-done-mark" onclick="markReviewed('${p.id}')">${checkSvg}<span>Done নিশ্চিত করুন</span></button>`;
    } else {
      actionBtn = `<button type="button" class="btn-follow" onclick="followProfile('${p.id}', '${escapeHtml(p.handle)}')">${followSvg}<span>Follow করুন</span></button>`;
    }

    return `
      <div class="profile-card">
        <div class="profile-card-left">
          <div class="profile-tiktok-badge">${tiktokSvg}</div>
          <div class="profile-meta">
            <a class="profile-link" href="https://www.tiktok.com/@${encodeURIComponent(p.handle)}" target="_blank" rel="noopener noreferrer">
              <span>@${escapeHtml(p.handle)}</span>
            </a>
            <span class="profile-sub">জমাদাতা: ${escapeHtml(p.ownerName || 'সদস্য')} · তারিখ: ${escapeHtml(p.day || 'আজকে')} ${dayBadgeHtml}</span>
          </div>
        </div>
        <div class="profile-actions">
          ${actionBtn}
        </div>
      </div>
    `;
  }).join('');
}

// =========================================================
// 8. STATS & ACCOUNT RENDERING
// =========================================================
function renderStats() {
  if (!currentFirebaseUser || !currentUserData) return;

  const today = getDhakaDayKey();
  const myAllUploads = allPostsCache.filter(p => p.ownerUid === currentFirebaseUser.uid);
  const mineToday = myAllUploads.filter(p => p.day === today);
  const userFollowedCount = getUserFollowedPosts().length;

  const todayCountEl = $('todayCount');
  if (todayCountEl) todayCountEl.textContent = `${bn(mineToday.length)} / ১০`;

  // Hero Glass Widget Sync
  const heroTodayCountEl = $('heroTodayCount');
  if (heroTodayCountEl) heroTodayCountEl.textContent = `${bn(mineToday.length)} / ১০`;

  const heroProgressBar = $('heroProgressBar');
  if (heroProgressBar) {
    const pct = Math.min(100, Math.round((mineToday.length / 10) * 100));
    heroProgressBar.style.width = `${pct}%`;
  }

  const heroProgressPercent = $('heroProgressPercent');
  if (heroProgressPercent) {
    const pct = Math.min(100, Math.round((mineToday.length / 10) * 100));
    heroProgressPercent.textContent = `${bn(pct)}% সম্পন্ন`;
  }

  // Per-user only: each user only sees their own submitted & completed work
  const totalCountEl = $('totalCount');
  if (totalCountEl) totalCountEl.textContent = bn(myAllUploads.length);

  const doneCountEl = $('doneCount');
  if (doneCountEl) doneCountEl.textContent = bn(userFollowedCount);

  const remainCountEl = $('remainCount');
  if (remainCountEl) remainCountEl.textContent = bn(Math.max(0, 10 - mineToday.length));

  // My uploads inside Upload tab
  const myUploadListEl = $('myUploadList');
  if (myUploadListEl) {
    if (!mineToday.length) {
      myUploadListEl.innerHTML = '<p class="empty-text">আজকে এখনো কোনো ইউজারনেম জমা দেননি।</p>';
    } else {
      myUploadListEl.innerHTML = mineToday.map(p => `
        <div class="my-upload-item">
          <span class="my-upload-handle">@${escapeHtml(p.handle)}</span>
          <span>${p.reviewed ? '<span class="upload-status-done">✓ সম্পন্ন</span>' : '<span class="upload-status-pending">পেন্ডিং</span>'}</span>
        </div>
      `).join('');
    }
  }

  // Referral UI
  const refCodeEl = $('myReferralCode');
  if (refCodeEl) refCodeEl.textContent = currentUserData.referralCode || 'PW------';

  const currentOrigin = window.location.origin;
  const currentPath = window.location.pathname;
  let fullReferralLink = '';
  if (currentOrigin && currentOrigin !== 'null') {
    fullReferralLink = `${currentOrigin}${currentPath}?ref=${encodeURIComponent(currentUserData.referralCode || '')}`;
  } else {
    fullReferralLink = `http://localhost:3000/?ref=${encodeURIComponent(currentUserData.referralCode || '')}`;
  }

  const refLinkEl = $('myReferralLink');
  if (refLinkEl) refLinkEl.value = fullReferralLink;

  const refCount = Array.isArray(currentUserData.referrals) ? currentUserData.referrals.length : 0;
  const refBalance = currentUserData.referralBalance || 0;
  const totalBalance = currentUserData.balance !== undefined ? currentUserData.balance : refBalance;
  const todayFollows = getTodayFollowsCount();
  const allowedUploads = 1 + Math.floor(todayFollows / 100);
  const progressToNext = todayFollows % 100;

  if ($('refCount')) $('refCount').textContent = bn(refCount);
  if ($('refBalance')) $('refBalance').textContent = `৳${bn(refBalance)}`;
  if ($('homeRefCount')) $('homeRefCount').textContent = `মোট রেফার: ${bn(refCount)} জন`;
  if ($('homeRefBalance')) $('homeRefBalance').textContent = `৳${bn(refBalance)}`;
  if ($('heroRefBalance')) $('heroRefBalance').textContent = `৳${bn(refBalance)}`;

  // Header & Drawer Balance Pill Sync
  if ($('topbarBalanceVal')) $('topbarBalanceVal').textContent = `৳${bn(totalBalance)}`;
  if ($('drawerBalancePill')) $('drawerBalancePill').textContent = `৳${bn(totalBalance)}`;

  // Upload Rule Progress Card Sync
  if ($('todayFollowCountBadge')) $('todayFollowCountBadge').textContent = `আজকে ফলো করেছেন: ${bn(todayFollows)}টি`;
  if ($('uploadUnlockProgressBar')) $('uploadUnlockProgressBar').style.width = `${progressToNext}%`;
  if ($('uploadUnlockProgressText')) {
    if (mineToday.length < allowedUploads) {
      $('uploadUnlockProgressText').textContent = `নতুন আইডি আপলোড আনলক হয়েছে (${bn(mineToday.length)}/${bn(allowedUploads)}টি জমা দেওয়া যাবে)`;
    } else {
      $('uploadUnlockProgressText').textContent = `পরবর্তী আনলক প্রগ্রেস: ${bn(progressToNext)} / ১০০ ফলো (${bn(100 - progressToNext)}টি বাকি)`;
    }
  }
  if ($('uploadStatusBadge')) {
    if (mineToday.length === 0) {
      $('uploadStatusBadge').textContent = 'আজকের ১ম আইডি: ফ্রি ও সক্রিয়';
    } else if (mineToday.length < allowedUploads) {
      $('uploadStatusBadge').textContent = 'পরবর্তী আইডি জমা আনলক রয়েছে';
    } else {
      $('uploadStatusBadge').textContent = `লকড: আরও ${bn(100 - progressToNext)}টি ফলো প্রয়োজন`;
    }
  }

  // Account Page Luxury Balance Card Sync
  if ($('accountTotalBalance')) $('accountTotalBalance').textContent = `৳${bn(totalBalance)}`;
  if ($('withdrawAvailBalance')) $('withdrawAvailBalance').textContent = `৳${bn(totalBalance)}`;
  if ($('accountRefBalance')) $('accountRefBalance').textContent = `৳${bn(refBalance)}`;
  if ($('accountTotalRefs')) $('accountTotalRefs').textContent = `${bn(refCount)} জন`;
  if ($('accountFollowTasksDone')) $('accountFollowTasksDone').textContent = `${bn(userFollowedCount)}টি`;
  if ($('accountUploadEligible')) {
    const remainingFree = Math.max(0, allowedUploads - mineToday.length);
    $('accountUploadEligible').textContent = remainingFree > 0 ? `${bn(remainingFree)}টি আপলোড বাকি` : `১০০ ফলো প্রয়োজন`;
  }

  // Referred members list
  const referredListEl = $('referredMembersList');
  if (referredListEl) {
    if (!refCount) {
      referredListEl.innerHTML = '<p class="empty-text">এখনো কোনো বন্ধু যুক্ত হননি। আপনার রেফার কোড শেয়ার করুন!</p>';
    } else {
      referredListEl.innerHTML = currentUserData.referrals.map(r => {
        const uName = typeof r === 'string' ? r : r.username;
        const displayName = (typeof r === 'object' && r.name) ? r.name : uName;
        return `
          <div class="referred-item">
            <div>
              <strong>${escapeHtml(displayName)}</strong>
              <small style="display:block; color:var(--text-muted)">@${escapeHtml(uName)}</small>
            </div>
            <span class="done-badge">+ ৳৫</span>
          </div>
        `;
      }).join('');
    }
  }

  // Account Page details
  if ($('accountName')) $('accountName').textContent = currentUserData.name || currentFirebaseUser.displayName;
  if ($('accountHandle')) $('accountHandle').textContent = `@${currentUserData.username || 'user'}`;
  if ($('accountInitial')) $('accountInitial').textContent = (currentUserData.name || 'P')[0].toUpperCase();

  const roleCrownSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>`;
  const roleShieldSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`;
  if ($('accountRoleTag')) {
    if (currentUserData.role === 'super_admin') {
      $('accountRoleTag').innerHTML = `${roleCrownSvg}<span>Super Admin</span>`;
    } else if (currentUserData.role === 'manager_admin') {
      $('accountRoleTag').innerHTML = `${roleShieldSvg}<span>Manager Admin</span>`;
    } else {
      $('accountRoleTag').textContent = 'সদস্য';
    }
  }

  const accountInfoEl = $('accountInfo');
  if (accountInfoEl) {
    const refCodeVal = currentUserData.referralCode || '—';
    const infoRows = [
      {
        label: 'পূর্ণ নাম',
        val: currentUserData.name || '—',
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>'
      },
      {
        label: 'ইমেইল ঠিকানা',
        val: currentUserData.email || currentFirebaseUser.email || '—',
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>'
      },
      {
        label: 'TikTok Username',
        val: '@' + (currentUserData.username || '—'),
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/></svg>'
      },
      {
        label: 'মোবাইল নম্বর',
        val: currentUserData.phone ? currentUserData.phone : 'যুক্ত করা হয়নি',
        muted: !currentUserData.phone,
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>'
      },
      {
        label: 'রেফারেল কোড',
        val: refCodeVal,
        copyable: refCodeVal !== '—',
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></svg>'
      },
      {
        label: 'যোগদানের তারিখ',
        val: formatDate(currentUserData.createdAt),
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>'
      }
    ];

    accountInfoEl.innerHTML = infoRows.map(item => `
      <div class="account-info-row">
        <div class="account-row-left">
          <span class="account-row-icon">${item.icon}</span>
          <div class="account-row-text">
            <span class="account-row-label">${item.label}</span>
            <strong class="account-row-value ${item.muted ? 'is-muted' : ''}">${escapeHtml(item.val)}</strong>
          </div>
        </div>
        ${item.copyable ? `
          <button type="button" class="account-row-copy-btn" onclick="copyReferral()" title="রেফার কোড কপি করুন">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
            </svg>
            <span>কপি</span>
          </button>
        ` : ''}
      </div>
    `).join('');
  }

  updateUserAvatarUI();
}

// Open Member Withdraw Modal
function openWithdrawModal() {
  const modal = $('withdrawModal');
  if (modal) {
    const totalBal = currentUserData ? (currentUserData.balance !== undefined ? currentUserData.balance : (currentUserData.referralBalance || 0)) : 0;
    if ($('withdrawAvailBalance')) $('withdrawAvailBalance').textContent = `৳${bn(totalBal)}`;
    modal.classList.remove('hidden');
    try { history.pushState({ modal: 'withdraw' }, '', '#withdraw'); } catch (e) {}
  }
}

// Close Member Withdraw Modal
function closeWithdrawModal() {
  const modal = $('withdrawModal');
  if (modal) modal.classList.add('hidden');
}

// Submit Member Withdrawal Request
async function submitWithdrawalRequest() {
  const amountInput = $('withdrawAmount');
  const numberInput = $('withdrawNumber');
  const methodInput = $('withdrawMethod');

  const amount = parseFloat(amountInput.value);
  const method = methodInput ? methodInput.value : 'bKash';
  const number = numberInput ? numberInput.value.trim() : '';

  const totalBal = currentUserData ? (currentUserData.balance !== undefined ? currentUserData.balance : (currentUserData.referralBalance || 0)) : 0;

  if (isNaN(amount) || amount < 50) {
    showToast('সর্বনিম্ন উত্তোলনের পরিমাণ ৫০ টাকা।', 'error');
    return;
  }
  if (amount > totalBal) {
    showToast(`আপনার একাউন্টে পর্যাপ্ত ব্যালেন্স নেই। বর্তমান ব্যালেন্স: ৳${bn(totalBal)}`, 'error');
    return;
  }
  if (!/^01[3-9]\d{8}$/.test(number)) {
    showToast('সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX)', 'error');
    return;
  }

  try {
    // 1. Record withdrawal request in Firestore
    await db.collection('withdrawals').add({
      uid: currentFirebaseUser.uid,
      name: currentUserData.name || currentFirebaseUser.displayName || 'Member',
      email: currentUserData.email || currentFirebaseUser.email,
      amount: amount,
      method: method,
      number: number,
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    // 2. Deduct balance
    const newBal = Math.max(0, totalBal - amount);
    currentUserData.balance = newBal;
    currentUserData.referralBalance = Math.max(0, (currentUserData.referralBalance || 0) - amount);

    await db.collection('users').doc(currentFirebaseUser.uid).update({
      balance: newBal,
      referralBalance: currentUserData.referralBalance
    }).catch(console.warn);

    closeWithdrawModal();
    renderStats();
    showToast(`৳${bn(amount)} উইথড্র রিকোয়েস্ট সফলভাবে পাঠানো হয়েছে! ২৪ ঘণ্টার মধ্যে পরিশোধ করা হবে।`, 'success');
    amountInput.value = '';
    numberInput.value = '';
  } catch (err) {
    console.error('Withdraw error:', err);
    showToast('উইথড্র রিকোয়েস্ট পাঠাতে সমস্যা হয়েছে: ' + err.message, 'error');
  }
}

// Open Member Deposit Modal
function openDepositModal() {
  const modal = $('depositModal');
  if (modal) {
    const totalBal = currentUserData ? (currentUserData.balance !== undefined ? currentUserData.balance : (currentUserData.referralBalance || 0)) : 0;
    if ($('depositAvailBalance')) $('depositAvailBalance').textContent = `৳${bn(totalBal)}`;
    modal.classList.remove('hidden');
    try { history.pushState({ modal: 'deposit' }, '', '#deposit'); } catch (e) {}
  }
}

// Close Member Deposit Modal
function closeDepositModal() {
  const modal = $('depositModal');
  if (modal) modal.classList.add('hidden');
}

// Select Deposit Payment Method Pill
function selectDepositMethod(method, btn) {
  const selectEl = $('depositMethod');
  if (selectEl) selectEl.value = method;
  document.querySelectorAll('#depositMethodSelector .method-choice-btn').forEach(el => {
    el.classList.toggle('active', el === btn || el.dataset.method === method);
  });
}

// Submit Member Deposit Request
async function submitDepositRequest() {
  if (!currentFirebaseUser || !currentUserData) {
    showToast('ডিপোজিট করতে আগে লগইন করুন।', 'error');
    return;
  }
  const amountInput = $('depositAmount');
  const senderInput = $('depositSenderNumber');
  const trxInput = $('depositTrxId');
  const methodInput = $('depositMethod');

  const amount = parseFloat(amountInput ? amountInput.value : 0);
  const method = methodInput ? methodInput.value : 'bKash';
  const senderNumber = senderInput ? senderInput.value.trim() : '';
  const trxId = trxInput ? trxInput.value.trim() : '';

  if (isNaN(amount) || amount < 10) {
    showToast('সর্বনিম্ন ডিপোজিট পরিমাণ ১০ টাকা।', 'error');
    return;
  }
  if (!/^01[3-9]\d{8}$/.test(senderNumber)) {
    showToast('যে নম্বর থেকে টাকা পাঠিয়েছেন, সেই সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন।', 'error');
    return;
  }
  if (trxId.length < 4) {
    showToast('সঠিক ট্রানজেকশন আইডি (TrxID) লিখুন।', 'error');
    return;
  }

  try {
    await db.collection('deposits').add({
      uid: currentFirebaseUser.uid,
      name: currentUserData.name || currentFirebaseUser.displayName || 'Member',
      email: currentUserData.email || currentFirebaseUser.email,
      amount: amount,
      method: method,
      senderNumber: senderNumber,
      trxId: trxId,
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    closeDepositModal();
    showToast(`৳${bn(amount)} ডিপোজিট রিকোয়েস্ট পাঠানো হয়েছে! যাচাই শেষে ব্যালেন্সে যোগ হবে।`, 'success');
    if (amountInput) amountInput.value = '';
    if (senderInput) senderInput.value = '';
    if (trxInput) trxInput.value = '';
  } catch (err) {
    console.error('Deposit error:', err);
    showToast('ডিপোজিট রিকোয়েস্ট পাঠাতে সমস্যা হয়েছে: ' + err.message, 'error');
  }
}

// Select Withdraw Payment Method Pill
function selectWithdrawMethod(method, btn) {
  const selectEl = $('withdrawMethod');
  if (selectEl) selectEl.value = method;
  document.querySelectorAll('#withdrawMethodSelector .method-choice-btn').forEach(el => {
    el.classList.toggle('active', el === btn || el.dataset.method === method);
  });
}

// Copy Official Payment Number item in Deposit Modal (no WhatsApp link)
function copyWithdrawNumberItem(num, btnEl) {
  const cleanNum = (num || '').trim();
  if (!cleanNum) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(cleanNum).then(() => {
      if (btnEl) {
        btnEl.classList.add('is-copied');
        btnEl.innerHTML = `${CHECK_ICON_SVG}<span>কপি হয়েছে</span>`;
        clearTimeout(btnEl._copyTimer);
        btnEl._copyTimer = setTimeout(() => {
          btnEl.classList.remove('is-copied');
          btnEl.innerHTML = `${COPY_ICON_SVG}<span>কপি</span>`;
        }, 1800);
      }
      showToast('নম্বর কপি হয়েছে: ' + cleanNum, 'success');
    }).catch(() => {
      showToast('পেমেন্ট নম্বর: ' + cleanNum, 'info');
    });
  } else {
    showToast('পেমেন্ট নম্বর: ' + cleanNum, 'info');
  }
}

// Legacy fallback wrapper
function copyWithdrawOfficialNumber() {
  const list = (currentPlatformSettings && Array.isArray(currentPlatformSettings.withdrawNumbers) && currentPlatformSettings.withdrawNumbers.length)
    ? currentPlatformSettings.withdrawNumbers
    : [{ method: 'বিকাশ', number: window.payworkWithdrawPhone || '01602617335' }];
  copyWithdrawNumberItem(list[0].number, $('withdrawCopyBtn'));
}

// Direct Helpline WhatsApp Opener (ONLY uses Support WhatsApp / Helpline number)
function openHelplineWhatsapp(topic = '') {
  const rawPhone = window.payworkHelplineNumber;
  const phone = (!rawPhone || rawPhone === '01800000000' || rawPhone === '01830432661')
    ? '01602617335'
    : rawPhone;
  const cleanPhone = phone.replace(/[^0-9]/g, '');
  let msg = 'আসসালামু আলাইকুম, আমি PayWork সাপোর্ট টিমের সাথে যোগাযোগ করতে চাই।';
  if (topic === 'উইথড্র') {
    msg = 'আসসালামু আলাইকুম, আমি PayWork থেকে টাকা উত্তোলন (Withdraw) সংক্রান্ত বিষয়ে সহায়তা চাই।';
  } else if (topic === 'ডিপোজিট') {
    msg = 'আসসালামু আলাইকুম, আমি PayWork-এ টাকা ডিপোজিট (Deposit) সংক্রান্ত বিষয়ে সহায়তা চাই।';
  } else if (topic === 'টাস্ক') {
    msg = 'আসসালামু আলাইকুম, আমি PayWork কাজ বা আপলোড সংক্রান্ত বিষয়ে সহায়তা চাই।';
  } else if (topic === 'রেফার') {
    msg = 'আসসালামু আলাইকুম, আমি PayWork রেফারেল বোনাস সম্পর্কে জানতে চাই।';
  }
  const url = `https://wa.me/88${cleanPhone}?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');
}

// Copy Helpline Number to Clipboard
function copyHelplineNumber() {
  const rawPhone = window.payworkHelplineNumber;
  const phone = (!rawPhone || rawPhone === '01800000000' || rawPhone === '01830432661')
    ? '01602617335'
    : rawPhone;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(phone).then(() => {
      showToast('হোয়াটসঅ্যাপ নম্বর কপি হয়েছে: ' + phone, 'success');
    }).catch(() => {
      showToast('নম্বর: ' + phone, 'info');
    });
  } else {
    showToast('নম্বর: ' + phone, 'info');
  }
}

// Toggle FAQ Accordion Item
function toggleFaqItem(btn) {
  const item = btn.closest('.faq-item');
  if (!item) return;
  const wasOpen = item.classList.contains('active');
  document.querySelectorAll('.faq-item').forEach(el => el.classList.remove('active'));
  if (!wasOpen) {
    item.classList.add('active');
  }
}

// =========================================================
// AVATAR & PROFILE PHOTO HANDLING
// =========================================================
function getUserProfilePhoto() {
  if (currentUserData && currentUserData.photoURL && currentUserData.photoURL.trim()) {
    return currentUserData.photoURL.trim();
  }
  if (currentFirebaseUser) {
    if (currentFirebaseUser.photoURL && currentFirebaseUser.photoURL.trim()) {
      return currentFirebaseUser.photoURL.trim();
    }
    if (currentFirebaseUser.providerData && currentFirebaseUser.providerData.length) {
      for (const provider of currentFirebaseUser.providerData) {
        if (provider && provider.photoURL && provider.photoURL.trim()) {
          return provider.photoURL.trim();
        }
      }
    }
  }
  return '';
}

function applyAvatarToElement(imgEl, initialEl, photo, containerEl, hasAvatarClass) {
  if (!imgEl) return;
  if (photo) {
    imgEl.referrerPolicy = 'no-referrer';
    if (imgEl.getAttribute('data-src') !== photo) {
      imgEl.setAttribute('data-src', photo);
      imgEl.src = photo;
    }
    imgEl.classList.remove('hidden');
    if (initialEl) initialEl.classList.add('hidden');
    if (containerEl && hasAvatarClass) containerEl.classList.add(hasAvatarClass);

    imgEl.onerror = () => {
      imgEl.classList.add('hidden');
      if (initialEl) initialEl.classList.remove('hidden');
      if (containerEl && hasAvatarClass) containerEl.classList.remove(hasAvatarClass);
    };
  } else {
    imgEl.classList.add('hidden');
    if (initialEl) initialEl.classList.remove('hidden');
    if (containerEl && hasAvatarClass) containerEl.classList.remove(hasAvatarClass);
  }
}

function updateUserAvatarUI() {
  const photo = getUserProfilePhoto();
  const displayName = (currentUserData && currentUserData.name) || (currentFirebaseUser && currentFirebaseUser.displayName) || 'M';
  const initialLetter = (displayName.trim()[0] || 'M').toUpperCase();

  // 1. Sidebar My Account Icon
  applyAvatarToElement($('navAccountImg'), $('navAccountDefaultIcon'), photo, $('navAccountIcon'), 'has-avatar');

  // 2. Account Page Main Profile Card
  const pageInitial = $('accountInitial');
  if (pageInitial) pageInitial.textContent = initialLetter;
  applyAvatarToElement($('accountProfileImg'), pageInitial, photo);

  // 3. Top Header User Chip
  applyAvatarToElement($('userChipAvatar'), null, photo);

  // 4. Mobile Bottom Nav Avatar Icon
  applyAvatarToElement($('mobileNavAvatarImg'), $('mobileNavAvatarInitial'), photo);

  // 5. Mobile Side Drawer User Card Avatar
  const drawerInitial = $('drawerAvatarInitial');
  if (drawerInitial) drawerInitial.textContent = initialLetter;
  applyAvatarToElement($('drawerAvatarImg'), drawerInitial, photo);
}

async function changeProfilePhoto() {
  const currentPhoto = getUserProfilePhoto();
  const choice = confirm('আপনি কি সরাসরি Google থেকে আপনার Gmail এর ছবি আনতে চান?\n\n[OK] চাপলে Google থেকে ছবি সিঙ্ক হবে।\n[Cancel] চাপলে আপনি যেকোনো ছবির লিংক দিতে পারবেন।');

  if (choice) {
    await syncGooglePhoto();
    return;
  }

  const newUrl = prompt('আপনার প্রোফাইল ছবির সরাসরি ইমেজ লিংক (Image URL) দিন:\n(যেমন: Imgur/Google Drive/যেকোনো পাবলিক ফটো লিংক)', currentPhoto || '');
  if (newUrl === null) return;
  const cleanUrl = newUrl.trim();
  try {
    if (currentFirebaseUser && typeof currentFirebaseUser.updateProfile === 'function') {
      await currentFirebaseUser.updateProfile({ photoURL: cleanUrl });
    }
    if (currentUserData) {
      currentUserData.photoURL = cleanUrl;
    }
    if (auth.currentUser) {
      await db.collection('users').doc(auth.currentUser.uid).update({ photoURL: cleanUrl });
    }
    updateUserAvatarUI();
    showToast(cleanUrl ? 'প্রোফাইল ছবি সফলভাবে আপডেট হয়েছে!' : 'প্রোফাইল ছবি সরানো হয়েছে।', 'success');
  } catch (err) {
    console.error('Error updating profile photo:', err);
    showToast('ছবি আপডেট করতে সমস্যা হয়েছে: ' + err.message, 'error');
  }
}

// Sync official Google/Gmail profile photo using Google Auth Popup
async function syncGooglePhoto() {
  const btn = $('syncGoogleBtn');
  if (btn) btn.disabled = true;
  showToast('Google একাউন্ট যাচাই করা হচ্ছে...', 'info');

  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.addScope('profile');
    provider.addScope('email');

    let googlePhoto = '';

    if (auth.currentUser) {
      try {
        const linkResult = await auth.currentUser.linkWithPopup(provider);
        googlePhoto = linkResult.user.photoURL;
      } catch (linkErr) {
        if (linkErr.code === 'auth/credential-already-in-use' || linkErr.code === 'auth/provider-already-linked') {
          const signResult = await auth.signInWithPopup(provider);
          googlePhoto = signResult.user.photoURL;
        } else if (linkErr.code === 'auth/popup-closed-by-user') {
          showToast('Google উইন্ডো বন্ধ করা হয়েছে।', 'info');
          if (btn) btn.disabled = false;
          return;
        } else {
          const signResult = await auth.signInWithPopup(provider);
          googlePhoto = signResult.user.photoURL;
        }
      }
    } else {
      const signResult = await auth.signInWithPopup(provider);
      googlePhoto = signResult.user.photoURL;
    }

    if (googlePhoto) {
      if (currentUserData) {
        currentUserData.photoURL = googlePhoto;
      }
      if (auth.currentUser) {
        await db.collection('users').doc(auth.currentUser.uid).update({ photoURL: googlePhoto }).catch(console.error);
        if (typeof auth.currentUser.updateProfile === 'function') {
          await auth.currentUser.updateProfile({ photoURL: googlePhoto }).catch(console.error);
        }
      }
      updateUserAvatarUI();
      showToast('Gmail প্রোফাইল ছবি সফলভাবে সিঙ্ক হয়েছে!', 'success');
    } else {
      showToast('আপনার Google একাউন্টে কোনো প্রোফাইল ছবি পাওয়া যায়নি।', 'info');
    }
  } catch (err) {
    console.error('syncGooglePhoto error:', err);
    if (err.code !== 'auth/popup-closed-by-user') {
      showToast('ছবি সিঙ্ক করতে সমস্যা হয়েছে: ' + (err.message || 'Error'), 'error');
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

// Global render
function render() {
  renderStats();
  renderProfiles();
}

const COPY_ICON_SVG = `<svg class="copy-icon-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const CHECK_ICON_SVG = `<svg class="copy-icon-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

function flashCopyButton(btnId, originalLabel) {
  const btn = $(btnId);
  if (!btn) return;
  btn.classList.add('is-copied');
  btn.innerHTML = `${CHECK_ICON_SVG}<span>কপি হয়েছে</span>`;
  clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => {
    btn.classList.remove('is-copied');
    btn.innerHTML = `${COPY_ICON_SVG}<span>${originalLabel}</span>`;
  }, 1800);
}

// Referral copy actions
function copyReferral() {
  const code = $('myReferralCode').textContent.trim();
  if (code && code !== 'PW------') {
    navigator.clipboard.writeText(code).then(() => {
      if ($('refMessage')) $('refMessage').textContent = '✅ রেফারেল কোড ক্লিপবোর্ডে কপি হয়েছে!';
      flashCopyButton('copyCodeBtn', 'কোড কপি');
      showToast('রেফারেল কোড কপি হয়েছে!', 'success');
    }).catch(() => {
      showToast('কোডটি হাতে কপি করুন: ' + code, 'info');
    });
  }
}

function copyReferralLink() {
  const link = $('myReferralLink').value;
  if (!link || link.includes('প্রস্তুত হচ্ছে')) return;

  navigator.clipboard.writeText(link).then(() => {
    if ($('refMessage')) $('refMessage').textContent = '✅ রেফারেল লিংক কপি হয়েছে! বন্ধুদের কাছে পাঠান।';
    flashCopyButton('copyLinkBtn', 'লিংক কপি');
    showToast('রেফারেল লিংক কপি হয়েছে!', 'success');
  }).catch(() => {
    showToast('লিংকটি সিলেক্ট করে কপি করুন: ' + link, 'info');
  });
}

function shareWhatsApp() {
  const link = $('myReferralLink').value;
  const code = $('myReferralCode').textContent.trim();
  const msg = `PayWork - এ যুক্ত হয়ে কাজ করে আয় করুন! আমার রেফারেল কোড: ${code}\nরেজিস্ট্রেশন লিংক: ${link}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
}

function shareTelegram() {
  const link = $('myReferralLink').value;
  const code = $('myReferralCode').textContent.trim();
  const msg = `PayWork প্ল্যাটফর্মে স্বাগতম! আমার রেফারেল কোড: ${code}`;
  window.open(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(msg)}`, '_blank');
}

// =========================================================
// 9. ADMIN PANEL (DEDICATED SUPER ADMIN & MANAGER CONSOLE)
// =========================================================
let allWithdrawalsCache = [];
let allDepositsCache = [];
let allAdminPostsCache = [];
let adminUserFilter = 'all';
let adminWithdrawFilter = 'all';
let adminDepositFilter = 'all';

function isAdminRole(role) {
  return role === 'super_admin' || role === 'manager_admin';
}

function openPermissionDeniedModal(message = 'ওয়েবসাইট সেটিংস পরিবর্তন করার অনুমতি আপনার নেই। শুধুমাত্র সুপার এডমিন ওয়েবসাইট সেটিংস পরিবর্তন করতে পারবেন।') {
  const modal = $('adminPermissionModal');
  const msgEl = $('permModalMessage');
  if (msgEl) msgEl.textContent = message;
  if (modal) {
    modal.classList.remove('hidden');
  } else {
    showToast(message, 'error');
  }
}

function closePermissionDeniedModal() {
  const modal = $('adminPermissionModal');
  if (modal) modal.classList.add('hidden');
}

function switchAdminSubTab(subTab, saveState = true) {
  const validTabs = ['overview', 'users', 'withdrawals', 'deposits', 'posts', 'marketplace', 'team', 'settings'];
  if (!validTabs.includes(subTab)) subTab = 'overview';

  // Manager Admin sees Settings option, but clicking it shows an "অনুমতি নেই" popup
  if (subTab === 'settings' && (!currentUserData || currentUserData.role !== 'super_admin')) {
    if (saveState) {
      openPermissionDeniedModal('ওয়েবসাইট সেটিংস পরিবর্তন করার অনুমতি আপনার নেই। শুধুমাত্র সুপার এডমিন এটি পরিবর্তন করতে পারবেন।');
      const hasVisiblePane = validTabs.some(t => {
        if (t === 'settings') return false;
        const p = $(`adminSub${t.charAt(0).toUpperCase() + t.slice(1)}`);
        return p && !p.classList.contains('hidden');
      });
      if (hasVisiblePane) return;
    }
    subTab = 'overview';
  }

  if (saveState) {
    try { sessionStorage.setItem('paywork_admin_subtab', subTab); } catch (e) {}
  }

  validTabs.forEach(t => {
    const pane = $(`adminSub${t.charAt(0).toUpperCase() + t.slice(1)}`);
    if (pane) pane.classList.toggle('hidden', t !== subTab);
  });

  // Sync active state across Admin Sidebar, Admin Drawer, and Admin Mobile Bottom Nav
  document.querySelectorAll('.admin-nav-link, .admin-drawer-item, .admin-bottom-item').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-admin-tab') === subTab);
  });

  // Update Topbar title & subtitle per Admin section
  const adminTitles = {
    overview: { title: 'এডমিন ওভারভিউ', sub: 'প্ল্যাটফর্মের লাইভ পরিসংখ্যান ও সাম্প্রতিক কার্যক্রম' },
    users: { title: 'সদস্য ও ব্যালেন্স', sub: 'সকল নিবন্ধিত সদস্য পরিচালনা এবং ব্যালেন্স যোগ/কর্তন' },
    withdrawals: { title: 'উইথড্র রিকোয়েস্ট', sub: 'সদস্যদের বিকাশ, নগদ ও রকেট পেমেন্ট যাচাই ও পরিশোধ' },
    deposits: { title: 'ডিপোজিট রিকোয়েস্ট', sub: 'সদস্যদের ডিপোজিট TrxID যাচাই করে ব্যালেন্সে যোগ করুন' },
    posts: { title: 'পোস্ট মডারেশন', sub: 'সদস্যদের জমা দেওয়া TikTok প্রোফাইল তদারকি ও মডারেশন' },
    marketplace: { title: 'আইডি কেনাবেচা', sub: 'বিক্রয় লিস্টিং অনুমোদন এবং ক্রয় অর্ডার সম্পন্ন করুন' },
    team: { title: 'এডমিন রোস্টার', sub: 'সুপার এডমিন ও ম্যানেজার এডমিন টিম তালিকা' },
    settings: { title: 'ওয়েবসাইট সেটিংস', sub: 'ব্র্যান্ডিং, কাজের সীমা, বোনাস ও নোটিশ কনফিগারেশন' }
  };

  if (document.body.classList.contains('admin-mode') && adminTitles[subTab]) {
    if ($('pageTitle')) $('pageTitle').textContent = adminTitles[subTab].title;
    if ($('pageSubtitle')) $('pageSubtitle').textContent = adminTitles[subTab].sub;
  }

  if (window.innerWidth <= 860) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

async function refreshAllAdminData() {
  await Promise.all([
    loadAllUsersForAdmin(),
    loadAllWithdrawalsForAdmin(),
    loadAllDepositsForAdmin(),
    loadAllPostsForAdmin(),
    loadMarketplaceDataForAdmin()
  ]);
  renderAdminOverview();
}

function renderAdminOverview() {
  const today = getDhakaDayKey();
  const totalUsers = allUsersCache.length;
  const totalBalance = allUsersCache.reduce((sum, u) => {
    const bal = u.balance !== undefined ? u.balance : (u.referralBalance || 0);
    return sum + Number(bal || 0);
  }, 0);

  const pendingWithdrawals = allWithdrawalsCache.filter(w => (w.status || 'pending') === 'pending');
  const pendingAmount = pendingWithdrawals.reduce((sum, w) => sum + Number(w.amount || 0), 0);

  const totalPosts = allAdminPostsCache.length;
  const todayPosts = allAdminPostsCache.filter(p => p.day === today).length;

  if ($('adminStatTotalUsers')) $('adminStatTotalUsers').textContent = bn(totalUsers);
  if ($('adminStatPendingWithdrawals')) $('adminStatPendingWithdrawals').textContent = bn(pendingWithdrawals.length);
  if ($('adminStatPendingAmount')) $('adminStatPendingAmount').textContent = `মোট দাবি: ৳${bn(pendingAmount)}`;
  if ($('adminStatTotalPosts')) $('adminStatTotalPosts').textContent = bn(totalPosts);
  if ($('adminStatTodayPosts')) $('adminStatTodayPosts').textContent = `আজকের জমা: ${bn(todayPosts)}টি`;
  if ($('adminStatTotalBalance')) $('adminStatTotalBalance').textContent = `৳${bn(totalBalance)}`;

  // Pending count pill in Admin Sidebar
  const pill = $('adminPendingWithdrawCountPill');
  if (pill) {
    pill.textContent = bn(pendingWithdrawals.length);
    pill.classList.toggle('hidden', pendingWithdrawals.length === 0);
  }

  const pendingDeposits = allDepositsCache.filter(d => (d.status || 'pending') === 'pending');
  const depositPill = $('adminPendingDepositCountPill');
  if (depositPill) {
    depositPill.textContent = bn(pendingDeposits.length);
    depositPill.classList.toggle('hidden', pendingDeposits.length === 0);
  }

  const pendingMarketCount =
    marketListingsCache.filter(l => (l.status || 'pending') === 'pending').length +
    adminMarketOrdersCache.filter(o => (o.status || 'pending') === 'pending').length;
  const marketPill = $('adminPendingMarketCountPill');
  if (marketPill) {
    marketPill.textContent = bn(pendingMarketCount);
    marketPill.classList.toggle('hidden', pendingMarketCount === 0);
  }

  // Overview mini list: Pending Withdrawals (top 4)
  const pendingListEl = $('adminOverviewPendingWithdrawals');
  if (pendingListEl) {
    if (!pendingWithdrawals.length) {
      pendingListEl.innerHTML = `
        <div class="admin-empty-state">
          <div class="admin-empty-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
          <p class="admin-empty-title">সব পেমেন্ট ক্লিয়ার আছে</p>
          <span class="admin-empty-sub">বর্তমানে কোনো পেন্ডিং উইথড্র রিকোয়েস্ট নেই।</span>
        </div>
      `;
    } else {
      pendingListEl.innerHTML = pendingWithdrawals.slice(0, 4).map(w => {
        const initial = escapeHtml((w.name || 'M').trim().charAt(0).toUpperCase());
        return `
        <div class="admin-mini-item">
          <div class="admin-mini-left">
            <div class="admin-mini-avatar admin-mini-avatar-amber">${initial}</div>
            <div class="admin-mini-meta">
              <strong>${escapeHtml(w.name || 'Member')}</strong>
              <span>${escapeHtml(w.method || 'bKash')} • ${escapeHtml(w.number || '—')}</span>
            </div>
          </div>
          <div class="admin-mini-right">
            <strong class="admin-mini-amt">৳${bn(w.amount || 0)}</strong>
            <span class="wd-status-badge wd-pending">পেন্ডিং</span>
          </div>
        </div>
      `;
      }).join('');
    }
  }

  // Overview mini list: Recent Users (top 4)
  const recentUsersEl = $('adminOverviewRecentUsers');
  if (recentUsersEl) {
    if (!allUsersCache.length) {
      recentUsersEl.innerHTML = `
        <div class="admin-empty-state">
          <div class="admin-empty-icon admin-empty-icon-neutral">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
          </div>
          <p class="admin-empty-title">কোনো সদস্য পাওয়া যায়নি</p>
          <span class="admin-empty-sub">নতুন অ্যাকাউন্ট তৈরি হলে এখানে দেখা যাবে।</span>
        </div>
      `;
    } else {
      const sortedUsers = [...allUsersCache].sort((a, b) => {
        const ta = a.createdAt && a.createdAt.seconds ? a.createdAt.seconds : 0;
        const tb = b.createdAt && b.createdAt.seconds ? b.createdAt.seconds : 0;
        return tb - ta;
      });
      recentUsersEl.innerHTML = sortedUsers.slice(0, 4).map(u => {
        const bal = u.balance !== undefined ? u.balance : (u.referralBalance || 0);
        const initial = escapeHtml((u.name || u.username || 'U').trim().charAt(0).toUpperCase());
        const roleClass = u.role === 'super_admin' ? 'role-tag-super' : (u.role === 'manager_admin' ? 'role-tag-manager' : 'role-tag-member');
        const roleLabel = u.role === 'super_admin' ? 'Super Admin' : (u.role === 'manager_admin' ? 'Manager' : 'সদস্য');
        return `
          <div class="admin-mini-item">
            <div class="admin-mini-left">
              <div class="admin-mini-avatar">${initial}</div>
              <div class="admin-mini-meta">
                <strong>${escapeHtml(u.name || '—')}</strong>
                <span>@${escapeHtml(u.username || '—')} • ${escapeHtml(u.email || '—')}</span>
              </div>
            </div>
            <div class="admin-mini-right">
              <strong class="admin-mini-bal">৳${bn(bal)}</strong>
              <span class="${roleClass}">${roleLabel}</span>
            </div>
          </div>
        `;
      }).join('');
    }
  }
}

function setAdminUserFilter(filter, btnEl) {
  adminUserFilter = filter;
  if (btnEl) {
    document.querySelectorAll('#adminUserRoleFilters .admin-filter-pill').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }
  filterAdminUsers();
}

// Load all users from Firestore
async function loadAllUsersForAdmin() {
  const tableBody = $('adminUsersTableBody');
  if (tableBody && !allUsersCache.length) {
    tableBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 20px;">ডাটাবেস থেকে সকল ব্যবহারকারী লোড হচ্ছে...</td></tr>';
  }

  try {
    const snap = await db.collection('users').get();
    allUsersCache = [];
    snap.forEach(doc => {
      allUsersCache.push({ id: doc.id, ...doc.data() });
    });

    filterAdminUsers();
    renderAdminOverview();
  } catch (err) {
    console.error('Error fetching admin users:', err);
    if (tableBody) {
      tableBody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--danger); padding:20px;">ব্যবহারকারী লোড করতে সমস্যা: ${escapeHtml(err.message)}</td></tr>`;
    }
  }
}

// Render Admin Users Table
function renderAdminUsersTable(users) {
  const tableBody = $('adminUsersTableBody');
  if (!tableBody) return;

  if (!users.length) {
    tableBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 20px;">কোনো ব্যবহারকারী পাওয়া যায়নি।</td></tr>';
    return;
  }

  const canManageUsers = currentUserData && isAdminRole(currentUserData.role);

  tableBody.innerHTML = users.map(u => {
    const userBal = u.balance !== undefined ? u.balance : (u.referralBalance || 0);
    const phoneStr = (u.phone || '').trim();
    const refCount = Array.isArray(u.referrals) ? u.referrals.length : 0;

    const balanceAction = canManageUsers ? `
      <button class="admin-action-btn btn-edit-balance" onclick="openBalanceModal('${u.id}', '${escapeHtml(u.name || u.email)}', ${userBal})">
        টাকা যোগ/কর্তন
      </button>
    ` : '<span style="color:var(--text-muted); font-size:11px;">অনুমতি নেই</span>';

    return `
      <tr>
        <td data-label="সদস্য">
          <div class="admin-cell-val">
            <strong>${escapeHtml(u.name || '—')}</strong>
            <small style="display:block; color:var(--text-muted)">@${escapeHtml(u.username || '—')}</small>
          </div>
        </td>
        <td data-label="যোগাযোগ">
          <div class="admin-cell-val">
            <div>${escapeHtml(u.email || '—')}</div>
            ${phoneStr ? `<small style="color:var(--text-muted)">${escapeHtml(phoneStr)}</small>` : ''}
          </div>
        </td>
        <td data-label="রেফারেন্স">
          <div class="admin-cell-val">
            <code>${escapeHtml(u.referralCode || '—')}</code>
            <small style="color:var(--text-muted); margin-left:4px;">(${bn(refCount)} জন)</small>
          </div>
        </td>
        <td data-label="ব্যালেন্স"><strong style="color:var(--primary); font-size:13.5px;">৳${bn(userBal)}</strong></td>
        <td data-label="একশন" class="admin-td-actions">${balanceAction}</td>
      </tr>
    `;
  }).join('');
}

// Filter Users in Admin Search + Role Filter
function filterAdminUsers() {
  const query = ($('adminUserSearchInput') ? $('adminUserSearchInput').value : '').toLowerCase().trim();
  let list = allUsersCache;

  if (adminUserFilter === 'member') {
    list = list.filter(u => !u.role || u.role === 'member');
  } else if (adminUserFilter === 'admins') {
    list = list.filter(u => u.role === 'super_admin' || u.role === 'manager_admin');
  }

  if (query) {
    list = list.filter(u =>
      (u.name && u.name.toLowerCase().includes(query)) ||
      (u.email && u.email.toLowerCase().includes(query)) ||
      (u.username && u.username.toLowerCase().includes(query)) ||
      (u.phone && u.phone.includes(query)) ||
      (u.referralCode && u.referralCode.toLowerCase().includes(query))
    );
  }

  renderAdminUsersTable(list);
}

// =========================================================
// ADMIN WITHDRAWALS MANAGEMENT
// =========================================================
function setAdminWithdrawFilter(filter, btnEl) {
  adminWithdrawFilter = filter;
  if (btnEl) {
    document.querySelectorAll('#adminWithdrawFilters .admin-filter-pill').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }
  renderAdminWithdrawalsTable();
}

async function loadAllWithdrawalsForAdmin() {
  const tableBody = $('adminWithdrawalsTableBody');
  if (tableBody && !allWithdrawalsCache.length) {
    tableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 20px;">উইথড্র রিকোয়েস্ট লোড হচ্ছে...</td></tr>';
  }

  try {
    const snap = await db.collection('withdrawals').orderBy('createdAt', 'desc').get();
    allWithdrawalsCache = [];
    snap.forEach(doc => {
      allWithdrawalsCache.push({ id: doc.id, ...doc.data() });
    });
    renderAdminWithdrawalsTable();
    renderAdminOverview();
  } catch (err) {
    console.error('Error fetching withdrawals:', err);
    if (tableBody) {
      tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--danger); padding:20px;">উইথড্র লোড করতে সমস্যা: ${escapeHtml(err.message)}</td></tr>`;
    }
  }
}

function copyTextValue(val) {
  if (!val) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(val).then(() => {
      showToast('নম্বর কপি হয়েছে: ' + val, 'success');
    }).catch(() => showToast('নম্বর: ' + val, 'info'));
  } else {
    showToast('নম্বর: ' + val, 'info');
  }
}

function renderAdminWithdrawalsTable() {
  const tableBody = $('adminWithdrawalsTableBody');
  const countBadge = $('adminWithdrawCountBadge');
  if (!tableBody) return;

  let list = allWithdrawalsCache;
  if (adminWithdrawFilter !== 'all') {
    list = list.filter(w => (w.status || 'pending') === adminWithdrawFilter);
  }

  if (countBadge) {
    countBadge.textContent = `মোট রিকোয়েস্ট: ${bn(list.length)}`;
  }

  if (!list.length) {
    tableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 24px; color:var(--text-muted);">এই তালিকায় কোনো উইথড্র রিকোয়েস্ট নেই।</td></tr>';
    return;
  }

  const canManageWithdrawals = currentUserData && isAdminRole(currentUserData.role);

  tableBody.innerHTML = list.map(w => {
    const status = w.status || 'pending';
    let statusBadge = '<span class="wd-status-badge wd-pending">অপেক্ষমাণ</span>';
    if (status === 'paid') statusBadge = '<span class="wd-status-badge wd-paid">পরিশোধিত</span>';
    if (status === 'rejected') statusBadge = '<span class="wd-status-badge wd-rejected">বাতিল</span>';

    const methodLower = (w.method || 'bKash').toLowerCase();
    const methodClass = methodLower.includes('nagad') ? 'pay-nagad' : (methodLower.includes('rocket') ? 'pay-rocket' : 'pay-bkash');

    const deleteIconSvg = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
    let actionsHtml = '<span style="color:var(--text-muted); font-size:11px;">সম্পন্ন</span>';
    if (canManageWithdrawals && status === 'pending') {
      actionsHtml = `
        <div class="wd-action-group">
          <button class="admin-action-btn btn-wd-pay" onclick="updateWithdrawalStatus('${w.id}', 'paid', '${w.uid || ''}', ${Number(w.amount || 0)})">✓ পেইড</button>
          <button class="admin-action-btn btn-del-post" onclick="updateWithdrawalStatus('${w.id}', 'rejected', '${w.uid || ''}', ${Number(w.amount || 0)})">✕ বাতিল</button>
          <button class="admin-action-btn btn-del-post wd-del-btn" title="রিকোয়েস্ট মুছে ফেলুন" onclick="deleteWithdrawalByAdmin('${w.id}', '${escapeHtml(status)}')" style="display:inline-flex; align-items:center; gap:4px;">${deleteIconSvg}<span>মুছে ফেলুন</span></button>
        </div>
      `;
    } else if (canManageWithdrawals) {
      actionsHtml = `
        <button class="admin-action-btn btn-del-post wd-del-btn" onclick="deleteWithdrawalByAdmin('${w.id}', '${escapeHtml(status)}')" style="display:inline-flex; align-items:center; gap:4px;">${deleteIconSvg}<span>মুছে ফেলুন</span></button>
      `;
    } else if (!canManageWithdrawals && status === 'pending') {
      actionsHtml = '<span style="color:var(--text-muted); font-size:11px;">অনুমতি নেই</span>';
    }

    return `
      <tr>
        <td data-label="সদস্য">
          <div class="admin-cell-val">
            <strong>${escapeHtml(w.name || 'Member')}</strong>
            <small style="display:block; color:var(--text-muted)">${escapeHtml(w.email || '—')}</small>
          </div>
        </td>
        <td data-label="মেথড ও নম্বর">
          <div class="admin-cell-val">
            <span class="pay-pill ${methodClass}">${escapeHtml(w.method || 'bKash')}</span>
            <div class="admin-wd-num-row">
              <strong>${escapeHtml(w.number || '—')}</strong>
              <button type="button" class="withdraw-copy-num-btn" onclick="copyTextValue('${escapeHtml(w.number || '')}')">কপি</button>
            </div>
          </div>
        </td>
        <td data-label="পরিমাণ"><strong style="color:var(--primary); font-size:15px;">৳${bn(w.amount || 0)}</strong></td>
        <td data-label="তারিখ" class="admin-td-nowrap">${formatDate(w.createdAt)}</td>
        <td data-label="অবস্থা">${statusBadge}</td>
        <td data-label="একশন" class="admin-td-actions">${actionsHtml}</td>
      </tr>
    `;
  }).join('');
}

async function updateWithdrawalStatus(withdrawId, newStatus, uid, amount) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('উইথড্র স্ট্যাটাস পরিবর্তন করার অনুমতি আপনার নেই।');
    return;
  }

  const confirmMsg = newStatus === 'paid'
    ? `আপনি কি নিশ্চিত যে ৳${bn(amount)} পেমেন্ট পাঠানো হয়েছে এবং রিকোয়েস্টটি "পরিশোধিত" হিসেবে চিহ্নিত করতে চান?`
    : `আপনি কি রিকোয়েস্টটি বাতিল করতে চান? বাতিল করলে ৳${bn(amount)} সদস্যের ব্যালেন্সে ফেরত (Refund) চলে যাবে।`;

  if (!confirm(confirmMsg)) return;

  try {
    await db.collection('withdrawals').doc(withdrawId).update({
      status: newStatus,
      processedAt: firebase.firestore.FieldValue.serverTimestamp(),
      processedBy: currentFirebaseUser ? currentFirebaseUser.email : currentUserData.role
    });

    // Refund balance to user if rejected
    if (newStatus === 'rejected' && uid && amount > 0) {
      const userRef = db.collection('users').doc(uid);
      const userSnap = await userRef.get();
      if (userSnap.exists) {
        const uData = userSnap.data();
        const curBal = uData.balance !== undefined ? uData.balance : (uData.referralBalance || 0);
        const restoredBal = curBal + amount;
        await userRef.update({ balance: restoredBal, referralBalance: restoredBal });
      }
    }

    showToast(newStatus === 'paid' ? 'উইথড্র সফলভাবে পেইড চিহ্নিত হয়েছে!' : 'উইথড্র বাতিল করে টাকা সদস্যের ব্যালেন্সে ফেরত দেওয়া হয়েছে।', 'success');
    await refreshAllAdminData();
  } catch (err) {
    console.error('Withdrawal update error:', err);
    showToast('স্ট্যাটাস আপডেট করতে সমস্যা হয়েছে: ' + err.message, 'error');
  }
}

async function deleteWithdrawalByAdmin(withdrawId, status) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('উইথড্র রিকোয়েস্ট মুছে ফেলার অনুমতি আপনার নেই।');
    return;
  }

  const confirmMsg = status === 'pending'
    ? 'এই অপেক্ষমাণ (Pending) উইথড্র রিকোয়েস্টটি মুছে ফেললে সদস্যের ব্যালেন্সে টাকা স্বয়ংক্রিয়ভাবে ফেরত যাবে না (রিফান্ড করতে চাইলে "বাতিল" বাটন ব্যবহার করুন)। তবুও কি মুছে ফেলতে চান?'
    : 'আপনি কি নিশ্চিত যে এই উইথড্র রিকোয়েস্টটি স্থায়ীভাবে মুছে ফেলতে চান?';

  if (!confirm(confirmMsg)) return;

  try {
    await db.collection('withdrawals').doc(withdrawId).delete();
    showToast('উইথড্র রিকোয়েস্ট সফলভাবে মুছে ফেলা হয়েছে!', 'success');
    await loadAllWithdrawalsForAdmin();
  } catch (err) {
    console.error('Delete withdrawal error:', err);
    showToast('উইথড্র মুছে ফেলতে সমস্যা হয়েছে: ' + err.message, 'error');
  }
}

// =========================================================
// ADMIN DEPOSITS MANAGEMENT
// =========================================================
function setAdminDepositFilter(filter, btnEl) {
  adminDepositFilter = filter;
  if (btnEl) {
    document.querySelectorAll('#adminDepositFilters .admin-filter-pill').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }
  renderAdminDepositsTable();
}

async function loadAllDepositsForAdmin() {
  const tableBody = $('adminDepositsTableBody');
  if (tableBody && !allDepositsCache.length) {
    tableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 20px;">ডিপোজিট রিকোয়েস্ট লোড হচ্ছে...</td></tr>';
  }

  try {
    const snap = await db.collection('deposits').orderBy('createdAt', 'desc').get();
    allDepositsCache = [];
    snap.forEach(doc => {
      allDepositsCache.push({ id: doc.id, ...doc.data() });
    });
    renderAdminDepositsTable();
    renderAdminOverview();
  } catch (err) {
    console.error('Error fetching deposits:', err);
    if (tableBody) {
      tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--danger); padding:20px;">ডিপোজিট লোড করতে সমস্যা: ${escapeHtml(err.message)}</td></tr>`;
    }
  }
}

function renderAdminDepositsTable() {
  const tableBody = $('adminDepositsTableBody');
  const countBadge = $('adminDepositCountBadge');
  if (!tableBody) return;

  let list = allDepositsCache;
  if (adminDepositFilter !== 'all') {
    list = list.filter(d => (d.status || 'pending') === adminDepositFilter);
  }

  if (countBadge) {
    countBadge.textContent = `মোট ডিপোজিট: ${bn(list.length)}`;
  }

  if (!list.length) {
    tableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 24px; color:var(--text-muted);">এই তালিকায় কোনো ডিপোজিট রিকোয়েস্ট নেই।</td></tr>';
    return;
  }

  const canManageDeposits = currentUserData && isAdminRole(currentUserData.role);
  const deleteIconSvg = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';

  tableBody.innerHTML = list.map(d => {
    const status = d.status || 'pending';
    let statusBadge = '<span class="wd-status-badge wd-pending">অপেক্ষমাণ</span>';
    if (status === 'approved') statusBadge = '<span class="wd-status-badge wd-paid">অনুমোদিত</span>';
    if (status === 'rejected') statusBadge = '<span class="wd-status-badge wd-rejected">বাতিল</span>';

    const methodLower = (d.method || 'bKash').toLowerCase();
    const methodClass = methodLower.includes('nagad') ? 'pay-nagad' : (methodLower.includes('rocket') ? 'pay-rocket' : 'pay-bkash');

    let actionsHtml = '<span style="color:var(--text-muted); font-size:11px;">সম্পন্ন</span>';
    if (canManageDeposits && status === 'pending') {
      actionsHtml = `
        <div class="wd-action-group">
          <button class="admin-action-btn btn-wd-pay" onclick="updateDepositStatus('${d.id}', 'approved', '${d.uid || ''}', ${Number(d.amount || 0)})">✓ অনুমোদন</button>
          <button class="admin-action-btn btn-del-post" onclick="updateDepositStatus('${d.id}', 'rejected', '${d.uid || ''}', ${Number(d.amount || 0)})">✕ বাতিল</button>
          <button class="admin-action-btn btn-del-post wd-del-btn" title="রিকোয়েস্ট মুছে ফেলুন" onclick="deleteDepositByAdmin('${d.id}')" style="display:inline-flex; align-items:center; gap:4px;">${deleteIconSvg}<span>মুছে ফেলুন</span></button>
        </div>
      `;
    } else if (canManageDeposits) {
      actionsHtml = `
        <button class="admin-action-btn btn-del-post wd-del-btn" onclick="deleteDepositByAdmin('${d.id}')" style="display:inline-flex; align-items:center; gap:4px;">${deleteIconSvg}<span>মুছে ফেলুন</span></button>
      `;
    } else if (!canManageDeposits && status === 'pending') {
      actionsHtml = '<span style="color:var(--text-muted); font-size:11px;">শুধু এডমিন</span>';
    }

    return `
      <tr>
        <td data-label="সদস্য">
          <div class="admin-cell-val">
            <strong>${escapeHtml(d.name || 'Member')}</strong>
            <small style="display:block; color:var(--text-muted)">${escapeHtml(d.email || '—')}</small>
          </div>
        </td>
        <td data-label="মেথড ও TrxID">
          <div class="admin-cell-val">
            <span class="pay-pill ${methodClass}">${escapeHtml(d.method || 'bKash')}</span>
            <div class="admin-wd-num-row">
              <strong>${escapeHtml(d.senderNumber || '—')}</strong>
              <button type="button" class="withdraw-copy-num-btn" onclick="copyTextValue('${escapeHtml(d.trxId || d.senderNumber || '')}')">কপি</button>
            </div>
            <small style="display:block; color:var(--text-muted); margin-top:2px;">TrxID: <code>${escapeHtml(d.trxId || '—')}</code></small>
          </div>
        </td>
        <td data-label="পরিমাণ"><strong style="color:var(--success); font-size:15px;">৳${bn(d.amount || 0)}</strong></td>
        <td data-label="তারিখ" class="admin-td-nowrap">${formatDate(d.createdAt)}</td>
        <td data-label="অবস্থা">${statusBadge}</td>
        <td data-label="একশন" class="admin-td-actions">${actionsHtml}</td>
      </tr>
    `;
  }).join('');
}

async function updateDepositStatus(depositId, newStatus, uid, amount) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('ডিপোজিট স্ট্যাটাস পরিবর্তন করার অনুমতি আপনার নেই।');
    return;
  }

  const confirmMsg = newStatus === 'approved'
    ? `আপনি কি নিশ্চিত যে TrxID যাচাই করেছেন এবং সদস্যের ব্যালেন্সে ৳${bn(amount)} যোগ করতে চান?`
    : `আপনি কি ৳${bn(amount)} ডিপোজিট রিকোয়েস্টটি বাতিল করতে চান?`;

  if (!confirm(confirmMsg)) return;

  try {
    const depRef = db.collection('deposits').doc(depositId);
    const depSnap = await depRef.get();
    if (!depSnap.exists) {
      showToast('ডিপোজিট রিকোয়েস্ট পাওয়া যায়নি।', 'error');
      return;
    }
    const prevStatus = depSnap.data().status || 'pending';
    if (prevStatus !== 'pending') {
      showToast('এই ডিপোজিট রিকোয়েস্টটি ইতিমধ্যেই প্রক্রিয়াকৃত হয়েছে।', 'info');
      await loadAllDepositsForAdmin();
      return;
    }

    await depRef.update({
      status: newStatus,
      processedAt: firebase.firestore.FieldValue.serverTimestamp(),
      processedBy: currentFirebaseUser ? currentFirebaseUser.email : 'admin'
    });

    if (newStatus === 'approved' && uid && amount > 0) {
      const userRef = db.collection('users').doc(uid);
      const userSnap = await userRef.get();
      if (userSnap.exists) {
        const uData = userSnap.data();
        const curBal = uData.balance !== undefined ? uData.balance : (uData.referralBalance || 0);
        const updatedBal = curBal + amount;
        await userRef.update({ balance: updatedBal, referralBalance: updatedBal });
      }
    }

    showToast(newStatus === 'approved' ? `ডিপোজিট অনুমোদিত! ৳${bn(amount)} ব্যালেন্সে যোগ হয়েছে।` : 'ডিপোজিট রিকোয়েস্ট বাতিল করা হয়েছে।', 'success');
    await refreshAllAdminData();
  } catch (err) {
    console.error('Deposit update error:', err);
    showToast('ডিপোজিট আপডেট করতে সমস্যা হয়েছে: ' + err.message, 'error');
  }
}

async function deleteDepositByAdmin(depositId) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('ডিপোজিট রিকোয়েস্ট মুছে ফেলার অনুমতি আপনার নেই।');
    return;
  }

  if (!confirm('আপনি কি নিশ্চিত যে এই ডিপোজিট রিকোয়েস্টটি স্থায়ীভাবে মুছে ফেলতে চান?')) return;

  try {
    await db.collection('deposits').doc(depositId).delete();
    showToast('ডিপোজিট রিকোয়েস্ট সফলভাবে মুছে ফেলা হয়েছে!', 'success');
    await loadAllDepositsForAdmin();
  } catch (err) {
    console.error('Delete deposit error:', err);
    showToast('ডিপোজিট মুছে ফেলতে সমস্যা হয়েছে: ' + err.message, 'error');
  }
}

// Load all posts for moderation
async function loadAllPostsForAdmin() {
  const tableBody = $('adminPostsTableBody');
  const countBadge = $('adminTotalPostsBadge');
  if (!tableBody) return;

  try {
    const snap = await db.collection('posts').orderBy('createdAt', 'desc').get();
    allAdminPostsCache = [];
    snap.forEach(doc => allAdminPostsCache.push({ id: doc.id, ...doc.data() }));

    if (countBadge) countBadge.textContent = `মোট পোস্ট: ${bn(allAdminPostsCache.length)}`;
    filterAdminPosts();
    renderAdminOverview();
  } catch (err) {
    console.error('Error fetching admin posts:', err);
    tableBody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--danger); padding:20px;">পোস্ট লোড করতে সমস্যা: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function filterAdminPosts() {
  const tableBody = $('adminPostsTableBody');
  if (!tableBody) return;

  const query = ($('adminPostSearchInput') ? $('adminPostSearchInput').value : '').toLowerCase().trim();
  let posts = allAdminPostsCache;

  if (query) {
    posts = posts.filter(p =>
      (p.handle && p.handle.toLowerCase().includes(query)) ||
      (p.ownerName && p.ownerName.toLowerCase().includes(query))
    );
  }

  if (!posts.length) {
    tableBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 20px;">কোনো পোস্ট পাওয়া যায়নি।</td></tr>';
    return;
  }

  tableBody.innerHTML = posts.map(p => `
    <tr>
      <td data-label="TikTok Handle">
        <a class="profile-link" href="https://www.tiktok.com/@${encodeURIComponent(p.handle)}" target="_blank" rel="noopener noreferrer">
          @${escapeHtml(p.handle)}
        </a>
      </td>
      <td data-label="জমাদাতার নাম">${escapeHtml(p.ownerName || '—')}</td>
      <td data-label="তারিখ" class="admin-td-nowrap">${escapeHtml(p.day || '—')}</td>
      <td data-label="অবস্থা">
        ${p.reviewed ? '<span class="done-badge">পর্যালোচনা সম্পন্ন</span>' : '<span style="color:var(--warning); font-weight:600;">পেন্ডিং</span>'}
      </td>
      <td data-label="একশন" class="admin-td-actions">
        <button class="admin-action-btn btn-del-post" onclick="deletePostByAdmin('${p.id}')">মুছে ফেলুন</button>
      </td>
    </tr>
  `).join('');
}

// Delete post by admin
async function deletePostByAdmin(postId) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('পোস্ট মুছে ফেলার অনুমতি আপনার নেই।');
    return;
  }

  if (!confirm('আপনি কি নিশ্চিত যে এই পোস্টটি স্থায়ীভাবে মুছে ফেলতে চান?')) return;

  try {
    await db.collection('posts').doc(postId).delete();
    showToast('পোস্ট মুছে ফেলা হয়েছে!', 'success');
    loadAllPostsForAdmin();
  } catch (err) {
    console.error('Error deleting post:', err);
    showToast('পোস্ট মুছে ফেলতে সমস্যা হয়েছে।', 'error');
  }
}

// Open Balance Adjust Modal (Super Admin & Manager Admin)
function openBalanceModal(uid, name, currentBalance) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('সদস্যদের ব্যালেন্স পরিবর্তন করার অনুমতি আপনার নেই।');
    return;
  }
  $('modalTargetUid').value = uid;
  $('modalUserTitle').textContent = `${name}-এর ব্যালেন্স পরিবর্তন`;
  $('modalUserSub').textContent = `বর্তমান ব্যালেন্স: ৳${bn(currentBalance)}`;
  $('modalBalanceAmount').value = '';
  $('balanceModal').classList.remove('hidden');
}

function closeBalanceModal() {
  $('balanceModal').classList.add('hidden');
}

// Submit Balance Adjust
async function submitBalanceAdjust(action) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('সদস্যদের ব্যালেন্স পরিবর্তন করার অনুমতি আপনার নেই।');
    return;
  }
  const uid = $('modalTargetUid').value;
  const amount = parseFloat($('modalBalanceAmount').value);

  if (isNaN(amount) || amount <= 0) {
    showToast('অনুগ্রহ করে সঠিক টাকার পরিমাণ লিখুন।', 'error');
    return;
  }

  try {
    const userRef = db.collection('users').doc(uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      showToast('ব্যবহারকারী পাওয়া যায়নি।', 'error');
      return;
    }

    const userData = userDoc.data();
    const currentBal = userData.balance !== undefined ? userData.balance : (userData.referralBalance || 0);
    let newBal = action === 'add' ? (currentBal + amount) : (currentBal - amount);
    if (newBal < 0) newBal = 0;

    await userRef.update({ balance: newBal, referralBalance: newBal });

    showToast(`ব্যালেন্স সফলভাবে আপডেট করা হয়েছে! নতুন ব্যালেন্স: ৳${bn(newBal)}`, 'success');
    closeBalanceModal();
    loadAllUsersForAdmin();

    // If super admin modified their own balance, update session
    if (uid === currentFirebaseUser.uid) {
      currentUserData.balance = newBal;
      currentUserData.referralBalance = newBal;
      renderStats();
    }

  } catch (err) {
    console.error('Error updating balance:', err);
    showToast('ব্যালেন্স পরিবর্তন ব্যর্থ হয়েছে: ' + err.message, 'error');
  }
}

// =========================================================
// 9.1 PLATFORM & WEBSITE SETTINGS (SUPER ADMIN ONLY)
// =========================================================
const defaultPlatformSettings = {
  siteName: 'PayWork',
  siteTagline: 'WORK MORE, EARN MORE',
  logo: 'assets/logo.png',
  dailyLimit: 10,
  referralBonus: 5,
  helpPhone: '01602617335',
  withdrawPhone: '01602617335',
  withdrawNumbers: [
    { method: 'বিকাশ', number: '01602617335' },
    { method: 'নগদ', number: '01602617335' }
  ],
  noticeText: "প্রতিদিন বাংলাদেশ সময় রাত ১২:০০টায় দৈনিক আপলোড লিমিট রিসেট হবে। সদস্যদের জমা দেওয়া প্রোফাইলগুলো 'TikTok প্রোফাইল' মেনুতে লাইভ দেখা যাবে। সঠিক নিয়মে কাজ সম্পন্ন করুন এবং সততার সাথে এগিয়ে যান।",
  footerMainText: '© 2026 PayWork (Work More, Earn More). All Rights Reserved.',
  footerSubText: 'Firebase ক্লাউড ব্যাকএন্ড সমর্থিত সুরক্ষিত অনলাইন জব ও আর্নিং সিস্টেম।'
};

function getPayMethodPillClass(method) {
  const m = (method || '').toLowerCase();
  if (m.includes('নগদ') || m.includes('nagad')) return 'pay-nagad';
  if (m.includes('রকেট') || m.includes('rocket')) return 'pay-rocket';
  if (m.includes('সকল') || m.includes('/')) return 'pay-all';
  return 'pay-bkash';
}

function buildWithdrawNumberSettingRowHtml(method = 'বিকাশ', number = '') {
  const methods = ['বিকাশ', 'নগদ', 'রকেট', 'বিকাশ / নগদ / রকেট'];
  const optionsHtml = methods.map(m => `<option value="${m}" ${method === m ? 'selected' : ''}>${m}</option>`).join('');
  return `
    <div class="setting-wd-num-row">
      <select class="wd-num-method">${optionsHtml}</select>
      <input type="tel" class="wd-num-input" placeholder="01XXXXXXXXX" value="${escapeHtml(number)}">
      <button type="button" class="wd-num-remove-btn" onclick="removeWithdrawNumberRow(this)" title="নম্বরটি সরান" aria-label="নম্বরটি সরান">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
        </svg>
      </button>
    </div>
  `;
}

function renderSettingWithdrawNumbersList(numbers) {
  const container = $('setWithdrawNumbersList');
  if (!container) return;
  const list = (Array.isArray(numbers) && numbers.length)
    ? numbers
    : defaultPlatformSettings.withdrawNumbers;
  container.innerHTML = list.map(item => buildWithdrawNumberSettingRowHtml(item.method || 'বিকাশ', item.number || '')).join('');
}

function addWithdrawNumberSettingRow(method = 'নগদ', number = '') {
  const container = $('setWithdrawNumbersList');
  if (!container) return;
  container.insertAdjacentHTML('beforeend', buildWithdrawNumberSettingRowHtml(method, number));
  const inputs = container.querySelectorAll('.wd-num-input');
  if (inputs.length) inputs[inputs.length - 1].focus();
}

function removeWithdrawNumberRow(btn) {
  const container = $('setWithdrawNumbersList');
  if (!container) return;
  const rows = container.querySelectorAll('.setting-wd-num-row');
  if (rows.length <= 1) {
    showToast('কমপক্ষে ১টি পেমেন্ট নম্বর রাখতে হবে।', 'info');
    return;
  }
  const row = btn.closest('.setting-wd-num-row');
  if (row) row.remove();
}

function getWithdrawNumbersFromSettings() {
  const container = $('setWithdrawNumbersList');
  if (!container) return defaultPlatformSettings.withdrawNumbers;
  const rows = container.querySelectorAll('.setting-wd-num-row');
  const result = [];
  rows.forEach(row => {
    const method = (row.querySelector('.wd-num-method') ? row.querySelector('.wd-num-method').value : 'বিকাশ').trim();
    const number = (row.querySelector('.wd-num-input') ? row.querySelector('.wd-num-input').value : '').trim();
    if (number) {
      result.push({ method, number });
    }
  });
  return result.length ? result : defaultPlatformSettings.withdrawNumbers;
}

function renderWithdrawModalOfficialNumbers(numbers) {
  const list = (Array.isArray(numbers) && numbers.length)
    ? numbers
    : defaultPlatformSettings.withdrawNumbers;

  const html = list.map(item => {
    const method = item.method || 'বিকাশ';
    const number = item.number || '01602617335';
    const pillClass = getPayMethodPillClass(method);
    return `
      <div class="withdraw-official-num-row">
        <div class="withdraw-num-left">
          <span class="pay-pill ${pillClass}">${escapeHtml(method)}</span>
          <strong class="withdraw-official-num">${escapeHtml(number)}</strong>
        </div>
        <button type="button" class="withdraw-copy-num-btn" onclick="copyWithdrawNumberItem('${escapeHtml(number)}', this)">
          <svg class="copy-icon-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
          </svg>
          <span>কপি</span>
        </button>
      </div>
    `;
  }).join('');

  if ($('depositOfficialNumbersList')) $('depositOfficialNumbersList').innerHTML = html;
  if ($('withdrawOfficialNumbersList')) $('withdrawOfficialNumbersList').innerHTML = html;
}

let currentPlatformSettings = { ...defaultPlatformSettings };
let currentStagedLogo = '';

function handleLogoFileUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    showToast('অনুগ্রহ করে সঠিক ইমেজ ফাইল সিলেক্ট করুন।', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      // Resize to max 256x256 using Canvas to keep base64 compact (~15KB)
      const maxDim = 256;
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/png');

      const preview = $('setLogoPreview');
      if (preview) preview.src = dataUrl;
      currentStagedLogo = dataUrl;
      if ($('setLogoUrlInput')) $('setLogoUrlInput').value = '';
      showToast('লোগো প্রিভিউ আপডেট হয়েছে। সেভ করতে সংরক্ষণ বাটনে চাপুন।', 'info');
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function updateLogoPreviewFromUrl() {
  const url = $('setLogoUrlInput') ? $('setLogoUrlInput').value.trim() : '';
  if (url) {
    const preview = $('setLogoPreview');
    if (preview) preview.src = url;
    currentStagedLogo = url;
  }
}

async function savePlatformSettings() {
  if (!currentUserData || currentUserData.role !== 'super_admin') {
    openPermissionDeniedModal('ওয়েবসাইট সেটিংস পরিবর্তন করার অনুমতি আপনার নেই। শুধুমাত্র সুপার এডমিন এটি পরিবর্তন করতে পারবেন।');
    return;
  }

  const saveBtn = $('saveSettingsBtn');
  if (saveBtn) saveBtn.disabled = true;
  showToast('সেটিংস সংরক্ষণ করা হচ্ছে...', 'info');

  try {
    const siteName = $('setSiteName').value.trim() || 'PayWork';
    const siteTagline = $('setSiteTagline').value.trim() || 'WORK MORE, EARN MORE';
    const dailyLimit = parseInt($('setDailyLimit').value, 10) || 10;
    const referralBonus = parseFloat($('setReferralBonus').value) || 5;
    const helpPhone = $('setHelpPhone').value.trim() || '01602617335';
    const withdrawNumbers = getWithdrawNumbersFromSettings();
    const withdrawPhone = withdrawNumbers[0] ? withdrawNumbers[0].number : '01602617335';
    const noticeText = $('setNoticeText').value.trim() || '';
    const footerMainText = ($('setFooterMainText') ? $('setFooterMainText').value.trim() : '') || defaultPlatformSettings.footerMainText;
    const footerSubText = ($('setFooterSubText') ? $('setFooterSubText').value.trim() : '') || defaultPlatformSettings.footerSubText;
    const logo = currentStagedLogo || currentPlatformSettings.logo || defaultPlatformSettings.logo;

    const payload = {
      siteName,
      siteTagline,
      dailyLimit,
      referralBonus,
      helpPhone,
      withdrawPhone,
      withdrawNumbers,
      noticeText,
      footerMainText,
      footerSubText,
      logo,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: currentFirebaseUser ? currentFirebaseUser.email : 'super_admin'
    };

    await db.collection('settings').doc('general').set(payload, { merge: true });

    showToast('অভিনন্দন! ওয়েবসাইট সেটিংস সফলভাবে সংরক্ষিত হয়েছে।', 'success');
    const statusEl = $('settingsSaveStatus');
    if (statusEl) {
      statusEl.textContent = '✓ সংরক্ষিত হয়েছে (' + new Date().toLocaleTimeString() + ')';
      setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 5000);
    }
  } catch (err) {
    console.error('Error saving platform settings:', err);
    showToast('সেটিংস সেভ করতে সমস্যা হয়েছে: ' + err.message, 'error');
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

async function resetPlatformSettings() {
  if (!currentUserData || currentUserData.role !== 'super_admin') {
    openPermissionDeniedModal('ওয়েবসাইট সেটিংস রিসেট করার অনুমতি আপনার নেই। শুধুমাত্র সুপার এডমিন এটি রিসেট করতে পারবেন।');
    return;
  }

  if (!confirm('আপনি কি সত্যিই ওয়েবসাইট সেটিংস ডিফল্ট মানে ফিরিয়ে আনতে চান?')) {
    return;
  }

  currentStagedLogo = '';
  applyPlatformSettings(defaultPlatformSettings);
  try {
    await db.collection('settings').doc('general').set(defaultPlatformSettings);
    showToast('ডিফল্ট সেটিংস সফলভাবে রিস্টোর হয়েছে।', 'success');
  } catch (err) {
    console.error('Error resetting platform settings:', err);
    showToast('রিসেট করতে ত্রুটি: ' + err.message, 'error');
  }
}

function applyPlatformSettings(settings) {
  if (!settings) return;
  currentPlatformSettings = { ...defaultPlatformSettings, ...settings };

  const siteName = currentPlatformSettings.siteName || 'PayWork';
  const siteTagline = currentPlatformSettings.siteTagline || 'WORK MORE, EARN MORE';
  const logo = currentPlatformSettings.logo || 'assets/logo.png';
  const notice = currentPlatformSettings.noticeText;
  const referralBonus = currentPlatformSettings.referralBonus !== undefined ? currentPlatformSettings.referralBonus : 5;
  const dailyLimit = currentPlatformSettings.dailyLimit !== undefined ? currentPlatformSettings.dailyLimit : 10;
  const rawHelpPhone = currentPlatformSettings.helpPhone;
  const helpPhone = (!rawHelpPhone || rawHelpPhone === '01800000000' || rawHelpPhone === '01830432661') ? '01602617335' : rawHelpPhone;
  const rawWithdrawPhone = currentPlatformSettings.withdrawPhone;
  const fallbackWithdrawPhone = (!rawWithdrawPhone || rawWithdrawPhone === '01800000000' || rawWithdrawPhone === '01830432661') ? '01602617335' : rawWithdrawPhone;
  const withdrawNumbers = (Array.isArray(currentPlatformSettings.withdrawNumbers) && currentPlatformSettings.withdrawNumbers.length)
    ? currentPlatformSettings.withdrawNumbers
    : [{ method: 'বিকাশ', number: fallbackWithdrawPhone }];
  const footerMainText = currentPlatformSettings.footerMainText || defaultPlatformSettings.footerMainText;
  const footerSubText = currentPlatformSettings.footerSubText || defaultPlatformSettings.footerSubText;

  // 1. Update Site Titles everywhere
  document.querySelectorAll('.brand-title, .mobile-brand-title, .drawer-app-name').forEach(el => {
    el.textContent = siteName;
  });
  document.title = `${siteName} — ${siteTagline}`;

  // 2. Update Taglines everywhere (preserve ADMIN CONSOLE label when in admin-mode)
  const isCurrentlyAdminMode = document.body.classList.contains('admin-mode');
  document.querySelectorAll('.brand-tagline, .drawer-app-tagline').forEach(el => {
    el.textContent = isCurrentlyAdminMode ? 'ADMIN CONSOLE' : siteTagline;
  });

  // 3. Update Logos everywhere
  document.querySelectorAll('.brand-logo-img, .mobile-logo-img, .drawer-logo, .splash-logo, .auth-logo-large').forEach(img => {
    img.src = logo;
  });
  const preview = $('setLogoPreview');
  if (preview && !currentStagedLogo) preview.src = logo;

  // 4. Update Notice Board
  const noticeEl = $('dailyNoticeText');
  if (noticeEl && notice) {
    noticeEl.textContent = notice;
  }

  // 5. Update Referral Bonus Displays
  const bonusRate = $('refBonusRateBadge');
  if (bonusRate) {
    const bonusSpan = bonusRate.querySelector('span');
    if (bonusSpan) {
      bonusSpan.textContent = `বোনাস: ৳${referralBonus} / রেফার`;
    } else {
      bonusRate.textContent = `বোনাস: ৳${referralBonus} / রেফার`;
    }
  }

  // 6. Update WhatsApp Helpline (ONLY helpPhone connects to WhatsApp) & Withdraw Payment Numbers (no WhatsApp link)
  window.payworkHelplineNumber = helpPhone || '01602617335';
  window.payworkWithdrawPhone = withdrawNumbers[0] ? withdrawNumbers[0].number : '01602617335';
  if ($('helpPagePhoneDisplay')) $('helpPagePhoneDisplay').textContent = window.payworkHelplineNumber;
  if ($('helpPageWhatsAppBtn')) {
    const clean = window.payworkHelplineNumber.replace(/[^0-9]/g, '');
    $('helpPageWhatsAppBtn').href = `https://wa.me/88${clean}`;
  }
  if ($('withdrawWaNumDisplay')) $('withdrawWaNumDisplay').textContent = window.payworkHelplineNumber;
  if ($('depositWaNumDisplay')) $('depositWaNumDisplay').textContent = window.payworkHelplineNumber;
  renderWithdrawModalOfficialNumbers(withdrawNumbers);

  // 7. Update Footer Texts
  if ($('footerMainText')) $('footerMainText').textContent = footerMainText;
  if ($('footerSubText')) $('footerSubText').textContent = footerSubText;

  // 8. Update Inputs in Settings Pane if not actively focused
  if ($('setSiteName') && document.activeElement !== $('setSiteName')) $('setSiteName').value = siteName;
  if ($('setSiteTagline') && document.activeElement !== $('setSiteTagline')) $('setSiteTagline').value = siteTagline;
  if ($('setDailyLimit') && document.activeElement !== $('setDailyLimit')) $('setDailyLimit').value = dailyLimit;
  if ($('setReferralBonus') && document.activeElement !== $('setReferralBonus')) $('setReferralBonus').value = referralBonus;
  if ($('setHelpPhone') && document.activeElement !== $('setHelpPhone')) $('setHelpPhone').value = helpPhone;
  const wdListEl = $('setWithdrawNumbersList');
  if (wdListEl && (!document.activeElement || !wdListEl.contains(document.activeElement))) {
    renderSettingWithdrawNumbersList(withdrawNumbers);
  }
  if ($('setNoticeText') && document.activeElement !== $('setNoticeText')) $('setNoticeText').value = notice || '';
  if ($('setFooterMainText') && document.activeElement !== $('setFooterMainText')) $('setFooterMainText').value = footerMainText;
  if ($('setFooterSubText') && document.activeElement !== $('setFooterSubText')) $('setFooterSubText').value = footerSubText;
}

function listenToPlatformSettings() {
  try {
    db.collection('settings').doc('general').onSnapshot(doc => {
      if (doc && doc.exists) {
        applyPlatformSettings(doc.data());
      }
    }, err => {
      console.warn('Settings snapshot listener note:', err);
    });
  } catch (err) {
    console.warn('Could not attach settings listener:', err);
  }
}

// =========================================================
// 10. INITIALIZATION
// =========================================================
window.addEventListener('DOMContentLoaded', () => {
  // Wipe all old/stale caches so only 100% current live data is used
  try {
    localStorage.removeItem('paywork_user_cache');
    sessionStorage.removeItem('paywork_posts_cache');
  } catch (e) {}

  applyPlatformSettings(defaultPlatformSettings);
  applyReferralFromUrl();
  listenToPlatformSettings();
});

// =========================================================
// 11. TIKTOK ID BUY & SELL MARKETPLACE + ADMIN MODERATION
// =========================================================
let marketListingsCache = [];
let marketOrdersCache = [];
let adminMarketOrdersCache = [];
let currentMarketplaceTab = 'buy';
let currentMarketCategory = 'all';
let adminMarketMode = 'listings';
let adminMarketListingFilter = 'all';
let adminMarketOrderFilter = 'all';

function setMarketplaceTab(tab) {
  currentMarketplaceTab = ['buy', 'sell', 'my'].includes(tab) ? tab : 'buy';
  if ($('marketTabBuy')) $('marketTabBuy').classList.toggle('active', currentMarketplaceTab === 'buy');
  if ($('marketTabSell')) $('marketTabSell').classList.toggle('active', currentMarketplaceTab === 'sell');
  if ($('marketTabMy')) $('marketTabMy').classList.toggle('active', currentMarketplaceTab === 'my');

  if ($('marketBuyPane')) $('marketBuyPane').classList.toggle('hidden', currentMarketplaceTab !== 'buy');
  if ($('marketSellPane')) $('marketSellPane').classList.toggle('hidden', currentMarketplaceTab !== 'sell');
  if ($('marketMyPane')) $('marketMyPane').classList.toggle('hidden', currentMarketplaceTab !== 'my');

  if (currentMarketplaceTab === 'my') {
    renderMyMarketplaceDeals();
  }
}

function setMarketCategoryFilter(cat, btnEl) {
  currentMarketCategory = cat || 'all';
  document.querySelectorAll('#marketCategoryFilters .admin-filter-pill').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderMarketplaceListings();
}

async function refreshMarketplaceData(showNotify = true) {
  if (!currentFirebaseUser) return;
  if (showNotify) showToast('মার্কেটপ্লেস আপডেট করা হচ্ছে...', 'info');

  try {
    const [listingsSnap, myOrdersSnap] = await Promise.all([
      db.collection('tiktok_listings').orderBy('createdAt', 'desc').limit(150).get(),
      db.collection('marketplace_orders').where('buyerUid', '==', currentFirebaseUser.uid).get()
    ]);

    marketListingsCache = [];
    listingsSnap.forEach(doc => marketListingsCache.push({ id: doc.id, ...doc.data() }));

    marketOrdersCache = [];
    myOrdersSnap.forEach(doc => marketOrdersCache.push({ id: doc.id, ...doc.data() }));
    marketOrdersCache.sort((a, b) => {
      const ta = a.createdAt && a.createdAt.seconds ? a.createdAt.seconds : 0;
      const tb = b.createdAt && b.createdAt.seconds ? b.createdAt.seconds : 0;
      return tb - ta;
    });

    renderMarketplaceListings();
    renderMyMarketplaceDeals();
  } catch (err) {
    console.error('Marketplace fetch error:', err);
    const grid = $('marketListingsGrid');
    if (grid) {
      grid.innerHTML = `<p class="empty-text" style="color:var(--danger); grid-column:1/-1;">মার্কেটপ্লেস লোড করতে সমস্যা: ${escapeHtml(err.message)}</p>`;
    }
  }
}

function renderMarketplaceListings() {
  const grid = $('marketListingsGrid');
  if (!grid) return;

  const approvedList = marketListingsCache.filter(l => (l.status || 'pending') === 'approved');
  if ($('marketBuyCountBadge')) $('marketBuyCountBadge').textContent = bn(approvedList.length);

  const query = ($('marketSearchInput') ? $('marketSearchInput').value : '').toLowerCase().trim();
  let filtered = approvedList;

  if (currentMarketCategory !== 'all') {
    filtered = filtered.filter(l => (l.category || '') === currentMarketCategory);
  }
  if (query) {
    filtered = filtered.filter(l =>
      (l.handle && l.handle.toLowerCase().includes(query)) ||
      (l.category && l.category.toLowerCase().includes(query)) ||
      (l.followers && String(l.followers).toLowerCase().includes(query)) ||
      (l.description && l.description.toLowerCase().includes(query))
    );
  }

  if (!filtered.length) {
    grid.innerHTML = `
      <div class="profiles-empty-state market-empty-state">
        <div class="market-empty-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>
          </svg>
        </div>
        <p class="profiles-empty-title">এই মুহূর্তে কোনো বিক্রয়যোগ্য আইডি পাওয়া যায়নি</p>
        <span class="profiles-empty-sub">আপনার নিজের কোনো TikTok আইডি বিক্রি করতে চাইলে "বিক্রি করুন" ট্যাবে গিয়ে পোস্ট করুন।</span>
        <button type="button" class="btn-primary market-empty-cta" onclick="setMarketplaceTab('sell')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
          <span>আইডি বিক্রি করুন</span>
        </button>
      </div>
    `;
    return;
  }

  const myUid = currentFirebaseUser ? currentFirebaseUser.uid : '';
  const shopSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>`;
  const tiktokSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .57.04.84.11V11.3a6.37 6.37 0 0 0-.84-.06A6.34 6.34 0 0 0 3 17.58a6.34 6.34 0 0 0 10.82 4.47 6.27 6.27 0 0 0 1.87-4.47V8.6a8.27 8.27 0 0 0 4.9 1.58V6.73a4.83 4.83 0 0 1-1-.04z"/></svg>`;

  grid.innerHTML = filtered.map(l => {
    const isMine = l.sellerUid === myUid;
    return `
      <div class="market-card">
        <div class="market-card-top">
          <div class="market-card-id-wrap">
            <div class="profile-tiktok-badge">${tiktokSvg}</div>
            <div>
              <a class="market-handle-link" href="https://www.tiktok.com/@${encodeURIComponent(l.handle)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(l.handle)}</a>
              <span class="market-seller-sub">বিক্রেতা: ${escapeHtml(l.sellerName || 'সদস্য')}</span>
            </div>
          </div>
          <span class="market-cat-pill">${escapeHtml(l.category || 'অন্যান্য')}</span>
        </div>

        <div class="market-specs-row">
          <div class="market-spec-item">
            <span class="market-spec-label">ফলোয়ার</span>
            <strong class="market-spec-val">${escapeHtml(l.followers || '—')}</strong>
          </div>
          <div class="market-spec-item">
            <span class="market-spec-label">অ্যাকাউন্ট ধরন</span>
            <strong class="market-spec-val">${escapeHtml(l.region || 'অর্গানিক')}</strong>
          </div>
        </div>

        ${l.description ? `<p class="market-card-desc">${escapeHtml(l.description)}</p>` : ''}

        <div class="market-card-footer">
          <div class="market-price-box">
            <span class="market-price-label">মূল্য</span>
            <strong class="market-price-val">৳${bn(l.price || 0)}</strong>
          </div>
          ${isMine
            ? `<button type="button" class="btn-market-buy btn-market-own" disabled>আপনার লিস্টিং</button>`
            : `<button type="button" class="btn-market-buy" onclick="openBuyIdModal('${l.id}')">${shopSvg}<span>কিনুন (Buy)</span></button>`
          }
        </div>
      </div>
    `;
  }).join('');
}

function getListingStatusMeta(status) {
  if (status === 'approved') return { cls: 'wd-paid', label: 'লাইভ আছে' };
  if (status === 'sold') return { cls: 'wd-paid', label: 'বিক্রিত' };
  if (status === 'rejected') return { cls: 'wd-rejected', label: 'বাতিল' };
  return { cls: 'wd-pending', label: 'অপেক্ষমাণ' };
}

function getOrderStatusMeta(status) {
  if (status === 'completed') return { cls: 'wd-paid', label: 'সম্পন্ন' };
  if (status === 'rejected') return { cls: 'wd-rejected', label: 'বাতিল' };
  return { cls: 'wd-pending', label: 'যাচাই চলছে' };
}

function renderMyMarketplaceDeals() {
  const myUid = currentFirebaseUser ? currentFirebaseUser.uid : '';
  const myListings = marketListingsCache.filter(l => l.sellerUid === myUid);

  if ($('marketMyCountBadge')) {
    $('marketMyCountBadge').textContent = bn(myListings.length + marketOrdersCache.length);
  }

  const listingsEl = $('myMarketListingsList');
  if (listingsEl) {
    if (!myListings.length) {
      listingsEl.innerHTML = '<p class="empty-text">আপনি এখনো কোনো TikTok আইডি বিক্রির জন্য পোস্ট করেননি।</p>';
    } else {
      listingsEl.innerHTML = myListings.map(l => {
        const st = getListingStatusMeta(l.status || 'pending');
        const canCancel = (l.status || 'pending') === 'pending' || l.status === 'approved';
        return `
          <div class="market-my-item">
            <div class="market-my-left">
              <strong>@${escapeHtml(l.handle)} (${escapeHtml(l.followers || '—')})</strong>
              <span>মূল্য: ৳${bn(l.price || 0)} · ${escapeHtml(l.category || 'অন্যান্য')} · ${formatDate(l.createdAt)}</span>
            </div>
            <div class="market-my-right">
              <span class="wd-status-badge ${st.cls}">${st.label}</span>
              ${canCancel ? `<button type="button" class="admin-action-btn btn-del-post" onclick="cancelMyListing('${l.id}')">মুছুন</button>` : ''}
            </div>
          </div>
        `;
      }).join('');
    }
  }

  const ordersEl = $('myMarketOrdersList');
  if (ordersEl) {
    if (!marketOrdersCache.length) {
      ordersEl.innerHTML = '<p class="empty-text">আপনি এখনো কোনো TikTok আইডি অর্ডার করেননি।</p>';
    } else {
      ordersEl.innerHTML = marketOrdersCache.map(o => {
        const st = getOrderStatusMeta(o.status || 'pending');
        const payLabel = o.paymentType === 'wallet' ? 'ওয়ালেট পেইড' : 'সরাসরি ডিল';
        return `
          <div class="market-my-item">
            <div class="market-my-left">
              <strong>@${escapeHtml(o.handle || '—')}</strong>
              <span>৳${bn(o.price || 0)} · ${payLabel} · ${formatDate(o.createdAt)}</span>
            </div>
            <div class="market-my-right">
              <span class="wd-status-badge ${st.cls}">${st.label}</span>
            </div>
          </div>
        `;
      }).join('');
    }
  }
}

async function submitSellListing() {
  if (!currentFirebaseUser || !currentUserData) {
    showToast('আইডি বিক্রি করতে আগে লগইন করুন।', 'error');
    return;
  }

  const handle = ($('sellHandle') ? $('sellHandle').value : '').trim().replace(/^@/, '');
  const followers = ($('sellFollowers') ? $('sellFollowers').value : '').trim();
  const category = $('sellCategory') ? $('sellCategory').value : 'বিনোদন';
  const price = parseFloat($('sellPrice') ? $('sellPrice').value : 0);
  const phone = ($('sellPhone') ? $('sellPhone').value : '').trim();
  const region = $('sellRegion') ? $('sellRegion').value : 'বাংলাদেশ অর্গানিক';
  const description = ($('sellDescription') ? $('sellDescription').value : '').trim();

  if (!/^[A-Za-z0-9._]{2,24}$/.test(handle)) {
    showToast('সঠিক TikTok ইউজারনেম লিখুন (যেমন: user123)', 'error');
    return;
  }
  if (!followers) {
    showToast('অনুগ্রহ করে ফলোয়ার সংখ্যা লিখুন (যেমন: 10K)।', 'error');
    return;
  }
  if (isNaN(price) || price < 50) {
    showToast('সর্বনিম্ন বিক্রয় মূল্য ৫০ টাকা।', 'error');
    return;
  }
  if (!/^01[3-9]\d{8}$/.test(phone)) {
    showToast('সঠিক ১১ ডিজিটের মোবাইল / WhatsApp নম্বর দিন।', 'error');
    return;
  }

  const btn = $('sellSubmitBtn');
  if (btn) btn.disabled = true;

  try {
    await db.collection('tiktok_listings').add({
      handle,
      followers,
      category,
      price,
      sellerPhone: phone,
      region,
      description,
      sellerUid: currentFirebaseUser.uid,
      sellerName: currentUserData.name || currentFirebaseUser.displayName || 'Member',
      sellerEmail: currentUserData.email || currentFirebaseUser.email || '',
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    if ($('sellHandle')) $('sellHandle').value = '';
    if ($('sellFollowers')) $('sellFollowers').value = '';
    if ($('sellPrice')) $('sellPrice').value = '';
    if ($('sellDescription')) $('sellDescription').value = '';

    showToast('বিক্রির পোস্ট জমা হয়েছে! অ্যাডমিন অনুমোদন দিলে মার্কেটপ্লেসে লাইভ হবে।', 'success');
    await refreshMarketplaceData(false);
    setMarketplaceTab('my');
  } catch (err) {
    console.error('Submit listing error:', err);
    showToast('পোস্ট জমা দিতে সমস্যা হয়েছে: ' + err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function cancelMyListing(listingId) {
  if (!confirm('আপনি কি নিশ্চিত যে এই বিক্রয় লিস্টিংটি মুছে ফেলতে চান?')) return;
  try {
    await db.collection('tiktok_listings').doc(listingId).delete();
    showToast('লিস্টিং মুছে ফেলা হয়েছে।', 'success');
    await refreshMarketplaceData(false);
  } catch (err) {
    console.error('Cancel listing error:', err);
    showToast('মুছে ফেলতে সমস্যা: ' + err.message, 'error');
  }
}

function openBuyIdModal(listingId) {
  if (!currentFirebaseUser || !currentUserData) {
    showToast('কিনতে আগে লগইন করুন।', 'error');
    return;
  }
  const listing = marketListingsCache.find(l => l.id === listingId);
  if (!listing) return;

  const totalBal = currentUserData.balance !== undefined ? currentUserData.balance : (currentUserData.referralBalance || 0);
  if ($('buyListingId')) $('buyListingId').value = listing.id;
  if ($('buyModalHandle')) $('buyModalHandle').textContent = '@' + listing.handle;
  if ($('buyModalCategory')) $('buyModalCategory').textContent = listing.category || 'অন্যান্য';
  if ($('buyModalFollowers')) $('buyModalFollowers').textContent = listing.followers || '—';
  if ($('buyModalSeller')) $('buyModalSeller').textContent = listing.sellerName || 'সদস্য';
  if ($('buyModalPrice')) $('buyModalPrice').textContent = `৳${bn(listing.price || 0)}`;
  if ($('buyModalWalletBal')) $('buyModalWalletBal').textContent = `৳${bn(totalBal)}`;
  if ($('buyContactPhone') && !($('buyContactPhone').value) && currentUserData.phone && currentUserData.phone !== '01XXXXXXXXX') {
    $('buyContactPhone').value = currentUserData.phone;
  }
  if ($('buyOrderNote')) $('buyOrderNote').value = '';

  const defaultType = totalBal >= Number(listing.price || 0) ? 'wallet' : 'manual';
  const targetBtn = document.querySelector(`#buyPaymentSelector .method-choice-btn[data-paytype="${defaultType}"]`);
  selectBuyPaymentType(defaultType, targetBtn);

  const modal = $('buyIdModal');
  if (modal) {
    modal.classList.remove('hidden');
    try { history.pushState({ modal: 'buyId' }, '', '#buy'); } catch (e) {}
  }
}

function closeBuyIdModal() {
  const modal = $('buyIdModal');
  if (modal) modal.classList.add('hidden');
}

function selectBuyPaymentType(type, btn) {
  const hiddenInput = $('buyPaymentType');
  if (hiddenInput) hiddenInput.value = type;
  document.querySelectorAll('#buyPaymentSelector .method-choice-btn').forEach(el => {
    el.classList.toggle('active', el === btn || el.getAttribute('data-paytype') === type);
  });

  const listingId = $('buyListingId') ? $('buyListingId').value : '';
  const listing = marketListingsCache.find(l => l.id === listingId);
  const price = listing ? Number(listing.price || 0) : 0;
  const totalBal = currentUserData ? (currentUserData.balance !== undefined ? currentUserData.balance : (currentUserData.referralBalance || 0)) : 0;
  const warnEl = $('buyWalletWarning');

  if (warnEl) {
    if (type === 'wallet' && totalBal < price) {
      warnEl.classList.remove('hidden');
      warnEl.innerHTML = `ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই (প্রয়োজন ৳${bn(price)}, আছে ৳${bn(totalBal)})। আগে <a href="javascript:void(0)" onclick="closeBuyIdModal(); openDepositModal();" style="color:#0b2d6b; font-weight:700; text-decoration:underline;">ডিপোজিট করুন</a> অথবা "সরাসরি অ্যাডমিন ডিল" বেছে নিন।`;
    } else if (type === 'manual') {
      warnEl.classList.remove('hidden');
      warnEl.textContent = 'অর্ডার পাঠালে অ্যাডমিন আপনার নম্বরে যোগাযোগ করে পেমেন্ট ও আইডি হস্তান্তর সম্পন্ন করে দেবেন।';
    } else {
      warnEl.classList.add('hidden');
    }
  }
}

async function submitBuyOrder() {
  if (!currentFirebaseUser || !currentUserData) return;
  const listingId = $('buyListingId') ? $('buyListingId').value : '';
  const listing = marketListingsCache.find(l => l.id === listingId);
  if (!listing) {
    showToast('লিস্টিংটি পাওয়া যায়নি।', 'error');
    return;
  }

  const paymentType = $('buyPaymentType') ? $('buyPaymentType').value : 'wallet';
  const contactPhone = ($('buyContactPhone') ? $('buyContactPhone').value : '').trim();
  const note = ($('buyOrderNote') ? $('buyOrderNote').value : '').trim();
  const price = Number(listing.price || 0);
  const totalBal = currentUserData.balance !== undefined ? currentUserData.balance : (currentUserData.referralBalance || 0);

  if (!/^01[3-9]\d{8}$/.test(contactPhone)) {
    showToast('সঠিক ১১ ডিজিটের যোগাযোগ নম্বর দিন।', 'error');
    return;
  }
  if (paymentType === 'wallet' && totalBal < price) {
    showToast(`ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই। প্রয়োজন ৳${bn(price)}`, 'error');
    return;
  }

  const btn = $('confirmBuyOrderBtn');
  if (btn) btn.disabled = true;

  try {
    await db.collection('marketplace_orders').add({
      listingId: listing.id,
      handle: listing.handle,
      followers: listing.followers || '',
      price: price,
      sellerUid: listing.sellerUid || '',
      sellerName: listing.sellerName || '',
      sellerPhone: listing.sellerPhone || '',
      buyerUid: currentFirebaseUser.uid,
      buyerName: currentUserData.name || currentFirebaseUser.displayName || 'Member',
      buyerEmail: currentUserData.email || currentFirebaseUser.email || '',
      buyerPhone: contactPhone,
      paymentType: paymentType,
      note: note,
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    if (paymentType === 'wallet') {
      const newBal = Math.max(0, totalBal - price);
      currentUserData.balance = newBal;
      currentUserData.referralBalance = Math.max(0, (currentUserData.referralBalance || 0) - price);
      await db.collection('users').doc(currentFirebaseUser.uid).update({
        balance: newBal,
        referralBalance: currentUserData.referralBalance
      }).catch(console.warn);
      renderStats();
    }

    closeBuyIdModal();
    showToast('ক্রয় অর্ডার সফলভাবে পাঠানো হয়েছে! অ্যাডমিন যাচাই করে শীঘ্রই হস্তান্তর করবেন।', 'success');
    await refreshMarketplaceData(false);
    setMarketplaceTab('my');
  } catch (err) {
    console.error('Submit buy order error:', err);
    showToast('অর্ডার পাঠাতে সমস্যা হয়েছে: ' + err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- Admin Console: Buy & Sell Moderation ----------
function switchAdminMarketMode(mode) {
  adminMarketMode = mode === 'orders' ? 'orders' : 'listings';
  if ($('adminMarketTabListings')) $('adminMarketTabListings').classList.toggle('active', adminMarketMode === 'listings');
  if ($('adminMarketTabOrders')) $('adminMarketTabOrders').classList.toggle('active', adminMarketMode === 'orders');
  if ($('adminMarketListingsPane')) $('adminMarketListingsPane').classList.toggle('hidden', adminMarketMode !== 'listings');
  if ($('adminMarketOrdersPane')) $('adminMarketOrdersPane').classList.toggle('hidden', adminMarketMode !== 'orders');

  if ($('adminMarketSectionTitle')) {
    $('adminMarketSectionTitle').textContent = adminMarketMode === 'listings'
      ? 'TikTok আইডি বিক্রয় লিস্টিং'
      : 'TikTok আইডি ক্রয় অর্ডার';
  }
  if ($('adminMarketSectionDesc')) {
    $('adminMarketSectionDesc').textContent = adminMarketMode === 'listings'
      ? 'সদস্যদের বিক্রির পোস্ট যাচাই করে মার্কেটপ্লেসে লাইভ বা বাতিল করুন'
      : 'ক্রেতার অর্ডার যাচাই করে ডেলিভারি সম্পন্ন বা বাতিল করুন';
  }
}

function setAdminMarketListingFilter(filter, btnEl) {
  adminMarketListingFilter = filter;
  document.querySelectorAll('#adminMarketListingFilters .admin-filter-pill').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderAdminMarketListings();
}

function setAdminMarketOrderFilter(filter, btnEl) {
  adminMarketOrderFilter = filter;
  document.querySelectorAll('#adminMarketOrderFilters .admin-filter-pill').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderAdminMarketOrders();
}

async function loadMarketplaceDataForAdmin() {
  const listingsBody = $('adminMarketListingsBody');
  const ordersBody = $('adminMarketOrdersBody');

  try {
    const [listingsSnap, ordersSnap] = await Promise.all([
      db.collection('tiktok_listings').orderBy('createdAt', 'desc').limit(200).get(),
      db.collection('marketplace_orders').orderBy('createdAt', 'desc').limit(200).get()
    ]);

    marketListingsCache = [];
    listingsSnap.forEach(doc => marketListingsCache.push({ id: doc.id, ...doc.data() }));

    adminMarketOrdersCache = [];
    ordersSnap.forEach(doc => adminMarketOrdersCache.push({ id: doc.id, ...doc.data() }));

    renderAdminMarketListings();
    renderAdminMarketOrders();
    renderAdminOverview();
  } catch (err) {
    console.error('Admin marketplace load error:', err);
    if (listingsBody) {
      listingsBody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--danger); padding:20px;">মার্কেটপ্লেস লোড করতে সমস্যা: ${escapeHtml(err.message)}</td></tr>`;
    }
    if (ordersBody) {
      ordersBody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--danger); padding:20px;">অর্ডার লোড করতে সমস্যা: ${escapeHtml(err.message)}</td></tr>`;
    }
  }
}

function renderAdminMarketListings() {
  const body = $('adminMarketListingsBody');
  const badge = $('adminMarketListingCountBadge');
  if (!body) return;

  let list = marketListingsCache;
  if (adminMarketListingFilter !== 'all') {
    list = list.filter(l => (l.status || 'pending') === adminMarketListingFilter);
  }
  if (badge) badge.textContent = `মোট লিস্টিং: ${bn(list.length)}`;

  if (!list.length) {
    body.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 24px; color:var(--text-muted);">কোনো বিক্রয় লিস্টিং পাওয়া যায়নি।</td></tr>';
    return;
  }

  const canManage = currentUserData && isAdminRole(currentUserData.role);
  const delIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';

  body.innerHTML = list.map(l => {
    const status = l.status || 'pending';
    const st = getListingStatusMeta(status);
    let actionsHtml = '<span style="color:var(--text-muted); font-size:11px;">অনুমতি নেই</span>';

    if (canManage && status === 'pending') {
      actionsHtml = `
        <div class="wd-action-group">
          <button class="admin-action-btn btn-wd-pay" onclick="updateListingStatus('${l.id}', 'approved')">✓ লাইভ করুন</button>
          <button class="admin-action-btn btn-del-post" onclick="updateListingStatus('${l.id}', 'rejected')">✕ বাতিল</button>
          <button class="admin-action-btn btn-del-post wd-del-btn" onclick="deleteListingByAdmin('${l.id}')" style="display:inline-flex; align-items:center; gap:4px;">${delIcon}<span>মুছুন</span></button>
        </div>
      `;
    } else if (canManage && status === 'approved') {
      actionsHtml = `
        <div class="wd-action-group">
          <button class="admin-action-btn btn-edit-balance" onclick="updateListingStatus('${l.id}', 'sold')">✓ বিক্রিত</button>
          <button class="admin-action-btn btn-del-post wd-del-btn" onclick="deleteListingByAdmin('${l.id}')" style="display:inline-flex; align-items:center; gap:4px;">${delIcon}<span>মুছুন</span></button>
        </div>
      `;
    } else if (canManage) {
      actionsHtml = `<button class="admin-action-btn btn-del-post wd-del-btn" onclick="deleteListingByAdmin('${l.id}')" style="display:inline-flex; align-items:center; gap:4px;">${delIcon}<span>মুছুন</span></button>`;
    }

    return `
      <tr>
        <td data-label="বিক্রেতা">
          <div class="admin-cell-val">
            <strong>${escapeHtml(l.sellerName || 'Member')}</strong>
            <small style="display:block; color:var(--text-muted)">${escapeHtml(l.sellerPhone || '—')}</small>
          </div>
        </td>
        <td data-label="TikTok আইডি">
          <div class="admin-cell-val">
            <a class="profile-link" href="https://www.tiktok.com/@${encodeURIComponent(l.handle)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(l.handle)}</a>
            <small style="display:block; color:var(--text-muted)">ফলোয়ার: ${escapeHtml(l.followers || '—')} · ${escapeHtml(l.category || 'অন্যান্য')}</small>
          </div>
        </td>
        <td data-label="মূল্য"><strong style="color:var(--success); font-size:15px;">৳${bn(l.price || 0)}</strong></td>
        <td data-label="তারিখ" class="admin-td-nowrap">${formatDate(l.createdAt)}</td>
        <td data-label="অবস্থা"><span class="wd-status-badge ${st.cls}">${st.label}</span></td>
        <td data-label="একশন" class="admin-td-actions">${actionsHtml}</td>
      </tr>
    `;
  }).join('');
}

function renderAdminMarketOrders() {
  const body = $('adminMarketOrdersBody');
  const badge = $('adminMarketOrderCountBadge');
  if (!body) return;

  let list = adminMarketOrdersCache;
  if (adminMarketOrderFilter !== 'all') {
    list = list.filter(o => (o.status || 'pending') === adminMarketOrderFilter);
  }
  if (badge) badge.textContent = `মোট অর্ডার: ${bn(list.length)}`;

  if (!list.length) {
    body.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 24px; color:var(--text-muted);">কোনো ক্রয় অর্ডার পাওয়া যায়নি।</td></tr>';
    return;
  }

  const canManage = currentUserData && isAdminRole(currentUserData.role);
  const delIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';

  body.innerHTML = list.map(o => {
    const status = o.status || 'pending';
    const st = getOrderStatusMeta(status);
    const payLabel = o.paymentType === 'wallet' ? 'ওয়ালেট পেইড' : 'সরাসরি ডিল';
    let actionsHtml = '<span style="color:var(--text-muted); font-size:11px;">সম্পন্ন</span>';

    if (canManage && status === 'pending') {
      actionsHtml = `
        <div class="wd-action-group">
          <button class="admin-action-btn btn-wd-pay" onclick="updateMarketOrderStatus('${o.id}', 'completed')">✓ সম্পন্ন</button>
          <button class="admin-action-btn btn-del-post" onclick="updateMarketOrderStatus('${o.id}', 'rejected')">✕ বাতিল</button>
          <button class="admin-action-btn btn-del-post wd-del-btn" onclick="deleteMarketOrderByAdmin('${o.id}')" style="display:inline-flex; align-items:center; gap:4px;">${delIcon}<span>মুছুন</span></button>
        </div>
      `;
    } else if (canManage) {
      actionsHtml = `<button class="admin-action-btn btn-del-post wd-del-btn" onclick="deleteMarketOrderByAdmin('${o.id}')" style="display:inline-flex; align-items:center; gap:4px;">${delIcon}<span>মুছুন</span></button>`;
    }

    return `
      <tr>
        <td data-label="ক্রেতা">
          <div class="admin-cell-val">
            <strong>${escapeHtml(o.buyerName || 'Member')}</strong>
            <small style="display:block; color:var(--text-muted)">${escapeHtml(o.buyerPhone || '—')}</small>
          </div>
        </td>
        <td data-label="আইডি ও পেমেন্ট">
          <div class="admin-cell-val">
            <strong>@${escapeHtml(o.handle || '—')}</strong>
            <small style="display:block; color:var(--text-muted)">${payLabel} · বিক্রেতা: ${escapeHtml(o.sellerPhone || '—')}</small>
          </div>
        </td>
        <td data-label="মূল্য"><strong style="color:var(--primary); font-size:15px;">৳${bn(o.price || 0)}</strong></td>
        <td data-label="তারিখ" class="admin-td-nowrap">${formatDate(o.createdAt)}</td>
        <td data-label="অবস্থা"><span class="wd-status-badge ${st.cls}">${st.label}</span></td>
        <td data-label="একশন" class="admin-td-actions">${actionsHtml}</td>
      </tr>
    `;
  }).join('');
}

async function updateListingStatus(listingId, newStatus) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('লিস্টিং আপডেট করার অনুমতি আপনার নেই।');
    return;
  }
  try {
    await db.collection('tiktok_listings').doc(listingId).update({
      status: newStatus,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    showToast('লিস্টিং স্ট্যাটাস আপডেট হয়েছে!', 'success');
    await loadMarketplaceDataForAdmin();
  } catch (err) {
    console.error('Update listing status error:', err);
    showToast('আপডেট করতে সমস্যা: ' + err.message, 'error');
  }
}

async function deleteListingByAdmin(listingId) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('লিস্টিং মুছে ফেলার অনুমতি আপনার নেই।');
    return;
  }
  if (!confirm('আপনি কি নিশ্চিত যে এই বিক্রয় লিস্টিংটি স্থায়ীভাবে মুছে ফেলতে চান?')) return;
  try {
    await db.collection('tiktok_listings').doc(listingId).delete();
    showToast('লিস্টিং মুছে ফেলা হয়েছে!', 'success');
    await loadMarketplaceDataForAdmin();
  } catch (err) {
    console.error('Delete listing error:', err);
    showToast('মুছে ফেলতে সমস্যা: ' + err.message, 'error');
  }
}

async function updateMarketOrderStatus(orderId, newStatus) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('অর্ডার স্ট্যাটাস পরিবর্তন করার অনুমতি আপনার নেই।');
    return;
  }

  const msg = newStatus === 'completed'
    ? 'আপনি কি নিশ্চিত যে আইডি হস্তান্তর সম্পন্ন হয়েছে? (ওয়ালেট পেমেন্ট হলে বিক্রেতার ব্যালেন্সে টাকা যোগ হবে)'
    : 'আপনি কি অর্ডারটি বাতিল করতে চান? (ওয়ালেট পেমেন্ট হলে ক্রেতার ব্যালেন্সে টাকা ফেরত যাবে)';
  if (!confirm(msg)) return;

  try {
    const orderRef = db.collection('marketplace_orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      showToast('অর্ডারটি পাওয়া যায়নি।', 'error');
      return;
    }

    const orderData = orderSnap.data();
    if ((orderData.status || 'pending') !== 'pending') {
      showToast('এই অর্ডারটি ইতিমধ্যেই প্রক্রিয়াকৃত হয়েছে।', 'info');
      await loadMarketplaceDataForAdmin();
      return;
    }

    await orderRef.update({
      status: newStatus,
      processedAt: firebase.firestore.FieldValue.serverTimestamp(),
      processedBy: currentFirebaseUser ? currentFirebaseUser.email : 'admin'
    });

    const price = Number(orderData.price || 0);
    if (newStatus === 'completed') {
      if (orderData.listingId) {
        await db.collection('tiktok_listings').doc(orderData.listingId).update({ status: 'sold' }).catch(console.warn);
      }
      if (orderData.paymentType === 'wallet' && orderData.sellerUid && price > 0) {
        const sellerRef = db.collection('users').doc(orderData.sellerUid);
        const sellerSnap = await sellerRef.get();
        if (sellerSnap.exists) {
          const sData = sellerSnap.data();
          const curBal = sData.balance !== undefined ? sData.balance : (sData.referralBalance || 0);
          const updatedBal = curBal + price;
          await sellerRef.update({ balance: updatedBal, referralBalance: updatedBal });
        }
      }
    } else if (newStatus === 'rejected') {
      if (orderData.paymentType === 'wallet' && orderData.buyerUid && price > 0) {
        const buyerRef = db.collection('users').doc(orderData.buyerUid);
        const buyerSnap = await buyerRef.get();
        if (buyerSnap.exists) {
          const bData = buyerSnap.data();
          const curBal = bData.balance !== undefined ? bData.balance : (bData.referralBalance || 0);
          const restoredBal = curBal + price;
          await buyerRef.update({ balance: restoredBal, referralBalance: restoredBal });
        }
      }
    }

    showToast(newStatus === 'completed' ? 'অর্ডার সফলভাবে সম্পন্ন হয়েছে!' : 'অর্ডার বাতিল করা হয়েছে।', 'success');
    await refreshAllAdminData();
  } catch (err) {
    console.error('Update market order error:', err);
    showToast('অর্ডার আপডেট করতে সমস্যা: ' + err.message, 'error');
  }
}

async function deleteMarketOrderByAdmin(orderId) {
  if (!currentUserData || !isAdminRole(currentUserData.role)) {
    openPermissionDeniedModal('অর্ডার মুছে ফেলার অনুমতি আপনার নেই।');
    return;
  }
  if (!confirm('আপনি কি নিশ্চিত যে এই অর্ডারটি স্থায়ীভাবে মুছে ফেলতে চান?')) return;
  try {
    await db.collection('marketplace_orders').doc(orderId).delete();
    showToast('অর্ডারটি মুছে ফেলা হয়েছে!', 'success');
    await loadMarketplaceDataForAdmin();
  } catch (err) {
    console.error('Delete market order error:', err);
    showToast('মুছে ফেলতে সমস্যা: ' + err.message, 'error');
  }
}
