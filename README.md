# SMIS — School Management Information System

نظام إدارة معلومات مدرسية متكامل (واجهة أمامية + واجهة خلفية) مبني على **PHP 8+ / MySQL (MariaDB)** ويعمل على بيئة **XAMPP**.
A full-stack School Management Information System built on **PHP 8+ / MySQL (MariaDB)** and designed to run on **XAMPP**.

---

## المحتويات / Table of Contents

- [نظرة عامة / Overview](#نظرة-عامة--overview)
- [المزايا / Features](#المزايا--features)
- [المعمارية / Architecture](#المعمارية--architecture)
- [المتطلبات / Requirements](#المتطلبات--requirements)
- [التثبيت / Installation](#التثبيت--installation)
- [حسابات تجريبية / Demo Accounts](#حسابات-تجريبية--demo-accounts)
- [الأدوار والصلاحيات / Roles](#الأدوار-والصلاحيات--roles)
- [بنية المشروع / Project Structure](#بنية-المشروع--project-structure)
- [ملاحظات الأمان / Security Notes](#ملاحظات-الأمان--security-notes)

---

## نظرة عامة / Overview

**بالعربية:**
SMIS نظام إدارة مدرسي يغطي العمليات الأكاديمية والإدارية والمخزون والمشتريات والنقل. تتكوّن الواجهة الأمامية من HTML/CSS/JS خالص (بدون خطوة بناء)، بينما تتكوّن الواجهة الخلفية من PHP يعتمد على طبقات `Config → Core → Repository → API` مع اتصال PDO آمن.

**English:**
SMIS is a school management system covering academic, administrative, inventory, procurement and transport operations. The frontend is plain HTML/CSS/JS (no build step); the backend is layered PHP (`Config → Core → Repository → API`) with a secure PDO connection.

---

## المزايا / Features

| الوحدة / Module | الوصف / Description |
|---|---|
| Dashboard | نظرة عامة وإحصاءات — overview & KPIs |
| Students | إدارة الطلاب والملفات — student records management |
| Classes & Staff | الفصول والموظفون — classes and staff |
| Inventory | الأصناف، المخزون الفعلي، حركات المخزون — items, physical inventory, stock movements |
| Procurement | طلبات الشراء، أوامر الشراء والتسليمات، طلبات العروض — PRs, POs/deliveries, RFQs & quotations |
| Maintenance | الصيانة والأعطال — maintenance requests & incidents |
| Transport | المركبات، المسارات، الرحلات — vehicles, routes, trips |
| Invoices & Payments | الفواتير والمدفوعات — invoices and payments |
| Planning | التخطيط — planning |
| Reports | التقارير — reporting |
| Notifications | الإشعارات — notifications |
| Audit | سجل التدقيق — audit trail |

---

## المعمارية / Architecture

```
js/                     → الواجهة الأمامية / Frontend (SPA-style, vanilla JS)
  core/                 → api-client, auth, datastore, security, ui-core
  pages/                → كل صفحة في ملف مستقل / one file per page
backend/
  config/db.php         → اتصال PDO مشترك / shared PDO connection
  core/                 → bootstrap, Auth, Audit, Response, Ids
  repositories/         → الوصول إلى قاعدة البيانات / data access (Repository pattern)
  api/*.php             → نقاط النهاية JSON / JSON endpoints
database/
  import.php            → سكربت الاستيراد / import helper
  check.php             → فحص الاتصال / connection check
  seed_demo.sql         → بيانات تجريبية / demo seed data
school_mis_schema_complete.sql → المخطط الكامل / full schema
```

مبدأ التصميم: **لا SQL خام داخل ملفات HTML/JS**؛ كل استعلام معزول في طبقة المستودع (Repository)، ونقاط النهاية ترجع JSON موحّد.
Design principle: **no raw SQL in HTML/JS**; all queries live in the Repository layer and endpoints return a consistent JSON envelope.

---

## المتطلبات / Requirements

- PHP **8.0+** (تم التطوير على XAMPP)
- MySQL **8.0.16+** أو MariaDB **10.5+**
- InnoDB + `utf8mb4`
- متصفح حديث / a modern browser

---

## التثبيت / Installation

**1) ضع المشروع في مجلد الويب / Place the project in your web root**

```
C:\xampp\htdocs\smis
```

**2) شغّل Apache و MySQL من لوحة XAMPP / Start Apache & MySQL from the XAMPP Control Panel.**

**3) أنشئ قاعدة البيانات واستورد البيانات / Create the database and import data**

الطريقة الأسهل عبر السكربت المرفق / easiest via the bundled script:

```powershell
C:\xampp\php\php.exe database\import.php
```

يستورد السكربت بالترتيب: `school_mis_schema_complete.sql` ثم `seed_demo.sql`.
The script imports, in order: `school_mis_schema_complete.sql`, then `seed_demo.sql`.

يمكنك أيضاً الاستيراد يدوياً عبر phpMyAdmin بترتيب الملفات نفسه.
You can also import manually through phpMyAdmin, in the same file order.

**4) اضبط إعدادات الاتصال (اختياري) / Configure connection (optional)**

الإعدادات الافتراضية: `127.0.0.1:3306`, user `root`, password فارغ. يمكن تجاوزها بمتغيرات البيئة:
Defaults are `127.0.0.1:3306`, user `root`, empty password. Override via environment variables:

```
SMIS_DB_HOST  SMIS_DB_PORT  SMIS_DB_NAME  SMIS_DB_USER  SMIS_DB_PASS
```

**5) افتح النظام / Open the app**

```
http://localhost/smis/
```

---

## حسابات تجريبية / Demo Accounts

كلمة المرور لكل الحسابات: `SmisDemo#2026`
Password for every account: `SmisDemo#2026`

| البريد / Email | الدور / Role |
|---|---|
| principal@school.demo | PRINCIPAL |
| inventory@school.demo | INVENTORY |
| admin@school.demo | ADMIN |
| driver@school.demo | DRIVER |
| supplier@school.demo | SUPPLIER |
| sysadmin@school.demo | SYSADMIN |

> ملاحظة: هذه حسابات تجريبية فقط — لا تستخدمها في بيئة إنتاج.
> Note: demo credentials only — do not use in production.

---

## الأدوار والصلاحيات / Roles

قيم ENUM في عمود `Users.role`:
`PRINCIPAL`, `INVENTORY`, `ADMIN`, `DRIVER`, `SUPPLIER`, `SYSADMIN`

---

## بنية المشروع / Project Structure

```
smis/
├── index.html                    # هيكل الصفحة / page skeleton (login + app shell)
├── css/                          # أنماط الواجهة / UI styles (file per part)
│   └── fonts/                    # خط Inter محلي / local Inter font
├── js/
│   ├── core/                     # api-client, auth, datastore, security, ui-core
│   ├── pages/                    # صفحات النظام / app pages
│   ├── vendor/tailwind.js        # نسخة محلية / local Tailwind
│   └── main.js                   # نقطة الدخول / entry point
├── backend/
│   ├── config/db.php             # PDO connection
│   ├── core/                     # bootstrap, Auth, Audit, Response, Ids
│   ├── repositories/             # طبقة المستودع / repository layer
│   └── api/                      # نقاط النهاية / endpoints
├── database/
│   ├── import.php                # سكربت الاستيراد / import script
│   ├── check.php                 # فحص الاتصال / connection check
│   └── seed_demo.sql             # بيانات تجريبية / demo seed
├── school_mis_schema_complete.sql
└── School_MIS_Master_Sheet.md    # ورقة المواصفات / spec sheet
```

---

## ملاحظات الأمان / Security Notes

- استعلامات محضرة (PDO prepared statements) في كل طبقة المستودع — prepared statements everywhere.
- تشفير كلمات المرور (bcrypt) — bcrypt password hashing.
- حماية من هجمات القوة الغاشمة (`failedLoginAttempts`) — brute-force protection.
- لا تُرفع بيانات الاتصال أو ملفات `.env` إلى المستودع (مستثناة في `.gitignore`).
  Never commit credentials or `.env` files (excluded via `.gitignore`).

---

## الترخيص / License

لم يُحدَّد بعد — أضف ملف `LICENSE` عند الحاجة.
Not specified yet — add a `LICENSE` file if needed.
