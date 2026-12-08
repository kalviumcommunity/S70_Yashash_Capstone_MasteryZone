Project: GoalConnect: Mastery Zone
Description
Mastery Zone is a full-stack interactive learning, coding, live collaboration, and proctored certification platform built to help learners master programming, data structures, and software engineering tracks. The platform combines structured concept learning modules, an embedded multi-language Monaco IDE with automated test-case evaluation, hands-on project workspaces, live video study meetings, real-time proctored certification exams with verifiable PDF credentials, comprehensive assessment reports, and a real-time Super Admin control portal.



Key Features
~ User Authentication & Security: Email/Password and Google OAuth authentication with Firebase Auth and JWT sessions, password reset flows, CSRF protection, and role-based access control
~ Structured Learning Tracks & Concept Learning: Guided curriculum modules with full-screen interactive concept learning, progress tracking, and module-level MCQ and coding assessments
~ Multi-Language Coding Compiler & Challenges: Embedded Monaco Editor workspace supporting Python, JavaScript, Java, C, and C++ with batch test-case evaluation, custom STDIN execution, draft persistence, and challenge leaderboards/history
~ Hands-On Project Workspaces: Interactive multi-file project workspaces with task checklists, live execution, automated test suites, and permanent submission reports
~ Proctored Certification Examinations: Timed credential exams combining 20 MCQs and 2 algorithmic coding challenges (40 marks total, 80% passing cutoff) with unified live proctoring (camera, microphone, screen sharing, fullscreen enforcement, tab-switch and reload detection, 5-chance recovery system, and session recording)
~ Verifiable Official Certificates: Automatic PDF certificate generation with unique credential IDs, embedded QR codes, and public verification endpoints (`/verify/:certificateId`)
~ Real-Time Assessment Reports & Analytics: Unified assessment report pages syncing live marks, question-wise MCQ and coding test breakdowns, proctoring audit logs, and PDF export across Certifications, Modules, Challenges, and Projects
~ Live Meetings & Study Sessions: Real-time video conferencing and collaborative sessions powered by Jitsi Meet SDK, MediaPipe background blur, Socket.IO room signaling, and session recording playback
~ Notifications & Help Support: Real-time Socket.IO and email notifications for evaluations, account events, and support tickets with file attachments
~ Super Admin Portal: Dedicated admin dashboard (`/admin`) with live user activity monitoring, user management, learning and coding analytics, assessment mark modification with instant real-time sync, proctoring audit review, recording/storage management, and support ticket resolution



Tech Stack
~ Frontend: React 19, Vite 6, React Router 7, Monaco Editor, Socket.IO Client, Jitsi React SDK, MediaPipe Tasks Vision, React Icons, React Toastify
~ Backend: Node.js, Express 5, Socket.IO, Compression, Busboy, Cookie Parser, CORS
~ Database: MongoDB with Mongoose 8 (and local MongoDB dev runner)
~ Authentication & Email: Firebase Auth / Firebase Admin, JWT, bcrypt, Nodemailer (SMTP / Resend)
~ Code Execution & Media: Isolated multi-language batch code execution (Judge0 / remote sandbox fallback / local sandboxed runner), FFmpeg/FFprobe, PDFKit / pdf-lib, QRCode
~ Hosting: Vercel (Frontend), Render (Backend)



Daily Plan & Timeline
Week 1: Project Setup, Architecture & Core Design
Day 1: Research online learning, coding, and proctored assessment platforms; define scope, tracks, and grading rules.
Day 2: Initialize the monorepo (`client/` and `server/`) on GitHub with environment configuration and project documentation.
Day 3: Design user flows and wireframes for Landing, Dashboard, Coding Hub, Certification Exam, Assessment Reports, and Admin Portal.
Day 4: Establish responsive UI design system, light/dark themes, and reusable layout components.
Day 5: Design MongoDB/Mongoose schemas for Users, Learning Progress, Coding Sessions, Certification Attempts, Issued Certificates, Projects, Meetings, Recordings, Notifications, and Support Tickets.
Day 6: Set up the Express 5 backend with Socket.IO, MongoDB connection pooling, compression, and security middleware (JWT, CSRF, CORS).
Day 7: Initialize the React 19 + Vite 6 frontend with lazy-loaded routing and global state providers (`ThemeContext`, `LoadingContext`, `NotificationContext`).

