# SSVGI AI Young Innovators 2027

The School Category of AI Innovation & Hackathon 2027. The React + Vite website uses a Node.js API and MySQL database for registrations and organiser tools.

## Event and eligibility

- Open to Class 11th and 12th students.
- Teams must have 2 or 3 students, including the leader. Every member must be in Class 11th or 12th.
- Registration is free; no programming experience is required.
- Submit the registration and idea presentation by 15 January 2027. Shortlisted teams will be contacted by 20 January 2027.
- The in-person event is on 28 January 2027 at SSVGI, 10th Km Bareilly-Nainital Road, near Dohna Railway Station, Bareilly, Uttar Pradesh.
- School focus areas: AI-Based Ideas, No-Code AI Projects, Teachable Machine, and Smart Solutions for Daily Life.

## MySQL setup

1. Start MySQL and create the database/table using [`database.sql`](database.sql), or run `CREATE DATABASE ssvgi_hackai;` and use that database.
2. Set `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE` in `.env`.
3. Install dependencies and start the app. The server creates the dashboard tables and safely adds missing registration columns without dropping existing submissions.

```powershell
npm.cmd install
npm.cmd run dev
```

Open the Vite URL printed in the terminal. The API runs on port 5000 by default. Check for `MySQL database ready.` in the server output.

## Admin dashboard

Open `/admin/login`. Create the initial Super Admin account in a terminal from the project folder; the password is entered privately and is not stored in the source files:

```powershell
npm.cmd run admin:create
```

The default Super Admin login ID is `anuragverma090707@gmail.com`. New authorised accounts can use a unique email, phone number, or username as their login ID. Use a password with at least 12 characters.

Reset an account password from the project terminal:

```powershell
npm.cmd run admin:reset-password -- <login-id>
```

The admin dashboard shows only School Level Class 11th and 12th registrations, with a single online Round 1 screening. It includes registration search and filters, team profiles, status management, protected PPT/PDF preview, judge accounts and assignments, rubric scoring, results, announcements, reports, role management, password settings, and audit history. PDFs preview inline; PowerPoint files are converted locally to PDF using Microsoft PowerPoint on Windows, then previewed in the dashboard. Registration data is written to MySQL when the form is submitted, and the open dashboard refreshes registration lists and overview counts every 10 seconds. Super Admin and Admin accounts can manage organiser data; Judge accounts only see assigned eligible teams and their own evaluations.

Published announcements and winners appear on the public website. Registration details and admin records are stored in MySQL. PPT/PDF files are stored in the local `uploads/` folder; the database keeps their file metadata and path.

The forgot-password page explains how an account holder can contact the Super Admin. Email-based password recovery requires an email service, which is not configured in this project.

## Production build

```powershell
npm.cmd run build
npm.cmd run server
```

Configure the MySQL environment variables on the Node.js host. Keep `uploads/` on persistent storage and use HTTPS in production.

## Contact

SSVGI: +91 75994 71144 | ssvgidigital@gmail.com. Address: 10th Km, Bareilly-Nainital Road, Near Dohna Railway Station, Bareilly, Uttar Pradesh.
