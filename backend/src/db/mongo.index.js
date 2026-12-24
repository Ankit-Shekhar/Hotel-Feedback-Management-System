import mongoose from "mongoose";
import { DB_NAME } from "../constants.js";

const connectDb = async () => {
    try {
        const mongoUrl = new URL(process.env.MONGODB_URL);
        if (!['mongodb:', 'mongodb+srv:'].includes(mongoUrl.protocol)
            || mongoUrl.hash) {
            throw new Error("MONGODB_URL must be a MongoDB URI without a fragment");
        }

        if (DB_NAME === "hotel_feedback_loadtest") {
            const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
            if (mongoUrl.protocol !== "mongodb:"
                || !localHosts.has(mongoUrl.hostname.toLowerCase())
                || !["", "/"].includes(mongoUrl.pathname)) {
                throw new Error("Test database mode accepts only a local loopback MongoDB URL");
            }
        }

        mongoUrl.pathname = `/${DB_NAME}`;
        const connectionUrl = mongoUrl.toString();

        //mongoose actually returns an object which we can store in a variable, here its "connectionInstance"
        const connectionInstance = await mongoose.connect(connectionUrl);

        const actualDatabaseName = connectionInstance.connection.db?.databaseName;
        const actualDatabaseHost = connectionInstance.connection.host?.toLowerCase();
        const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
        if (actualDatabaseName !== DB_NAME
            || (DB_NAME === "hotel_feedback_loadtest" && !localHosts.has(actualDatabaseHost))) {
            await mongoose.disconnect();
            throw new Error(`Connected MongoDB target mismatch: expected database ${DB_NAME} on a local host, received ${actualDatabaseName || "none"} on ${actualDatabaseHost || "none"}`);
        }

        console.log(`Database connected successfully! DB HOST: ${connectionInstance.connection.host}`);
    } catch (error) {
        console.log(`Database connection Failed in connection function: ${error}`);

        //whatever process is running now this process below is the reference of it through which we can exit that process
        process.exit(1); // Exit the process with failure
    }
}

export default connectDb
