import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiErrors.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Hotel } from "../models/hotel.model.js";
import { getCache, setCache, deleteCache, deleteCachePattern } from "../utils/cache.js";
import { uploadOnCloudinary } from "../utils/cloudinary.js";
import { hotelAddressExists } from "../utils/hotel.js";

// Fetch all hotels with caching
const getAllHotels = asyncHandler(async (req, res) => {
    // Check Redis cache first
    const cachedHotels = await getCache("hotels:all");
    if (cachedHotels !== null) {
        return res.status(200).json(
            new ApiResponse(200, "Success", cachedHotels)
        );
    }

    // Fetch from MongoDB
    const hotels = await Hotel.find().select(
        "name city state address location photoUrl photoPublicId ratingsSummary totalReviews"
    );

    if (!hotels) {
        throw new ApiError(500, "Failed to fetch hotels");
    }

    // Store in Redis cache (TTL: 10 minutes)
    await setCache("hotels:all", hotels, 600);

    return res.status(200).json(
        new ApiResponse(200, "Success", hotels)
    );
});

const getNearbyHotels = asyncHandler(async (req, res) => {
    const longitude = Number(req.query.longitude);
    const latitude = Number(req.query.latitude);
    const radiusKm = Number(req.query.radiusKm);

    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180
        || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
        throw new ApiError(400, "Valid longitude and latitude are required");
    }
    if (!Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 1000) {
        throw new ApiError(400, "Radius must be greater than 0 and no more than 1000 km");
    }

    const cacheKey = `hotels:nearby:${longitude}:${latitude}:${radiusKm}`;
    const cachedHotels = await getCache(cacheKey);
    if (cachedHotels !== null) {
        return res.status(200).json(new ApiResponse(200, "Nearby hotels retrieved successfully", cachedHotels));
    }

    const hotels = await Hotel.aggregate([
        {
            $geoNear: {
                near: { type: "Point", coordinates: [longitude, latitude] },
                key: "location",
                distanceField: "distanceMeters",
                maxDistance: radiusKm * 1000,
                spherical: true,
            }
        },
        { $sort: { "ratingsSummary.overall": -1, distanceMeters: 1, _id: 1 } },
        {
            $project: {
                name: 1, city: 1, state: 1, address: 1, photoUrl: 1,
                ratingsSummary: 1, totalReviews: 1,
                distanceKm: { $round: [{ $divide: ["$distanceMeters", 1000] }, 2] }
            }
        }
    ]);

    await setCache(cacheKey, hotels, 300);
    return res.status(200).json(new ApiResponse(200, "Nearby hotels retrieved successfully", hotels));
});

// Fetch single hotel by ID with caching
const getHotelById = asyncHandler(async (req, res) => {
    const { id } = req.params;

    if (!id) {
        throw new ApiError(400, "Hotel ID is required");
    }

    // Check Redis cache for this specific hotel
    const cacheKey = `hotel:detail:v2:${id}`;
    const cachedHotel = await getCache(cacheKey);
    if (cachedHotel !== null) {
        return res.status(200).json(
            new ApiResponse(200, "Success", cachedHotel)
        );
    }

    // Fetch from MongoDB
    const hotel = await Hotel.findById(id).select("name city state address location photoUrl photoPublicId photos ratingsSummary totalReviews");

    if (!hotel) {
        throw new ApiError(404, "Hotel not found");
    }

    // Store in Redis cache (TTL: 10 minutes)
    await setCache(cacheKey, hotel, 600);

    return res.status(200).json(
        new ApiResponse(200, "Success", hotel)
    );
});

// Add new hotel (Admin Only)
const addHotel = asyncHandler(async (req, res) => {
    const { name, city, state, address, longitude, latitude } = req.body;

    // Validation: Check required fields
    if (!name || !name.trim()) {
        throw new ApiError(400, "Hotel name is required");
    }

    if (!city || !city.trim()) {
        throw new ApiError(400, "City is required");
    }

    if (!state || !state.trim()) {
        throw new ApiError(400, "State is required");
    }
    if (!address || !address.trim()) {
        throw new ApiError(400, "Hotel address is required");
    }
    const coordinates = [Number(longitude), Number(latitude)];
    if (!Number.isFinite(coordinates[0]) || coordinates[0] < -180 || coordinates[0] > 180
        || !Number.isFinite(coordinates[1]) || coordinates[1] < -90 || coordinates[1] > 90) {
        throw new ApiError(400, "Valid hotel longitude and latitude are required");
    }
    if (await hotelAddressExists({ address, city, state })) throw new ApiError(409, "A hotel already exists at this exact address");

    if (!req.file?.path) {
        throw new ApiError(400, "Hotel photo is required");
    }

    const uploadedPhoto = await uploadOnCloudinary(req.file.path);

    if (!uploadedPhoto?.secure_url && !uploadedPhoto?.url) {
        throw new ApiError(500, "Failed to upload hotel photo");
    }

    // Create new hotel
    const hotel = await Hotel.create({
        name: name.trim(),
        city: city.trim(),
        state: state.trim(),
        address: address.trim(),
        location: { type: "Point", coordinates },
        photoUrl: uploadedPhoto.secure_url || uploadedPhoto.url,
        photoPublicId: uploadedPhoto.public_id,
        photos: [{ url: uploadedPhoto.secure_url || uploadedPhoto.url, publicId: uploadedPhoto.public_id }],
        ratingsSummary: {
            overall: 0,
            food: 0,
            service: 0,
            ambience: 0
        },
        totalReviews: 0
    });

    if (!hotel) {
        throw new ApiError(500, "Failed to add hotel");
    }

    // Clear the hotels cache after adding new hotel
    await deleteCache("hotels:all");
    await deleteCache("dashboard:stats:v2");
    await deleteCachePattern("hotels:nearby:*");

    return res.status(201).json(
        new ApiResponse(201, "Success", hotel)
    );
});

// Update hotel name/address (Admin Only)
const updateHotel = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { name, city, state, address, longitude, latitude } = req.body;

    if (!id) {
        throw new ApiError(400, "Hotel ID is required");
    }

    const hotel = await Hotel.findById(id);
    if (!hotel) {
        throw new ApiError(404, "Hotel not found");
    }

    if (name && name.trim()) hotel.name = name.trim();

    if (city && city.trim()) {
        hotel.city = city.trim();
    }

    if (state && state.trim()) {
        hotel.state = state.trim();
    }

    if (address !== undefined) {
        if (typeof address !== "string") throw new ApiError(400, "Hotel address must be a string");
        hotel.address = address.trim();
    }
    if (longitude !== undefined || latitude !== undefined) {
        const coordinates = [Number(longitude), Number(latitude)];
        if (!Number.isFinite(coordinates[0]) || coordinates[0] < -180 || coordinates[0] > 180
            || !Number.isFinite(coordinates[1]) || coordinates[1] < -90 || coordinates[1] > 90) {
            throw new ApiError(400, "Valid hotel longitude and latitude are required");
        }
        hotel.location = { type: "Point", coordinates };
    }
    if (await hotelAddressExists({ address: hotel.address, city: hotel.city, state: hotel.state, excludeId: hotel._id })) {
        throw new ApiError(409, "A hotel already exists at this exact address");
    }

    await hotel.save();
    await deleteCache("hotels:all");
    await deleteCache(`hotel:detail:v2:${id}`);
    await deleteCachePattern("admin:analytics:*");
    await deleteCachePattern("hotels:nearby:*");

    return res.status(200).json(
        new ApiResponse(200, "Hotel updated successfully", hotel)
    );
});

export { getAllHotels, getNearbyHotels, getHotelById, addHotel, updateHotel };
