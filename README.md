# SMIS — School Management Information System

A full-stack School Management Information System built on **PHP 8+ / MySQL (MariaDB)**, designed to run on **XAMPP**.

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Requirements](#requirements)
- [Installation](#installation)
- [Demo Accounts](#demo-accounts)
- [Roles](#roles)
- [Project Structure](#project-structure)
- [Security Notes](#security-notes)

---

## Overview

SMIS is a school management system covering academic, administrative, inventory, procurement and transport operations. The frontend is plain HTML/CSS/JS (no build step); the backend is layered PHP (`Config → Core → Repository → API`) with a secure PDO connection.

---

## Features

| Module | Description |
|---|---|
| Dashboard | Overview and KPIs |
| Students | Student records management |
| Classes & Staff | Classes and staff |
| Inventory | Items, physical inventory, stock movements |
| Procurement | Purchase requests, purchase orders & deliveries, RFQs & quotations |
| Maintenance | Maintenance requests and incidents |
| Transport | Vehicles, routes, trips |
| Invoices & Payments | Invoices and payments |
| Planning | Planning |
| Reports | Reporting |
| Notifications | Notifications |
| Audit | Audit trail |

---

## Architecture

```
js/                     → Frontend (SPA-style, vanilla JS)
  core/                 → api-client, auth, datastore, security, ui-core
  pages/                → one file per page
backend/
  config/db.php         → shared PDO connection
  core/                 → bootstrap, Auth, Audit, Response, Ids
  repositories/         → data access (Repository pattern)
  api/*.php             → JSON endpoints
database/
  import.php            → import helper
  check.php             → connection check
  seed_demo.sql         → demo seed data
school_mis_schema_complete.sql → full schema
```

Design principle: **no raw SQL in HTML/JS**; all queries live in the Repository layer and endpoints return a consistent JSON envelope.

---

## Requirements

- PHP **8.0+** (developed on XAMPP)
- MySQL **8.0.16+** or MariaDB **10.5+**
- InnoDB + `utf8mb4`
- A modern browser

---

## Installation

**1) Place the project in your web root**

```
C:\xampp\htdocs\smis
```

**2) Start Apache and MySQL from the XAMPP Control Panel.**

**3) Create the database and import data**

Easiest via the bundled script:

```powershell
C:\xampp\php\php.exe database\import.php
```

The script imports, in order: `school_mis_schema_complete.sql`, then `seed_demo.sql`.

You can also import manually through phpMyAdmin, in the same file order.

**4) Configure the connection (optional)**

Defaults are `127.0.0.1:3306`, user `root`, empty password. Override via environment variables:

```
SMIS_DB_HOST  SMIS_DB_PORT  SMIS_DB_NAME  SMIS_DB_USER  SMIS_DB_PASS
```

**5) Open the app**

```
http://localhost/smis/
```

---

## Demo Accounts

Password for every account: `SmisDemo#2026`

| Email | Role |
|---|---|
| principal@school.demo | PRINCIPAL |
| inventory@school.demo | INVENTORY |
| admin@school.demo | ADMIN |
| driver@school.demo | DRIVER |
| supplier@school.demo | SUPPLIER |
| sysadmin@school.demo | SYSADMIN |

> Note: demo credentials only — do not use in production.

---

## Roles

ENUM values of the `Users.role` column:

`PRINCIPAL`, `INVENTORY`, `ADMIN`, `DRIVER`, `SUPPLIER`, `SYSADMIN`

---

## Project Structure

```
smis/
├── index.html                    # page skeleton (login + app shell)
├── css/                          # UI styles (file per part)
│   └── fonts/                    # local Inter font
├── js/
│   ├── core/                     # api-client, auth, datastore, security, ui-core
│   ├── pages/                    # app pages
│   ├── vendor/tailwind.js        # local Tailwind
│   └── main.js                   # entry point
├── backend/
│   ├── config/db.php             # PDO connection
│   ├── core/                     # bootstrap, Auth, Audit, Response, Ids
│   ├── repositories/             # repository layer
│   └── api/                      # endpoints
├── database/
│   ├── import.php                # import script
│   ├── check.php                 # connection check
│   └── seed_demo.sql             # demo seed
├── school_mis_schema_complete.sql
└── School_MIS_Master_Sheet.md    # spec sheet
```

---

## Security Notes

- Prepared statements (PDO) everywhere in the repository layer.
- bcrypt password hashing.
- Brute-force protection (`failedLoginAttempts`).
- Never commit credentials or `.env` files (excluded via `.gitignore`).

---

## License

Not specified yet — add a `LICENSE` file if needed.
