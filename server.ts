import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import sqlite3 from "sqlite3";
import { open } from "sqlite";
import cors from "cors";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));

  // Initialize SQLite
  const db = await open({
    filename: './database.sqlite',
    driver: sqlite3.Database
  });

  // Create tables
  await db.exec(`
    CREATE TABLE IF NOT EXISTS nf_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_name TEXT,
      nf_number TEXT,
      issuer_name TEXT,
      issue_date TEXT,
      total_value REAL,
      status TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // API Routes
  app.get("/api/records", async (req, res) => {
    try {
      const records = await db.all("SELECT * FROM nf_records ORDER BY created_at DESC");
      res.json(records);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch records" });
    }
  });

  app.post("/api/records", async (req, res) => {
    const { file_name, nf_number, issuer_name, issue_date, total_value } = req.body;
    
    try {
      // Check for duplicates
      const existing = await db.get("SELECT * FROM nf_records WHERE nf_number = ? AND issuer_name = ?", [nf_number, issuer_name]);
      const status = existing ? "Duplicada" : "Nova";

      const result = await db.run(
        "INSERT INTO nf_records (file_name, nf_number, issuer_name, issue_date, total_value, status) VALUES (?, ?, ?, ?, ?, ?)",
        [file_name, nf_number, issuer_name, issue_date, total_value, status]
      );
      
      res.json({ id: result.lastID, status });
    } catch (error) {
      res.status(500).json({ error: "Failed to save record" });
    }
  });

  app.delete("/api/records/:id", async (req, res) => {
    try {
      await db.run("DELETE FROM nf_records WHERE id = ?", [req.params.id]);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete record" });
    }
  });

  app.put("/api/records/:id", async (req, res) => {
    const { nf_number, issuer_name, issue_date, total_value } = req.body;
    try {
      await db.run(
        "UPDATE nf_records SET nf_number = ?, issuer_name = ?, issue_date = ?, total_value = ? WHERE id = ?",
        [nf_number, issuer_name, issue_date, total_value, req.params.id]
      );
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to update record" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
