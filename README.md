# The-One — demo

O'quv markazi o'qituvchilar paneli (guruhlar, davomat, baholash, ko'chirish, lotereya, to'lovlar, ota-onalarga Telegram xabarlari) — **namoyish versiyasi**.

- Kirish: **demo / demo**
- Barcha ma'lumotlar **o'ylab topilgan**. Hech qanday server yoki baza yo'q: butun backend brauzer ichida ishlaydi (SQLite WebAssembly).
- Telegram xabarlari haqiqatda yuborilmaydi — faqat "yuborildi" deb ko'rsatiladi.
- Sahifa yangilansa, ma'lumotlar boshlang'ich holatiga qaytadi.

## Ishga tushirish

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/ — istalgan statik hostingga (Vercel, Netlify)
```

Vercel: repozitoriyni import qiling — sozlamalar `vercel.json` da, hech qanday Environment Variable kerak emas.
