import express, { Response } from "express";
import fs from "fs";
import { servedImageType } from "./image-type";

function setHeaders(res: Response, filePath: string) {
  const head = Buffer.alloc(12);
  const fd = fs.openSync(filePath, "r");
  try {
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  const type = servedImageType(head);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", type || "application/octet-stream");
  if (!type) res.setHeader("Content-Disposition", "attachment"); // never open it as a page
}

export default (folder: string) => express.static(folder, { setHeaders });
