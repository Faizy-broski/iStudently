import express, { Request, Response, NextFunction } from "express";
import path from "path";

import { config } from "./config/env";
import { cronService } from "./services/cron.service";
import { startFinaJobsRunner } from "./services/fina/jobs-runner.service";
import { startBulkSendJobsRunner } from "./services/bulk-send-jobs-runner.service";
import { registerBulkEmailHandlers } from "./services/bulk-email-handler";
import { reconcileOrphanedJobs } from "./services/timetable-generation.service";
import { reconcileOrphanedImportJobs } from "./services/school-data-import.service";
import schoolRoutes from "./routes/school.routes";
import dashboardRoutes from "./routes/dashboard.routes";
import loginPageConfigRoutes from "./routes/login-page-config.routes";
import schoolDashboardRoutes from "./routes/school-dashboard.routes";
import studentRoutes from "./routes/student.routes";
import parentRoutes from "./routes/parent.routes";
import quotesRoutes from './routes/quotes.routes';
import eventRoutes from "./routes/event.routes";
import libraryRoutes from "./routes/library.routes";
import textbooksRoutes from "./routes/textbooks.routes";
import textbookDeliveriesRoutes from "./routes/textbook-deliveries.routes";
import qirtasiCurriculumRoutes from "./routes/qirtasi/curriculum.routes";
import qirtasiFacetsRoutes from "./routes/qirtasi/facets.routes";
import qirtasiWorksheetsRoutes from "./routes/qirtasi/worksheets.routes";
import jahbadhGradesRoutes from "./routes/jahbadh-grades.routes";
import jahbadhControlRoutes from "./routes/jahbadh-control.routes";
import jahbadhVerifyRoutes from "./routes/jahbadh-verify.routes";
import academicsRoutes from "./routes/academics.routes";
import teacherRoutes from "./routes/teacher.routes";
import timetableRoutes from "./routes/timetable.routes";
import feesRoutes from "./routes/fees.routes";
import salaryRoutes from "./routes/salary.routes";
import schoolServicesRoutes from "./routes/school-services.routes";
import staffRoutes from "./routes/staff.routes";
import customFieldsRoutes from "./routes/custom-fields.routes";
import defaultFieldOrderRoutes from "./routes/default-field-order.routes";
import customFieldCategoryOrderRoutes from "./routes/custom-field-category-order.routes";
import exportTemplatesRoutes from "./routes/export-templates.routes";
import setupStatusRoutes from "./routes/setup-status.routes";
import assignmentsRoutes from "./routes/assignments.routes";
import examsRoutes from "./routes/exams.routes";
import studentDashboardRoutes from "./routes/student-dashboard.routes";
import parentDashboardRoutes from "./routes/parent-dashboard.routes";
import learningResourcesRoutes from "./routes/learning-resources.routes";
import staffDesignationRoutes from "./routes/staff-designation.routes";
import periodsRoutes from "./routes/periods.routes";
import portalRoutes from "./routes/portal.routes";
import accountingRoutes from "./routes/accounting.routes";
import idCardTemplateRoutes from "./routes/id-card-template.routes";
import certificateTemplateRoutes from "./routes/certificate-template.routes";
import mailRoutes from "./routes/mail.routes";
import entryExitRoutes from "./routes/entryExit.routes";
import hostelRoutes from "./routes/hostel.routes";
import attendanceRoutes from "./routes/attendance.routes";
import markingPeriodsRoutes from "./routes/marking-periods.routes";
import markingPeriodGroupsRoutes from "./routes/marking-period-groups.routes";
import billingElementsRoutes from "./routes/billing-elements.routes";
import platformBillingRoutes from "./routes/platform-billing.routes";
import classDiaryRoutes from "./routes/class-diary.routes";
import schoolSettingsRoutes from "./routes/school-settings.routes";
import resourceDashboardsRoutes from "./routes/dashboards.routes";
import resourceLinksRoutes from "./routes/resource-links.routes";
import resourceLinkCategoriesRoutes from "./routes/resource-link-categories.routes";
import attendanceCalendarsRoutes from "./routes/attendance-calendars.routes";
import rolloverRoutes from "./routes/rollover.routes";
import parentAgreementRoutes from "./routes/parent-agreement.routes";
import gradingScalesRoutes from "./routes/grading-scales.routes";
import coursesRoutes from "./routes/courses.routes";
import coursePeriodsFlatRoutes from "./routes/course-periods-flat.routes";
import gradebookRoutes from "./routes/gradebook.routes";
import finalGradesRoutes from "./routes/final-grades.routes";
import reportCardsRoutes from "./routes/report-cards.routes";
import historyMarkingPeriodsRoutes from "./routes/history-marking-periods.routes";
import historicalGradesRoutes from "./routes/historical-grades.routes";
import gradesReportsRoutes from "./routes/grades-reports.routes";
import graduationPathsRoutes from "./routes/graduation-paths.routes";
import schedulingRoutes from "./routes/scheduling.routes";
import scheduleRequestsRoutes from "./routes/schedule-requests.routes";
import roomsRoutes from "./routes/rooms.routes";
import lessonPlansRoutes from "./routes/lesson-plans.routes";
import schoolInventoryRoutes from "./routes/school-inventory.routes";
import calculationsRoutes from "./routes/calculations.routes";
import disciplineRoutes from "./routes/discipline.routes";
import activitiesRoutes from "./routes/activities.routes";
import staffAbsencesRoutes from "./routes/staff-absences.routes";
import humanResourcesRoutes from "./routes/human-resources.routes";
import performanceRoutes from "./routes/performance.routes";
import quizRoutes from "./routes/quiz.routes";
import jitsiRoomRoutes from "./routes/jitsi-room.routes";
import jitsiRoomPollRoutes from "./routes/jitsi-room-poll.routes";
import onlineClassRoutes from "./routes/online-class.routes";
import inspectorDirectoryRoutes from "./routes/inspector-directory.routes";
import inspectionVisitRoutes from "./routes/inspection-visit.routes";
import inspectorTeacherProfileRoutes from "./routes/inspector-teacher-profile.routes";
import inspectionRubricRoutes from "./routes/inspection-rubric.routes";
import inspectionEvaluationRoutes from "./routes/inspection-evaluation.routes";
import inspectionMediaRoutes from "./routes/inspection-media.routes";
import inspectionCoachingRoutes from "./routes/inspection-coaching.routes";
import trainingPrescriptionRoutes from "./routes/training-prescription.routes";
import inspectionReportRoutes from "./routes/inspection-report.routes";
import inspectionSignatureRoutes from "./routes/inspection-signature.routes";
import inspectionAppealRoutes from "./routes/inspection-appeal.routes";
import inspectorBroadcastRoutes from "./routes/inspector-broadcast.routes";
import inspectionForumRoutes from "./routes/inspection-forum.routes";
import inspectionAnalyticsRoutes from "./routes/inspection-analytics.routes";
import finaConsentRoutes from "./routes/fina/consent.routes";
import finaMediaRoutes from "./routes/fina/media.routes";
import finaPostRoutes from "./routes/fina/post.routes";
import finaAlbumRoutes from "./routes/fina/album.routes";
import finaNotificationRoutes from "./routes/fina/notification.routes";
import finaStoryRoutes from "./routes/fina/story.routes";
import finaGroupRoutes from "./routes/fina/group.routes";
import finaEventRoutes from "./routes/fina/event.routes";
import finaThreadRoutes from "./routes/fina/thread.routes";
import finaSupervisorRoutes from "./routes/fina/supervisor.routes";
import finaAuditRoutes from "./routes/fina/audit.routes";
import finaReportRoutes from "./routes/fina/report.routes";
import vaultFieldDefinitionsRoutes from "./routes/vault/field-definitions.routes";
import vaultRecordsRoutes from "./routes/vault/records.routes";
import vaultMediaRoutes from "./routes/vault/media.routes";
import vaultCategoriesRoutes from "./routes/vault/categories.routes";
import "./services/fina/stories.service"; // side effect: registers the 'expire_stories' fina_jobs handler
// The next two imports also register their fina_jobs handlers as a side
// effect of being loaded — named imports here (not bare side-effect
// imports) since this module also needs their cron-starter functions.
import { startAuditChainVerifyCron } from "./services/fina/audit-chain-verify.service";
import { startMonthlyReportCron } from "./services/fina/monthly-report.service";
import { startRetentionPurgeCron } from "./services/fina/retention.service";
import "./services/fina/media-variants.service"; // side effect: registers the 'generate_media_variants' fina_jobs handler
import "./services/fina/consent-withdrawal.service"; // side effect: registers the 'reprocess_student_archive' fina_jobs handler

