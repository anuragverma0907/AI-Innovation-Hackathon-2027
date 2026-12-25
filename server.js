
import "dotenv/config";
import express from "express";
import mysql from "mysql2/promise";
import multer from "multer";
import cookieParser from "cookie-parser";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { storeRegistrationFile } from "./file-storage.js";

import {
  createAdminRouter,
  initializeAdminSchema
} from "./admin-api.js";

import {
  convertPendingPresentations,
  convertPowerPointToPdf
} from "./presentation-preview.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const uploadsDir = path.join(__dirname, "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

const app = express();
app.set("trust proxy", 1);
const port = Number(process.env.PORT || 5000);

// ========================================
// MYSQL / TIDB CLOUD CONNECTION
// ========================================

const mysqlHost = process.env.MYSQL_HOST || "127.0.0.1";

const isLocalDatabase = [
  "127.0.0.1",
  "localhost",
  "::1"
].includes(mysqlHost);

const pool = mysql.createPool({
  host: mysqlHost,
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || "root",
  password: process.env.MYSQL_PASSWORD || "",
  database: process.env.MYSQL_DATABASE || "ssvgi_hackai",

  ssl: isLocalDatabase
    ? undefined
    : { minVersion: "TLSv1.2" },

  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true
});

let databaseReady = false;

// ========================================
// DATABASE INITIALIZATION
// ========================================

