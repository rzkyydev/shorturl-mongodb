require("dotenv").config();
const crypto = require("crypto");
const path = require("path");
const express = require("express");
const mongoose = require("mongoose");

const { MONGO_URI, ADMIN_PASSWORD, ADMIN_PATH, BASE_URL, PORT = 3000 } = process.env;
if (!MONGO_URI || !ADMIN_PASSWORD || !/^[A-Za-z0-9_-]{8,64}$/.test(ADMIN_PATH || "")) {
  console.error("Set MONGO_URI, ADMIN_PASSWORD and ADMIN_PATH (8-64 chars: letters, digits, - or _) in .env");
  process.exit(1);
}

// The short code is the _id itself, so MongoDB guarantees uniqueness.
const Link = mongoose.model(
  "Link",
  new mongoose.Schema(
    {
      _id: String,
      url: { type: String, required: true },
      clicks: { type: Number, default: 0 },
    },
    { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
  )
);

const ID_RE = /^[A-Za-z0-9_-]{3,32}$/;
// The secret admin path can never be taken as an alias.
const RESERVED = new Set(["api", "index", "favicon", "robots", ADMIN_PATH.toLowerCase()]);
const ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomId = (n = 7) =>
  Array.from(crypto.randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join("");

const parseUrl = (v) => {
  try {
    const u = new URL(String(v || "").trim());
    return ["http:", "https:"].includes(u.protocol) ? u : null;
  } catch {
    return null;
  }
};

const safeEqual = (a, b) => {
  const A = Buffer.from(a), B = Buffer.from(b);
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

// Simple in-memory limiter: `max` requests per minute per IP.
const limiter = (max) => {
  const hits = new Map();
  setInterval(() => hits.forEach((h, ip) => h.reset < Date.now() && hits.delete(ip)), 60_000).unref();
  return (req, res, next) => {
    const now = Date.now();
    const h = hits.get(req.ip);
    if (!h || h.reset < now) hits.set(req.ip, { count: 1, reset: now + 60_000 });
    else if (++h.count > max) return res.status(429).json({ error: "Terlalu banyak permintaan. Coba lagi sebentar." });
    next();
  };
};
const createLimit = limiter(20);
const adminLimit = limiter(10);

// A wrong password answers 404, so the admin API looks like it does not exist.
const requireAdmin = (req, res, next) =>
  safeEqual(req.get("x-admin-key") || "", ADMIN_PASSWORD)
    ? next()
    : res.status(404).json({ error: "Password salah." });

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "10kb" }));
app.use(express.static(path.join(__dirname, "public")));

const origin = (req) => (BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");

// Public: create a short link
app.post("/api/links", createLimit, async (req, res) => {
  const target = parseUrl(req.body.url);
  if (!target) return res.status(400).json({ error: "Link tidak valid. Harus diawali http:// atau https://" });
  if (target.host === new URL(origin(req)).host)
    return res.status(400).json({ error: "Tidak bisa memendekkan link dari situs ini sendiri." });

  const custom = String(req.body.custom || "").trim();
  if (custom && (!ID_RE.test(custom) || RESERVED.has(custom.toLowerCase())))
    return res.status(400).json({ error: "Alias 3–32 karakter: huruf, angka, - atau _. Beberapa kata dicadangkan." });

  for (let i = 0; i < (custom ? 1 : 5); i++) {
    const id = custom || randomId();
    try {
      await Link.create({ _id: id, url: target.href });
      return res.status(201).json({ id, url: target.href, short: `${origin(req)}/${id}` });
    } catch (e) {
      if (e.code !== 11000) throw e;
      if (custom) return res.status(409).json({ error: "Alias itu sudah dipakai." });
    }
  }
  res.status(500).json({ error: "Gagal membuat kode unik. Coba lagi." });
});

// Admin: the page lives outside /public, so it is only served on the secret path.
const adminBase = `/${ADMIN_PATH}`;
app.get(adminBase, (_req, res) => {
  res.set("X-Robots-Tag", "noindex, nofollow");
  res.sendFile(path.join(__dirname, "private", "admin.html"));
});
app.get(`${adminBase}/links`, adminLimit, requireAdmin, async (_req, res) => {
  res.json(await Link.find().sort({ createdAt: -1 }).limit(200).lean());
});
app.delete(`${adminBase}/links/:id`, adminLimit, requireAdmin, async (req, res) => {
  const r = await Link.deleteOne({ _id: req.params.id });
  r.deletedCount ? res.json({ ok: true }) : res.status(404).json({ error: "Link tidak ditemukan." });
});

// Use 302 (not 301) so browsers do not cache it and every click is counted.
app.get("/:id", async (req, res, next) => {
  if (!ID_RE.test(req.params.id)) return next();
  const link = await Link.findByIdAndUpdate(req.params.id, { $inc: { clicks: 1 } }).lean();
  link ? res.redirect(302, link.url) : next();
});

app.use((_req, res) => res.status(404).sendFile(path.join(__dirname, "public", "index.html")));
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Terjadi kesalahan di server." });
});

mongoose.connect(MONGO_URI).then(() => {
  if (require.main === module) app.listen(PORT, () => console.log(`Running on http://localhost:${PORT}`));
}).catch((e) => { console.error(e); process.exit(1); });

module.exports = app;