// Hifzi (Quran memorization) module — Phase 0 + Phase 1.
import quranReferenceRoutes from "./routes/quran/reference.routes";
import hifziSettingsRoutes from "./routes/hifzi/settings.routes";
import hifziCirclesRoutes from "./routes/hifzi/circles.routes";
import hifziStudentsRoutes from "./routes/hifzi/students.routes";
import hifziPlansRoutes from "./routes/hifzi/plans.routes";
import hifziSessionsRoutes from "./routes/hifzi/sessions.routes";
import hifziAttendanceRoutes from "./routes/hifzi/attendance.routes";
import hifziReportsRoutes from "./routes/hifzi/reports.routes";
import hifziCurriculumRoutes from "./routes/hifzi/curriculum.routes";
import hifziGradebookBridgeRoutes from "./routes/hifzi/gradebook-bridge.routes";
import hifziComplianceRoutes from "./routes/hifzi/compliance.routes";
import { startHifziJobsRunner } from "./services/hifzi/jobs";
import { startHifziAbsenceAlertCron } from "./services/hifzi/attendance-alert.service";
// Also registers the 'generate_daily_assignments' hifzi_jobs handler as a
// side effect of being loaded (see backend/src/services/fina/stories.service.ts
// for the equivalent fina_jobs precedent this mirrors).
import { startHifziNightlyAssignmentCron } from "./services/hifzi/plans.service";