async function initializeDatabase() {
  const connection = await pool.getConnection();

  try {
    await connection.ping();
  } finally {
    connection.release();
  }

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS registrations (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      leaderName VARCHAR(255) NOT NULL,
      leaderEmail VARCHAR(255) NOT NULL,
      leaderPhone VARCHAR(64) NOT NULL,
      leaderClass VARCHAR(16),
      institution VARCHAR(255) NOT NULL,
      institutionType VARCHAR(255),
      teamName VARCHAR(255) NOT NULL,
      category VARCHAR(64) NOT NULL DEFAULT 'School Level',
      members JSON NOT NULL,
      theme VARCHAR(255) NOT NULL,
      activity VARCHAR(255),
      projectTitle VARCHAR(255) NOT NULL,
      problemStatement TEXT NOT NULL,
      solution TEXT NOT NULL,
      projectUrl VARCHAR(2048),
      githubUrl VARCHAR(2048),
      technologyTools TEXT,
      expectedOutcome TEXT,
      proposalFileName VARCHAR(255),
      proposalFilePath TEXT,
      proposalMimeType VARCHAR(255),
      status VARCHAR(32) NOT NULL DEFAULT 'Pending',
      event VARCHAR(255),
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS registration_files (
      registrationId BIGINT UNSIGNED NOT NULL PRIMARY KEY,
      originalName VARCHAR(255) NOT NULL,
      mimeType VARCHAR(255),
      fileData LONGBLOB NOT NULL,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS registration_file_chunks (
      registrationId BIGINT UNSIGNED NOT NULL,
      chunkIndex INT UNSIGNED NOT NULL,
      fileData MEDIUMBLOB NOT NULL,
      PRIMARY KEY (registrationId, chunkIndex),
      INDEX idx_registration_file_chunks_registration (registrationId)
    )
  `);

  // Add missing registration columns safely.

  const columns = [
    ["leaderClass", "VARCHAR(16)"],
    ["activity", "VARCHAR(255)"],
    ["category", "VARCHAR(64) NOT NULL DEFAULT 'School Level'"],
    ["projectUrl", "VARCHAR(2048) NULL"],
    ["githubUrl", "VARCHAR(2048) NULL"],
    ["technologyTools", "TEXT NULL"],
    ["expectedOutcome", "TEXT NULL"]
  ];

  for (const [column, definition] of columns) {
    const [existing] = await pool.execute(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'registrations'
       AND COLUMN_NAME = ?`,
      [column]
    );

    if (!existing.length) {
      await pool.execute(
        `ALTER TABLE registrations ADD COLUMN ${column} ${definition}`
      );
    }
  }

  await initializeAdminSchema(pool);

  // ========================================
  // REPAIR UPLOAD PATHS
  // ========================================

  const [storedUploads] = await pool.execute(`
    SELECT id, proposalFilePath
    FROM registrations
    WHERE proposalFilePath IS NOT NULL
    AND proposalFilePath <> ''
  `);

  const uploadRoot = path.resolve(uploadsDir) + path.sep;
  let repairedUploadPaths = 0;

  for (const stored of storedUploads) {
    const current = path.resolve(stored.proposalFilePath);

    if (current.startsWith(uploadRoot) && fs.existsSync(current)) {
      continue;
    }

    const leafName = path.basename(
      String(stored.proposalFilePath).replaceAll("\\", "/")
    );

    const candidate = path.resolve(uploadsDir, leafName);

    if (
      candidate.startsWith(uploadRoot) &&
      fs.existsSync(candidate)
    ) {
      await pool.execute(
        "UPDATE registrations SET proposalFilePath=? WHERE id=?",
        [candidate, stored.id]
      );

      repairedUploadPaths++;
    }
  }

  // ========================================
  // BACKUP UPLOADED FILES INTO DATABASE
  // ========================================

  const [unarchivedFiles] = await pool.execute(`
    SELECT
      r.id,
      r.proposalFileName,
      r.proposalMimeType,
      r.proposalFilePath
    FROM registrations r
    LEFT JOIN registration_files f
      ON f.registrationId = r.id
    LEFT JOIN (
      SELECT registrationId, COUNT(*) AS chunkCount
      FROM registration_file_chunks
      GROUP BY registrationId
    ) c ON c.registrationId = r.id
    WHERE r.proposalFilePath IS NOT NULL
      AND r.proposalFilePath <> ''
      AND f.registrationId IS NULL
      AND c.registrationId IS NULL
  `);

  let archivedUploads = 0;

  for (const stored of unarchivedFiles) {
    if (!fs.existsSync(stored.proposalFilePath)) {
      continue;
    }

    const data = await fs.promises.readFile(
      stored.proposalFilePath
    );

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await storeRegistrationFile(connection, {
        registrationId: stored.id,
        originalName: stored.proposalFileName || "presentation",
        mimeType: stored.proposalMimeType || null,
        fileData: data
      });
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    archivedUploads++;
  }

  if (archivedUploads) {
    console.log(`Archived ${archivedUploads} uploaded files.`);
  }

  if (repairedUploadPaths) {
    console.log(`Repaired ${repairedUploadPaths} upload paths.`);
  }

  databaseReady = true;

  console.log("MySQL database ready.");

  // Background presentation conversion

  convertPendingPresentations(pool, uploadsDir)
    .then(totals => {
      if (totals.total > 0) {
        console.log(
          `Presentation PDF sync: ${totals.total} total, ` +
          `${totals.converted} converted, ` +
          `${totals.alreadyConverted} ready, ` +
          `${totals.failed} failed.`
        );
      }
    })
    .catch(error => {
      console.error(
        "Background PPT sync failed:",
        error.message
      );
    });
}

// ========================================
// MIDDLEWARE
// ========================================

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use("/api", (_req, res, next) => {
  if (!databaseReady) {
    return res.status(503).json({
      error: "MySQL is unavailable. Check server connection settings."
    });
  }

  next();
});

// ========================================
// FILE UPLOAD CONFIGURATION
// ========================================

const upload = multer({
  dest: uploadsDir,

  limits: {
    fileSize: 10 * 1024 * 1024
  },

  fileFilter: (_req, file, callback) => {
    const extension = path.extname(
      file.originalname
    ).toLowerCase();

    const allowed = [
      ".pdf",
      ".ppt",
      ".pptx"
    ].includes(extension);

    callback(
      allowed
        ? null
        : new Error(
            "Upload the idea presentation as a PDF or PowerPoint file"
          ),
      allowed
    );
  }
});

// ========================================
// ADMIN API ROUTES
// ========================================

app.use(
  "/api/admin",
  createAdminRouter(pool, uploadsDir)
);

// ========================================
// ANNOUNCEMENTS API
// ========================================

