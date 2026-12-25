import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { convertPendingPresentations, convertPowerPointToPdf, isPdfFile, isPreviewPdfFresh, renderPptxToHtml } from "./presentation-preview.js";
import { deleteRegistrationFileBackup, readRegistrationFile } from "./file-storage.js";

const hashToken = value => createHash("sha256").update(value).digest("hex");
const allowedStatuses = ["Submitted", "Pending", "Approved", "Rejected", "Shortlisted", "Not selected"];
const roundOptions = { 1: ["Pending", "Shortlisted", "Not shortlisted"] };
const scoreFields = ["problem", "innovation", "aiTools", "prototype", "presentation"];

export async function initializeAdminSchema(pool) {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NULL UNIQUE,
      loginId VARCHAR(255) NULL UNIQUE,
      passwordHash VARCHAR(255) NOT NULL,
      role ENUM('Super Admin','Admin','Judge') NOT NULL DEFAULT 'Admin',
      isActive BOOLEAN NOT NULL DEFAULT TRUE,
      mustChangePassword BOOLEAN NOT NULL DEFAULT FALSE,
      lastLoginAt DATETIME NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  const [adminColumns] = await pool.execute(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='admin_users'"
  );
  if (!adminColumns.some(column => column.COLUMN_NAME === "loginId")) {
    await pool.execute("ALTER TABLE admin_users ADD COLUMN loginId VARCHAR(255) NULL UNIQUE AFTER email");
  }
  await pool.execute("UPDATE admin_users SET loginId=LOWER(TRIM(email)) WHERE loginId IS NULL OR loginId=''");
  await pool.execute("ALTER TABLE admin_users MODIFY COLUMN loginId VARCHAR(255) NOT NULL, MODIFY COLUMN email VARCHAR(255) NULL");
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS admin_sessions (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      userId BIGINT UNSIGNED NOT NULL,
      tokenHash CHAR(64) NOT NULL UNIQUE,
      expiresAt DATETIME NOT NULL,
      revokedAt DATETIME NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_admin_sessions_user (userId),
      INDEX idx_admin_sessions_expiry (expiresAt)
    )
  `);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS registration_rounds (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      registrationId BIGINT UNSIGNED NOT NULL,
      roundNumber TINYINT UNSIGNED NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'Pending',
      updatedBy BIGINT UNSIGNED NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_registration_round (registrationId, roundNumber),
      INDEX idx_round_status (roundNumber, status)
    )
  `);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS judge_assignments (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      judgeUserId BIGINT UNSIGNED NOT NULL,
      registrationId BIGINT UNSIGNED NOT NULL,
      assignedBy BIGINT UNSIGNED NOT NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_judge_registration (judgeUserId, registrationId),
      INDEX idx_assignment_registration (registrationId)
    )
  `);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS admin_evaluations (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      registrationId BIGINT UNSIGNED NOT NULL,
      roundNumber TINYINT UNSIGNED NOT NULL,
      judgeUserId BIGINT UNSIGNED NOT NULL,
      problemScore TINYINT UNSIGNED NOT NULL DEFAULT 0,
      innovationScore TINYINT UNSIGNED NOT NULL DEFAULT 0,
      aiToolsScore TINYINT UNSIGNED NOT NULL DEFAULT 0,
      prototypeScore TINYINT UNSIGNED NOT NULL DEFAULT 0,
      presentationScore TINYINT UNSIGNED NOT NULL DEFAULT 0,
      remarks TEXT,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_evaluation (registrationId, roundNumber, judgeUserId),
      INDEX idx_evaluation_round (roundNumber, registrationId)
    )
  `);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS announcements (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      body TEXT NOT NULL,
      isPublished BOOLEAN NOT NULL DEFAULT FALSE,
      authorId BIGINT UNSIGNED NOT NULL,
      publishedAt DATETIME NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_announcement_published (isPublished, publishedAt)
    )
  `);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS winners (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      registrationId BIGINT UNSIGNED NOT NULL,
      awardTitle VARCHAR(255) NOT NULL,
      ranking VARCHAR(64),
      isPublished BOOLEAN NOT NULL DEFAULT FALSE,
      updatedBy BIGINT UNSIGNED NOT NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_winner_registration_award (registrationId, awardTitle),
      INDEX idx_winner_published (isPublished, ranking)
    )
  `);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      actorId BIGINT UNSIGNED NULL,
      action VARCHAR(128) NOT NULL,
      entityType VARCHAR(64),
      entityId VARCHAR(64),
      details JSON NULL,
      ipAddress VARCHAR(64),
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_audit_created (createdAt),
      INDEX idx_audit_actor (actorId)
    )
  `);

  const [columns] = await pool.execute(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='registrations'"
  );
  const existing = new Set(columns.map(column => column.COLUMN_NAME));
  const additions = [
    ["category", "VARCHAR(64) NOT NULL DEFAULT 'School Level'"],
    ["projectUrl", "VARCHAR(2048) NULL"],
    ["githubUrl", "VARCHAR(2048) NULL"],
    ["technologyTools", "TEXT NULL"],
    ["expectedOutcome", "TEXT NULL"]
  ];
  for (const [name, definition] of additions) {
    if (!existing.has(name)) await pool.execute(`ALTER TABLE registrations ADD COLUMN ${name} ${definition}`);
  }
  await pool.execute("ALTER TABLE registrations MODIFY COLUMN status VARCHAR(32) NOT NULL DEFAULT 'Pending'");
  await pool.execute(`
    UPDATE registrations SET category = CASE
      WHEN institutionType LIKE 'Engineering%' OR event LIKE '%HackAI Challenge%' THEN 'Engineering Level'
      ELSE 'School Level' END
    WHERE category = 'School Level' AND event <> 'SSVGI AI Young Innovators 2027'
  `);
  for (const roundNumber of [1]) {
    await pool.execute(
      "INSERT IGNORE INTO registration_rounds (registrationId, roundNumber, status) SELECT id, ?, 'Pending' FROM registrations",
      [roundNumber]
    );
  }
}

export function createAdminRouter(pool, uploadsDir) {
  const router = express.Router();
  const loginFailures = new Map();
  const cookieName = "ssvgi_admin_session";
  const cookieOptions = req => ({
    httpOnly: true,
    sameSite: "strict",
    secure: Boolean(req.secure || process.env.COOKIE_SECURE === "true"),
    path: "/",
    maxAge: 12 * 60 * 60 * 1000
  });

  async function recordAudit(req, action, entityType = null, entityId = null, details = null) {
    await pool.execute(
      "INSERT INTO audit_logs (actorId, action, entityType, entityId, details, ipAddress) VALUES (?, ?, ?, ?, ?, ?)",
      [req.admin?.id || null, action, entityType, entityId == null ? null : String(entityId), details == null ? null : JSON.stringify(details), req.ip]
    );
  }

  async function requireSession(req, res, next) {
    try {
      const token = req.cookies?.[cookieName];
      if (!token) return res.status(401).json({ error: "Please sign in to continue." });
      const [rows] = await pool.execute(`
        SELECT u.id, u.name, u.email, u.role, u.isActive, u.mustChangePassword, s.id AS sessionId
        FROM admin_sessions s JOIN admin_users u ON u.id = s.userId
        WHERE s.tokenHash = ? AND s.revokedAt IS NULL AND s.expiresAt > NOW() AND u.isActive = TRUE
        LIMIT 1
      `, [hashToken(token)]);
      if (!rows.length) return res.status(401).json({ error: "Your session has expired. Please sign in again." });
      req.admin = rows[0];
      next();
    } catch (error) {
      next(error);
    }
  }

  const requireRoles = (...roles) => (req, res, next) => {
    if (!req.admin || !roles.includes(req.admin.role)) return res.status(403).json({ error: "You do not have permission to perform this action." });
    next();
  };

  async function canAccessRegistration(req, registrationId) {
    const [rows] = await pool.execute(
      `SELECT r.id FROM registrations r
       ${req.admin.role === "Judge" ? "JOIN judge_assignments ja ON ja.registrationId=r.id AND ja.judgeUserId=?" : ""}
       WHERE r.id=? AND r.category='School Level' AND r.leaderClass IN ('11','12') LIMIT 1`,
      req.admin.role === "Judge" ? [req.admin.id, registrationId] : [registrationId]
    );
    return rows.length > 0;
  }

  router.post("/login", async (req, res) => {
    const loginId = String(req.body?.loginId || req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!loginId || !password) return res.status(400).json({ error: "Username, email or phone number and password are required." });
    const key = `${req.ip}:${loginId}`;
    const now = Date.now();
    const attempt = loginFailures.get(key);
    if (attempt?.lockedUntil && now < attempt.lockedUntil) {
      const secondsRemaining = Math.ceil((attempt.lockedUntil - now) / 1000);
      return res.status(429).json({ error: `Too many sign-in attempts. Please wait ${secondsRemaining} seconds and try again.` });
    }
    if (attempt?.lockedUntil && now >= attempt.lockedUntil) loginFailures.delete(key);
    const [users] = await pool.execute("SELECT * FROM admin_users WHERE loginId = ? LIMIT 1", [loginId]);
    const user = users[0];
    const passwordOk = user?.isActive ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!passwordOk) {
      const current = loginFailures.get(key);
      const count = (current?.count || 0) + 1;
      loginFailures.set(key, count >= 6 ? { count, lockedUntil: now + 30 * 1000 } : { count });
      return res.status(401).json({ error: "Login ID or password is incorrect." });
    }
    loginFailures.delete(key);
    const token = randomBytes(32).toString("base64url");
    await pool.execute(
      "INSERT INTO admin_sessions (userId, tokenHash, expiresAt) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 12 HOUR))",
      [user.id, hashToken(token)]
    );
    await pool.execute("UPDATE admin_users SET lastLoginAt = NOW() WHERE id = ?", [user.id]);
    res.cookie(cookieName, token, cookieOptions(req));
    req.admin = user;
    await recordAudit(req, "auth.login", "admin_user", user.id);
    res.json({ id: String(user.id), name: user.name, email: user.email, loginId: user.loginId, role: user.role, mustChangePassword: Boolean(user.mustChangePassword) });
  });

  router.post("/forgot-password", (_req, res) => {
    res.json({ message: "For a secure password reset, contact the Super Admin. The account reset command is documented in the project README." });
  });

  router.use(requireSession);
  router.get("/me", (req, res) => {
    const { id, name, email, loginId, role, mustChangePassword } = req.admin;
    res.json({ id: String(id), name, email, loginId, role, mustChangePassword: Boolean(mustChangePassword) });
  });
  router.post("/logout", async (req, res) => {
    await pool.execute("UPDATE admin_sessions SET revokedAt = NOW() WHERE id = ?", [req.admin.sessionId]);
    await recordAudit(req, "auth.logout", "admin_user", req.admin.id);
    res.clearCookie(cookieName, { ...cookieOptions(req), maxAge: undefined });
    res.json({ ok: true });
  });
  router.use((req, res, next) => {
    if (req.admin.mustChangePassword && req.path !== "/password") {
      return res.status(403).json({ error: "Change your temporary password before using the dashboard." });
    }
    next();
  });

  router.post("/password", async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 12) return res.status(400).json({ error: "Use a password with at least 12 characters." });
    const [rows] = await pool.execute("SELECT passwordHash FROM admin_users WHERE id = ?", [req.admin.id]);
    if (!await bcrypt.compare(String(currentPassword || ""), rows[0]?.passwordHash || "")) return res.status(401).json({ error: "Current password is incorrect." });
    const passwordHash = await bcrypt.hash(String(newPassword), 12);
    await pool.execute("UPDATE admin_users SET passwordHash = ?, mustChangePassword = FALSE WHERE id = ?", [passwordHash, req.admin.id]);
    await recordAudit(req, "auth.password_change", "admin_user", req.admin.id);
    res.json({ ok: true });
  });

  router.get("/overview", requireRoles("Super Admin", "Admin", "Judge"), async (req, res) => {
    const judgeClause = req.admin.role === "Judge"
      ? "JOIN judge_assignments ja ON ja.registrationId = r.id AND ja.judgeUserId = ?"
      : "";
    const params = req.admin.role === "Judge" ? [req.admin.id] : [];
    const [rows] = await pool.execute(`
      SELECT COUNT(DISTINCT r.id) AS total,
        SUM(r.leaderClass='11') AS class11,
        SUM(r.leaderClass='12') AS class12,
        SUM(r.status IN ('Pending','Submitted')) AS pending,
        SUM(r.status = 'Approved') AS approved,
        SUM(r.status = 'Rejected') AS rejected,
        SUM(r.proposalFilePath IS NOT NULL AND r.proposalFilePath <> '') AS pptSubmissions
      FROM registrations r ${judgeClause}
      WHERE r.category='School Level' AND r.leaderClass IN ('11','12')
    `, params);
    const roundStatsSql = req.admin.role === "Judge" ? `
      SELECT SUM(rr.status = 'Shortlisted') AS shortlisted
      FROM registration_rounds rr JOIN registrations r ON r.id=rr.registrationId
      JOIN judge_assignments ja ON ja.registrationId=rr.registrationId
      WHERE ja.judgeUserId=? AND rr.roundNumber=1 AND r.category='School Level' AND r.leaderClass IN ('11','12')
    ` : `SELECT SUM(rr.status = 'Shortlisted') AS shortlisted
      FROM registration_rounds rr JOIN registrations r ON r.id=rr.registrationId
      WHERE rr.roundNumber=1 AND r.category='School Level' AND r.leaderClass IN ('11','12')`;
    const [[roundStats]] = await pool.execute(roundStatsSql, req.admin.role === "Judge" ? [req.admin.id] : []);
    res.json({ ...rows[0], ...roundStats });
  });

  router.get("/filters", requireRoles("Super Admin", "Admin", "Judge"), async (_req, res) => {
    const [themes] = await pool.query("SELECT DISTINCT theme AS value FROM registrations WHERE category='School Level' AND leaderClass IN ('11','12') AND theme IS NOT NULL ORDER BY theme");
    const [statuses] = await pool.query("SELECT DISTINCT status AS value FROM registrations WHERE category='School Level' AND leaderClass IN ('11','12') AND status IS NOT NULL ORDER BY status");
    res.json({ categories: ["School Level"], themes: themes.map(row => row.value), statuses: statuses.map(row => row.value) });
  });

  router.get("/registrations", requireRoles("Super Admin", "Admin", "Judge"), async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = req.query.export === "1" ? 10000 : Math.min(100, Math.max(5, Number.parseInt(req.query.limit, 10) || 20));
    const where = ["r.category='School Level'", "r.leaderClass IN ('11','12')"];
    const params = [];
    if (req.query.category) { where.push("r.category = ?"); params.push(req.query.category); }
    if (req.query.theme) { where.push("r.theme = ?"); params.push(req.query.theme); }
    if (req.query.status) { where.push("r.status = ?"); params.push(req.query.status); }
    if (req.query.search) {
      const search = `%${String(req.query.search).slice(0, 100)}%`;
      where.push("(r.teamName LIKE ? OR r.leaderName LIKE ? OR r.leaderEmail LIKE ? OR CAST(r.id AS CHAR) LIKE ?)");
      params.push(search, search, search, search);
    }
    if (req.admin.role === "Judge") { where.push("ja.judgeUserId = ?"); params.push(req.admin.id); }
    const from = `FROM registrations r ${req.admin.role === "Judge" ? "JOIN judge_assignments ja ON ja.registrationId=r.id" : ""}`;
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const [[totalRow]] = await pool.execute(`SELECT COUNT(DISTINCT r.id) AS total ${from} ${whereSql}`, params);
    const direction = String(req.query.direction).toLowerCase() === "asc" ? "ASC" : "DESC";
    const [rows] = await pool.execute(`
      SELECT DISTINCT r.id, r.teamName, r.leaderName, r.leaderEmail, r.leaderPhone, r.leaderClass,
        r.institution, r.institutionType, r.category, r.members, r.theme, r.activity,
        r.projectTitle, r.problemStatement, r.solution, r.projectUrl, r.githubUrl,
        r.technologyTools, r.expectedOutcome, r.status, r.event, r.createdAt,
        r.proposalFileName, r.proposalMimeType, r.proposalFilePath,
        (SELECT status FROM registration_rounds rr WHERE rr.registrationId=r.id AND rr.roundNumber=1 LIMIT 1) AS round1Status
      ${from} ${whereSql} ORDER BY r.createdAt ${direction}, r.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}
    `, params);
    res.json({ items: rows.map(row => ({ ...row, id: String(row.id), registrationCode: `SSVGI-2027-${String(row.id).padStart(5, "0")}`, teamSize: (Array.isArray(row.members) ? row.members.length : 0) + 1, proposalFileUrl: row.proposalFilePath ? `/api/admin/registrations/${row.id}/file` : "" })), total: totalRow.total, page, limit, pages: Math.max(1, Math.ceil(totalRow.total / limit)) });
  });

  router.get("/registrations/:id", requireRoles("Super Admin", "Admin", "Judge"), async (req, res) => {
    if (!await canAccessRegistration(req, req.params.id)) return res.status(403).json({ error: "This team is not assigned to your judge account." });
    const [rows] = await pool.execute("SELECT * FROM registrations WHERE id = ? LIMIT 1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Registration not found." });
    const [rounds] = await pool.execute("SELECT roundNumber, status, updatedAt FROM registration_rounds WHERE registrationId=? AND roundNumber=1", [req.params.id]);
    const evaluationSql = req.admin.role === "Judge"
      ? "SELECT e.*,u.name AS judgeName FROM admin_evaluations e JOIN admin_users u ON u.id=e.judgeUserId WHERE e.registrationId=? AND e.judgeUserId=? AND e.roundNumber=1 ORDER BY e.updatedAt DESC"
      : "SELECT e.*,u.name AS judgeName FROM admin_evaluations e JOIN admin_users u ON u.id=e.judgeUserId WHERE e.registrationId=? AND e.roundNumber=1 ORDER BY e.updatedAt DESC";
    const [evaluations] = await pool.execute(evaluationSql, req.admin.role === "Judge" ? [req.params.id, req.admin.id] : [req.params.id]);
    const item = rows[0];
    delete item.proposalFilePath;
    res.json({ ...item, id: String(item.id), registrationCode: `SSVGI-2027-${String(item.id).padStart(5, "0")}`, teamSize: (Array.isArray(item.members) ? item.members.length : 0) + 1, proposalFileUrl: item.proposalFileName ? `/api/admin/registrations/${item.id}/file` : "", rounds, evaluations });
  });

  router.patch("/registrations/:id/status", requireRoles("Super Admin", "Admin"), async (req, res) => {
    if (!allowedStatuses.includes(req.body?.status)) return res.status(400).json({ error: "Choose a valid registration status." });
    const [result] = await pool.execute("UPDATE registrations SET status=? WHERE id=? AND category='School Level' AND leaderClass IN ('11','12')", [req.body.status, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: "Registration not found." });
    await recordAudit(req, "registration.status", "registration", req.params.id, { status: req.body.status });
    res.json({ ok: true, status: req.body.status });
  });

  router.post("/presentations/convert-all", requireRoles("Super Admin", "Admin"), async (_req, res) => {
    const totals = await convertPendingPresentations(pool, uploadsDir);
    res.json(totals);
  });

  router.delete("/registrations/:id", requireRoles("Super Admin", "Admin"), async (req, res, next) => {
    const connection = await pool.getConnection();
    let proposalFilePath = null;
    try {
      await connection.beginTransaction();
      const [[registration]] = await connection.execute("SELECT id,proposalFilePath FROM registrations WHERE id=? AND category='School Level' AND leaderClass IN ('11','12') LIMIT 1", [req.params.id]);
      if (!registration) {
        await connection.rollback();
        return res.status(404).json({ error: "Registration not found." });
      }
      proposalFilePath = registration.proposalFilePath;
      await connection.execute("DELETE FROM admin_evaluations WHERE registrationId=?", [registration.id]);
      await connection.execute("DELETE FROM judge_assignments WHERE registrationId=?", [registration.id]);
      await connection.execute("DELETE FROM registration_rounds WHERE registrationId=?", [registration.id]);
      await connection.execute("DELETE FROM winners WHERE registrationId=?", [registration.id]);
      await deleteRegistrationFileBackup(connection, registration.id);
      await connection.execute("DELETE FROM audit_logs WHERE entityType='registration' AND entityId=?", [String(registration.id)]);
      await connection.execute("DELETE FROM registrations WHERE id=?", [registration.id]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      return next(error);
    } finally {
      connection.release();
    }
    if (proposalFilePath) {
      const absolutePath = path.resolve(proposalFilePath);
      const uploadRoot = path.resolve(uploadsDir) + path.sep;
      if (absolutePath.startsWith(uploadRoot)) {
        await fs.promises.rm(absolutePath, { force: true }).catch(() => {});
        await fs.promises.rm(`${absolutePath}.preview.pdf`, { force: true }).catch(() => {});
      }
    }

    return res.json({ ok: true });
  });
  router.get("/registrations/:id/file", requireRoles("Super Admin", "Admin", "Judge"), async (req, res, next) => {
    if (!await canAccessRegistration(req, req.params.id)) return res.status(403).json({ error: "This team is not assigned to your judge account." });
    const [rows] = await pool.execute("SELECT proposalFileName, proposalFilePath FROM registrations WHERE id=? LIMIT 1", [req.params.id]);
    const file = rows[0];
    if (!file) return res.status(404).json({ error: "Registration not found." });
    const base = path.resolve(uploadsDir) + path.sep;
    let absolutePath = file.proposalFilePath ? path.resolve(file.proposalFilePath) : "";
    if (!absolutePath.startsWith(base) || !fs.existsSync(absolutePath)) {
      const storedFile = await readRegistrationFile(
        pool,
        req.params.id,
        file.proposalFileName || "presentation",
        null
      );
      if (!storedFile?.fileData) {
        if (absolutePath && !absolutePath.startsWith(base)) return res.status(403).json({ error: "File path is outside the upload folder." });
        return res.status(404).json({ error: "The uploaded file is missing from server storage." });
      }
      const originalName = storedFile.originalName || file.proposalFileName || "presentation.pdf";
      const extension = path.extname(originalName) || ".pdf";
      const leaf = path.basename(String(file.proposalFilePath || `restored-${req.params.id}${extension}`).replaceAll("\\", "/"));
      absolutePath = path.resolve(uploadsDir, leaf);
      if (!absolutePath.startsWith(base)) return res.status(403).json({ error: "Invalid stored file path." });
      await fs.promises.writeFile(absolutePath, storedFile.fileData);
      file.proposalFileName = originalName;
      await pool.execute("UPDATE registrations SET proposalFileName=?,proposalFilePath=?,proposalMimeType=? WHERE id=?", [originalName, absolutePath, storedFile.mimeType || null, req.params.id]);
    }
    if (req.query.download === "1") return res.download(absolutePath, file.proposalFileName || "presentation");
    const extension = path.extname(file.proposalFileName || "").toLowerCase();
    const pdfDownloadName = `${path.basename(file.proposalFileName || "presentation", extension)}.pdf`;
    if (req.query.download === "pdf") {
      if (extension === ".pdf" || isPdfFile(absolutePath)) {
        return res.download(absolutePath, pdfDownloadName);
      }
      if ([".ppt", ".pptx"].includes(extension)) {
        const pdfPath = `${absolutePath}.preview.pdf`;
        try {
          if (!isPreviewPdfFresh(absolutePath, pdfPath)) {
            await convertPowerPointToPdf(absolutePath, pdfPath, file.proposalFileName);
          }
          if (fs.existsSync(pdfPath)) return res.download(pdfPath, pdfDownloadName);
        } catch (error) {
          console.error("PowerPoint PDF download conversion failed:", error.message);
        }
      }
      return res.status(501).json({ error: "Could not convert this PowerPoint file to PDF right now." });
    }
    let previewPath = absolutePath;
    let previewName = file.proposalFileName || "presentation";
    if ([".ppt", ".pptx"].includes(extension) && isPdfFile(absolutePath)) {
      previewName = pdfDownloadName;
    } else if ([".ppt", ".pptx"].includes(extension)) {
      previewPath = `${absolutePath}.preview.pdf`;
      previewName = pdfDownloadName;
      try {
        if (!isPreviewPdfFresh(absolutePath, previewPath)) {
          await convertPowerPointToPdf(absolutePath, previewPath, file.proposalFileName);
        }
        if (!isPreviewPdfFresh(absolutePath, previewPath)) {
          throw new Error("Converted PDF preview is missing or invalid.");
        }
      } catch (error) {
        console.error("Local PowerPoint preview failed:", error.message);
        if (extension === ".pptx") {
          try {
            const html = renderPptxToHtml(absolutePath, file.proposalFileName || "Presentation preview");
            const safeHtmlName = path.basename(`${path.basename(file.proposalFileName, extension)}.html`).replace(/[\r\n"]/g, "_");
            res.setHeader("Cache-Control", "no-store");
            res.setHeader("X-Preview-Format", "html-fallback");
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(safeHtmlName)}`);
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.setHeader("Content-Security-Policy", "default-src 'none'; img-src data:; style-src 'unsafe-inline';");
            return res.send(html);
          } catch (fallbackError) {
            console.error("Fallback PPTX HTML preview failed:", fallbackError.message);
          }
        }
        return res.status(501).json({ error: "Could not convert this PowerPoint file to PDF preview. Check that Microsoft PowerPoint is installed and available to this Windows account." });
      }
    }
    const safeName = path.basename(previewName).replace(/[\r\n"]/g, "_");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Preview-Format", "pdf");
    if (extension === ".pdf" || previewPath.endsWith(".preview.pdf") || isPdfFile(previewPath)) res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(safeName)}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(previewPath, error => { if (error && !res.headersSent) next(error); });
  });

  router.get("/registrations/:id/powerpoint", requireRoles("Super Admin", "Admin", "Judge"), async (req, res) => {
    if (!await canAccessRegistration(req, req.params.id)) return res.status(403).send("This team is not assigned to your judge account.");
    const [[file]] = await pool.execute("SELECT proposalFileName,proposalFilePath FROM registrations WHERE id=? LIMIT 1", [req.params.id]);
    if (!file?.proposalFilePath || ![".ppt", ".pptx"].includes(path.extname(file.proposalFileName || "").toLowerCase())) return res.status(404).send("PowerPoint file not found.");
    const absolutePath = path.resolve(file.proposalFilePath);
    const base = path.resolve(uploadsDir) + path.sep;
    if (!absolutePath.startsWith(base) || !fs.existsSync(absolutePath)) return res.status(404).send("PowerPoint file is unavailable.");
    return res.redirect(302, `ms-powerpoint:ofv|u|${pathToFileURL(absolutePath).href}`);
  });

  router.get("/submissions", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const category = req.query.category;
    const status = req.query.status;
    const missingOnly = req.query.missing === "1";
    const clauses = ["category='School Level'", "leaderClass IN ('11','12')"];
    const params = [];
    if (category) { clauses.push("category=?"); params.push(category); }
    if (status) { clauses.push("status=?"); params.push(status); }
    clauses.push(missingOnly ? "(proposalFilePath IS NULL OR proposalFilePath='')" : "1=1");
    const [rows] = await pool.execute(`SELECT id, teamName, leaderName, institution, category, theme, projectTitle, status, proposalFileName, proposalMimeType, proposalFilePath, createdAt FROM registrations WHERE ${clauses.join(" AND ")} ORDER BY createdAt DESC`, params);
    res.json(rows.map(row => ({ ...row, id: String(row.id), proposalFileUrl: row.proposalFilePath ? `/api/admin/registrations/${row.id}/file` : "" })));
  });

  router.patch("/registrations/:id/round", requireRoles("Super Admin", "Admin", "Judge"), async (req, res) => {
    const roundNumber = Number(req.body?.roundNumber);
    const status = req.body?.status;
    if (!roundOptions[roundNumber]?.includes(status)) return res.status(400).json({ error: "Invalid selection round or status." });
    if (roundNumber !== 1) return res.status(400).json({ error: "Only online Round 1 is enabled." });
    if (!await canAccessRegistration(req, req.params.id)) return res.status(403).json({ error: "This team is not assigned to your judge account." });
    const [exists] = await pool.execute("SELECT id FROM registrations WHERE id=? AND category='School Level' AND leaderClass IN ('11','12') LIMIT 1", [req.params.id]);
    if (!exists.length) return res.status(404).json({ error: "Registration not found." });
    await pool.execute("INSERT INTO registration_rounds (registrationId, roundNumber, status, updatedBy) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE status=VALUES(status), updatedBy=VALUES(updatedBy)", [req.params.id, roundNumber, status, req.admin.id]);
    if (roundNumber === 1 && status === "Shortlisted") await pool.execute("UPDATE registrations SET status='Shortlisted' WHERE id=? AND status IN ('Submitted','Pending')", [req.params.id]);
    await recordAudit(req, "selection.round_update", "registration", req.params.id, { roundNumber, status });
    res.json({ ok: true });
  });

  router.get("/rounds/:roundNumber", requireRoles("Super Admin", "Admin", "Judge"), async (req, res) => {
    const roundNumber = Number(req.params.roundNumber);
    if (roundNumber !== 1) return res.status(400).json({ error: "Only online Round 1 is enabled." });
    const judgeJoin = req.admin.role === "Judge" ? "JOIN judge_assignments ja ON ja.registrationId=r.id AND ja.judgeUserId=?" : "";
    const [rows] = await pool.execute(`
      SELECT r.id, r.teamName, r.leaderName, r.leaderEmail, r.category, r.institution, r.theme, r.activity, r.projectTitle,
        r.leaderClass, r.problemStatement, r.solution, r.proposalFileName, r.proposalFilePath, rr.status AS roundStatus,
        e.problemScore, e.innovationScore, e.aiToolsScore, e.prototypeScore, e.presentationScore, e.remarks AS evaluationRemarks,
        u.name AS judgeName
      FROM registration_rounds rr JOIN registrations r ON r.id=rr.registrationId ${judgeJoin}
      LEFT JOIN admin_evaluations e ON e.registrationId=r.id AND e.roundNumber=rr.roundNumber AND e.judgeUserId=?
      LEFT JOIN admin_users u ON u.id=e.judgeUserId
      WHERE rr.roundNumber=1 AND r.category='School Level' AND r.leaderClass IN ('11','12') ORDER BY rr.updatedAt DESC
    `, req.admin.role === "Judge" ? [req.admin.id, req.admin.id] : [req.admin.id]);
    res.json(rows.map(row => ({ ...row, id: String(row.id), proposalFileUrl: row.proposalFilePath ? `/api/admin/registrations/${row.id}/file` : "" })));
  });

  router.get("/registrations/:id/evaluations", requireRoles("Super Admin", "Admin", "Judge"), async (req, res) => {
    if (!await canAccessRegistration(req, req.params.id)) return res.status(403).json({ error: "This team is not assigned to your judge account." });
    const sql = req.admin.role === "Judge"
      ? "SELECT e.*,u.name AS judgeName FROM admin_evaluations e JOIN admin_users u ON u.id=e.judgeUserId WHERE e.registrationId=? AND e.judgeUserId=? AND e.roundNumber=1"
      : "SELECT e.*,u.name AS judgeName FROM admin_evaluations e JOIN admin_users u ON u.id=e.judgeUserId WHERE e.registrationId=? AND e.roundNumber=1";
    const [rows] = await pool.execute(sql, req.admin.role === "Judge" ? [req.params.id, req.admin.id] : [req.params.id]);
    res.json(rows);
  });

  router.post("/registrations/:id/evaluations", requireRoles("Super Admin", "Admin", "Judge"), async (req, res) => {
    if (!await canAccessRegistration(req, req.params.id)) return res.status(403).json({ error: "This team is not assigned to your judge account." });
    const roundNumber = Number(req.body?.roundNumber);
    const scores = req.body?.scores || {};
    if (roundNumber !== 1 || scoreFields.some(key => !Number.isInteger(Number(scores[key])) || Number(scores[key]) < 0 || Number(scores[key]) > 20)) {
      return res.status(400).json({ error: "Enter a score from 0 to 20 for each of the five criteria." });
    }
    await pool.execute(`
      INSERT INTO admin_evaluations (registrationId, roundNumber, judgeUserId, problemScore, innovationScore, aiToolsScore, prototypeScore, presentationScore, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE problemScore=VALUES(problemScore), innovationScore=VALUES(innovationScore), aiToolsScore=VALUES(aiToolsScore), prototypeScore=VALUES(prototypeScore), presentationScore=VALUES(presentationScore), remarks=VALUES(remarks)
    `, [req.params.id, roundNumber, req.admin.id, Number(scores.problem), Number(scores.innovation), Number(scores.aiTools), Number(scores.prototype), Number(scores.presentation), String(req.body.remarks || "").slice(0, 5000)]);
    await recordAudit(req, "evaluation.saved", "registration", req.params.id, { roundNumber });
    res.json({ ok: true, total: scoreFields.reduce((sum, key) => sum + Number(scores[key]), 0) });
  });

  router.get("/judges", requireRoles("Super Admin", "Admin"), async (_req, res) => {
    const [rows] = await pool.execute(`
      SELECT u.id,u.name,u.email,u.isActive,u.createdAt,u.lastLoginAt,
        COUNT(DISTINCT CASE WHEN r.category='School Level' AND r.leaderClass IN ('11','12') THEN a.registrationId END) AS assignedTeams
      FROM admin_users u LEFT JOIN judge_assignments a ON a.judgeUserId=u.id
      LEFT JOIN registrations r ON r.id=a.registrationId
      WHERE u.role='Judge' GROUP BY u.id ORDER BY u.name
    `);
    res.json(rows.map(row => ({ ...row, id: String(row.id) })));
  });
  router.post("/judges", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const name = String(req.body?.name || "").trim();
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!name || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a judge name and valid email." });
    const temporaryPassword = randomBytes(12).toString("base64url");
    try {
      const [result] = await pool.execute("INSERT INTO admin_users (name,email,loginId,passwordHash,role,mustChangePassword) VALUES (?,?,?,?,'Judge',TRUE)", [name, email, email, await bcrypt.hash(temporaryPassword, 12)]);
      await recordAudit(req, "judge.created", "admin_user", result.insertId, { email });
      res.status(201).json({ id: String(result.insertId), name, email, temporaryPassword });
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "An account with that email already exists." });
      throw error;
    }
  });
  router.patch("/judges/:id", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const { name, email, isActive } = req.body || {};
    const normalizedEmail = email ? String(email).trim().toLowerCase() : null;
    const [result] = await pool.execute("UPDATE admin_users SET name=COALESCE(?,name), email=COALESCE(?,email), loginId=COALESCE(?,loginId), isActive=COALESCE(?,isActive) WHERE id=? AND role='Judge'", [name ? String(name).trim() : null, normalizedEmail, normalizedEmail, typeof isActive === "boolean" ? isActive : null, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: "Judge account not found." });
    await recordAudit(req, "judge.updated", "admin_user", req.params.id, { isActive });
    res.json({ ok: true });
  });
  router.post("/judges/:id/assignments", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const registrationId = req.body?.registrationId;
    const [[judge]] = await pool.execute("SELECT id FROM admin_users WHERE id=? AND role='Judge' AND isActive=TRUE", [req.params.id]);
    const [[registration]] = await pool.execute("SELECT id FROM registrations WHERE id=? AND category='School Level' AND leaderClass IN ('11','12')", [registrationId]);
    if (!judge || !registration) return res.status(404).json({ error: "Choose an active judge and a valid team." });
    await pool.execute("INSERT IGNORE INTO judge_assignments (judgeUserId,registrationId,assignedBy) VALUES (?,?,?)", [req.params.id, registrationId, req.admin.id]);
    await recordAudit(req, "judge.team_assigned", "registration", registrationId, { judgeId: String(req.params.id) });
    res.json({ ok: true });
  });
  router.delete("/judges/:id/assignments/:registrationId", requireRoles("Super Admin", "Admin"), async (req, res) => {
    await pool.execute("DELETE FROM judge_assignments WHERE judgeUserId=? AND registrationId=?", [req.params.id, req.params.registrationId]);
    await recordAudit(req, "judge.team_unassigned", "registration", req.params.registrationId, { judgeId: String(req.params.id) });
    res.json({ ok: true });
  });
  router.get("/assignments", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const [rows] = await pool.execute("SELECT a.judgeUserId,a.registrationId,u.name AS judgeName,r.teamName,r.leaderName FROM judge_assignments a JOIN admin_users u ON u.id=a.judgeUserId JOIN registrations r ON r.id=a.registrationId WHERE r.category='School Level' AND r.leaderClass IN ('11','12') ORDER BY u.name,r.teamName");
    res.json(rows.map(row => ({ ...row, judgeUserId: String(row.judgeUserId), registrationId: String(row.registrationId) })));
  });

  router.get("/results", requireRoles("Super Admin", "Admin"), async (_req, res) => {
    const [rows] = await pool.execute("SELECT w.id,w.registrationId,w.awardTitle,w.ranking,w.isPublished,w.updatedAt,r.teamName,r.projectTitle,r.category FROM winners w JOIN registrations r ON r.id=w.registrationId WHERE r.category='School Level' AND r.leaderClass IN ('11','12') ORDER BY w.ranking,w.updatedAt DESC");
    res.json(rows.map(row => ({ ...row, id: String(row.id), registrationId: String(row.registrationId) })));
  });
  router.post("/results", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const { registrationId, awardTitle, ranking } = req.body || {};
    if (!registrationId || !String(awardTitle || "").trim()) return res.status(400).json({ error: "Select a team and enter an award title." });
    const [[eligibleRegistration]] = await pool.execute("SELECT id FROM registrations WHERE id=? AND category='School Level' AND leaderClass IN ('11','12')", [registrationId]);
    if (!eligibleRegistration) return res.status(404).json({ error: "Choose a Class 11th/12th School Level registration." });
    const [result] = await pool.execute("INSERT INTO winners (registrationId,awardTitle,ranking,updatedBy) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE ranking=VALUES(ranking),updatedBy=VALUES(updatedBy)", [registrationId, String(awardTitle).trim(), ranking || null, req.admin.id]);
    await recordAudit(req, "result.saved", "winner", result.insertId, { registrationId, ranking, awardTitle });
    res.json({ ok: true });
  });
  router.patch("/results/:id/publish", requireRoles("Super Admin", "Admin"), async (req, res) => {
    await pool.execute("UPDATE winners SET isPublished=? WHERE id=?", [Boolean(req.body?.isPublished), req.params.id]);
    await recordAudit(req, "result.publish", "winner", req.params.id, { isPublished: Boolean(req.body?.isPublished) });
    res.json({ ok: true });
  });
  router.delete("/results/:id", requireRoles("Super Admin", "Admin"), async (req, res) => {
    await pool.execute("DELETE FROM winners WHERE id=?", [req.params.id]);
    await recordAudit(req, "result.deleted", "winner", req.params.id);
    res.json({ ok: true });
  });

  router.get("/announcements", requireRoles("Super Admin", "Admin"), async (_req, res) => {
    const [rows] = await pool.execute("SELECT a.*,u.name AS authorName FROM announcements a JOIN admin_users u ON u.id=a.authorId ORDER BY a.createdAt DESC");
    res.json(rows.map(row => ({ ...row, id: String(row.id) })));
  });
  router.post("/announcements", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const title = String(req.body?.title || "").trim();
    const body = String(req.body?.body || "").trim();
    if (!title || !body) return res.status(400).json({ error: "Announcement title and message are required." });
    const published = Boolean(req.body?.isPublished);
    const [result] = await pool.execute("INSERT INTO announcements (title,body,isPublished,authorId,publishedAt) VALUES (?,?,?,?,IF(?,NOW(),NULL))", [title, body, published, req.admin.id, published]);
    await recordAudit(req, "announcement.created", "announcement", result.insertId, { isPublished: published });
    res.status(201).json({ id: String(result.insertId) });
  });
  router.patch("/announcements/:id", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const title = String(req.body?.title || "").trim();
    const body = String(req.body?.body || "").trim();
    if (!title || !body) return res.status(400).json({ error: "Announcement title and message are required." });
    const isPublished = Boolean(req.body?.isPublished);
    const [result] = await pool.execute("UPDATE announcements SET title=?,body=?,isPublished=?,publishedAt=IF(?,COALESCE(publishedAt,NOW()),NULL) WHERE id=?", [title, body, isPublished, isPublished, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: "Announcement not found." });
    await recordAudit(req, "announcement.updated", "announcement", req.params.id, { isPublished });
    res.json({ ok: true });
  });
  router.delete("/announcements/:id", requireRoles("Super Admin", "Admin"), async (req, res) => {
    await pool.execute("DELETE FROM announcements WHERE id=?", [req.params.id]);
    await recordAudit(req, "announcement.deleted", "announcement", req.params.id);
    res.json({ ok: true });
  });

  router.get("/analytics", requireRoles("Super Admin", "Admin"), async (_req, res) => {
    const [categories] = await pool.query("SELECT CONCAT('Class ',leaderClass) AS label,COUNT(*) AS value FROM registrations WHERE category='School Level' AND leaderClass IN ('11','12') GROUP BY leaderClass ORDER BY leaderClass");
    const [themes] = await pool.query("SELECT theme AS label,COUNT(*) AS value FROM registrations WHERE category='School Level' AND leaderClass IN ('11','12') GROUP BY theme ORDER BY value DESC");
    const [institutions] = await pool.query("SELECT institution AS label,COUNT(*) AS value FROM registrations WHERE category='School Level' AND leaderClass IN ('11','12') GROUP BY institution ORDER BY value DESC LIMIT 12");
    const [daily] = await pool.query("SELECT DATE(createdAt) AS label,COUNT(*) AS value FROM registrations WHERE category='School Level' AND leaderClass IN ('11','12') GROUP BY DATE(createdAt) ORDER BY DATE(createdAt)");
    const [submissions] = await pool.query("SELECT IF(proposalFilePath IS NULL OR proposalFilePath='', 'Missing', 'Submitted') AS label,COUNT(*) AS value FROM registrations WHERE category='School Level' AND leaderClass IN ('11','12') GROUP BY label");
    const [rounds] = await pool.query("SELECT CONCAT('Online Round 1 - ',rr.status) AS label,COUNT(*) AS value FROM registration_rounds rr JOIN registrations r ON r.id=rr.registrationId WHERE rr.roundNumber=1 AND r.category='School Level' AND r.leaderClass IN ('11','12') GROUP BY rr.status ORDER BY rr.status");
    res.json({ categories, themes, institutions, daily, submissions, rounds });
  });

  router.get("/users", requireRoles("Super Admin", "Admin"), async (_req, res) => {
    const [rows] = await pool.execute("SELECT id,name,email,loginId,role,isActive,mustChangePassword,lastLoginAt,createdAt FROM admin_users ORDER BY role,name");
    res.json(rows.map(row => ({ ...row, id: String(row.id) })));
  });
  router.post("/users", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const name = String(req.body?.name || "").trim();
    const loginId = String(req.body?.loginId || req.body?.email || "").trim().toLowerCase();
    const role = req.body?.role;
    if (!name || loginId.length < 3 || loginId.length > 255 || /[\u0000-\u001f]/.test(loginId) || !["Admin", "Judge"].includes(role)) return res.status(400).json({ error: "Enter a name, a unique login ID (email, phone or username), and Admin or Judge role." });
    const email = /^\S+@\S+\.\S+$/.test(loginId) ? loginId : null;
    const temporaryPassword = randomBytes(12).toString("base64url");
    try {
      const [result] = await pool.execute("INSERT INTO admin_users (name,email,loginId,passwordHash,role,mustChangePassword) VALUES (?,?,?,?,?,TRUE)", [name, email, loginId, await bcrypt.hash(temporaryPassword, 12), role]);
      await recordAudit(req, "admin_user.created", "admin_user", result.insertId, { loginId, role });
      res.status(201).json({ id: String(result.insertId), name, email, loginId, role, temporaryPassword });
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "An account with that login ID already exists." });
      throw error;
    }
  });
  router.patch("/users/:id", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const { isActive, role } = req.body || {};
    if (role && !["Admin", "Judge"].includes(role)) return res.status(400).json({ error: "Super Admin roles are not editable here." });
    const [result] = await pool.execute("UPDATE admin_users SET isActive=COALESCE(?,isActive), role=COALESCE(?,role) WHERE id=? AND id<>? AND role<>'Super Admin'", [typeof isActive === "boolean" ? isActive : null, role || null, req.params.id, req.admin.id]);
    if (!result.affectedRows) return res.status(404).json({ error: "Account not found or this account is protected from role changes." });
    if (isActive === false) await pool.execute("UPDATE admin_sessions SET revokedAt=NOW() WHERE userId=? AND revokedAt IS NULL", [req.params.id]);
    await recordAudit(req, "admin_user.updated", "admin_user", req.params.id, { isActive, role });
    res.json({ ok: true });
  });
  router.get("/audit", requireRoles("Super Admin", "Admin"), async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const [rows] = await pool.execute("SELECT l.*,u.name AS actorName,u.email AS actorEmail FROM audit_logs l LEFT JOIN admin_users u ON u.id=l.actorId ORDER BY l.createdAt DESC LIMIT 100 OFFSET ?", [(page - 1) * 100]);
    res.json(rows.map(row => ({ ...row, id: String(row.id) })));
  });

  return router;
}
