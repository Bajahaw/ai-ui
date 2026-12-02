import { FileUploadResponse, File as ApiFile } from "./types";

import { getHeaders } from "./headers";
import { ApiErrorHandler } from "./errorHandler";
import { getPreviewKind } from "@/lib/document-preview";

const MAX_FILE_BYTES = 50 * 1024 * 1024;

type FileBytes = {
  name: string;
  data: ArrayBuffer;
};

const fileBytesCache = new Map<string, FileBytes>();

/** Read-only access for transient thumbnail work, without growing the cache. */
export const cachedFileBytes = (id: string): FileBytes | undefined => fileBytesCache.get(id);

export const fileResourceUrl = (filePath: string): string => {
  if (!filePath) return "";
  return filePath.startsWith("/") ? filePath : `/${filePath}`;
};

export class FileUploadError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "FileUploadError";
  }
}

export const getFiles = async (): Promise<ApiFile[]> => {
  const response = await fetch("/api/files/all", {
    method: "GET",
    headers: getHeaders(),
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Failed to fetch files");
  }

  return response.json();
};

export const getFile = async (id: string): Promise<ApiFile> => {
  const response = await fetch(`/api/files/${id}`, {
    method: "GET",
    headers: getHeaders(),
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Failed to fetch file");
  }

  return response.json();
};

export const getFileBytes = async (
  id: string,
  signal?: AbortSignal,
): Promise<FileBytes> => {
  const cached = fileBytesCache.get(id);
  if (cached) return cached;
  const meta = await getFile(id);
  const url = fileResourceUrl(meta.path);
  if (!url) throw new Error("Failed to fetch file");
  const res = await fetch(url, { credentials: "include", signal });
  if (!res.ok) throw new Error("Failed to fetch file");
  const data = await res.arrayBuffer();
  if (!data.byteLength) throw new Error("Failed to fetch file");
  const entry = { name: meta.name || id, data };
  if (data.byteLength <= MAX_FILE_BYTES) fileBytesCache.set(id, entry);
  return entry;
};

export const retainFileBytes = (ids: Iterable<string>): void => {
  const keep = new Set(ids);
  for (const key of fileBytesCache.keys()) {
    if (!keep.has(key)) fileBytesCache.delete(key);
  }
};

export const resetFileBytesCache = (): void => {
  fileBytesCache.clear();
};

export const uploadFile = async (file: File): Promise<FileUploadResponse> => {
  if (!file) {
    throw new FileUploadError("No file provided");
  }

  if (file.size > MAX_FILE_BYTES) {
    throw new FileUploadError("File size exceeds 50MB limit");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("lastModified", file.lastModified.toString());

  try {
    const response = await fetch("/api/files/upload", {
      headers: getHeaders(),
      method: "POST",
      credentials: "include",
      body: formData,
    });

    if (!response.ok) {
      const detail = await ApiErrorHandler.readErrorDetail(response);
      throw new FileUploadError(`Upload failed: ${detail}`, response.status);
    }

    const result: FileUploadResponse = await response.json();
    if (result.id) {
      fileBytesCache.set(result.id, {
        name: result.name || file.name,
        data: await file.arrayBuffer(),
      });
    }
    return result;
  } catch (error) {
    if (error instanceof FileUploadError) {
      throw error;
    }
    throw new FileUploadError(
      `Network error during upload: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }
};

export const deleteFile = async (id: string): Promise<void> => {
  const response = await fetch(`/api/files/delete/${id}`, {
    headers: getHeaders(),
    method: "DELETE",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Failed to delete file");
  }
  fileBytesCache.delete(id);
};

/** Stores a derived image separately; the server never changes the source file. */
export const uploadFileThumbnail = async (id: string, image: Blob, signal?: AbortSignal): Promise<void> => {
  const response = await fetch(`/api/files/${encodeURIComponent(id)}/thumbnail`, {
    method: "POST",
    credentials: "include",
    headers: getHeaders({ "Content-Type": image.type }),
    body: image,
    signal,
  });
  if (!response.ok) throw new Error("Failed to store file thumbnail");
};

export const extractContent = async (fileIds: string[]): Promise<ApiFile[]> => {
  const response = await fetch(`/api/files/extract-content`, {
    method: "POST",
    headers: {
      ...getHeaders(),
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({ fileIds }),
  });

  if (!response.ok) {
    throw new Error("Failed to extract content");
  }

  return response.json();
};

export const getFileExtension = (filename: string): string => {
  return filename.split(".").pop()?.toLowerCase() || "";
};

export const isImageFile = (filename: string): boolean => {
  const imageExtensions = ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp"];
  const extension = getFileExtension(filename);
  return imageExtensions.includes(extension);
};

/**
 * Formats the browser renders natively but the server will not rasterize.
 * These can point straight at the original resource instead of a `.jpg` thumb.
 */
const directImageExtensions = new Set([
  "svg",
  "avif",
  "heic",
  "heif",
  "ico",
  "icon",
]);
const directImageMimeTypes = new Set([
  "image/svg+xml",
  "image/svg",
  "image/avif",
  "image/heic",
  "image/heif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

export const isDirectImage = (
  filename: string,
  mimeType?: string,
): boolean => {
  const mt = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (directImageMimeTypes.has(mt)) return true;
  return (
    filename.includes(".") &&
    directImageExtensions.has(getFileExtension(filename))
  );
};

export const isVectorImage = (
  filename: string,
  mimeType?: string,
): boolean => {
  const mt = (mimeType || "").split(";")[0].trim().toLowerCase();
  return (
    mt === "image/svg+xml" || mt === "image/svg" || /\.svg$/i.test(filename)
  );
};

/** A visual preview exists: direct image, server thumbnail, or client Office render. */
export const isThumbnailable = (filename: string, mimeType?: string): boolean => {
  if (isDirectImage(filename, mimeType)) return true;
  const kind = getPreviewKind("/thumbnail", { filename, mimeType });
  return (
    kind === "pdf" ||
    kind === "image" ||
    kind === "docx" ||
    kind === "xlsx" ||
    kind === "pptx"
  );
};

/**
 * Convention: data/resources/{stem}.ext -> /data/resources/thumbs/{stem}.jpg
 * Backend generates on demand when missing.
 */
export const fileThumbnailUrl = (filePath: string): string => {
  const url = fileResourceUrl(filePath);
  const filename = url.split("/").pop() || "";
  const dot = filename.lastIndexOf(".");
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  if (!stem) return "";
  return `/data/resources/thumbs/${stem}.jpg`;
};

export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return "0 Bytes";

  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};
