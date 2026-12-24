import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiErrors.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Manager } from "../models/manager.model.js";
import { Hotel } from "../models/hotel.model.js";
import { Feedback } from "../models/feedback.model.js";
import { PaymentRequest } from "../models/paymentRequest.model.js";
import { getCache, setCache, deleteCache, deleteCachePattern } from "../utils/cache.js";
import { deleteCloudinaryImage, uploadOnCloudinary } from "../utils/cloudinary.js";
import { hotelAddressExists } from "../utils/hotel.js";
import { getIstDateKey } from "../utils/payment.js";

const createManagerToken = (managerId) => {
	if (!process.env.MANAGER_TOKEN_SECRET) {
		throw new ApiError(500, "MANAGER_TOKEN_SECRET is not configured");
	}
	return jwt.sign({ _id: managerId }, process.env.MANAGER_TOKEN_SECRET, {
		expiresIn: process.env.MANAGER_TOKEN_EXPIRY || "7d"
	});
};

const managerPayload = (manager) => ({
	_id: manager._id,
	username: manager.username,
	hotelId: manager.hotelId || null
});

const uploadHotelPhotos = async (files) => {
	if (!Array.isArray(files) || files.length < 1 || files.length > 10) {
		throw new ApiError(400, "Upload between 1 and 10 hotel photos");
	}
	const uploaded = [];
	for (const file of files) {
		const result = await uploadOnCloudinary(file.path);
		if (!result?.secure_url && !result?.url) {
			await Promise.all(uploaded.map((photo) => deleteCloudinaryImage(photo.publicId)));
			throw new ApiError(502, "One or more hotel photos could not be uploaded");
		}
		uploaded.push({ url: result.secure_url || result.url, publicId: result.public_id });
	}
	return uploaded;
};

const ensurePhotoArray = (hotel) => {
	if (!hotel.photos?.length && hotel.photoUrl && hotel.photoPublicId) {
		hotel.photos = [{ url: hotel.photoUrl, publicId: hotel.photoPublicId }];
	}
	return hotel.photos || [];
};

const syncHotelThumbnail = (hotel) => {
	const firstPhoto = hotel.photos?.[0];
	hotel.photoUrl = firstPhoto?.url || "";
	hotel.photoPublicId = firstPhoto?.publicId || "";
};

const invalidateHotelPhotoCaches = async (hotelId) => {
	await deleteCache("hotels:all");
	await deleteCache(`hotel:detail:v2:${hotelId}`);
	await deleteCachePattern("hotels:nearby:*");
};

export const registerManager = asyncHandler(async (req, res) => {
	if (!process.env.MANAGER_TOKEN_SECRET) throw new ApiError(500, "MANAGER_TOKEN_SECRET is not configured");
	const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
	const password = req.body?.password;

	if (!username) throw new ApiError(400, "Username is required");
	if (typeof password !== "string" || password.length < 10) {
		throw new ApiError(400, "Password must be at least 10 characters");
	}
	if (await Manager.exists({ username })) throw new ApiError(409, "Manager username is already in use");

	const manager = await Manager.create({ username, password });
	const token = createManagerToken(manager._id);

	return res.status(201).cookie("managerToken", token, {
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		sameSite: "lax",
		maxAge: 7 * 24 * 60 * 60 * 1000
	}).json(new ApiResponse(201, "Manager account created", { manager: managerPayload(manager), token }));
});

export const loginManager = asyncHandler(async (req, res) => {
	const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
	const password = req.body?.password;
	if (!username || typeof password !== "string" || !password) {
		throw new ApiError(400, "Username and password are required");
	}

	const manager = await Manager.findOne({ username }).select("+password");
	if (!manager || !(await manager.isPasswordCorrect(password))) {
		throw new ApiError(401, "Invalid manager credentials");
	}

	const token = createManagerToken(manager._id);
	return res.status(200).cookie("managerToken", token, {
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		sameSite: "lax",
		maxAge: 7 * 24 * 60 * 60 * 1000
	}).json(new ApiResponse(200, "Manager logged in successfully", { manager: managerPayload(manager), token }));
});

export const getManagerSession = asyncHandler(async (req, res) => {
	return res.status(200).json(new ApiResponse(200, "Manager session retrieved", { manager: managerPayload(req.manager) }));
});

export const logoutManager = asyncHandler(async (req, res) => {
	return res.status(200).clearCookie("managerToken", {
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		sameSite: "lax"
	}).json(new ApiResponse(200, "Manager logged out", null));
});

