import { Hotel } from "../models/hotel.model.js";

export const buildHotelAddressKey = ({ address, city, state }) => {
	const normalizedAddress = String(address || "").trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
	if (!normalizedAddress) return null;
	const normalizedCity = String(city || "").trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
	const normalizedState = String(state || "").trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
	return `${normalizedAddress}|${normalizedCity}|${normalizedState}`;
};

export const hotelAddressExists = async ({ address, city, state, excludeId = null }) => {
	const normalizedAddress = String(address || "").trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
	const normalizedCity = String(city || "").trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
	const normalizedState = String(state || "").trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
	if (!normalizedAddress) return false;
	return Boolean(await Hotel.exists({
		...(excludeId ? { _id: { $ne: excludeId } } : {}),
		$expr: {
			$and: [
				{ $eq: [{ $toLower: { $trim: { input: { $ifNull: ["$address", ""] } } } }, normalizedAddress] },
				{ $eq: [{ $toLower: { $trim: { input: { $ifNull: ["$city", ""] } } } }, normalizedCity] },
				{ $eq: [{ $toLower: { $trim: { input: { $ifNull: ["$state", ""] } } } }, normalizedState] }
			]
		}
	}));
};
