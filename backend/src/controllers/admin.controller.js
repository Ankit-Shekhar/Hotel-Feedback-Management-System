import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiErrors.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Admin } from "../models/admin.model.js";
import { Hotel } from "../models/hotel.model.js";
import { Feedback } from "../models/feedback.model.js";
import { getCache, setCache, deleteCache, deleteCachePattern } from "../utils/cache.js";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { Manager } from "../models/manager.model.js";
import { PaymentRequest } from "../models/paymentRequest.model.js";
import { PaymentAttempt } from "../models/paymentAttempt.model.js";
import { HotelDailyCounter } from "../models/hotelDailyCounter.model.js";
import { RazorpayWebhookEvent } from "../models/razorpayWebhookEvent.model.js";
import { deleteCloudinaryImage } from "../utils/cloudinary.js";

// Generate JWT token for admin
// we dont use "asyncHandler" here because this function is not a controller function, its just a utility function to generate tokens
const generateAdminToken = async (adminId) => {
    try {
        if (!process.env.ADMIN_TOKEN_SECRET) {
            throw new ApiError(500, "ADMIN_TOKEN_SECRET is not configured")
        }

        // finding the admin in DB on the basis of "adminId" and generating JWT token
        const admin = await Admin.findById(adminId);

        // generate token with admin id
        const token = jwt.sign(
            {
                _id: admin._id,
                username: admin.username
            },
            process.env.ADMIN_TOKEN_SECRET,
            {
                expiresIn: process.env.ADMIN_TOKEN_EXPIRY || "7d"
            }
        );

        return token;
    } catch (error) {
        throw new ApiError(500, "Something went wrong while generating admin token");
    }
};

// Login admin with credentials validation
const loginAdmin = asyncHandler(async (req, res) => {
    // LOGIC :: THAT HAS TO BE EXECUTED.
    // 1. get data from "req.body"
    // 2. validate username and password
    // 3. find the admin from DB
    // 4. check if provided password is correct using isPasswordCorrect method from admin model
    // 5. if correct password is given then generate "JWT Token"
    // 6. send JWT Token to admin through response
    // 7. give response (logged in)

    const { username, password } = req.body;

    // Validation: Check required fields
    if (!username || !username.trim()) {
        throw new ApiError(400, "Username is required");
    }

    if (!password) {
        throw new ApiError(400, "Password is required");
    }

    // Find admin by username
    const admin = await Admin.findOne({ username: username.trim() });

    if (!admin) {
        throw new ApiError(404, "Admin does not exist");
    }

    // Check if provided password is correct
    // we have already made a method "isPasswordCorrect" using "adminSchema.methods" in admin.model.js
    const isPasswordValid = await admin.isPasswordCorrect(password);

    if (!isPasswordValid) {
        throw new ApiError(401, "Invalid admin credentials");
    }

    // Generate JWT token
    const token = await generateAdminToken(admin._id);

    // Get admin data without password
    const loggedInAdmin = await Admin.findById(admin._id).select("-password");

    // Cookie options for secure transmission
    const options = {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax"
    };

    // Return response with token in cookie and body
    return res.status(200)
        .cookie("adminToken", token, options)
        .json(
            new ApiResponse(
                200,
                "Admin logged in successfully",
                {
                    admin: loggedInAdmin,
                    token
                }
            )
        );
});

// Get dashboard statistics with Redis caching
const getDashboardStats = asyncHandler(async (req, res) => {
    // LOGIC :: THAT HAS TO BE EXECUTED.
    // 1. Check Redis cache for "dashboard:stats"
    // 2. If exists → return cached data
    // 3. Else:
    //    - Count total hotels
    //    - Count total feedbacks
    //    - Calculate average ratings across all hotels
    // 4. Store in Redis cache (TTL: 10 min)
    // 5. Return response

    // Check Redis cache first
    const cachedStats = await getCache("dashboard:stats:v2");
    if (cachedStats !== null) {
        return res.status(200).json(
            new ApiResponse(200, "Dashboard stats retrieved successfully", cachedStats)
        );
    }

    // Fetch data from MongoDB
    const totalHotels = await Hotel.countDocuments();
    const totalFeedbacks = await Feedback.countDocuments();

    // Calculate average ratings across all hotels
    const hotels = await Hotel.find().select("name city state ratingsSummary totalReviews");

    let averageOverall = 0;
    let averageFood = 0;
    let averageService = 0;
    let averageAmbience = 0;

    if (hotels.length > 0) {
        const sumOverall = hotels.reduce((sum, h) => sum + (h.ratingsSummary?.overall || 0), 0);
        const sumFood = hotels.reduce((sum, h) => sum + (h.ratingsSummary?.food || 0), 0);
        const sumService = hotels.reduce((sum, h) => sum + (h.ratingsSummary?.service || 0), 0);
        const sumAmbience = hotels.reduce((sum, h) => sum + (h.ratingsSummary?.ambience || 0), 0);

        averageOverall = parseFloat((sumOverall / hotels.length).toFixed(2));
        averageFood = parseFloat((sumFood / hotels.length).toFixed(2));
        averageService = parseFloat((sumService / hotels.length).toFixed(2));
        averageAmbience = parseFloat((sumAmbience / hotels.length).toFixed(2));
    }

    const bestPerformingHotel = hotels
        .filter((hotel) => hotel.totalReviews > 0)
        .sort((a, b) => (b.ratingsSummary?.overall || 0) - (a.ratingsSummary?.overall || 0)
            || b.totalReviews - a.totalReviews
            || a.name.localeCompare(b.name))[0];

    const stats = {
        totalHotels,
        totalFeedbacks,
        bestPerformingHotel: bestPerformingHotel ? {
            _id: bestPerformingHotel._id,
            name: bestPerformingHotel.name,
            city: bestPerformingHotel.city,
            state: bestPerformingHotel.state,
            overallRating: bestPerformingHotel.ratingsSummary?.overall || 0,
            totalReviews: bestPerformingHotel.totalReviews
        } : null,
        averageRatings: {
            overall: averageOverall,
            food: averageFood,
            service: averageService,
            ambience: averageAmbience
        }
    };

    // Store in Redis cache (TTL: 10 minutes)
    await setCache("dashboard:stats:v2", stats, 600);

    return res.status(200).json(
        new ApiResponse(200, "Dashboard stats retrieved successfully", stats)
    );
});