import icalRoutes from "./routes/ical.routes";
import publicPagesRoutes from "./routes/public-pages.routes";
import socialAuthRoutes from "./routes/social-auth.routes";
import letterTemplateRoutes from "./routes/letter-template.routes";
import mediaUploadRoutes from "./routes/media-upload.routes";
import authRoutes from "./routes/auth.routes";
import userAgreementRoutes from "./routes/user-agreement.routes";
import twoFARoutes from "./routes/two-fa.routes";
import setupAssistantRoutes from "./routes/setup-assistant.routes";
import embeddedResourcesRoutes from "./routes/embedded-resources.routes";
import embeddedResourceCategoriesRoutes from "./routes/embedded-resource-categories.routes";
import feedbackRoutes from "./routes/feedback.routes";
import physicsLabsRoutes from "./routes/physics-labs.routes";
import vlabyRoutes from "./routes/vlaby.routes";
import jahbadhLabRoutes from "./routes/jahbadh-lab.routes";
import sidebarConfigRoutes from "./routes/sidebar-config.routes";
import speedReadingRoutes from "./routes/speed-reading.routes";
import readingLogsRoutes from "./routes/reading-logs.routes";
import clientErrorsRoutes from "./routes/client-errors.routes";
import signupLinksRoutes from "./routes/signup-links.routes";
import pendingSignupsRoutes from "./routes/pending-signups.routes";
import publicSignupRoutes from "./routes/public-signup.routes";
import credentialsRoutes from "./routes/credentials.routes";
import withdrawalAnalyticsRoutes from "./routes/withdrawal-analytics.routes";
import advancedReportRoutes from "./routes/advanced-report.routes";
import userProfilesRoutes from "./routes/user-profiles.routes";
import trainingRoutes, { trainingPublicRouter } from "./routes/training.routes";
import messagingRoutes from "./routes/messaging.routes";
import grievanceRoutes from "./routes/grievance.routes";
import pushNotificationsRoutes from "./routes/push-notifications.routes";
import schoolDataImportRoutes from "./routes/school-data-import.routes";

