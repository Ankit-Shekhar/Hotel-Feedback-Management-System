import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiErrors.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Feedback } from "../models/feedback.model.js";
import { Hotel } from "../models/hotel.model.js";
import { getCache, setCache, deleteCache, deleteCachePattern } from "../utils/cache.js";
import { PaymentRequest } from "../models/paymentRequest.model.js";

// Calculate average rating from array of feedbacks
const calculateAverageRating = (feedbacks, fieldName) => {
    if (feedbacks.length === 0) return 0;
    const sum = feedbacks.reduce((acc, feedback) => acc + feedback.ratings[fieldName], 0);
    return parseFloat((sum / feedbacks.length).toFixed(2));
};

const FEEDBACK_UPDATE_WINDOW_DAYS = 30;

// Update a guest's latest feedback for 30 days; afterward create a new review.
const submitFeedback = asyncHandler(async (req, res) => {
    const { hotelId, userName, contact, ratings, suggestion, paymentRequestId } = req.body;

    // Validation: Check all required fields
    if (!hotelId || !hotelId.trim()) {
        throw new ApiError(400, "Hotel ID is required");
    }

    if (!userName || !userName.trim()) {
        throw new ApiError(400, "User name is required");
    }

    if (!contact || !contact.trim()) {
        throw new ApiError(400, "Contact is required");
    }

    if (!ratings || typeof ratings !== 'object') {
        throw new ApiError(400, "Ratings object is required");
    }

    if (!ratings.overall || !ratings.food || !ratings.service || !ratings.ambience) {
        throw new ApiError(400, "All rating fields (overall, food, service, ambience) are required");
    }

    // Validate rating values are between 1-5
    const ratingValues = [ratings.overall, ratings.food, ratings.service, ratings.ambience];
    if (!ratingValues.every((val) => typeof val === "number" && Number.isFinite(val) && val >= 1 && val <= 5)) {
        throw new ApiError(400, "All ratings must be between 1 and 5");
    }

    if (typeof suggestion !== "string") {
        throw new ApiError(400, "Suggestion must be a string");
    }

    if (!suggestion.trim()) {
        throw new ApiError(400, "Suggestion is required");
    }

    if (suggestion.length > 500) {
        throw new ApiError(400, "Suggestion must not exceed 500 characters");
    }

    // STEP 1: Validate hotel exists
    const hotel = req.hotel || await Hotel.findById(hotelId);
    if (!hotel) {
        throw new ApiError(404, "Hotel not found");
    }

    let paidRequest = null;
    if (paymentRequestId) {
        paidRequest = await PaymentRequest.findOne({ _id: paymentRequestId, hotelId, status: { $in: ["PAID", "REFUNDED"] }, customerNumber: { $type: "number" } });
        if (!paidRequest) throw new ApiError(409, "A confirmed customer number is required to submit this paid-visit feedback");
        if (paidRequest.feedbackId) throw new ApiError(409, "Feedback has already been submitted for this payment");
    }

    // STEP 2: Find latest feedback by hotelId and contact
    const normalizedContact = contact.trim();
    const normalizedName = userName.trim();
    const existing = paidRequest ? null : await Feedback.findOne({ hotelId, contact: normalizedContact }).sort({ createdAt: -1 });

    let feedback;
    const updateWindowStart = new Date(Date.now() - FEEDBACK_UPDATE_WINDOW_DAYS * 24 * 60 * 60 * 1000);

    if (existing) {
        // STEP 3: Apply 30-day rule
        if (existing.createdAt > updateWindowStart) {
            existing.ratings = {
                overall: ratings.overall,
                food: ratings.food,
                service: ratings.service,
                ambience: ratings.ambience
            };
            existing.suggestion = suggestion;
            existing.userName = normalizedName;
            existing.updatedAt = new Date();
            await existing.save();
            feedback = existing;
        } else {
            feedback = await Feedback.create({
                hotelId,
                userName: normalizedName,
                contact: normalizedContact,
                ratings: {
                    overall: ratings.overall,
                    food: ratings.food,
                    service: ratings.service,
                    ambience: ratings.ambience
                },
                suggestion: suggestion.trim(),
                ...(paidRequest ? { paymentRequestId: paidRequest._id, customerNumber: paidRequest.customerNumber } : {})
            });
        }
    } else {
        // CASE C: No feedback exists â†’ CREATE NEW
        feedback = await Feedback.create({
            hotelId,
            userName: normalizedName,
            contact: normalizedContact,
            ratings: {
                overall: ratings.overall,
                food: ratings.food,
                service: ratings.service,
                ambience: ratings.ambience
            },
            suggestion: suggestion.trim(),
            ...(paidRequest ? { paymentRequestId: paidRequest._id, customerNumber: paidRequest.customerNumber } : {})
        });
    }

    // STEP 4: Recalculate Hotel ratingsSummary
    const feedbacks = await Feedback.find({ hotelId });

    const averages = {
        overall: calculateAverageRating(feedbacks, 'overall'),
        food: calculateAverageRating(feedbacks, 'food'),
        service: calculateAverageRating(feedbacks, 'service'),
        ambience: calculateAverageRating(feedbacks, 'ambience')
    };

    // STEP 5: Update Hotel with new averages and total reviews
    hotel.ratingsSummary = averages;
    hotel.totalReviews = feedbacks.length;
    await hotel.save();

    if (paidRequest) {
        paidRequest.feedbackId = feedback._id;
        await paidRequest.save();
    }

    // STEP 6: REDIS CACHE INVALIDATION
    await deleteCache(`hotel:detail:v2:${hotelId}`);
    await deleteCache("hotels:all");
    await deleteCache("dashboard:stats:v2");
    await deleteCachePattern("hotels:nearby:*");
    await deleteCachePattern(`feedback:hotel:${hotelId}:*`);
    await deleteCachePattern("feedback:recent:*");
    await deleteCachePattern(`admin:analytics:${hotelId}:*`);
    await deleteCachePattern(`manager:dashboard:${hotelId}:*`);

    return res.status(201).json(
        new ApiResponse(201, "Feedback submitted successfully", feedback)
    );
});

