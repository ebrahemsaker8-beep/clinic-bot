// بوت حجز العيادة — نسخة جافاسكريبت من clinic_bot.py (نفس المنطق والنصوص)
// يشتغل كعقدة Code في n8n (runOnceForEachItem) — المدخل حدث webhook من Cosend
// مقفول على رقم ابراهيم بس في وضع الاختبار

const CLINIC_NAME = "عيادة د. أحمد سوسة";
const ALLOWED_PHONE = "+201287689940";
const DAYS = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس"];
const WORK_SLOTS = ["4 مساءً", "4:30 مساءً", "5 مساءً", "5:30 مساءً",
                    "6 مساءً", "6:30 مساءً", "7 مساءً", "7:30 مساءً", "8 مساءً"];
const REMINDER_LEAD_MINUTES = 45;
// ترتيب getDay() في جافاسكريبت: الأحد=0 .. السبت=6
const WEEKDAY_NAMES_JS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const DAY_ALIASES = {"حد": "احد", "اتنين": "اثنين", "تلات": "ثلاثاء", "تلت": "ثلاثاء",
                     "اربع": "اربعاء", "جمعه": "جمعه"};
const AR_NUM_WORDS = {"واحد": "1", "اتنين": "2", "اثنين": "2", "تلات": "3", "تلت": "3",
                      "ثلاث": "3", "اربع": "4", "خمس": "5", "ست": "6", "سبع": "7",
                      "تمان": "8", "ثمان": "8"};
const YES_TOKENS = ["ايوه", "ايوا", "اه", "ايوة", "تمام", "ماشي", "صح", "اوك",
                    "مظبوط", "بالظبط", "yes", "ok", "tamam", "okey"];

function norm(s) {
  s = (s || "").trim().toLowerCase();
  s = s.replace(/أ/g, "ا").replace(/إ/g, "ا").replace(/آ/g, "ا")
       .replace(/ة/g, "ه").replace(/ى/g, "ي");
  return s.replace(/ال/g, "").replace(/ /g, "");
}

function isYes(s) {
  const n = norm(s);
  if (n === "لا" || n.startsWith("مش") || n.includes("غلط")) return false;
  return YES_TOKENS.some(k => n.includes(k));
}

function matchDay(answer) {
  const n = norm(answer);
  const now = new Date();
  if (n.includes("نهارده") || n.includes("نهاردا") || n === "يوم")
    return WEEKDAY_NAMES_JS[now.getDay()];
  if (n.includes("بكره"))
    return WEEKDAY_NAMES_JS[new Date(now.getTime() + 86400000).getDay()];
  for (const d of DAYS) if (n.includes(norm(d))) return d;
  for (const [alias, canon] of Object.entries(DAY_ALIASES))
    if (n.includes(alias)) {
      const d = DAYS.find(x => norm(x) === canon);
      if (d) return d;
    }
  return null;
}

function matchSlot(answer, free) {
  const n = norm(answer);
  for (const s of free)
    if (norm(s) === n || norm(s).replace(/مساء/g, "") === n.replace(/مساء/g, ""))
      return s;
  const digits = (answer.match(/\d/g) || []).join("");
  if (digits) for (const s of free) if (s.startsWith(digits)) return s;
  for (const [w, d] of Object.entries(AR_NUM_WORDS))
    if (n.includes(w)) {
      const s = free.find(x => x.startsWith(d));
      if (s) return s;
    }
  return null;
}

function confirmText(name, phone, day, slot) {
  return "أأكدلك الحجز:\n• الاسم: " + name + "\n• الموبايل: " + phone +
    "\n• اليوم: " + day + "\n• الميعاد: " + slot +
    "\n• التذكير: واتساب\nكله تمام؟ أيوه ولا لأ؟";
}

