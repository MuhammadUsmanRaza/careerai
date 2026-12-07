#!/usr/bin/env node
"use strict";
/**
 * Database setup commands.
 *
 *   npm run init-db                  create the MySQL database + tables + demo data
 *   npm run init-db -- --no-seed     tables only
 *   npm run seed-db                  (re)insert demo skills, sample jobs, resources, templates
 *   npm run create-admin [-- --email you@example.com --name "Admin"]
 *
 * create-admin reads ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME from .env, or prompts.
 */
const readline = require("readline");
const validator = require("validator");
const { buildConfig } = require("../src/config");
const { createDb } = require("../src/models");
const { seedDemoData, createAdminAccount } = require("../src/seed");

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : null;
}

function prompt(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); };
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write("\n"); resolve(answer.trim()); });
  });
}

async function ensureMysqlDatabase(config) {
  if (config.DB.dialect !== "mysql") return;
  const mysql = require("mysql2/promise");
  const conn = await mysql.createConnection({ host: config.DB.host, port: config.DB.port, user: config.DB.username, password: config.DB.password });
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${config.DB.database.replace(/`/g, "")}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  } finally {
    await conn.end();
  }
}

async function main() {
  const command = process.argv[2];
  const config = buildConfig(process.env.NODE_ENV || "development");
  const db = createDb(config);
  try {
    if (command === "init-db") {
      await ensureMysqlDatabase(config);
      await db.sequelize.sync();  // creates missing tables only; never alters or drops existing ones
      console.log("Tables created.");
      if (!process.argv.includes("--no-seed")) console.log("Seeded:", await seedDemoData(db));
    } else if (command === "seed-db") {
      console.log("Seeded:", await seedDemoData(db));
    } else if (command === "create-admin") {
      const email = arg("email") || config.ADMIN_EMAIL || await prompt("Admin email: ");
      const name = arg("name") || config.ADMIN_NAME || "CareerAI Admin";
      let password = config.ADMIN_PASSWORD;
      if (!password) {
        password = await prompt("Admin password: ", true);
        if (password !== await prompt("Repeat for confirmation: ", true)) throw new Error("The two passwords do not match.");
      }
      if (!validator.isEmail(email.trim())) throw new Error("Invalid admin email. The login form would reject it.");
      // same rule as the registration form
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        throw new Error("Password must be at least 8 characters and contain letters and numbers.");
      }
      const created = await createAdminAccount(db, email, password, name);
      console.log(`Admin ${created ? "created" : "updated"}: ${email.trim().toLowerCase()}`);
    } else {
      console.log("Usage: node scripts/cli.js <init-db [--no-seed] | seed-db | create-admin [--email E] [--name N]>");
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
}

main().catch((e) => { console.error(`Error: ${e.message}`); process.exitCode = 1; });
