import dotenv from "dotenv"
import connectDb from "./db/mongo.index.js";
import connectRedis from "./db/redis.index.js";
import { app } from "./app.js";
import { Admin } from "./models/admin.model.js";

dotenv.config({
    path: './.env'
});

const seedDefaultAdmin = async () => {
    if (process.env.SEED_DEFAULT_ADMIN !== "true") {
        return;
    }

    const username = process.env.DEFAULT_ADMIN_USERNAME?.trim();
    const password = process.env.DEFAULT_ADMIN_PASSWORD;

    if (!username || !password) {
        throw new Error("DEFAULT_ADMIN_USERNAME and DEFAULT_ADMIN_PASSWORD are required when SEED_DEFAULT_ADMIN=true");
    }

    const admin = await Admin.findOne({ username });

    if (admin) {
        console.log(`Default admin "${username}" already exists; skipping seed.`);
        return;
    }

    await Admin.create({ username, password });
    console.log(`Default admin "${username}" seeded.`);
};

connectDb()
//application is starting to listen using the Database
.then(async () => {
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
});