const app = express();

// Trust proxy - Important for cPanel deployments
app.set("trust proxy", 1);

// Comprehensive CORS Headers - Works across all browsers
app.use((req: Request, res: Response, next: NextFunction) => {
  // Get allowed origins from config
  const allowedOrigins = config.cors.origins || [
    "http://localhost:3000",
    "http://102.213.183.100:8080",
  ];
  const requestOrigin = req.headers.origin;

  // Check if the request origin is allowed
  const allowedOrigin = allowedOrigins.includes(requestOrigin)
    ? requestOrigin
    : allowedOrigins[0];

  // Set universal CORS headers that work with all browsers
  res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS",
  );
  res.setHeader(
    "Access-Control-Expose-Headers",
    "Content-Length, Content-Type, X-JSON-Response-Count",
  );
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Accept, Accept-Language, Content-Language, Content-Type, Authorization, X-Requested-With, X-API-Key, Origin, X-Locale, X-VLaby-Token, X-Device-Id, X-School-Id",
  );
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Vary", "Origin");

  // Additional security headers
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", `ALLOW-FROM ${allowedOrigin}`);
  res.setHeader("X-XSS-Protection", "1; mode=block");

  // Handle preflight requests
  if (req.method === "OPTIONS") {
    res.status(200).end();
    return;
  }

  next();
});

// Old CORS package - removed to avoid conflicts
// app.use(cors({...})) - Replaced with headers above

// Request timeout middleware (30 seconds)
app.use((req: Request, res: Response, next: NextFunction) => {
  // Set timeout for all requests
  req.setTimeout(30000); // 30 seconds
  res.setTimeout(30000);

  // Set a timer to handle timeout
  const timeout = setTimeout(() => {
    if (!res.headersSent) {
      console.error(`⏱️ Request timeout: ${req.method} ${req.path}`);
      res.status(504).json({
        success: false,
        error: "Request timeout - operation took too long",
      });
    }
  }, 30000);

  // Clear timeout when response finishes
  res.on("finish", () => clearTimeout(timeout));
  res.on("close", () => clearTimeout(timeout));

  next();
});

// CORS headers are already set above - don't use cors package to avoid conflicts

// Standard body limit for most routes
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ limit: "2mb", extended: true }));

// Request logging middleware
app.use((req: Request, _res: Response, next: NextFunction) => {
  // Only log errors in production, all requests in development
  // Request logging disabled for performance
  next();
});

// Health check endpoint (no auth required)
app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "OK",
    message: "API is running",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
  });
});

// Debug endpoints disabled in production

// API status endpoint (no auth required)
app.get("/api/status", (_req: Request, res: Response) => {
  res.json({
    status: "OK",
    message: "Studently API is running",
    version: "1.0.0",
    timestamp: new Date().toISOString(),
  });
});

// Root route
app.get("/", (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: "Studently School Management API",
    version: "1.0.0",
    endpoints: {
      health: "/health",
      schools: "/api/schools",
      dashboard: "/api/dashboard",
      schoolDashboard: "/api/school-dashboard",
      students: "/api/students",
      parents: "/api/parents",
      events: "/api/events",
      library: "/api/library",
      academics: "/api/academics",
      teachers: "/api/teachers",
      timetable: "/api/timetable",
    },
  });
});

// Helper to register routes at both /api/path and /path for flexibility
const registerRoutes = (path: string, router: any) => {
  app.use(`/api${path}`, router); // Standard: /api/academics, /api/schools, etc.
  app.use(path, router); // cPanel/Root: /academics, /schools, etc.
};

// iCal routes registered FIRST so the public /subscribe/:token endpoint is never
// intercepted by routers that apply global authenticate middleware (e.g. rolloverRoutes).
registerRoutes("", icalRoutes); // /api/ical/link  (auth)  and /api/ical/subscribe/:token  (public)
// Public report-card verification (QR on printed Jahbadh cards; no sign-in, rate-limited), before
// any router that applies authenticate globally.
registerRoutes("/jahbadh-verify", jahbadhVerifyRoutes);

