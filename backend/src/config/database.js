
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

// Create database directory
const dataDirectory = path.join(__dirname, "../../data");

fs.mkdirSync(dataDirectory, { recursive: true });

// Database file location
const dbPath = path.join(dataDirectory, "testpilot.db");

// Connect to database
const db = new Database(dbPath);

// Enable foreign keys
db.pragma("foreign_keys = ON");

// Create requirements table
db.exec(`
    CREATE TABLE IF NOT EXISTS requirements (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        created_at TEXT NOT NULL
    )
`);

console.log("SQLite database connected successfully");

module.exports = db;
