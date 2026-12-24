
const PRODUCTION_DB_NAME = "hotelFeedbackManagementSystem"
const TEST_DB_NAME = "hotel_feedback_loadtest"
const databaseMode = process.env.APP_DATABASE_ENV

if (databaseMode !== undefined && databaseMode !== "test" && databaseMode !== "production") {
	throw new Error("APP_DATABASE_ENV must be either test or production when provided")
}

if (databaseMode === "test" && (process.env.NODE_ENV || "").toLowerCase() === "production") {
	throw new Error("APP_DATABASE_ENV=test is not allowed when NODE_ENV=production")
}

// No environment variable can supply an arbitrary database name. Test mode selects
// this one fixed database; all other modes preserve the historical production name.
export const DB_NAME = databaseMode === "test" ? TEST_DB_NAME : PRODUCTION_DB_NAME