app.get("/api/announcements", async (_req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT id, title, body, publishedAt
      FROM announcements
      WHERE isPublished = TRUE
      ORDER BY publishedAt DESC
      LIMIT 10
    `);

    res.json(
      rows.map(row => ({
        ...row,
        id: String(row.id)
      }))
    );
  } catch (error) {
    console.error("Announcements error:", error.message);
    res.status(500).json({
      error: "Unable to load announcements."
    });
  }
});

// ========================================
// PUBLISHED RESULTS API
// ========================================

app.get("/api/results/published", async (_req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT
        w.awardTitle,
        w.ranking,
        r.teamName,
        r.projectTitle,
        r.category
      FROM winners w
      JOIN registrations r
        ON r.id = w.registrationId
      WHERE w.isPublished = TRUE
        AND r.category = 'School Level'
        AND r.leaderClass IN ('11', '12')
      ORDER BY w.ranking, w.awardTitle
    `);

    res.json(rows);
  } catch (error) {
    console.error("Results error:", error.message);
    res.status(500).json({
      error: "Unable to load published results."
    });
  }
});

// ========================================
// REGISTRATION API
// ========================================

app.post(
  "/api/registrations",
  upload.single("proposal"),
  async (req, res) => {
    let registrationSaved = false;
    let connection;

    try {
      let members = [];
      try {
        members = req.body.members ? JSON.parse(req.body.members) : [];
      } catch {
        if (req.file) await fs.promises.unlink(req.file.path).catch(() => {});
        return res.status(400).json({ error: "Team member details could not be read. Please review the form and try again." });
      }

      const payload = {
        ...req.body,
        members,
        category: "School Level",
        status: "Pending",
        event: "SSVGI AI Young Innovators 2027"
      };

      const validClass = value =>
        ["11", "12"].includes(String(value));

      const requiredValues = [
        [payload.leaderName, 255],
        [payload.leaderEmail, 255],
        [payload.leaderPhone, 64],
        [payload.institution, 255],
        [payload.teamName, 255],
        [payload.theme, 255],
        [payload.activity, 255],
        [payload.projectTitle, 255],
        [payload.problemStatement, 60000],
        [payload.solution, 60000]
      ];
      const requiredValuesValid = requiredValues.every(([value, maxLength]) =>
        typeof value === "string" && value.trim().length > 0 && value.length <= maxLength
      );

      if (!requiredValuesValid || !/^\S+@\S+\.\S+$/.test(String(payload.leaderEmail || ""))) {
        if (req.file) await fs.promises.unlink(req.file.path).catch(() => {});
        return res.status(400).json({ error: "Enter valid team and contact details, and keep each answer within the allowed length." });
      }

      if (
        !Array.isArray(payload.members) ||
        !validClass(payload.leaderClass) ||
        payload.members.some(member =>
          !member || typeof member !== "object" || Array.isArray(member) ||
          typeof member.name !== "string" || !member.name.trim() || member.name.length > 255 ||
          !validClass(member.studentClass) ||
          (member.email && (typeof member.email !== "string" || member.email.length > 255 || !/^\S+@\S+\.\S+$/.test(member.email)))
        )
      ) {
        if (req.file) await fs.promises.unlink(req.file.path).catch(() => {});

        return res.status(400).json({
          error: "Every team member must be in Class 11th or Class 12th."
        });
      }

      if (
        !payload.members.length ||
        payload.members.length > 2
      ) {
        if (req.file) await fs.promises.unlink(req.file.path).catch(() => {});

        return res.status(400).json({
          error: "A team must have 1 or 2 additional members (2 to 3 students total)."
        });
      }

      if (
        !payload.theme ||
        !payload.activity ||
        !payload.projectTitle ||
        !payload.problemStatement ||
        !payload.solution
      ) {
        if (req.file) await fs.promises.unlink(req.file.path).catch(() => {});

        return res.status(400).json({
          error: "Submit a focus area, activity, idea title, problem, solution, and presentation."
        });
      }

      if (!req.file) {
        return res.status(400).json({
          error: "Please attach your idea presentation as a PDF or PowerPoint file."
        });
      }

      payload.proposalFileName = req.file.originalname;
      payload.proposalFilePath = req.file.path;
      payload.proposalMimeType = req.file.mimetype;

      connection = await pool.getConnection();
      await connection.beginTransaction();

      const [result] = await connection.execute(
        `INSERT INTO registrations (
          leaderName,
          leaderEmail,
          leaderPhone,
          leaderClass,
          institution,
          institutionType,
          teamName,
          category,
          members,
          theme,
          activity,
          projectTitle,
          problemStatement,
          solution,
          projectUrl,
          githubUrl,
          technologyTools,
          expectedOutcome,
          proposalFileName,
          proposalFilePath,
          proposalMimeType,
          status,
          event
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          payload.leaderName,
          payload.leaderEmail,
          payload.leaderPhone,
          payload.leaderClass,
          payload.institution,
          payload.institutionType || null,
          payload.teamName,
          payload.category,
          JSON.stringify(payload.members),
          payload.theme,
          payload.activity,
          payload.projectTitle,
          payload.problemStatement,
          payload.solution,
          payload.projectUrl || null,
          payload.githubUrl || null,
          payload.technologyTools || null,
          payload.expectedOutcome || null,
          payload.proposalFileName || null,
          payload.proposalFilePath || null,
          payload.proposalMimeType || null,
          payload.status,
          payload.event
        ]
      );

      const fileData = await fs.promises.readFile(req.file.path);
      await storeRegistrationFile(connection, {
        registrationId: result.insertId,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        fileData
      });

      // Registration round initialization.

      await connection.execute(
        `INSERT IGNORE INTO registration_rounds
         (registrationId, roundNumber, status)
         VALUES (?, ?, 'Pending')`,
        [result.insertId, 1]
      );

      await connection.commit();
      registrationSaved = true;
      connection.release();
      connection = null;

      // PowerPoint preview conversion.

      const ext = path.extname(
        req.file.originalname || ""
      ).toLowerCase();

      if ([".ppt", ".pptx"].includes(ext)) {
        convertPowerPointToPdf(
          req.file.path,
          `${req.file.path}.preview.pdf`,
          req.file.originalname
        )
          .then(produced => {
            if (produced) {
              console.log(
                `Converted PPT to PDF for registration ${result.insertId}.`
              );
            }
          })
          .catch(error => {
            console.error(
              "Background PPT preview failed:",
              error.message
            );
          });
      }

      return res.status(201).json({
        id: String(result.insertId)
      });

    } catch (error) {
      if (connection) {
        await connection.rollback().catch(() => {});
        connection.release();
      }
      if (
        !registrationSaved &&
        req.file &&
        fs.existsSync(req.file.path)
      ) {
        fs.unlinkSync(req.file.path);
      }

      console.error(
        "Registration error:",
        error.message
      );

      return res.status(500).json({
        error: "Registration could not be saved completely. Please try again."
      });
    }
  }
);

const apiNotFound = (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
};

app.all("/api", apiNotFound);
app.all("/api/*splat", apiNotFound);

// ========================================
// FRONTEND / REACT BUILD
// ========================================

const distDir = path.join(__dirname, "dist");

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));

  app.get("*splat", (_req, res) => {
    res.sendFile(
      path.join(distDir, "index.html")
    );
  });
}

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  const isApiRequest = req.path.startsWith("/api/") || req.path === "/api";
  if (!isApiRequest) return next(error);

  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message = error.code === "LIMIT_FILE_SIZE"
      ? "File size must be 10 MB or less."
      : "The uploaded file could not be processed.";
    return res.status(status).json({ error: message });
  }

  if (error instanceof SyntaxError && error.status === 400) {
    return res.status(400).json({ error: "The request data is not valid JSON." });
  }

  if (error.message === "Upload the idea presentation as a PDF or PowerPoint file") {
    return res.status(400).json({ error: error.message });
  }

  console.error("API request failed:", error.code || error.name || "Error", error.message || "No detail provided");
  return res.status(500).json({ error: "The request could not be completed. Please try again." });
});

// ========================================
// START SERVER
// ========================================

async function startServer() {
  try {
    await initializeDatabase();

    app.listen(port, "0.0.0.0", () => {
      console.log(`Server running on port ${port}`);
    });
  } catch (error) {
    databaseReady = false;

    console.error(
      "Database initialization failed:",
      error.message
    );

    process.exit(1);
  }
}

startServer();
