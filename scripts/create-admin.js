
import "dotenv/config";
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import { initializeAdminSchema } from "../admin-api.js";
import { readHidden } from "./account-password.js";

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
  connectionLimit: 5
});

async function createAdmin() {
  try {
    console.log("Connecting to database...");

    await pool.query("SELECT 1");

    console.log("Database connected successfully.");

    await initializeAdminSchema(pool);

    const email = String(
      process.argv[2] ||
      "anuragverma090707@gmail.com"
    ).trim().toLowerCase();

    if (!/^\S+@\S+\.\S+$/.test(email)) {
      throw new Error("Provide a valid email address.");
    }

    const [[existing]] = await pool.execute(
      "SELECT id FROM admin_users WHERE email = ?",
      [email]
    );

    if (existing) {
      throw new Error(
        "An account with this email already exists. Use npm run admin:reset-password."
      );
    }

    const password = await readHidden(
      "New Super Admin password (12+ characters): "
    );

    const confirmation = await readHidden(
      "Confirm password: "
    );

    if (password.length < 12) {
      throw new Error(
        "Password must contain at least 12 characters."
      );
    }

    if (password !== confirmation) {
      throw new Error("Passwords do not match.");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const [result] = await pool.execute(
      `INSERT INTO admin_users
       (name, email, loginId, passwordHash, role)
       VALUES (?, ?, ?, ?, 'Super Admin')`,
      [
        email.split("@")[0],
        email,
        email,
        passwordHash
      ]
    );

    console.log("--------------------------------");
    console.log("SUPER ADMIN CREATED SUCCESSFULLY");
    console.log("--------------------------------");
    console.log("Email:", email);
    console.log("Admin ID:", result.insertId);
    console.log("Role: Super Admin");
    console.log("--------------------------------");

  } catch (error) {
    console.error("Admin creation failed:", error.message);
    process.exitCode = 1;

  } finally {
    await pool.end();
  }
}

createAdmin();