// Public Pages plugin — registered before all auth routes.
// Contains both public GET routes (/api/public/:slug/...) and
// admin config routes (/api/public/config/settings) with inline auth middleware.
registerRoutes("/public", publicPagesRoutes);

// Social Auth — public OAuth routes (no auth required).
// Initiates and handles Google/Microsoft OAuth callbacks.
registerRoutes("/auth/social", socialAuthRoutes);

// Register all routes using helper for dual-path support
registerRoutes("/schools", schoolRoutes);
registerRoutes('/quotes', quotesRoutes);
registerRoutes("/dashboard", dashboardRoutes);
registerRoutes("/login-page-config", loginPageConfigRoutes);
registerRoutes("/school-dashboard", schoolDashboardRoutes);
registerRoutes("/students", studentRoutes);
registerRoutes("/parents", parentRoutes);
registerRoutes("/events", eventRoutes);
registerRoutes("/library", libraryRoutes);
registerRoutes("/textbooks", textbooksRoutes);
registerRoutes("/textbook-deliveries", textbookDeliveriesRoutes);
registerRoutes("/qirtasi/curriculum", qirtasiCurriculumRoutes);
registerRoutes("/qirtasi/facets", qirtasiFacetsRoutes);
registerRoutes("/qirtasi/worksheets", qirtasiWorksheetsRoutes);
registerRoutes("/jahbadh-grades", jahbadhGradesRoutes);
registerRoutes("/jahbadh-control", jahbadhControlRoutes);
registerRoutes("/academics", academicsRoutes);
registerRoutes("/teachers", teacherRoutes);
registerRoutes("/timetable", timetableRoutes);
registerRoutes("/fees", feesRoutes);
registerRoutes("/salary", salaryRoutes);
registerRoutes("/school-services", schoolServicesRoutes);
registerRoutes("/staff", staffRoutes);
registerRoutes("/custom-fields", customFieldsRoutes);
registerRoutes("/export-templates", exportTemplatesRoutes);
registerRoutes("/default-field-orders", defaultFieldOrderRoutes);
registerRoutes("/custom-field-category-orders", customFieldCategoryOrderRoutes);
registerRoutes("/setup", setupStatusRoutes);
registerRoutes("/assignments", assignmentsRoutes);
registerRoutes("/exams", examsRoutes);
registerRoutes("/learning-resources", learningResourcesRoutes);
registerRoutes("/periods", periodsRoutes);
registerRoutes("/portal", portalRoutes);
registerRoutes("/student-dashboard", studentDashboardRoutes);
registerRoutes("/parent-dashboard", parentDashboardRoutes);
registerRoutes("/user-agreements", userAgreementRoutes);
registerRoutes("/two-fa", twoFARoutes);
registerRoutes("/staff-designations", staffDesignationRoutes);
registerRoutes("/accounting", accountingRoutes);
registerRoutes("/id-card-templates", idCardTemplateRoutes);
registerRoutes("/certificate-templates", certificateTemplateRoutes);
registerRoutes("/letter-templates", letterTemplateRoutes);
registerRoutes("/media", mediaUploadRoutes);
registerRoutes("/mail", mailRoutes);
registerRoutes("/entry-exit", entryExitRoutes);
registerRoutes("/hostel", hostelRoutes);
registerRoutes("/attendance", attendanceRoutes);
registerRoutes("/marking-periods", markingPeriodsRoutes);
registerRoutes("/marking-period-groups", markingPeriodGroupsRoutes);
registerRoutes("/billing-elements", billingElementsRoutes);
registerRoutes("/platform-billing", platformBillingRoutes);
registerRoutes("/class-diary", classDiaryRoutes);
registerRoutes("/school-settings", schoolSettingsRoutes);
registerRoutes("/setup-assistant", setupAssistantRoutes);
registerRoutes("/auth", authRoutes);
registerRoutes("/resource-dashboards", resourceDashboardsRoutes);
registerRoutes("/resource-links", resourceLinksRoutes);
registerRoutes("/resource-link-categories", resourceLinkCategoriesRoutes);
registerRoutes("/embedded-resources", embeddedResourcesRoutes);
registerRoutes("/embedded-resource-categories", embeddedResourceCategoriesRoutes);
registerRoutes("/feedback", feedbackRoutes);
registerRoutes("/physics-labs", physicsLabsRoutes);
registerRoutes("/vlaby", vlabyRoutes);
registerRoutes("/jahbadh-lab", jahbadhLabRoutes);
registerRoutes("/sidebar-config", sidebarConfigRoutes);
registerRoutes("/signup-links", signupLinksRoutes);
registerRoutes("/pending-signups", pendingSignupsRoutes);
// Public signup — registered BEFORE auth routes so no middleware intercepts it
registerRoutes("/public-signup", publicSignupRoutes);
// Training Center — public routes first (no auth), then admin routes
registerRoutes("/training/public", trainingPublicRouter);
registerRoutes("/training", trainingRoutes);
registerRoutes("/credentials", credentialsRoutes);
registerRoutes("/analytics/withdrawal", withdrawalAnalyticsRoutes);
registerRoutes("/user-profiles", userProfilesRoutes);
registerRoutes("/messaging", messagingRoutes);
registerRoutes("/grievances", grievanceRoutes);
registerRoutes("/push", pushNotificationsRoutes);
registerRoutes("/attendance-calendars", attendanceCalendarsRoutes);
registerRoutes("/advanced-report", advancedReportRoutes);
registerRoutes("/school-data-import", schoolDataImportRoutes);

