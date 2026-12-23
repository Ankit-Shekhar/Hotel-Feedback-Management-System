import { getRedisClient } from "../db/redis.index.js";

const CACHE_PREFIX = "hotel-review:cache:";
const DEFAULT_TTL_SECONDS = 600;

// Cache is deliberately fail-open: Redis outages fall back to MongoDB reads.
export const getCache = async (key) => {
	const client = getRedisClient();
	if (!client?.isReady) return null;
	try {
		const value = await client.get(`${CACHE_PREFIX}${key}`);
		return value === null ? null : JSON.parse(value);
	} catch (error) {
		console.warn(`Redis cache read failed for ${key}: ${error?.message || error}`);
		return null;
	}
};

export const setCache = async (key, data, ttl = DEFAULT_TTL_SECONDS) => {
	const client = getRedisClient();
	if (!client?.isReady) return false;
	try {
		const ttlSeconds = Number.isFinite(Number(ttl))
			? Math.max(1, Math.floor(Number(ttl)))
			: DEFAULT_TTL_SECONDS;
		await client.set(`${CACHE_PREFIX}${key}`, JSON.stringify(data), { EX: ttlSeconds });
		return true;
	} catch (error) {
		console.warn(`Redis cache write failed for ${key}: ${error?.message || error}`);
		return false;
	}
};

export const deleteCache = async (key) => {
	const client = getRedisClient();
	if (!client?.isReady) return false;
	try {
		await client.del(`${CACHE_PREFIX}${key}`);
		return true;
	} catch (error) {
		console.warn(`Redis cache delete failed for ${key}: ${error?.message || error}`);
		return false;
	}
};

export const deleteCachePattern = async (pattern) => {
	const client = getRedisClient();
	if (!client?.isReady) return false;
	try {
		const keys = [];
		for await (const batch of client.scanIterator({ MATCH: `${CACHE_PREFIX}${pattern}`, COUNT: 100 })) {
			keys.push(...batch);
			if (keys.length >= 100) {
				await client.del(keys.splice(0, 100));
			}
		}
		if (keys.length) await client.del(keys);
		return true;
	} catch (error) {
		console.warn(`Redis cache invalidation failed for ${pattern}: ${error?.message || error}`);
		return false;
	}
};
