import dotenv from "dotenv"
import connectRedis from "./db/redis.index.js";
import { app } from "./app.js";
import { Admin } from "./models/admin.model.js";
import { Hotel } from "./models/hotel.model.js";

dotenv.config({
    path: './.env'
});

const seedDefaultAdmin = async () => {
	if (process.env.SEED_DEFAULT_ADMIN !== "true") return;

	const username = process.env.DEFAULT_ADMIN_USERNAME?.trim();
	const password = process.env.DEFAULT_ADMIN_PASSWORD;
	if (!username || !password || password.length < 12) {
		throw new Error("Default admin seeding requires DEFAULT_ADMIN_USERNAME and a DEFAULT_ADMIN_PASSWORD of at least 12 characters");
	}

    const admin = await Admin.findOne({ username });

    if (!admin) {
        await Admin.create({
            username,
            password
        });
		console.log("Default admin seeded from environment configuration");
        return;
    }

	console.log("Default admin already exists; seed left unchanged");
};

const ensureHotelIndexes = async () => {
    const indexes = await Hotel.collection.indexes().catch((error) => {
        if (error?.code === 26 || error?.codeName === "NamespaceNotFound") return [];
        throw error;
    });
    for (const index of indexes) {
        if (index.unique && Object.keys(index.key || {}).length === 1 && index.key.name === 1) {
            await Hotel.collection.dropIndex(index.name);
        }
    }
    await Hotel.createIndexes();
};

import("./db/mongo.index.js")
.then(({ default: connectDb }) => connectDb())
//application is starting to listen using the Database
.then(async () => {
    await ensureHotelIndexes();
    await seedDefaultAdmin();
    await connectRedis();
})
.then(() => {
    app.listen(process.env.PORT || 8000, () => {
        console.log(`Server is running on port ${process.env.PORT || 8000}`);
    });
})
.catch((error) => {
    console.error(`Database connection failed: ${error}`);
    process.exitCode = 1;
});