// Grades module routes
registerRoutes("/grading-scales", gradingScalesRoutes);
registerRoutes("/courses", coursesRoutes);
registerRoutes("/course-periods", coursePeriodsFlatRoutes);
registerRoutes("/gradebook", gradebookRoutes);
registerRoutes("/final-grades", finalGradesRoutes);
registerRoutes("/report-cards", reportCardsRoutes);
registerRoutes("/history-marking-periods", historyMarkingPeriodsRoutes);
registerRoutes("/historical-grades", historicalGradesRoutes);
registerRoutes("/grades-reports", gradesReportsRoutes);
registerRoutes("/graduation-paths", graduationPathsRoutes);

// Scheduling module routes
registerRoutes("/scheduling", schedulingRoutes);
registerRoutes("/schedule-requests", scheduleRequestsRoutes);
registerRoutes("/rooms", roomsRoutes);
registerRoutes("/lesson-plans", lessonPlansRoutes);
registerRoutes("/school-inventory", schoolInventoryRoutes);
registerRoutes("/", calculationsRoutes);
registerRoutes("/", disciplineRoutes);
registerRoutes("/", activitiesRoutes);
registerRoutes("/staff-absences", staffAbsencesRoutes);
registerRoutes("/human-resources", humanResourcesRoutes);
registerRoutes("/performance", performanceRoutes);
registerRoutes("/quiz", quizRoutes);
registerRoutes("/speed-reading", speedReadingRoutes);
// The web Reading Logs pages call /reading-logs; the router existed but was never mounted.
registerRoutes("/reading-logs", readingLogsRoutes);
// Mobile app crash / error reports (logged, not stored).
registerRoutes("/client-errors", clientErrorsRoutes);
registerRoutes("/jitsi/rooms", jitsiRoomRoutes);
registerRoutes("/jitsi/polls", jitsiRoomPollRoutes);
registerRoutes("/online-classes", onlineClassRoutes);
registerRoutes("/inspectors", inspectorDirectoryRoutes);
registerRoutes("/inspection-visits", inspectionVisitRoutes);
registerRoutes("/inspector-teachers", inspectorTeacherProfileRoutes);
registerRoutes("/inspection-rubrics", inspectionRubricRoutes);
registerRoutes("/inspection-evaluations", inspectionEvaluationRoutes);
registerRoutes("/inspection-media", inspectionMediaRoutes);
registerRoutes("/inspection-coaching", inspectionCoachingRoutes);
registerRoutes("/training-prescriptions", trainingPrescriptionRoutes);
registerRoutes("/inspection-reports", inspectionReportRoutes);
registerRoutes("/inspection-signatures", inspectionSignatureRoutes);
registerRoutes("/inspection-appeals", inspectionAppealRoutes);
registerRoutes("/inspector-broadcasts", inspectorBroadcastRoutes);
registerRoutes("/inspection-forum", inspectionForumRoutes);
registerRoutes("/inspection-analytics", inspectionAnalyticsRoutes);
registerRoutes("/fina/consents", finaConsentRoutes);
registerRoutes("/fina/media", finaMediaRoutes);
registerRoutes("/fina/posts", finaPostRoutes);
registerRoutes("/fina/albums", finaAlbumRoutes);
registerRoutes("/fina/notifications", finaNotificationRoutes);
registerRoutes("/fina/stories", finaStoryRoutes);
registerRoutes("/fina/groups", finaGroupRoutes);
registerRoutes("/fina/events", finaEventRoutes);
registerRoutes("/fina/threads", finaThreadRoutes);
registerRoutes("/fina/supervisor", finaSupervisorRoutes);
registerRoutes("/fina/audit", finaAuditRoutes);
registerRoutes("/fina/reports", finaReportRoutes);
registerRoutes("/vault/field-definitions", vaultFieldDefinitionsRoutes);
registerRoutes("/vault/records", vaultRecordsRoutes);
registerRoutes("/vault/media", vaultMediaRoutes);
registerRoutes("/vault/categories", vaultCategoriesRoutes);
registerRoutes("/quran", quranReferenceRoutes);
registerRoutes("/hifzi/settings", hifziSettingsRoutes);
registerRoutes("/hifzi/circles", hifziCirclesRoutes);
registerRoutes("/hifzi/students", hifziStudentsRoutes);
registerRoutes("/hifzi/plans", hifziPlansRoutes);
registerRoutes("/hifzi/sessions", hifziSessionsRoutes);
registerRoutes("/hifzi/attendance", hifziAttendanceRoutes);
registerRoutes("/hifzi/curriculum", hifziCurriculumRoutes);
registerRoutes("/hifzi/gradebook", hifziGradebookBridgeRoutes);
registerRoutes("/hifzi/compliance", hifziComplianceRoutes);
registerRoutes("/hifzi", hifziReportsRoutes);

