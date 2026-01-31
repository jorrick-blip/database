import express from "express";
import multer from "multer";
import { parse } from "csv-parse";
import fs from "fs";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const upload = multer({ dest: "uploads/" });

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// --- Simple login (change later to real auth) ---
const ADMIN_USER = "admin";
const ADMIN_PASS = "admin123"; // change this

// --- Database ---
const db = new Database("ryan_investment.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT,
    phone TEXT,
    email TEXT,
    country TEXT DEFAULT 'Dubai, UAE',
    company TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(full_name);
  CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(phone);
  CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);
`);

// --- Health ---
app.get("/api/health", (req, res) => res.json({ ok: true, app: "Ryan Investment Database" }));

// --- Login ---
app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    return res.json({ ok: true });
  }
  return res.status(401).json({ ok: false, message: "Invalid credentials" });
});

// --- List + search contacts ---
app.get("/api/contacts", (req, res) => {
  const q = (req.query.q || "").trim();

  if (!q) {
    const rows = db.prepare("SELECT * FROM contacts ORDER BY id DESC LIMIT 500").all();
    return res.json(rows);
  }

  const like = `%${q}%`;
  const rows = db
    .prepare(
      `SELECT * FROM contacts
       WHERE full_name LIKE ? OR phone LIKE ? OR email LIKE ? OR company LIKE ? OR notes LIKE ?
       ORDER BY id DESC
       LIMIT 500`
    )
    .all(like, like, like, like, like);

  return res.json(rows);
});

// --- Add contact ---
app.post("/api/contacts", (req, res) => {
  const { full_name, phone, email, company, notes } = req.body || {};

  const insert = db.prepare(`
    INSERT INTO contacts (full_name, phone, email, country, company, notes)
    VALUES (?, ?, ?, 'Dubai, UAE', ?, ?)
  `);

  const info = insert.run(
    (full_name || "").trim(),
    (phone || "").trim(),
    (email || "").trim(),
    (company || "").trim(),
    (notes || "").trim()
  );

  const row = db.prepare("SELECT * FROM contacts WHERE id=?").get(info.lastInsertRowid);
  res.json(row);
});

// --- CSV upload/import ---
// Expected headers (any subset is fine): full_name, phone, email, company, notes
app.post("/api/import-csv", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, message: "No file uploaded" });

  const filePath = req.file.path;
  const rows = [];
  const errors = [];

  fs.createReadStream(filePath)
    .pipe(
      parse({
        columns: true,
        skip_empty_lines: true,
        trim: true
      })
    )
    .on("data", (record) => rows.push(record))
    .on("end", () => {
      try {
        const insert = db.prepare(`
          INSERT INTO contacts (full_name, phone, email, country, company, notes)
          VALUES (@full_name, @phone, @email, 'Dubai, UAE', @company, @notes)
        `);

        const txn = db.transaction((items) => {
          for (const r of items) {
            const clean = {
              full_name: (r.full_name || r.name || "").trim(),
              phone: (r.phone || r.phone_number || "").trim(),
              email: (r.email || "").trim(),
              company: (r.company || "").trim(),
              notes: (r.notes || "").trim()
            };

            // Skip rows with nothing useful
            if (!clean.full_name && !clean.phone && !clean.email) continue;

            insert.run(clean);
          }
        });

        txn(rows);

        fs.unlinkSync(filePath);
        return res.json({ ok: true, imported: rows.length });
      } catch (e) {
        errors.push(String(e));
        try { fs.unlinkSync(filePath); } catch {}
        return res.status(500).json({ ok: false, errors });
      }
    })
    .on("error", (err) => {
      try { fs.unlinkSync(filePath); } catch {}
      return res.status(400).json({ ok: false, message: "CSV parse error", error: String(err) });
    });
});

// --- Start ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Ryan Investment Database running on http://localhost:${PORT}`);
});
