import { Router } from "express";
import { getAllHotels, getNearbyHotels, getHotelById } from "../controllers/hotel.controller.js";

const router = Router();

// Public: fetch hotels and hotel details.
router.route("/").get(getAllHotels);
router.route("/nearby").get(getNearbyHotels);

router.route("/:id").get(getHotelById);

export default router;
