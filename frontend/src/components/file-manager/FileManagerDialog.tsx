import { useState, useEffect, useCallback, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import {
  Loader2,
  FileIcon,
  Upload,
  Search,
  Check,
  CheckSquare,
  Square,
  Paperclip,
  Trash2,
  ScanText,
  Download,
} from "lucide-react";
import {
  getFiles,
  uploadFile,
  formatFileSize,
  fileResourceUrl,
  deleteFile,
  extractContent,
} from "@/lib/api/files";
import { File as ApiFile } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import {
  filesFromClipboard,
  readClipboardImageFiles,
} from "@/lib/clipboard";
import { FileThumb } from "@/components/ui/file-thumb";
import { FileTypeGlyph } from "@/components/ui/file-type-glyph";


interface FileManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAttach: (files: ApiFile[]) => void;
}

export function FileManagerDialog({
  open,
  onOpenChange,
  onAttach,
}: FileManagerDialogProps) {
  const [files, setFiles] = useState<ApiFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(
    new Set(),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Loads the file list; `loading` is set when the dialog opens.
  const loadFiles = useCallback(
    () =>
      getFiles()
        .then((data) => {
          // Sort by uploadedAt (if provided) else createdAt, desc
          const sorted = data.sort(
            (a, b) =>
              new Date(b.uploadedAt || b.createdAt).getTime() -
              new Date(a.uploadedAt || a.createdAt).getTime(),
          );
          setFiles(sorted);
        })
        .catch((error) => {
          console.error("Failed to fetch files:", error);
        })
        .finally(() => setLoading(false)),
    [],
  );

  // Reset selection and search, and reload, each time the dialog opens
  const [prevOpen, setPrevOpen] = useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setLoading(true);
      setSelectedFileIds(new Set());
      setSearchQuery("");
    }
  }

  useEffect(() => {
    if (open) void loadFiles();
  }, [open, loadFiles]);

  const handleFileSelect = (fileId: string) => {
    const newSelected = new Set(selectedFileIds);
    if (newSelected.has(fileId)) {
      newSelected.delete(fileId);
    } else {
      newSelected.add(fileId);
    }
    setSelectedFileIds(newSelected);
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    if (!fileList || fileList.length === 0) return;

    const filesToUpload: File[] = [];
    const existingIdsToSelect: string[] = [];

    Array.from(fileList).forEach((file) => {
      // Check for duplicates: name, size, and date (within 1s tolerance for backend truncation)
      const existingFile = files.find(
        (f) =>
          f.name === file.name &&
          f.size === file.size &&
          Math.abs(new Date(f.createdAt).getTime() - file.lastModified) < 1000,
      );

      if (existingFile) {
        existingIdsToSelect.push(existingFile.id);
      } else {
        filesToUpload.push(file);
      }
    });

    // Select existing files immediately
    if (existingIdsToSelect.length > 0) {
      setSelectedFileIds((prev) => {
        const newSelected = new Set(prev);
        existingIdsToSelect.forEach((id) => newSelected.add(id));
        return newSelected;
      });
    }

    // If no new files to upload, we're done
    if (filesToUpload.length === 0) {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    setUploading(true);
    try {
      const uploadPromises = filesToUpload.map((file) => uploadFile(file));
      const uploadedFiles = await Promise.all(uploadPromises);
      // Ensure newly-uploaded files have an `uploadedAt` timestamp so the UI
      // can sort/display consistently. If backend provided one, keep it.
      const uploadedWithTs = uploadedFiles.map(
        (f) =>
          ({
            ...f,
            uploadedAt: (f as any).uploadedAt || new Date().toISOString(),
          }) as ApiFile,
      );
      // Add new files to the list and select them
      setFiles((prev) => [...uploadedWithTs, ...prev]);

      setSelectedFileIds((prev) => {
        const newSelected = new Set(prev);
        uploadedFiles.forEach((f) => newSelected.add(f.id));
        return newSelected;
      });
    } catch (error) {
      console.error("Upload failed:", error);
      // TODO: Show error toast
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      handleUploadFiles(e.target.files);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const files = filesFromClipboard(e.clipboardData);
    if (files.length > 0) {
      handleUploadFiles(files);
      return;
    }

    void readClipboardImageFiles().then((asyncFiles) => {
      if (asyncFiles.length > 0) handleUploadFiles(asyncFiles);
    });
  };

  const handleAttach = () => {
    const selectedFiles = files.filter((f) => selectedFileIds.has(f.id));
    onAttach(selectedFiles);
    onOpenChange(false);
  };

  const handleDownload = () => {
    const selectedFiles = files.filter((f) => selectedFileIds.has(f.id));
    selectedFiles.forEach((file) => {
      const link = document.createElement("a");
      link.href = fileResourceUrl(file.path);
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    });
  };

  const handleDelete = async () => {
    if (selectedFileIds.size === 0) return;

    const idsToDelete = Array.from(selectedFileIds);
    const count = idsToDelete.length;
    const confirmMsg =
      count === 1
        ? "⚠️ Warning\n\nDeleting files from the library will remove them from chats as well. Are you sure you want to delete this file?"
        : `⚠️ Warning\n\nDeleting files from the library will remove them from chats as well. Are you sure you want to delete these ${count} files?`;

    if (!window.confirm(confirmMsg)) return;

    setDeleting(true);
    try {
      for (const id of idsToDelete) {
        await deleteFile(id);
      }

      setFiles((prev) => prev.filter((f) => !selectedFileIds.has(f.id)));
      setSelectedFileIds(new Set());
    } catch (error) {
      console.error("Failed to delete files:", error);
      // TODO: Show error toast
    } finally {
      setDeleting(false);
    }
  };

  const handleOCR = async () => {
    if (selectedFileIds.size === 0) return;
    setExtracting(true);
    try {
      const idsToExtract = Array.from(selectedFileIds);
      const updatedFiles = await extractContent(idsToExtract);
      const safeUpdatedFiles = updatedFiles || [];
      // Merge updated files into state
      setFiles((prev) =>
        prev.map((f) => {
          const updated = safeUpdatedFiles.find((uf) => uf.id === f.id);
          return updated ? updated : f;
        }),
      );
    } catch (error) {
      console.error("OCR extraction failed:", error);
    } finally {
      setExtracting(false);
    }
  };

  const filteredFiles = files.filter((f) =>
    f.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const allVisibleSelected =
    filteredFiles.length > 0 &&
    filteredFiles.every((f) => selectedFileIds.has(f.id));

  const handleSelectAll = () => {
    if (allVisibleSelected) {
      // Deselect visible files
      setSelectedFileIds((prev) => {
        const newSet = new Set(prev);
        filteredFiles.forEach((f) => newSet.delete(f.id));
        return newSet;
      });
    } else {
      // Select visible files
      setSelectedFileIds((prev) => {
        const newSet = new Set(prev);
        filteredFiles.forEach((f) => newSet.add(f.id));
        return newSet;
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[calc(100%-1rem)] sm:w-[calc(100%-3rem)] max-w-7xl sm:max-w-4xl h-[65vh] p-0 flex flex-col rounded-3xl"
        onPaste={handlePaste}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Paperclip className="h-5 w-5" />
            File Library
          </DialogTitle>
        </DialogHeader>

        <div className="p-4 flex items-center gap-2 shrink-0">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search files..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 bg-background focus-visible:ring-1"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handleSelectAll}
              disabled={filteredFiles.length === 0}
              className="gap-1 h-9"
            >
              {allVisibleSelected ? (
                <CheckSquare className="h-4 w-4" />
              ) : (
                <Square className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleOCR}
              disabled={selectedFileIds.size === 0 || extracting}
              title="Trigger OCR"
              className="h-9 w-9"
            >
              {extracting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ScanText className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleDownload}
              disabled={selectedFileIds.size === 0}
              title="Download files"
              className="h-9 w-9"
            >
              <Download className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleDelete}
              disabled={selectedFileIds.size === 0 || deleting}
              title="Delete files"
              className="h-9 w-9 text-destructive hover:text-destructive hover:bg-destructive/5"
            >
              {deleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>

        <ScrollArea className="flex-1 px-4 min-h-0">
          {loading ? (
            <div className="flex items-center justify-center h-full min-h-50">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full min-h-50 text-muted-foreground gap-2">
              <FileIcon className="h-12 w-12 opacity-20" />
              <p>No files found</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-4">
              {filteredFiles.map((file) => {
                const isSelected = selectedFileIds.has(file.id);

                return (
                  <div
                    key={file.id}
                    onClick={() => handleFileSelect(file.id)}
                    className={cn(
                      "group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-muted/50 text-card-foreground transition-colors hover:bg-muted/70",
                      isSelected && "border-primary/60 ring-1 ring-primary/25",
                    )}
                  >
                    <div className="flex items-center gap-2 border-b px-2.5 py-2">
                      <FileTypeGlyph
                        name={file.name}
                        mimeType={file.type}
                        variant="badge"
                        className="size-6"
                      />
                      <p
                        className="min-w-0 flex-1 truncate text-xs font-medium"
                        title={file.name}
                      >
                        {file.name}
                      </p>
                      {isSelected && (
                        <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Check className="size-2.5" strokeWidth={3} />
                        </span>
                      )}
                    </div>

                    <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-background">
                      <FileThumb
                        file={file}
                        alt={file.name}
                        className="transition-transform duration-200 group-hover:scale-[1.03]"
                        fallback="page"
                        fallbackClassName="text-4xl sm:text-5xl md:text-6xl"
                      />

                      {file.content && (
                        <div className="absolute bottom-1.5 right-1.5 bg-emerald-500/85 text-[7px] text-white px-1 py-0.5 rounded-md font-bold uppercase tracking-wider z-10">
                          <ScanText className="inline-block h-3 w-2.5" />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px] text-muted-foreground">
                      <span>{formatFileSize(file.size)}</span>
                      <span>{new Date(file.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>

        <div className="p-4 border-t bg-muted/10 space-y-4 shrink-0">
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            multiple
            onChange={handleFileChange}
          />

          <div className="flex items-center justify-between w-full">
            <div className="text-sm text-muted-foreground">
              {selectedFileIds.size} file{selectedFileIds.size !== 1 ? "s" : ""}{" "}
              selected
            </div>
            <div className="flex gap-2 items-center">
              <Button
                variant="outline"
                // size="icon"
                onClick={() => fileInputRef.current?.click()}
                title="Upload"
                className="h-9"
                disabled={uploading}
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Upload
              </Button>

              <Button
                onClick={handleAttach}
                disabled={selectedFileIds.size === 0 || deleting}
              >
                Attach Selected
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