Week 2: Authentication, Curriculum & Coding Compiler
Day 8: Implement Email/Password and Google OAuth authentication with JWT, Firebase Auth, and forgot/reset password email flows.
Day 9: Build the Landing page, Home dashboard, Profile, Progress tracker, and interest selection flows.
Day 10: Build structured curriculum tracks and Full-Screen Concept Learning workspaces with automated progress syncing.
Day 11: Integrate the Monaco Editor into `MasteryZoneCompilerWorkspace` with Python, JavaScript, Java, C, and C++ support.
Day 12: Implement server-side code execution (`codeExecutionService`) with batch test-case evaluation, custom STDIN, and execution caching.
Day 13: Build Coding Challenges (`ChallengeWorkspaceModal`) and Practical Module Assignments (`PracticalAssignmentModal`) with draft persistence and submission history.
Day 14: Build the multi-file `ProjectWorkspaceModal` with automated project test suites and submission reporting.

Week 3: Proctoring, Certification Exams & Live Collaboration
Day 15: Build the shared proctoring engine (`useProctoredExamController` and `proctoringRecorder`) with camera, microphone, screen-share, fullscreen, and tab-switch/reload monitoring.
Day 16: Implement the 5-chance interruption recovery workflow, incident deduplication, and server-authoritative auto-submission on limit breach.
Day 17: Build `CertificationExamWorkspace` combining 20 MCQs and 2 embedded coding problems with synchronized real-time grading (`40` marks total, `80%` passing cutoff).
Day 18: Implement automated PDF certificate generation (`certificateGenerator`) with QR verification codes and public `/verify/:certificateId` pages.
Day 19: Build the unified `AssessmentReportPage` displaying real-time scores, MCQ/coding test-case breakdowns, proctoring audits, and PDF export.
Day 20: Integrate Mastery Zone Live meetings using Jitsi React SDK, MediaPipe background blur, and session recording storage/playback.
Day 21: Implement real-time Socket.IO notifications, email alerts, and the Help & Support ticket system.

Weeks 4-5: Super Admin Portal, Testing, Optimization & Deployment
Day 22: Build the Super Admin layout and Overview, Users, Live Activity, and Learning/Coding Analytics dashboards.
Day 23: Implement Admin Assessments, Proctoring Audits (`AdminProctoringAuditDetail`), Reports, Recordings, Storage, Help Support, and Settings pages.
Day 24: Add centralized Admin mark modification (`/api/admin/modify-marks`) with real-time Socket.IO and cache synchronization across all user report views.
Day 25: Build automated backend regression and security test suites (`server/test/*.test.js`), covering security, account isolation, compiler languages, admin operations, and certification proctoring/grading.
Day 26: Optimize frontend bundle splitting, compiler typing responsiveness, and batch test-case execution latency.
Day 27: Verify full end-to-end flows across Authentication, Coding, Projects, Live Meetings, Certifications, Reports, and Admin Portal.
Day 28: Audit client ESLint rules, server syntax checks, and edge cases across all routes and report pages.
Day 29: Fix edge-case synchronization bugs in certification reports, coding test grading, and admin cache invalidation.
Day 30: Deploy backend to Render and frontend to Vercel with production environment variables and MongoDB Atlas connectivity.
Day 31: Perform cross-browser verification and verify live production endpoints, recordings, and certificate downloads.
Day 32: Record a walkthrough demo covering learning tracks, coding compiler, proctored certification, live meetings, and admin analytics.
Day 33: Finalize project documentation, README, and presentation materials.
Day 34: Review code quality, security hardening, and performance diagnostics across the entire repository.
Day 35: Conduct user acceptance testing and verify live feedback across all student and admin workflows.
Day 36: Apply final polish and verify zero runtime or console errors on launch.
Day 37: Submit the completed capstone repository and documentation for evaluation.
Day 38: Run final regression suite (`npm run test` and `npm run build`) and archive test artifacts.
Day 39: Prepare live demonstration environment and verify local/cloud deployment readiness.
Day 40: Launch Mastery Zone for final capstone review and evaluation.



Expected Outcome
A fast, reliable, end-to-end learning, coding, live collaboration, and proctored certification platform where learners can master programming tracks, solve multi-language coding challenges and projects, earn verifiable PDF certificates upon clearing the 80% cutoff, review accurate real-time assessment reports, collaborate in live video sessions, and be monitored and supported seamlessly through a real-time Super Admin portal.

Validation Request
Please review the updated project overview, tech stack, and timeline reflecting the current Mastery Zone platform. Feedback and suggestions for further enhancements are welcome!