const readCoordinates = (body) => {
	const longitude = Number(body?.longitude);
	const latitude = Number(body?.latitude);
	if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180
		|| !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
		throw new ApiError(400, "Valid longitude and latitude are required");
	}
	return [longitude, latitude];
};

export const registerManagerHotel = asyncHandler(async (req, res) => {
	const manager = await Manager.findById(req.manager._id);
	if (!manager) throw new ApiError(401, "Manager account not found");
	if (manager.hotelId) throw new ApiError(409, "This manager already has a registered hotel");

	const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
	const city = typeof req.body?.city === "string" ? req.body.city.trim() : "";
	const state = typeof req.body?.state === "string" ? req.body.state.trim() : "";
	const address = typeof req.body?.address === "string" ? req.body.address.trim() : "";
	if (!name || !city || !state) throw new ApiError(400, "Hotel name, city, and state are required");
	if (!address) throw new ApiError(400, "Hotel address is required");
	if (await hotelAddressExists({ address, city, state })) throw new ApiError(409, "A hotel already exists at this exact address");

	const coordinates = readCoordinates(req.body);
	const photos = await uploadHotelPhotos(req.files);

	const hotel = await Hotel.create({
		managerId: manager._id,
		name,
		city,
		state,
		address,
		location: { type: "Point", coordinates },
		photos,
		photoUrl: photos[0].url,
		photoPublicId: photos[0].publicId
	});
	manager.hotelId = hotel._id;
	await manager.save();
	await deleteCache("hotels:all");
	await deleteCache("dashboard:stats:v2");
	await deleteCachePattern("hotels:nearby:*");

	return res.status(201).json(new ApiResponse(201, "Hotel registered successfully", hotel));
});

export const getManagerHotel = asyncHandler(async (req, res) => {
	if (!req.manager.hotelId) throw new ApiError(404, "No hotel is registered to this manager");
	const hotel = await Hotel.findOne({ _id: req.manager.hotelId, managerId: req.manager._id });
	if (!hotel) throw new ApiError(404, "Managed hotel not found");
	if (!hotel.photos?.length && hotel.photoUrl && hotel.photoPublicId) {
		ensurePhotoArray(hotel);
		await hotel.save();
	}
	return res.status(200).json(new ApiResponse(200, "Managed hotel retrieved", hotel));
});

export const updateManagerHotel = asyncHandler(async (req, res) => {
	if (!req.manager.hotelId) throw new ApiError(404, "No hotel is registered to this manager");
	const hotel = await Hotel.findOne({ _id: req.manager.hotelId, managerId: req.manager._id });
	if (!hotel) throw new ApiError(404, "Managed hotel not found");

	const { name, city, state, address, longitude, latitude } = req.body || {};
	if (name !== undefined) {
		const normalizedName = typeof name === "string" ? name.trim() : "";
		if (!normalizedName) throw new ApiError(400, "Hotel name cannot be empty");
		hotel.name = normalizedName;
	}
	if (city !== undefined) {
		if (typeof city !== "string" || !city.trim()) throw new ApiError(400, "City cannot be empty");
		hotel.city = city.trim();
	}
	if (state !== undefined) {
		if (typeof state !== "string" || !state.trim()) throw new ApiError(400, "State cannot be empty");
		hotel.state = state.trim();
	}
	if (address !== undefined) {
		if (typeof address !== "string") throw new ApiError(400, "Address must be a string");
		if (!address.trim()) throw new ApiError(400, "Address cannot be empty");
		hotel.address = address.trim();
	}
	if (longitude !== undefined || latitude !== undefined) {
		hotel.location = { type: "Point", coordinates: readCoordinates(req.body) };
	}
	if (await hotelAddressExists({ address: hotel.address, city: hotel.city, state: hotel.state, excludeId: hotel._id })) {
		throw new ApiError(409, "A hotel already exists at this exact address");
	}

	await hotel.save();
	await deleteCache("hotels:all");
	await deleteCache(`hotel:detail:v2:${hotel._id}`);
	await deleteCachePattern("hotels:nearby:*");
	await deleteCachePattern(`manager:dashboard:${hotel._id}:*`);
	return res.status(200).json(new ApiResponse(200, "Hotel updated successfully", hotel));
});