// Qaida module routes
import qaidaProgressRoutes from "./routes/qaida/progress.routes";
import qaidaStationRoutes from "./routes/qaida/station.routes";
import qaidaSessionRoutes from "./routes/qaida/session.routes";
import qaidaReportRoutes from "./routes/qaida/report.routes";

registerRoutes("/qaida/progress", qaidaProgressRoutes);
registerRoutes("/qaida/station", qaidaStationRoutes);
registerRoutes("/qaida/session", qaidaSessionRoutes);
registerRoutes("/qaida/report", qaidaReportRoutes);

// Miqat module routes
import miqatDevicesRoutes from "./routes/miqat/devices.routes";
import miqatAttendanceRoutes from "./routes/miqat/attendance.routes";
import miqatPermissionsRoutes from "./routes/miqat/permissions.routes";
import miqatSchoolsRoutes from "./routes/miqat/schools.routes";
import miqatCardsRoutes from "./routes/miqat/cards.routes";
import miqatReportsRoutes from "./routes/miqat/reports.routes";
import miqatStaffCodeRoutes from "./routes/miqat/staff-code.routes";

registerRoutes("/miqat/devices", miqatDevicesRoutes);
registerRoutes("/miqat/attendance", miqatAttendanceRoutes);
registerRoutes("/miqat/permissions", miqatPermissionsRoutes);
registerRoutes("/miqat/schools", miqatSchoolsRoutes);
registerRoutes("/miqat/cards", miqatCardsRoutes);
registerRoutes("/miqat/reports", miqatReportsRoutes);
registerRoutes("/miqat/staff-code", miqatStaffCodeRoutes);
import { startMiqatNightlyJobs } from "./jobs/miqat-nightly.job";