// Get hotel analytics
const getHotelAnalytics = asyncHandler(async (req, res) => {
    // LOGIC :: THAT HAS TO BE EXECUTED.
    // 1. Get hotelId from params
    // 2. Validate hotel exists
    // 3. Get hotel ratingsSummary and totalReviews
    // 4. Get recent feedbacks for that hotel (latest 10)
    // 5. Return all data in response

    const { hotelId } = req.params;

    if (!hotelId || !hotelId.trim()) {
        throw new ApiError(400, "Hotel ID is required");
    }

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(5, Number.parseInt(req.query.limit, 10) || 5));
    const cacheKey = `admin:analytics:${hotelId}:${page}:${limit}`;
    const cached = await getCache(cacheKey);
    if (cached !== null) {
        return res.status(200).json(new ApiResponse(200, "Hotel analytics retrieved successfully", cached));
    }

    // Fetch hotel details
    const hotel = await Hotel.findById(hotelId).select(
        "name city state ratingsSummary totalReviews"
    );

    if (!hotel) {
        throw new ApiError(404, "Hotel not found");
    }

    // Fetch recent feedbacks for the hotel (latest 10)
    const totalReviews = await Feedback.countDocuments({ hotelId });
    const recentFeedbacks = await Feedback.find({ hotelId })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select("userName contact ratings suggestion createdAt");

    // Construct analytics response
    const analytics = {
        hotel: {
            _id: hotel._id,
            name: hotel.name,
            city: hotel.city,
            state: hotel.state,
            ratingsSummary: hotel.ratingsSummary,
            totalReviews: hotel.totalReviews
        },
        recentFeedbacks,
        pagination: { currentPage: page, totalPages: Math.ceil(totalReviews / limit), totalRecords: totalReviews, limit }
    };

    await setCache(cacheKey, analytics, 300);
    return res.status(200).json(new ApiResponse(200, "Hotel analytics retrieved successfully", analytics));
});

const deleteHotel = asyncHandler(async (req, res) => {
    const session = await mongoose.startSession();
    let hotel;
    let paymentRequestIds = [];
    try {
        await session.withTransaction(async () => {
            hotel = await Hotel.findById(req.params.hotelId).session(session);
            if (!hotel) throw new ApiError(404, "Hotel not found");
            paymentRequestIds = await PaymentRequest.find({ hotelId: hotel._id }).distinct("_id").session(session);
            await Feedback.deleteMany({ hotelId: hotel._id }, { session });
            await PaymentAttempt.deleteMany({ paymentRequestId: { $in: paymentRequestIds } }, { session });
            await RazorpayWebhookEvent.deleteMany({ paymentRequestId: { $in: paymentRequestIds } }, { session });
            await PaymentRequest.deleteMany({ hotelId: hotel._id }, { session });
            await HotelDailyCounter.deleteMany({ hotelId: hotel._id }, { session });
            await Manager.updateMany({ hotelId: hotel._id }, { $set: { hotelId: null } }, { session });
            await Hotel.deleteOne({ _id: hotel._id }, { session });
        });
    } finally {
        await session.endSession();
    }

    const storedPhotos = hotel.photos?.map((photo) => photo.publicId) || [];
    await Promise.all([...new Set([...storedPhotos, hotel.photoPublicId].filter(Boolean))].map((publicId) => deleteCloudinaryImage(publicId)));
    await deleteCache("hotels:all");
    await deleteCache("dashboard:stats:v2");
    await deleteCache(`hotel:detail:v2:${hotel._id}`);
    await deleteCachePattern(`admin:analytics:${hotel._id}:*`);
    await deleteCachePattern(`feedback:hotel:${hotel._id}:*`);
    await deleteCachePattern(`manager:dashboard:${hotel._id}:*`);
    await deleteCachePattern("hotels:nearby:*");
    return res.status(200).json(new ApiResponse(200, "Hotel and its reviews were permanently deleted", { hotelId: hotel._id }));
});

export { loginAdmin, getDashboardStats, getHotelAnalytics, deleteHotel };