export const addManagerHotelPhotos = asyncHandler(async (req, res) => {
	if (!req.manager.hotelId) throw new ApiError(404, "No hotel is registered to this manager");
	const hotel = await Hotel.findOne({ _id: req.manager.hotelId, managerId: req.manager._id });
	if (!hotel) throw new ApiError(404, "Managed hotel not found");
	const currentPhotos = ensurePhotoArray(hotel);
	if (currentPhotos.length + (req.files?.length || 0) > 10) {
		throw new ApiError(400, `This hotel can have at most 10 photos; only ${10 - currentPhotos.length} more can be added`);
	}
	const photos = await uploadHotelPhotos(req.files);
	hotel.photos.push(...photos);
	syncHotelThumbnail(hotel);
	await hotel.save();
	await invalidateHotelPhotoCaches(hotel._id);
	return res.status(201).json(new ApiResponse(201, "Hotel photos added to gallery", hotel));
});

export const replaceManagerHotelPhoto = asyncHandler(async (req, res) => {
	if (!req.file?.path) throw new ApiError(400, "Choose one replacement photo");
	if (!req.manager.hotelId) throw new ApiError(404, "No hotel is registered to this manager");
	const hotel = await Hotel.findOne({ _id: req.manager.hotelId, managerId: req.manager._id });
	if (!hotel) throw new ApiError(404, "Managed hotel not found");
	ensurePhotoArray(hotel);
	const photo = hotel.photos.id(req.params.photoId);
	if (!photo) throw new ApiError(404, "Hotel photo not found");
	const [replacement] = await uploadHotelPhotos([req.file]);
	const oldPublicId = photo.publicId;
	photo.url = replacement.url;
	photo.publicId = replacement.publicId;
	syncHotelThumbnail(hotel);
	await hotel.save();
	if (oldPublicId) await deleteCloudinaryImage(oldPublicId);
	await invalidateHotelPhotoCaches(hotel._id);
	return res.status(200).json(new ApiResponse(200, "Hotel photo replaced", hotel));
});

export const deleteManagerHotelPhoto = asyncHandler(async (req, res) => {
	if (!req.manager.hotelId) throw new ApiError(404, "No hotel is registered to this manager");
	const hotel = await Hotel.findOne({ _id: req.manager.hotelId, managerId: req.manager._id });
	if (!hotel) throw new ApiError(404, "Managed hotel not found");
	ensurePhotoArray(hotel);
	const photo = hotel.photos.id(req.params.photoId);
	if (!photo) throw new ApiError(404, "Hotel photo not found");
	const publicId = photo.publicId;
	photo.deleteOne();
	syncHotelThumbnail(hotel);
	await hotel.save();
	if (publicId) await deleteCloudinaryImage(publicId);
	await invalidateHotelPhotoCaches(hotel._id);
	return res.status(200).json(new ApiResponse(200, "Hotel photo removed", hotel));
});

export const reorderManagerHotelPhotos = asyncHandler(async (req, res) => {
	if (!req.manager.hotelId) throw new ApiError(404, "No hotel is registered to this manager");
	const hotel = await Hotel.findOne({ _id: req.manager.hotelId, managerId: req.manager._id });
	if (!hotel) throw new ApiError(404, "Managed hotel not found");
	ensurePhotoArray(hotel);
	const photoIds = req.body?.photoIds;
	const photoById = new Map(hotel.photos.map((photo) => [String(photo._id), photo]));
	if (!Array.isArray(photoIds) || photoIds.length !== hotel.photos.length
		|| new Set(photoIds.map(String)).size !== hotel.photos.length
		|| photoIds.some((id) => !photoById.has(String(id)))) {
		throw new ApiError(400, "Provide every current photo ID exactly once to reorder the gallery");
	}
	const reorderedPhotos = photoIds.map((id) => {
		const photo = photoById.get(String(id));
		return { _id: photo._id, url: photo.url, publicId: photo.publicId };
	});
	hotel.photos = reorderedPhotos;
	syncHotelThumbnail(hotel);
	await hotel.save();
	await invalidateHotelPhotoCaches(hotel._id);
	return res.status(200).json(new ApiResponse(200, "Hotel gallery order updated", hotel));
});

