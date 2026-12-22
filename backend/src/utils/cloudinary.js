//uploading files to cloudinary server through "localFilePath" provided to us by Multer

import { v2 as cloudinary } from "cloudinary"
import fs from "fs"

const configureCloudinary = () => cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});


const uploadOnCloudinary = async (localFilePath) => {
    try {
        if (!localFilePath) return null
        configureCloudinary()

        //upload the file on cloudinary
        const response = await cloudinary.uploader.upload(localFilePath, {

            // auto detect which type of file is being uploaded
            resource_type: "auto"
        })
        //file has been added successfully

        console.log("File is uploaded on Cloudinary", response.url);
        //once the file is successfully uploaded it will be unlinked as well
        if (fs.existsSync(localFilePath)) {
            fs.unlinkSync(localFilePath)
        }
        return response;


    } catch (error) {
        //remove the locally saved temporary file as the upload operation got failed
        if (localFilePath && fs.existsSync(localFilePath)) {
            fs.unlinkSync(localFilePath)
        }
        return null;
    }
}
// Utility to delete a file from Cloudinary by its URL
const deleteFromCloudinary = async (oldfileLocalPath_url) => {
    try {
        if (!oldfileLocalPath_url) return null;
        configureCloudinary()

        // Extract the public ID from the URL
        // Example: https://res.cloudinary.com/<cloud_name>/image/upload/v1234567890/folder/filename.jpg
        // We need: folder/filename (without extension)

        const urlParts = oldfileLocalPath_url.split("/");
        // Remove version part (e.g., v1234567890)
        const versionIndex = urlParts.findIndex(part => /^v\d+$/.test(part));
        const publicIdParts = urlParts.slice(versionIndex + 1);
        let publicId = publicIdParts.join("/");


        // Remove file extension
        publicId = publicId.replace(/\.[^/.]+$/, "");
        // Call Cloudinary destroy
        const result = await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
        return result;
    } catch (error) {
        console.error("Error in deleting file from Cloudinary:", error);
        return null;
    }
}

const deleteCloudinaryImage = async (publicId) => {
    if (!publicId) return null;
    try {
        configureCloudinary()
        return await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true });
    } catch (error) {
        console.error("Error deleting Cloudinary image:", error);
        return null;
    }
}

export { uploadOnCloudinary, deleteFromCloudinary, deleteCloudinaryImage }
