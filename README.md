# PayWork — Work More, Earn More

**PayWork** হলো একটি আধুনিক, রেসপন্সিভ অনলাইন জব ও রেফারেল আর্নিং প্ল্যাটফর্ম। এটি Firebase Authentication এবং Cloud Firestore ক্লাউড ডেটাবেস দ্বারা পরিচালিত।

---

## 🔥 Firebase SDK কনফিগারেশন

ওয়েবসাইটে আপনার দেওয়া Firebase SDK কনফিগারেশন সংযুক্ত করা হয়েছে:
- **Project ID**: `paywork-3dff2`
- **Auth Domain**: `paywork-3dff2.firebaseapp.com`
- **Storage Bucket**: `paywork-3dff2.firebasestorage.app`

---

## 👑 এডমিন রোল ও এক্সেস কন্ট্রোল (Admin Access)

ওয়েবসাইটে রোল-বেসড অ্যাক্সেস কন্ট্রোল (RBAC) সংযুক্ত করা হয়েছে:

### ১. Super Admin (প্রধান নিয়ন্ত্রক):
- **Email**: `islamanuyar81@gmail.com`
- **UID**: `8n2cRcsE1PhrSMtyxAC8IHg7yhY2`
- **ক্ষমতা**: 
  - সম্পূর্ণ এডমিন কন্ট্রোল প্যানেল
  - সকল ব্যবহারকারীর তথ্য ও তালিকা দেখা
  - যেকোনো ব্যবহারকারীর ওয়ালেট ব্যালেন্স যোগ/কর্তন (Edit Balance) করা
  - পোস্ট ডিলিট ও সার্বিক প্ল্যাটফর্ম নিয়ন্ত্রণ

### ২. Manager Admin (ব্যবস্থাপক):
- **Manager Admin 1**: `anuyari85@gmail.com` (UID: `kDqOyNBoCITGIyMpAqpd0Tqh7Uc2`)
- **Manager Admin 2**: `muradexplore2012@gmail.com` (UID: `3Zuj1dYzQaS9TENwuqE7DUhQxY53`)
- **ক্ষমতা**: 
  - ম্যানেজার প্যানেল এক্সেস
  - জমা দেওয়া TikTok প্রোফাইল ও লিংক রিভিউ
  - পোস্ট অনুমোদন ও অনাকাঙ্ক্ষিত পোস্ট ডিলিট
  - সদস্যদের তালিকা মনিটরিং

> **নোট**: সাধারণ সদস্যরা লগইন করলে স্বাভাবিক ইউজার ড্যাশবোর্ড দেখতে পাবেন। কিন্তু উল্লেখিত ২টি এডমিন ইমেইল/ইউআইডি দিয়ে লগইন করলে সাইডবারে স্বয়ংক্রিয়ভাবে **👑 এডমিন প্যানেল** চালু হবে।

---

## 🚀 VS Code-এ Localhost এ রান করার পদ্ধতি

### পদ্ধতি ১: টার্মিনাল দিয়ে (Recommended)
1. **VS Code**-এ `PayWork` ফোল্ডার ওপেন করে টার্মিনাল খুলুন (`Ctrl + ~`)।
2. নিচের কমান্ডটি দিন:
   ```bash
   npm start
   ```
   *(অথবা `node server.js`)*
3. সাথে সাথে ব্রাউজারে **http://localhost:3000** ঠিকানায় ওয়েবসাইটটি ওপেন হয়ে যাবে!

### পদ্ধতি ২: F5 চেপে
- কীবোর্ডের **`F5`** চাপলেই VS Code সার্ভার চালু করে ব্রাউজার ওপেন করবে।

### পদ্ধতি ৩: Live Server এক্সটেনশন
- `index.html` ফাইলে রাইট-ক্লিক করে **"Open with Live Server"**-এ ক্লিক করুন।

---

## 🛡️ Firebase Security Rules (প্রয়োজনীয় সেটিংস)

আপনার Firebase Console-এর Firestore Database Rules-এ গিয়ে নিশ্চিত করুন যে রিড ও রাইট পারমিশন চালু আছে। ডেভেলপমেন্ট ও টেস্টের জন্য নিচের রুলসটি ব্যবহার করতে পারেন:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

---

## 📁 ফাইল বিবরণী
- [index.html](file:///d:/Murad%20Rahman/Project/PayWork/index.html) — Firebase SDK ও এডমিন প্যানেল সংযুক্ত মূল পেজ
- [css/style.css](file:///d:/Murad%20Rahman/Project/PayWork/css/style.css) — এডমিন টেবিল, মডাল ও রেসপন্সিভ ডিজাইন
- [js/app.js](file:///d:/Murad%20Rahman/Project/PayWork/js/app.js) — Firebase Auth, Firestore রিয়েল-টাইম সিঙ্ক ও এডমিন লজিক
- [assets/logo.png](file:///d:/Murad%20Rahman/Project/PayWork/assets/logo.png) — PayWork অফিশিয়াল লোগো
- [server.js](file:///d:/Murad%20Rahman/Project/PayWork/server.js) — লোকালহোস্ট ওয়েব সার্ভার
- [package.json](file:///d:/Murad%20Rahman/Project/PayWork/package.json) — রান স্ক্রিপ্ট