export const getManagerDashboard = asyncHandler(async (req, res) => {
	const radiusKm = Number(req.query.radiusKm ?? 10);
	const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
	const limit = Math.max(1, Math.min(5, Number.parseInt(req.query.limit, 10) || 5));
	if (!Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 1000) {
		throw new ApiError(400, "Radius must be greater than 0 and no more than 1000 km");
	}
	if (!req.manager.hotelId) throw new ApiError(404, "No hotel is registered to this manager");
	const cacheKey = `manager:dashboard:${req.manager.hotelId}:${radiusKm}:${page}:${limit}`;
	const cached = await getCache(cacheKey);
	if (cached !== null) {
		return res.status(200).json(new ApiResponse(200, "Manager dashboard retrieved", cached));
	}

	const hotel = await Hotel.findOne({ _id: req.manager.hotelId, managerId: req.manager._id }).select("+staffPasswordHash");
	if (!hotel) throw new ApiError(404, "Managed hotel not found");
	if (!hotel.location?.coordinates?.length) throw new ApiError(409, "Set your hotel location before viewing area comparisons");

	const [reviews, totalReviews, nearbyHotels] = await Promise.all([
		Feedback.find({ hotelId: hotel._id })
			.sort({ createdAt: -1 })
			.skip((page - 1) * limit)
			.limit(limit)
			.select("userName ratings suggestion createdAt"),
		Feedback.countDocuments({ hotelId: hotel._id }),
		Hotel.aggregate([
			{
				$geoNear: {
					near: { type: "Point", coordinates: hotel.location.coordinates },
					key: "location",
					distanceField: "distanceMeters",
					maxDistance: radiusKm * 1000,
					spherical: true,
					query: { _id: { $ne: hotel._id }, totalReviews: { $gt: 0 } }
				}
			},
			{ $sort: { "ratingsSummary.overall": -1, distanceMeters: 1 } },
			{
				$project: {
					name: 1, city: 1, ratingsSummary: 1, totalReviews: 1,
					distanceKm: { $round: [{ $divide: ["$distanceMeters", 1000] }, 2] }
				}
			}
		])
	]);

	const areaAverageRating = nearbyHotels.length
		? Number((nearbyHotels.reduce((sum, item) => sum + (item.ratingsSummary?.overall || 0), 0) / nearbyHotels.length).toFixed(2))
		: 0;

	const dashboard = {
		hotel: {
			_id: hotel._id,
			name: hotel.name,
			city: hotel.city,
			state: hotel.state,
			ratingsSummary: hotel.ratingsSummary,
			totalReviews: hotel.totalReviews,
			staffAccessConfigured: Boolean(hotel.staffPasswordHash)
		},
		comparison: { radiusKm, nearbyHotelCount: nearbyHotels.length, areaAverageRating, nearbyHotels },
		reviews,
		pagination: { currentPage: page, totalPages: Math.ceil(totalReviews / limit), totalRecords: totalReviews, limit }
	};
	await setCache(cacheKey, dashboard, 300);
	return res.status(200).json(new ApiResponse(200, "Manager dashboard retrieved", dashboard));
});

export const getManagerTodaySales = asyncHandler(async (req, res) => {
	if (!req.manager.hotelId) throw new ApiError(404, "No hotel is registered to this manager");

	const dateKey = getIstDateKey(new Date());
	const requests = await PaymentRequest.find({
		hotelId: req.manager.hotelId,
		customerNumberDateKey: dateKey,
		customerNumber: { $type: "number" },
		status: { $in: ["PAID", "REFUNDED"] }
	})
		.select("customerNumber amountPaise status")
		.sort({ customerNumber: 1 })
		.lean();

	const customers = requests.map((request) => ({
		customerNumber: request.customerNumber,
		amountInr: request.amountPaise / 100,
		status: request.status
	}));
	const totalCollectionPaise = requests.reduce(
		(total, request) => request.status === "PAID" ? total + request.amountPaise : total,
		0
	);

	return res.status(200).json(new ApiResponse(200, "Today's sales retrieved", {
		dateKey,
		customers,
		totalCollectionInr: totalCollectionPaise / 100
	}));
});

export const setHotelStaffPassword = asyncHandler(async (req, res) => {
	const password = req.body?.password;
	if (typeof password !== "string" || password.length < 10) {
		throw new ApiError(400, "Staff password must be at least 10 characters");
	}
	if (!req.manager.hotelId) throw new ApiError(404, "No hotel is registered to this manager");

	const hotel = await Hotel.findOne({ _id: req.manager.hotelId, managerId: req.manager._id });
	if (!hotel) throw new ApiError(404, "Managed hotel not found");
	hotel.staffPasswordHash = await bcrypt.hash(password, 12);
	await hotel.save();
	await deleteCachePattern(`manager:dashboard:${hotel._id}:*`);
	return res.status(200).json(new ApiResponse(200, "Shared staff password updated", { hotelId: hotel._id }));
});