// Weather Integration & Safety Alerts module routes
import weatherConfigRoutes from "./routes/weather/config.routes";
import weatherAlertsRoutes from "./routes/weather/alerts.routes";

registerRoutes("/weather/config", weatherConfigRoutes);
registerRoutes("/weather/alerts", weatherAlertsRoutes);
import { startWeatherAlertsJob } from "./jobs/weather-alerts.job";

// Forty Hadith of an-Nawawi module routes
import hadithFortyProgressRoutes from "./routes/hadith-forty/progress.routes";
import hadithFortyQuizRoutes from "./routes/hadith-forty/quiz.routes";
import hadithFortyClassRoutes from "./routes/hadith-forty/class.routes";
import hadithFortyContentRoutes from "./routes/hadith-forty/content.routes";

registerRoutes("/hadith-forty", hadithFortyProgressRoutes);
registerRoutes("/hadith-forty/quiz", hadithFortyQuizRoutes);
registerRoutes("/hadith-forty/class", hadithFortyClassRoutes);
registerRoutes("/hadith-forty/content", hadithFortyContentRoutes);

// Parent agreement: sign-in gate for parents/students and the admin setting.
registerRoutes("/parent-agreement", parentAgreementRoutes);

// Rollover + enrollment history. The router's paths carry their own /rollover and /enrollment
// prefixes and it runs authenticate on every request, so it only receives requests under those
// prefixes (mounted bare at "/", it made every later route, including the 404, require auth).
const rolloverOnly = (req: Request, res: Response, next: NextFunction) =>
  /^\/(rollover|enrollment)(\/|$)/.test(req.path) ? rolloverRoutes(req, res, next) : next();
registerRoutes("", rolloverOnly);

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: "Route not found",
    path: req.path,
  });
});

// Global error handler
app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
  console.error("Global error handler:", err);

  // Prevent sending multiple responses
  if (res.headersSent) {
    return next(err);
  }

  return res.status(500).json({
    success: false,
    error: "Internal server error",
    message: config.nodeEnv === "development" ? err.message : undefined,
  });
});

// Start server
const PORT = config.port;

// Handle unhandled promise rejections
process.on("unhandledRejection", (reason: any, promise: Promise<any>) => {
  console.error("❌ Unhandled Rejection at:", promise, "reason:", reason);
  // Don't exit process, just log the error
});

// Handle uncaught exceptions
process.on("uncaughtException", (error: Error) => {
  console.error("❌ Uncaught Exception:", error);
  // Log but don't exit immediately to allow graceful shutdown
});

app.listen(PORT, () => {
  console.log("=================================");
  console.log("🚀 Studently Backend API");
  console.log("=================================");
  console.log(`📡 Server: http://localhost:${PORT}`);
  console.log(`🌍 Environment: ${config.nodeEnv}`);
  console.log(`🔗 Frontend: ${config.frontend.url}`);
  console.log("=================================");

  // Initialize automated cron jobs for payroll
  console.log("\n⏰ Starting automated services...");
  cronService.init();
  startFinaJobsRunner();
  registerBulkEmailHandlers();
  startBulkSendJobsRunner();
  startAuditChainVerifyCron();
  startMonthlyReportCron();
  startRetentionPurgeCron();
  startHifziJobsRunner();
  startHifziAbsenceAlertCron();
  startMiqatNightlyJobs();
  startHifziNightlyAssignmentCron();
  startWeatherAlertsJob();

  // Reconcile any timetable generation jobs left 'running'/'queued' from
  // before a restart (crash-safety — see timetable-generation.service.ts).
  // Fire-and-forget, non-blocking.
  reconcileOrphanedJobs().catch((err) =>
    console.error("Error reconciling orphaned timetable generation jobs:", err)
  );

  // Same crash-safety pattern for school-data-import jobs — see
  // reconcileOrphanedImportJobs' doc comment.
  reconcileOrphanedImportJobs().catch((err) =>
    console.error("Error reconciling orphaned school-data-import jobs:", err)
  );

  console.log("=================================\n");
});

export default app;