// Get feedback for a specific hotel with pagination and sorting
const getFeedbackByHotel = asyncHandler(async (req, res) => {
    const { hotelId } = req.params;
    const { page = 1, limit = 5 } = req.query;

    if (!hotelId || !hotelId.trim()) {
        throw new ApiError(400, "Hotel ID is required");
    }

    // Validate pagination before looking up the shared response cache.
    const parsedPage = Number.parseInt(page, 10);
    const parsedLimit = Number.parseInt(limit, 10);
    const pageNum = Number.isNaN(parsedPage) ? 1 : Math.max(1, parsedPage);
    const limitNum = Number.isNaN(parsedLimit) ? 5 : Math.max(1, Math.min(5, parsedLimit));
    const cacheKey = `feedback:hotel:${hotelId}:${pageNum}:${limitNum}`;
    const cached = await getCache(cacheKey);
    if (cached !== null) {
        return res.status(200).json(new ApiResponse(200, "Feedbacks retrieved successfully", cached));
    }

    // Validate hotel exists
    const hotel = await Hotel.findById(hotelId);
    if (!hotel) {
        throw new ApiError(404, "Hotel not found");
    }

    // Convert to numbers for pagination
    const skip = (pageNum - 1) * limitNum;

    // Fetch total count for pagination
    const total = await Feedback.countDocuments({ hotelId });

    // Fetch feedbacks sorted by latest first
    const feedbacks = await Feedback.find({ hotelId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum);

    const totalPages = Math.ceil(total / limitNum);

    const result = {
        feedbacks,
        pagination: {
            currentPage: pageNum,
            totalPages,
            totalRecords: total,
            limit: limitNum
        }
    };
    await setCache(cacheKey, result, 300);
    return res.status(200).json(
        new ApiResponse(200, "Feedbacks retrieved successfully", {
            ...result
        })
    );
});

// Get recent feedbacks globally (top 10-20)
const getRecentFeedbacks = asyncHandler(async (req, res) => {
    const pageNum = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limitNum = Math.max(1, Math.min(5, Number.parseInt(req.query.limit, 10) || 5));
    const cacheKey = `feedback:recent:${pageNum}:${limitNum}`;
    const cached = await getCache(cacheKey);
    if (cached !== null) {
        return res.status(200).json(new ApiResponse(200, "Recent feedbacks retrieved successfully", cached));
    }

    const total = await Feedback.countDocuments();
    const feedbacks = await Feedback.find()
        .populate('hotelId', 'name city state')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum);

    if (!feedbacks) {
        throw new ApiError(500, "Failed to fetch recent feedbacks");
    }

    const result = {
        feedbacks,
        pagination: {
            currentPage: pageNum,
            totalPages: Math.ceil(total / limitNum),
            totalRecords: total,
            limit: limitNum
        }
    };
    await setCache(cacheKey, result, 300);
    return res.status(200).json(
        new ApiResponse(200, "Recent feedbacks retrieved successfully", result)
    );
});

export { submitFeedback, getFeedbackByHotel, getRecentFeedbacks };