// الحالة لكل محادثة: {step, name, day, slot, tries}
function botStep(store, convId, text, phone) {
  store.conv[convId] = store.conv[convId] || {step: "new", tries: 0};
  let st = store.conv[convId];
  const replies = [];
  let booking = null;

  function bookedSlots(day) {
    return store.bookings.filter(b => b.day === day && b.status === "مؤكد").map(b => b.slot);
  }
  function freeSlots(day) {
    const taken = bookedSlots(day);
    return WORK_SLOTS.filter(s => !taken.includes(s));
  }
  function askSlot(day) {
    const free = freeSlots(day);
    const shown = free.length <= 6 ? free : free.slice(0, 6).concat(["وكام ميعاد تاني"]);
    replies.push("المواعيد الفاضية يوم " + day + ": " + shown.join("، ") + "\nتحب أنهي ميعاد؟");
    st.step = "slot";
  }

  if (st.step === "new" || st.step === "done") {
    store.conv[convId] = st = {step: "name", tries: 0};
    replies.push("أهلاً بيك في " + CLINIC_NAME + " 🏥\nالحجز هنا في دقيقة: هسألك على اسمك واليوم والميعاد، وأأكدلك الحجز.");
    replies.push("اسم حضرتك إيه؟");
    return {replies, booking};
  }

  if (st.step === "name") {
    const t = (text || "").trim();
    if (t.length >= 2) {
      st.name = t;
      st.step = "day"; st.tries = 0;
      replies.push("تحب تحجز في أنهي يوم؟ العيادة شغالة من السبت للخميس.");
    } else if (++st.tries >= 3) {
      st.name = "غير معروف";
      st.step = "day"; st.tries = 0;
      replies.push("تحب تحجز في أنهي يوم؟ العيادة شغالة من السبت للخميس.");
    } else {
      replies.push("معلش، ممكن تكتب الاسم تاني؟");
    }
    return {replies, booking};
  }

  if (st.step === "day") {
    const d = matchDay(text);
    if (d && DAYS.includes(d)) {
      st.day = d; st.tries = 0;
      askSlot(d);
    } else if (++st.tries >= 3) {
      st.day = DAYS[0]; st.tries = 0;
      askSlot(DAYS[0]);
    } else {
      replies.push("معلش، مفيش عيادة في اليوم ده. الأيام المتاحة: السبت للخميس.");
    }
    return {replies, booking};
  }

  if (st.step === "slot") {
    const free = freeSlots(st.day);
    const s = matchSlot(text, free);
    if (s) {
      st.slot = s; st.step = "confirm"; st.tries = 0;
      replies.push(confirmText(st.name, phone, st.day, st.slot));
    } else if (++st.tries >= 3) {
      st.slot = free[0] || WORK_SLOTS[0]; st.step = "confirm"; st.tries = 0;
      replies.push(confirmText(st.name, phone, st.day, st.slot));
    } else {
      replies.push("الميعاد ده مش متاح. اختار من المواعيد اللي فوق.");
    }
    return {replies, booking};
  }

  if (st.step === "confirm") {
    if (isYes(text)) {
      const ref = store.bookings.length + 1;
      booking = {ref, name: st.name, phone, channel: "whatsapp",
                 day: st.day, slot: st.slot, reminder: "whatsapp",
                 at: new Date().toISOString(), status: "مؤكد"};
      store.bookings.push(booking);
      replies.push("تم تأكيد حجزك ✅\nرقم الحجز: " + ref + "\n" + st.day + " الساعة " + st.slot +
        "\nوهنبعتلك رسالة هنا قبل الميعاد بـ " + REMINDER_LEAD_MINUTES +
        " دقيقة نطمنك، فخليك جاهز عشان تلحق ميعادك من غير ما تستنى.\nلو حصل تغيير كلمنا على نفس الرقم.");
      st.step = "done";
    } else {
      st.step = "fix";
      replies.push("تحب تعدل إيه؟ الاسم، اليوم، ولا الميعاد؟");
    }
    return {replies, booking};
  }

  if (st.step === "fix") {
    const n = norm(text);
    if (n.includes("اسم")) {
      st.step = "name"; st.tries = 0;
      replies.push("اسم حضرتك إيه؟");
    } else if (n.includes("يوم")) {
      st.step = "day"; st.tries = 0;
      replies.push("تحب تحجز في أنهي يوم؟ العيادة شغالة من السبت للخميس.");
    } else if (n.includes("ميعاد") || n.includes("وقت") || n.includes("ساعه")) {
      askSlot(st.day);
    } else {
      replies.push("معلش مفهمتش. تحب تعدل الاسم، اليوم، ولا الميعاد؟");
    }
    return {replies, booking};
  }

  return {replies, booking};
}



