import { Request, Response } from "express";

/**
 * Helper function to create a File object from a multer buffer
 */
export function createFileFromBuffer(
  buffer: Buffer,
  filename: string,
  mimetype: string,
): File {
  const uint8Array = new Uint8Array(buffer);
  const blob = new Blob([uint8Array], { type: mimetype });
  return new File([blob], filename, { type: mimetype });
}

/**
 * Helper function to handle errors consistently
 */
export function handleError(
  req: Request,
  res: Response,
  error: unknown,
  message: string,
  statusCode = 500,
): void {
  req.log.error({ err: error }, message);
  res.status(statusCode).json({
    error: message,
    message: error instanceof Error ? error.message : "Unknown error",
  });
}

/**
 * Helper function to validate file upload
 */
export function validateFileUpload(
  req: Request,
  res: Response,
): req is Request & { file: Express.Multer.File } {
  if (!req.file) {
    req.log.warn("No file uploaded");
    res.status(400).json({ error: "No file uploaded" });
    return false;
  }
  return true;
}

/**
 * Helper function to validate required string parameter
 */
export function validateStringParam(
  req: Request,
  res: Response,
  paramName: string,
  paramValue: unknown,
): paramValue is string {
  if (
    !paramValue ||
    typeof paramValue !== "string" ||
    Array.isArray(paramValue)
  ) {
    req.log.warn({ [paramName]: paramValue }, `Invalid ${paramName} provided`);
    res.status(400).json({ error: `Valid ${paramName} is required` });
    return false;
  }
  return true;
}

/**
 * Extract markdown content from docling response
 */
export function extractMarkdownContent(document: unknown): string {
  if (
    typeof document === "object" &&
    document !== null &&
    "md_content" in document
  ) {
    const content = (document as { md_content?: string }).md_content;
    return content ?? "";
  }
  return "";
}

/**
 * Type guard for checking if error is an Error instance
 */
export function isError(error: unknown): error is Error {
  return error instanceof Error;
}

// Made with Bob
