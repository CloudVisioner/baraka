import path from "path";
import fs from "fs";
import multer from "multer";
import { v4 } from "uuid";
import { NextFunction, Request, RequestHandler, Response } from "express";
import { detectImageType } from "./image-type";
import { HttpCode, Message } from "../Error";

/*** MULTER IMAGE UPLOADER: only real jpg/png/webp, max 5 MB per file ***/

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const EXTENSIONS = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };

// The file stays in memory until it is checked, so a bad file never reaches the disk.
const memory = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES + 1 } }); // multer refuses a file that REACHES the limit

function reject(req: Request, res: Response, message: Message) {
  // A normal form post gets a popup; an AJAX call gets JSON.
  if (req.headers.accept?.includes("text/html"))
    res.status(HttpCode.BAD_REQUEST).send(`<script>alert("${message}"); window.history.back();</script>`);
  else res.status(HttpCode.BAD_REQUEST).json({ code: HttpCode.BAD_REQUEST, message });
}

function checkAndSave(address: string, parse: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    parse(req, res, (err?: any) => {
      if (err) {
        const message = err.code === "LIMIT_FILE_SIZE" ? Message.IMAGE_TOO_LARGE : Message.UPLOAD_FAILED;
        return reject(req, res, message);
      }
      const files = req.file ? [req.file] : ((req.files as Express.Multer.File[]) || []);
      const types = files.map((file) => detectImageType(file.buffer));
      // All files are checked before the first one is written.
      if (types.some((type) => !type)) return reject(req, res, Message.INVALID_IMAGE);

      try {
        const folder = path.join(process.cwd(), "uploads", address);
        fs.mkdirSync(folder, { recursive: true });
        files.forEach((file, i) => {
          file.filename = v4() + EXTENSIONS[types[i]!]; // extension from the content, not from the user
          file.path = path.join(folder, file.filename);
          fs.writeFileSync(file.path, file.buffer);
        });
        next();
      } catch (e) {
        console.log("Error, upload:", e);
        reject(req, res, Message.UPLOAD_FAILED);
      }
    });
  };
}

const makeUploader = (address: string) => ({
  single: (field: string) => checkAndSave(address, memory.single(field)),
  array: (field: string, maxCount: number) => checkAndSave(address, memory.array(field, maxCount)),
});

export default makeUploader;
