"""Generate database/careerai.sql from the SQLAlchemy models (MySQL dialect).

Usage:  python scripts/generate_sql.py

The DDL is compiled from app/models so the SQL file always matches the code.
Demo data (skills, sample jobs, job skills, learning resources, resume templates) comes from
app/seed_data.py. No user accounts are included — create the admin with
``flask --app app create-admin``.
"""
import json
import os
import sys
from datetime import date, datetime

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, ROOT)

from pymysql.converters import escape_string  # noqa: E402
from sqlalchemy.dialects import mysql  # noqa: E402
from sqlalchemy.schema import CreateIndex, CreateTable  # noqa: E402

from app import create_app  # noqa: E402
from app.cli import seed_demo_data  # noqa: E402
from extensions import db  # noqa: E402

SEED_TABLES = ["skills", "jobs", "job_skills", "learning_resources", "resume_templates"]


def literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, (datetime, date)):
        return f"'{value.strftime('%Y-%m-%d %H:%M:%S')}'"
    if isinstance(value, (dict, list)):
        value = json.dumps(value, ensure_ascii=False)
    return "'" + escape_string(str(value)) + "'"


def main():
    app = create_app("testing")
    dialect = mysql.dialect()
    out = [
        "-- =====================================================================",
        "-- CareerAI database schema + demonstration data (MySQL 8.0+)",
        "-- Generated from app/models by scripts/generate_sql.py — do not edit by hand.",
        "-- Import:  mysql -u root -p < database/careerai.sql",
        "-- WARNING: re-importing DROPS existing CareerAI tables and their data.",
        "-- =====================================================================",
        "",
        "CREATE DATABASE IF NOT EXISTS careerai_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;",
        "USE careerai_db;",
        "SET NAMES utf8mb4;",
        "SET FOREIGN_KEY_CHECKS = 0;",
        "",
    ]
    with app.app_context():
        tables = db.metadata.sorted_tables
        for table in reversed(tables):
            out.append(f"DROP TABLE IF EXISTS `{table.name}`;")
        out.append("")
        for table in tables:
            ddl = str(CreateTable(table).compile(dialect=dialect)).strip()
            out.append(f"-- Table: {table.name}")
            out.append(ddl + " ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;")
            for index in sorted(table.indexes, key=lambda i: i.name):
                out.append(str(CreateIndex(index).compile(dialect=dialect)).strip() + ";")
            out.append("")
        out.append("SET FOREIGN_KEY_CHECKS = 1;")
        out.append("")

        db.create_all()
        seed_demo_data()
        out.append("-- ---------------------------------------------------------------------")
        out.append("-- Demonstration data. Jobs are FICTIONAL SAMPLE LISTINGS (is_sample = 1);")
        out.append("-- their apply_url opens a genuine public job-board search for similar roles.")
        out.append("-- Learning resources link to genuine free documentation and courses.")
        out.append("-- ---------------------------------------------------------------------")
        for name in SEED_TABLES:
            table = db.metadata.tables[name]
            cols = [c.name for c in table.columns]
            rows = db.session.execute(table.select().order_by(table.c.id)).mappings().all()
            out.append(f"-- {name}: {len(rows)} rows")
            for row in rows:
                values = ", ".join(literal(row[c]) for c in cols)
                out.append(f"INSERT INTO `{name}` ({', '.join('`' + c + '`' for c in cols)}) VALUES ({values});")
            out.append("")

    path = os.path.join(ROOT, "database", "careerai.sql")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(out))
    print(f"Wrote {path}")


if __name__ == "__main__":
    main()