// ---------- غلاف Vercel Edge + Upstash Redis ----------
// Env: COSEND_KEY, WEBHOOK_SECRET, UPSTASH_URL, UPSTASH_TOKEN
// Vercel: Settings -> Environment Variables

const SEED_STORE = {conv: {"cnv_01M8GFNDH3RQDRCH98284TK59Y": {step: "name", tries: 0}},
  bookings: [{ref: 1, name: "ابراهيم حمدي", phone: "+201287689940", channel: "whatsapp",
              day: "الأحد", slot: "5 مساءً", reminder: "whatsapp", status: "مؤكد"}]};

export const config = { runtime: "edge" };

async function redis(...args) {
  const r = await fetch(process.env.UPSTASH_URL, {
    method: "POST",
    headers: {"Authorization": "Bearer " + process.env.UPSTASH_TOKEN,
              "Content-Type": "application/json"},
    body: JSON.stringify(args)
  });
  const j = await r.json();
  return j.result;
}

async function hmacHex(secret, msg) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret),
    {name: "HMAC", hash: "SHA-256"}, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, "0")).join("");
}

export default async function handler(request) {
  if (request.method !== "POST") return new Response("ok", {status: 200});
  const raw = await request.text();

  const sigHeader = request.headers.get("Cosend-Signature") || "";
  const parts = Object.fromEntries(sigHeader.split(",").map(p => p.split("=")));
  const t = parts.t, v1 = parts.v1;
  if (!t || !v1) return new Response("bad signature", {status: 401});
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return new Response("stale", {status: 401});
  const expected = await hmacHex(process.env.WEBHOOK_SECRET, t + "." + raw);
  if (expected !== v1) return new Response("bad signature", {status: 401});

  let payload;
  try { payload = JSON.parse(raw); } catch { return new Response("bad json", {status: 400}); }
  if (payload.object !== "event" || payload.type !== "message.received")
    return new Response("ignored", {status: 200});

  const seenKey = "seen:" + payload.id;
  if (await redis("GET", seenKey)) return new Response("dup", {status: 200});

  const msg = payload.data && payload.data.object;
  if (!msg || msg.direction !== "inbound") return new Response("ignored", {status: 200});
  const phone = msg.contact && msg.contact.phone;
  if (phone !== ALLOWED_PHONE) return new Response("not test contact", {status: 200});

  let text = "";
  if (msg.type === "text" && msg.content && msg.content.body) text = msg.content.body;
  else if (msg.transcript && msg.transcript.status === "ready" && msg.transcript.text) text = msg.transcript.text;

  if (!text && msg.type === "audio" && msg.id) {
    for (let i = 0; i < 5 && !text; i++) {
      await new Promise(r => setTimeout(r, 3000));
      try {
        const fresh = await fetch("https://api.cosend.app/v1/messages/" + msg.id, {
          headers: {"Authorization": "Bearer " + process.env.COSEND_KEY}
        }).then(r => r.json());
        if (fresh && fresh.transcript && fresh.transcript.status === "ready" && fresh.transcript.text)
          text = fresh.transcript.text;
        if (fresh && fresh.transcript && fresh.transcript.status === "failed") break;
      } catch (e) {}
    }
  }
  if (!text) return new Response("no text", {status: 200});
  await redis("SET", seenKey, "1", "EX", 86400);

  const convId = msg.conversation_id;
  const stored = await redis("GET", "store");
  const store = stored ? JSON.parse(stored) : JSON.parse(JSON.stringify(SEED_STORE));
  const out = botStep(store, convId, text, phone);
  await redis("SET", "store", JSON.stringify(store));

  for (let i = 0; i < out.replies.length; i++) {
    await fetch("https://api.cosend.app/v1/messages", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + process.env.COSEND_KEY,
        "Content-Type": "application/json",
        "Idempotency-Key": payload.id + "-" + i
      },
      body: JSON.stringify({conversation_id: convId, type: "text", text: {body: out.replies[i]}})
    });
  }
  return new Response("ok", {status: 200});
}
