import "dotenv/config";
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import { readHidden } from "./account-password.js";

const mysqlHost = process.env.MYSQL_HOST || "127.0.0.1";
const pool = mysql.createPool({
  host: mysqlHost,
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || "root",
  password: process.env.MYSQL_PASSWORD || "",
  database: process.env.MYSQL_DATABASE || "ssvgi_hackai",
  allowPublicKeyRetrieval: ["127.0.0.1", "localhost", "::1"].includes(mysqlHost)
});

try {
  const loginId = String(process.argv[2] || "").trim().toLowerCase();
  if (!loginId) throw new Error("Usage: npm run admin:reset-password -- <login-id>");
  const [[user]] = await pool.execute("SELECT id,role FROM admin_users WHERE loginId=?", [loginId]);
  if (!user) throw new Error("Admin account not found.");
  const password = await readHidden("New password (12+ characters): ");
  const confirmation = await readHidden("Confirm password: ");
  if (password.length < 12) throw new Error("Use at least 12 characters.");
  if (password !== confirmation) throw new Error("Passwords do not match.");
  await pool.execute("UPDATE admin_users SET passwordHash=?,mustChangePassword=FALSE WHERE id=?", [await bcrypt.hash(password, 12), user.id]);
  await pool.execute("UPDATE admin_sessions SET revokedAt=NOW() WHERE userId=? AND revokedAt IS NULL", [user.id]);
  await pool.execute("INSERT INTO audit_logs (actorId,action,entityType,entityId,details) VALUES (NULL,'account.password_reset','admin_user',?,JSON_OBJECT('loginId',?))", [String(user.id), loginId]);
  console.log(`Password reset for ${loginId} (${user.role}).`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
